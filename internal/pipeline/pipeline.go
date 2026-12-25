/*
 * Copyright (C) 2026 Mustafa Naseer (Mustafa Gaeed)
 *
 * This file is part of uruflow.
 *
 * uruflow is free software: you can redistribute it and/or modify
 * it under the terms of the MIT License as described in the
 * LICENSE file distributed with this project.
 *
 * uruflow is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
 * MIT License for more details.
 *
 * You should have received a copy of the MIT License
 * along with uruflow. If not, see the LICENSE file in the project root.
 */

package pipeline

import (
	"errors"
	"fmt"
	"maps"
	"strings"
	"sync"
	"time"

	"github.com/mustafanass/uruflow/internal/activity"
	"github.com/mustafanass/uruflow/internal/link"
	"github.com/mustafanass/uruflow/internal/models"
	"github.com/mustafanass/uruflow/internal/registry"
	"github.com/mustafanass/uruflow/internal/secrets"
	"github.com/mustafanass/uruflow/internal/storage"
	"github.com/mustafanass/uruflow/internal/ufp"
	"github.com/mustafanass/uruflow/pkg/helper"
	"github.com/mustafanass/uruflow/pkg/logger"
)

const (
	TagLatest = "latest"
)

var (
	ErrRegistryMaintenance = errors.New("registry maintenance is in progress; try again shortly")
	ErrRegistryUnavailable = errors.New("registry is unavailable")
	ErrRegistryBusy        = errors.New("releases or registry maintenance are running; try again when they finish")
	ErrSecretMissing       = errors.New("secret is not set")
	ErrReleaseInFlight     = errors.New("a release is already running for this project")
	ErrProjectBusy         = errors.New("another project operation is already running")
	ErrProjectNotFound     = errors.New("project not found")
	ErrNoBuilder           = errors.New("project has no builder agent")
	ErrBuilderOffline      = errors.New("builder agent is offline")
	ErrNoRunners           = errors.New("project has no runner agents")
	ErrRunnerOffline       = errors.New("runner agent is offline")
	ErrNotRunner           = errors.New("agent does not have the runner role")
	ErrNothingToRun        = errors.New("no successful release to roll back to")
	ErrNotBuilder          = errors.New("agent does not have the builder role")
	ErrQueued              = errors.New("push queued until the running release finishes")
)

type Pipeline struct {
	store           storage.Store
	link            *link.Server
	registry        *registry.Registry
	vault           *secrets.Vault
	activity        *activity.Feed
	mu              sync.Mutex
	busy            map[string]struct{}
	queued          map[string]map[string]string
	maintenance     bool
	referenceEdits  int
	maintenanceDone chan struct{}
	collect         chan struct{}
}

func New(store storage.Store, links *link.Server, images *registry.Registry, vault *secrets.Vault) *Pipeline {
	return &Pipeline{store: store, link: links, registry: images, vault: vault, busy: make(map[string]struct{}), queued: make(map[string]map[string]string), collect: make(chan struct{}, 1)}
}

func (p *Pipeline) SetActivity(feed *activity.Feed) {
	p.activity = feed
}

func (p *Pipeline) secret(name string) (string, error) {
	sealed, err := p.store.GetSecret(name)
	if err != nil {
		return "", fmt.Errorf("%q: %w", name, ErrSecretMissing)
	}
	return p.vault.Open(sealed)
}

func (p *Pipeline) resolveEnv(env map[string]string) (map[string]string, error) {
	return secrets.Resolve(env, p.secret)
}

func (p *Pipeline) checkSecrets(project *models.Project) error {
	referenced := make(map[string]string)
	for key, value := range project.Runtime.Env {
		referenced[key] = value
	}
	for _, service := range project.ServiceList() {
		for key, value := range service.Env {
			referenced[key+"@"+service.Name] = value
		}
	}

	for _, name := range secrets.Names(referenced) {
		if _, err := p.store.GetSecret(name); err != nil {
			return fmt.Errorf("%s references %q: %w", project.Name, name, ErrSecretMissing)
		}
	}
	return nil
}

func (p *Pipeline) Trigger(projectName string, commits map[string]string, trigger models.Trigger, rebuild bool) (*models.Release, error) {
	project, err := p.store.GetProject(projectName)
	if err != nil {
		return nil, fmt.Errorf("%s: %w", projectName, ErrProjectNotFound)
	}
	if err := p.ensureIdle(projectName); err != nil {
		return nil, err
	}

	if err := p.checkSecrets(project); err != nil {
		return nil, err
	}
	if err := p.validateProject(project); err != nil {
		return nil, err
	}

	targets := p.buildTargets(project)
	if err := pinCommits(targets, commits); err != nil {
		return nil, fmt.Errorf("%s: %w", project.Name, err)
	}
	workflow := project.EffectiveWorkflow()
	var runners []models.Agent
	if project.NeedsRunners() {
		runners, err = p.resolveRunners(project)
		if err != nil {
			return nil, err
		}
	}
	if workflow == models.WorkflowDeployOnly {
		services := project.ServiceList()
		prebuilt := make(map[string]string, len(services))
		for _, service := range services {
			prebuilt[service.Name] = service.Image
		}
		_, digest, _ := strings.Cut(services[0].Image, "@")
		release := &models.Release{
			ID:        helper.GenerateID(),
			Project:   project.Name,
			Image:     services[0].Image,
			Images:    prebuilt,
			Digest:    digest,
			Status:    models.StatusReleasing,
			Trigger:   trigger,
			Spec:      *project,
			StartedAt: time.Now(),
		}
		if err := p.claim(release, runners); err != nil {
			return nil, err
		}
		go p.rollout(release, &release.Spec, runners)
		return release, nil
	}

	builder, err := p.resolveBuilder(project)
	if err != nil {
		return nil, err
	}
	release := &models.Release{
		ID:          helper.GenerateID(),
		Project:     project.Name,
		Status:      models.StatusBuilding,
		Builder:     builder.ID,
		BuilderName: builder.Name,
		Trigger:     trigger,
		Spec:        *project,
		StartedAt:   time.Now(),
	}

	if err := p.claim(release, runners); err != nil {
		return nil, err
	}
	if !rebuild {
		if err := p.reuseBuilds(project, targets); err != nil {
			p.mu.Lock()
			p.failRelease(release, err.Error())
			p.mu.Unlock()
			return nil, err
		}
	}

	request := ufp.BuildRequest{
		Rebuild: rebuild,
		JobID:   release.ID,
		Project: project.Name,
		Timeout: project.EffectiveTimeout(),
		Tags:    []string{TagLatest},
		Targets: targets,
	}

	logger.Info("[PIPELINE] release %s: building %s on %s", release.ID, project.Name, builder.Name)

	if err := p.dispatch(builder.ID, ufp.MethodBuildRun, request); err != nil {
		p.mu.Lock()
		p.failRelease(release, fmt.Sprintf("dispatch build to %s: %v", builder.Name, err))
		p.mu.Unlock()
		return nil, err
	}

	return release, nil
}

func (p *Pipeline) Push(projectName string, commits map[string]string) (*models.Release, error) {
	release, err := p.Trigger(projectName, commits, models.TriggerWebhook, false)
	if err == nil {
		return release, nil
	}
	if !errors.Is(err, ErrReleaseInFlight) && !errors.Is(err, ErrProjectBusy) {
		p.publishProject(projectName, "error", "push did not start · "+err.Error())
		return nil, err
	}
	p.mu.Lock()
	queued := p.queued[projectName]
	if queued == nil {
		queued = make(map[string]string, len(commits))
		p.queued[projectName] = queued
	}
	maps.Copy(queued, commits)
	p.mu.Unlock()
	p.publishProject(projectName, "info", "push queued until the running release finishes")
	if p.idle(projectName) {
		go p.startQueued(projectName)
	}
	return nil, ErrQueued
}

func (p *Pipeline) startQueued(projectName string) {
	p.mu.Lock()
	commits, ok := p.queued[projectName]
	delete(p.queued, projectName)
	p.mu.Unlock()
	if ok {
		p.Push(projectName, commits)
	}
}

func (p *Pipeline) idle(projectName string) bool {
	p.mu.Lock()
	_, reserved := p.busy[projectName]
	p.mu.Unlock()
	active, err := p.store.ProjectHasActiveRelease(projectName)
	return err == nil && !active && !reserved
}

func (p *Pipeline) Rollback(projectName, imageRef string) (*models.Release, error) {
	return p.rollback(projectName, imageRef, nil)
}

func (p *Pipeline) RollbackRelease(projectName, releaseID string) (*models.Release, error) {
	source, err := p.store.GetRelease(releaseID)
	if err != nil {
		return nil, err
	}
	if source.ArtifactsExpired {
		return nil, fmt.Errorf("release artifacts have expired under registry retention")
	}
	if source.Project != projectName || source.Status != models.StatusSucceeded || source.Image == "" {
		return nil, fmt.Errorf("rollback source must be a successful release of this project")
	}
	return p.rollback(projectName, source.Image, source)
}

func (p *Pipeline) rollback(projectName, imageRef string, source *models.Release) (*models.Release, error) {
	project, err := p.store.GetProject(projectName)
	if err != nil {
		return nil, fmt.Errorf("%s: %w", projectName, ErrProjectNotFound)
	}
	if err := p.ensureIdle(projectName); err != nil {
		return nil, err
	}

	if source == nil && imageRef == "" {
		previous, err := p.store.LastSuccessfulRelease(projectName)
		if err != nil || previous.Image == "" {
			return nil, ErrNothingToRun
		}
		source = previous
		imageRef = previous.Image
	}
	spec := *project
	images := make(map[string]string)
	commits := make(map[string]string)
	digest := ""
	commit := ""
	if source != nil {
		if source.Spec.Name != "" {
			spec = source.Spec
		}
		spec.Timeout = project.Timeout
		images = source.Images
		if len(images) == 0 {
			images = map[string]string{"": source.Image}
		}
		digest = source.Digest
		commit = source.Commit
		commits = source.Commits
	} else {
		if !models.ValidDigestReference(imageRef) {
			return nil, fmt.Errorf("rollback image must use repository@sha256:digest")
		}
		builtServices := make([]models.Service, 0, 1)
		for _, service := range spec.ServiceList() {
			if service.Built() {
				builtServices = append(builtServices, service)
			}
		}
		if len(builtServices) != 1 {
			return nil, fmt.Errorf("an explicit image rollback requires exactly one built service")
		}
		images[builtServices[0].Name] = imageRef
		_, digest, _ = strings.Cut(imageRef, "@")
	}

	runners, err := p.resolveRunners(&spec)
	if err != nil {
		return nil, err
	}

	release := &models.Release{
		ID:        helper.GenerateID(),
		Project:   project.Name,
		Branch:    spec.Branch,
		Commit:    commit,
		Commits:   commits,
		Image:     imageRef,
		Images:    images,
		Digest:    digest,
		Status:    models.StatusReleasing,
		Trigger:   models.TriggerRollback,
		Spec:      spec,
		StartedAt: time.Now(),
	}

	if err := p.claim(release, runners); err != nil {
		return nil, err
	}

	logger.Info("[PIPELINE] release %s: rolling %s back to %s", release.ID, project.Name, imageRef)
	go p.rollout(release, &release.Spec, runners)

	return release, nil
}

func (p *Pipeline) Stop(projectName string) error {
	if err := p.reserve(projectName); err != nil {
		return err
	}
	defer p.releaseReservation(projectName)

	project, err := p.store.GetProject(projectName)
	if err != nil {
		return fmt.Errorf("%s: %w", projectName, ErrProjectNotFound)
	}

	runners, err := p.resolveRunners(project)
	if err != nil {
		return err
	}

	p.link.PauseAlerts(project.Name)
	defer p.link.ResumeAlerts(project.Name)
	stopErr := p.dispatchProject(runners, ufp.MethodReleaseStop, ufp.ProjectRef{Project: project.Name})
	if err := p.recordStop(project, runners); err != nil {
		return errors.Join(stopErr, fmt.Errorf("%s: record the stop: %w", project.Name, err))
	}
	return stopErr
}

func (p *Pipeline) recordStop(project *models.Project, runners []models.Agent) error {
	configured := make(map[string]bool)
	for _, service := range project.ServiceList() {
		configured[service.Name] = service.EffectiveMode() != models.ServiceModeJob
	}

	stoppedAt := time.Now()
	stopped := make([]models.StoppedService, 0)
	for _, runner := range runners {
		containers, err := p.store.ListContainersByAgent(runner.ID)
		if err != nil {
			return err
		}
		services := maps.Clone(configured)
		for _, container := range containers {
			if _, known := services[container.Service]; !known && container.Project == project.Name {
				services[container.Service] = true
			}
		}
		for name, longRunning := range services {
			if longRunning {
				stopped = append(stopped, models.StoppedService{
					AgentID: runner.ID, Project: project.Name, Service: name, StoppedAt: stoppedAt,
				})
			}
		}
	}
	return p.store.SaveStoppedServices(stopped)
}

func (p *Pipeline) Restart(projectName, agentID, containerID string) error {
	if err := p.reserve(projectName); err != nil {
		return err
	}
	defer p.releaseReservation(projectName)

	runner, err := p.store.GetAgent(agentID)
	if err != nil {
		return fmt.Errorf("%s: runner %s was not found", projectName, agentID)
	}
	if !runner.HasRole(models.RoleRunner) {
		return fmt.Errorf("%s: %w", runner.Name, ErrNotRunner)
	}
	if !p.link.Online(runner.ID) {
		return fmt.Errorf("%s: %w", runner.Name, ErrRunnerOffline)
	}
	p.link.PauseAlerts(projectName)
	defer p.link.ResumeAlerts(projectName)
	return p.operate(runner.ID, ufp.MethodContainerRestart, ufp.ContainerRef{Project: projectName, ContainerID: containerID})
}

func (p *Pipeline) dispatchProject(runners []models.Agent, method string, payload any) error {
	failures := make([]error, len(runners))
	var group sync.WaitGroup
	for index := range runners {
		group.Add(1)
		go func(index int) {
			defer group.Done()
			runner := runners[index]
			if err := p.operate(runner.ID, method, payload); err != nil {
				failures[index] = fmt.Errorf("%s: %w", runner.Name, err)
			}
		}(index)
	}
	group.Wait()
	return errors.Join(failures...)
}
