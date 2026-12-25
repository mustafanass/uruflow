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

package daemon

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/mustafanass/uruflow/internal/models"
	"github.com/mustafanass/uruflow/internal/secrets"
	"github.com/mustafanass/uruflow/internal/ufp"
	"github.com/mustafanass/uruflow/pkg/logger"
)

const (
	actionTimeout = 2 * time.Minute
)

func (d *Daemon) HandleRequest(request *ufp.Request) (any, error) {
	switch request.Method {
	case ufp.MethodBuildRun:
		var payload ufp.BuildRequest
		if err := request.Decode(&payload); err != nil {
			return nil, err
		}
		if d.builder == nil {
			return nil, fmt.Errorf("agent does not carry the %s role", ufp.RoleBuilder)
		}
		if err := validateBuildRequest(payload); err != nil {
			return nil, err
		}
		job, start, err := d.beginJob(payload.Project, payload.JobID)
		if err != nil {
			return nil, err
		}
		if start {
			go d.runBuild(payload, job)
		}
		return ufp.Accepted{JobID: payload.JobID}, nil

	case ufp.MethodReleaseRun:
		var payload ufp.ReleaseRequest
		if err := request.Decode(&payload); err != nil {
			return nil, err
		}
		if !d.cfg.HasRole(ufp.RoleRunner) {
			return nil, fmt.Errorf("agent does not carry the %s role", ufp.RoleRunner)
		}
		if err := validateReleaseRequest(payload); err != nil {
			return nil, err
		}
		job, start, err := d.beginJob(payload.Project, payload.JobID)
		if err != nil {
			return nil, err
		}
		if start {
			go d.runRelease(payload, job)
		}
		return ufp.Accepted{JobID: payload.JobID}, nil

	case ufp.MethodReleaseStop:
		var payload ufp.ProjectRef
		if err := request.Decode(&payload); err != nil {
			return nil, err
		}
		if !d.cfg.HasRole(ufp.RoleRunner) {
			return nil, fmt.Errorf("agent does not carry the %s role", ufp.RoleRunner)
		}
		if payload.Project == "" {
			return nil, fmt.Errorf("project is required")
		}
		job, start, err := d.beginJob(payload.Project, ufp.MethodReleaseStop)
		if err != nil {
			return nil, err
		}
		if !start {
			return nil, fmt.Errorf("project %s already has a stop operation running", payload.Project)
		}
		defer d.endJob(payload.Project, job)
		ctx, cancel := context.WithTimeout(job.ctx, actionTimeout)
		defer cancel()
		if err := d.runner.Stop(ctx, payload.Project); err != nil {
			return nil, err
		}
		logger.Info("[AGENT] stopped %s", payload.Project)
		return ufp.Accepted{}, nil

	case ufp.MethodReleaseRemove:
		var payload ufp.ProjectRemoval
		if err := request.Decode(&payload); err != nil {
			return nil, err
		}
		if !d.cfg.HasRole(ufp.RoleRunner) {
			return nil, fmt.Errorf("agent does not carry the %s role", ufp.RoleRunner)
		}
		if payload.Project == "" {
			return nil, fmt.Errorf("project is required")
		}
		job, start, err := d.beginJob(payload.Project, ufp.MethodReleaseRemove)
		if err != nil {
			return nil, err
		}
		if !start {
			return nil, fmt.Errorf("project %s already has a remove operation running", payload.Project)
		}
		defer d.endJob(payload.Project, job)
		ctx, cancel := context.WithTimeout(job.ctx, actionTimeout)
		defer cancel()
		if err := d.runner.Remove(ctx, payload); err != nil {
			return nil, err
		}
		logger.Info("[AGENT] removed %s", payload.Project)
		return ufp.Accepted{}, nil

	case ufp.MethodLogsFollow:
		var payload ufp.LogsFollow
		if err := request.Decode(&payload); err != nil {
			return nil, err
		}
		if !d.cfg.HasRole(ufp.RoleRunner) {
			return nil, fmt.Errorf("agent does not carry the %s role", ufp.RoleRunner)
		}
		if payload.ContainerID == "" {
			return nil, fmt.Errorf("container id is required")
		}
		if _, err := ufp.ParseLogPosition(payload.After); err != nil {
			return nil, err
		}
		d.followContainer(payload)
		return ufp.Accepted{StreamID: payload.StreamID}, nil

	case ufp.MethodLogsStop:
		var payload ufp.LogsStop
		if err := request.Decode(&payload); err != nil {
			return nil, err
		}
		if !d.cfg.HasRole(ufp.RoleRunner) {
			return nil, fmt.Errorf("agent does not carry the %s role", ufp.RoleRunner)
		}
		if payload.ContainerID == "" {
			return nil, fmt.Errorf("container id is required")
		}
		key := payload.StreamID
		if key == "" {
			key = payload.ContainerID
		}
		d.stopFollow(key)
		return ufp.Accepted{}, nil

	case ufp.MethodContainerRestart:
		var payload ufp.ContainerRef
		if err := request.Decode(&payload); err != nil {
			return nil, err
		}
		if !d.cfg.HasRole(ufp.RoleRunner) {
			return nil, fmt.Errorf("agent does not carry the %s role", ufp.RoleRunner)
		}
		if payload.Project == "" || payload.ContainerID == "" {
			return nil, fmt.Errorf("container reference is incomplete")
		}
		job, start, err := d.beginJob(payload.Project, ufp.MethodContainerRestart)
		if err != nil {
			return nil, err
		}
		if !start {
			return nil, fmt.Errorf("project %s already has a restart operation running", payload.Project)
		}
		defer d.endJob(payload.Project, job)
		ctx, cancel := context.WithTimeout(job.ctx, actionTimeout)
		defer cancel()
		_, owned, err := d.docker.ContainerOwnership(ctx, payload.ContainerID, payload.Project)
		if err != nil {
			return nil, err
		}
		if !owned {
			return nil, fmt.Errorf("container is not managed by project %s", payload.Project)
		}
		restartErr := d.docker.Restart(ctx, payload.ContainerID)
		d.publishMetrics(ctx)
		if restartErr != nil {
			return nil, restartErr
		}
		logger.Info("[AGENT] restarted %s in %s", shortID(payload.ContainerID), payload.Project)
		return ufp.Accepted{}, nil

	case ufp.MethodTerminalOpen, ufp.MethodTerminalInput, ufp.MethodTerminalResize, ufp.MethodTerminalClose:
		if !d.cfg.HasRole(ufp.RoleRunner) {
			return nil, fmt.Errorf("agent does not carry the %s role", ufp.RoleRunner)
		}
		if err := d.handleTerminal(request); err != nil {
			return nil, err
		}
		return ufp.Accepted{}, nil
	}

	return nil, fmt.Errorf("unsupported method %q", request.Method)
}

func validateBuildRequest(request ufp.BuildRequest) error {
	if request.JobID == "" || request.Project == "" {
		return fmt.Errorf("build request is incomplete")
	}
	if request.Timeout < 0 {
		return fmt.Errorf("build timeout must not be negative")
	}
	if len(request.Targets) == 0 {
		return fmt.Errorf("build request has no targets")
	}
	seen := make(map[string]bool, len(request.Targets))
	for _, target := range request.Targets {
		if target.Image == "" || target.Dockerfile == "" || target.Context == "" || seen[target.Service] {
			return fmt.Errorf("build target %q is invalid", target.Service)
		}
		if target.GitURL == "" || target.Branch == "" {
			return fmt.Errorf("build target %q source is incomplete", target.Service)
		}
		if err := secrets.ValidateBuildArgs(target.BuildArgs); err != nil {
			return fmt.Errorf("build target %q: %w", target.Service, err)
		}
		if target.Commit != "" && !models.ValidGitCommit(target.Commit) {
			return fmt.Errorf("build target %q has an invalid commit", target.Service)
		}
		if (target.PreviousImage == "") != (target.PreviousCommit == "") ||
			(target.PreviousImage != "" && (!models.ValidDigestReference(target.PreviousImage) ||
				!strings.HasPrefix(target.PreviousImage, target.Image+"@sha256:") || !models.ValidGitCommit(target.PreviousCommit))) {
			return fmt.Errorf("build target %q has an invalid previous artifact", target.Service)
		}
		for _, path := range target.Watch {
			if !models.ValidWatchPath(path) {
				return fmt.Errorf("build target %q has invalid watch paths", target.Service)
			}
		}
		seen[target.Service] = true
	}
	return nil
}

func validateReleaseRequest(request ufp.ReleaseRequest) error {
	if request.JobID == "" || request.Project == "" || len(request.Services) == 0 {
		return fmt.Errorf("release request is incomplete")
	}
	if request.Timeout < 0 {
		return fmt.Errorf("release timeout must not be negative")
	}
	seen := make(map[string]bool, len(request.Services))
	for _, service := range request.Services {
		if !models.ValidDigestReference(service.Image) || seen[service.Name] {
			return fmt.Errorf("release service %q is invalid", service.Name)
		}
		for _, port := range service.Ports {
			if port.Host < 0 || port.Host > 65535 || port.Container < 1 || port.Container > 65535 {
				return fmt.Errorf("release service %q has an invalid port", service.Name)
			}
		}
		if service.Healthcheck != nil {
			healthcheck := &models.Healthcheck{
				Type: service.Healthcheck.Type, Scheme: service.Healthcheck.Scheme,
				Path: service.Healthcheck.Path, Port: service.Healthcheck.Port,
				Interval: service.Healthcheck.Interval, Timeout: service.Healthcheck.Timeout,
				Retries: service.Healthcheck.Retries, StableFor: service.Healthcheck.StableFor,
				Command: service.Healthcheck.Command, StartPeriod: service.Healthcheck.StartPeriod,
			}
			if err := models.ValidateHealthcheck(healthcheck); err != nil {
				return fmt.Errorf("release service %q: %w", service.Name, err)
			}
		}
		if err := models.ValidateLabels(service.Labels); err != nil {
			return fmt.Errorf("release service %q: %w", service.Name, err)
		}
		seen[service.Name] = true
	}
	return nil
}

func (d *Daemon) HandleEvent(event *ufp.Event) error {
	switch event.Topic {
	case ufp.TopicRegistryConfig:
		return d.handleRegistry(event)
	case ufp.TopicAgentConfig:
		return d.handleAgentConfig(event)
	case ufp.TopicServiceChecks:
		return d.handleServiceChecks(event)
	case ufp.TopicCheckReceipt:
		return d.handleCheckReceipt(event)
	}
	return fmt.Errorf("unsupported event topic %q", event.Topic)
}

func (d *Daemon) handleAgentConfig(event *ufp.Event) error {
	var payload ufp.AgentConfig
	if err := event.Decode(&payload); err != nil {
		return err
	}
	if !ufp.ValidAgentConfig(payload) {
		logger.Warn("[AGENT] ignored reporting settings outside the supported range")
		return nil
	}
	d.metricsSec.Store(int64(payload.MetricsSec))
	d.reconnectSec.Store(int64(payload.ReconnectSec))
	select {
	case d.reporting <- struct{}{}:
	default:
	}
	logger.Info("[AGENT] reporting every %ds, reconnecting after %ds", payload.MetricsSec, payload.ReconnectSec)
	return nil
}

func (d *Daemon) handleRegistry(event *ufp.Event) error {
	var payload ufp.RegistryConfig
	if err := event.Decode(&payload); err != nil {
		return err
	}
	d.connMu.RLock()
	ctx := d.sessionCtx
	d.connMu.RUnlock()
	if ctx == nil {
		return fmt.Errorf("agent session is not active")
	}
	if err := d.applyRegistry(ctx, payload); err != nil {
		return err
	}
	d.send(ufp.TopicRegistryReady, ufp.Accepted{})
	return nil
}

func (d *Daemon) runBuild(request ufp.BuildRequest, job *activeJob) {
	started := time.Now()
	log := d.jobLogger(request.JobID, ufp.StageBuild)

	d.send(ufp.TopicJobStatus, ufp.JobStatus{
		JobID: request.JobID, Stage: ufp.StageBuild, Status: ufp.StatusRunning,
	})
	logger.Info("[AGENT] build %s: %s", request.JobID, request.Project)

	timeout := request.Timeout
	if timeout <= 0 {
		timeout = models.DefaultDeploymentTimeout
	}
	ctx, cancel := context.WithTimeout(job.ctx, timeout)
	defer cancel()

	result, err := d.builder.Build(ctx, request, log)
	d.endJob(request.Project, job)
	if err != nil {
		if errors.Is(ctx.Err(), context.DeadlineExceeded) {
			err = fmt.Errorf("deployment timed out after %s during build", timeout)
		}
		log(ufp.StreamStderr, err.Error())
		d.finishJob(request.JobID, ufp.StageBuild, err, started, ufp.JobStatus{})
		return
	}

	logger.Info("[AGENT] build %s: prepared %d image(s)", request.JobID, len(result.Images))
	d.finishJob(request.JobID, ufp.StageBuild, nil, started, ufp.JobStatus{
		Image:   result.Image,
		Images:  result.Images,
		Commit:  result.Commit,
		Commits: result.Commits,
		Digest:  result.Digest,
	})
}

func (d *Daemon) runRelease(request ufp.ReleaseRequest, job *activeJob) {
	started := time.Now()
	log := d.jobLogger(request.JobID, ufp.StageRelease)

	d.send(ufp.TopicJobStatus, ufp.JobStatus{
		JobID: request.JobID, Stage: ufp.StageRelease, Status: ufp.StatusRunning,
	})
	logger.Info("[AGENT] release %s: %s (%d service(s))", request.JobID, request.Project, len(request.Services))

	timeout := request.Timeout
	if timeout <= 0 {
		timeout = models.DefaultDeploymentTimeout
	}
	ctx, cancel := context.WithTimeout(job.ctx, timeout)
	defer cancel()

	containers, err := d.runner.Release(ctx, request, log)
	d.endJob(request.Project, job)
	if err != nil {
		if errors.Is(ctx.Err(), context.DeadlineExceeded) {
			err = fmt.Errorf("deployment timed out during release")
		}
		log(ufp.StreamStderr, err.Error())
	}
	d.finishJob(request.JobID, ufp.StageRelease, err, started, ufp.JobStatus{Containers: containers})
}

func (d *Daemon) finishJob(jobID, stage string, failure error, started time.Time, status ufp.JobStatus) {
	status.JobID = jobID
	status.Stage = stage
	status.Status = ufp.StatusSuccess
	status.Duration = time.Since(started).Milliseconds()

	if failure != nil {
		status.Status = ufp.StatusFailed
		status.Message = failure.Error()
		logger.Error("[AGENT] %s %s failed: %v", stage, jobID, failure)
	}

	d.send(ufp.TopicJobStatus, status)
}

func (d *Daemon) jobLogger(jobID, stage string) ufp.LogFunc {
	return func(stream, line string) {
		d.send(ufp.TopicJobLog, ufp.JobLog{
			JobID:     jobID,
			Stage:     stage,
			Stream:    stream,
			Line:      line,
			Timestamp: time.Now().Unix(),
		})
	}
}
