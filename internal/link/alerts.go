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

package link

import (
	"maps"
	"slices"
	"time"

	"github.com/mustafanass/uruflow/internal/activity"
	"github.com/mustafanass/uruflow/internal/docker"
	"github.com/mustafanass/uruflow/internal/logic"
	"github.com/mustafanass/uruflow/internal/models"
	"github.com/mustafanass/uruflow/internal/ufp"
	"github.com/mustafanass/uruflow/pkg/logger"
)

type alertWatch struct {
	resources  map[string]time.Time
	containers map[string]time.Time
}

type serviceKey struct {
	project string
	service string
}

func (s *Server) PauseAlerts(project string) {
	s.alertMu.Lock()
	s.paused[project] = true
	s.alertMu.Unlock()
}

func (s *Server) ResumeAlerts(project string) {
	s.alertMu.Lock()
	delete(s.paused, project)
	s.alertMu.Unlock()
}

func (s *Server) evaluateAlerts(identity *ufp.Identity, metrics ufp.Metrics, containers []models.Container, now time.Time) {
	s.alertMu.Lock()
	defer s.alertMu.Unlock()

	open, err := s.openAlerts(identity.AgentID)
	if err != nil {
		logger.Error("[LINK] read alerts of %s: %v", identity.Name, err)
		return
	}
	s.evaluateResources(identity, metrics.System, open, now)
	if !metrics.ContainersAvailable {
		return
	}
	if err := s.evaluateContainers(identity, containers, open, now); err != nil {
		logger.Error("[LINK] check containers of %s: %v", identity.Name, err)
	}
}

func (s *Server) openAlerts(agentID string) ([]models.Alert, error) {
	active, err := s.store.ListActiveAlerts()
	if err != nil {
		return nil, err
	}
	open := make([]models.Alert, 0)
	for _, alert := range active {
		if alert.AgentID == agentID {
			open = append(open, alert)
		}
	}
	return open, nil
}

func (s *Server) watch(agentID string) *alertWatch {
	watch, found := s.watches[agentID]
	if !found {
		watch = &alertWatch{resources: make(map[string]time.Time), containers: make(map[string]time.Time)}
		s.watches[agentID] = watch
	}
	return watch
}

func (s *Server) evaluateResources(identity *ufp.Identity, system ufp.SystemMetrics, open []models.Alert, now time.Time) {
	current := make(map[string]*models.Alert)
	for index := range open {
		current[open[index].Type] = &open[index]
	}
	resources := []struct {
		kind      string
		collector string
		percent   float64
	}{
		{kind: logic.KindCPU, collector: "cpu", percent: system.CPUPercent},
		{kind: logic.KindMemory, collector: "memory", percent: system.MemoryPercent},
		{kind: logic.KindDisk, collector: "disk", percent: system.DiskPercent},
	}
	changes := s.watch(identity.AgentID).resources
	for _, resource := range resources {
		if len(system.Available) > 0 && !slices.Contains(system.Available, resource.collector) {
			continue
		}
		alert := current[resource.kind]
		var wanted *models.Alert
		for _, severity := range []models.Severity{models.SeverityWarning, models.SeverityCritical} {
			active := alert != nil && (severity == models.SeverityWarning || alert.Severity == severity)
			failing := logic.ResourceExceeds(resource.kind, severity, resource.percent)
			key := resource.kind + "/" + string(severity)
			if logic.Confirm(changes, key, active, failing, logic.ResourceGrace(resource.kind), now) {
				wanted = logic.ResourceHigh(identity.AgentID, identity.Name, resource.kind, severity)
			}
		}
		s.settleAlert(alert, wanted)
	}
}

func (s *Server) evaluateContainers(identity *ufp.Identity, containers []models.Container, open []models.Alert, now time.Time) error {
	changing, err := s.changingProjects()
	if err != nil {
		return err
	}
	down, err := s.downContainers(identity, containers, now)
	if err != nil {
		return err
	}

	current := make(map[string]*models.Alert)
	for index := range open {
		if open[index].Type == logic.KindContainerDown {
			current[open[index].Message] = &open[index]
		}
	}
	changes := s.watch(identity.AgentID).containers
	for message := range changes {
		if down[message] == nil && current[message] == nil {
			delete(changes, message)
		}
	}

	subjects := maps.Clone(down)
	maps.Copy(subjects, current)
	for message, subject := range subjects {
		if changing[subject.Project] {
			delete(changes, message)
			continue
		}
		alert := current[message]
		failing := down[message] != nil
		if !logic.Confirm(changes, message, alert != nil, failing, logic.ContainerGrace, now) {
			s.settleAlert(alert, nil)
		} else if alert == nil {
			s.settleAlert(nil, down[message])
		}
	}
	return nil
}

func (s *Server) changingProjects() (map[string]bool, error) {
	releases, err := s.store.ListActiveReleases()
	if err != nil {
		return nil, err
	}
	changing := maps.Clone(s.paused)
	for _, release := range releases {
		if release.Status == models.StatusReleasing {
			changing[release.Project] = true
		}
	}
	return changing, nil
}

func (s *Server) downContainers(identity *ufp.Identity, containers []models.Container, now time.Time) (map[string]*models.Alert, error) {
	stopped, err := s.stoppedServices(identity.AgentID)
	if err != nil {
		return nil, err
	}
	missing, err := s.missingContainers(identity.AgentID, containers)
	if err != nil {
		return nil, err
	}

	down := make(map[string]*models.Alert)
	for _, container := range slices.Concat(containers, missing) {
		mark, intended := stopped[serviceKey{project: container.Project, service: container.Service}]
		if container.State == docker.StateRunning {
			if intended && now.Sub(mark.StoppedAt) >= logic.ContainerGrace {
				if err := s.store.DeleteStoppedService(mark); err != nil {
					return nil, err
				}
			}
			continue
		}
		if intended && container.State != docker.StateRestarting {
			continue
		}
		alert := logic.ContainerDown(identity.AgentID, identity.Name, container.Name)
		alert.Project = container.Project
		down[alert.Message] = alert
	}
	return down, nil
}

func (s *Server) stoppedServices(agentID string) (map[serviceKey]models.StoppedService, error) {
	services, err := s.store.ListStoppedServices()
	if err != nil {
		return nil, err
	}
	stopped := make(map[serviceKey]models.StoppedService)
	for _, service := range services {
		if service.AgentID == agentID {
			stopped[serviceKey{project: service.Project, service: service.Service}] = service
		}
	}
	return stopped, nil
}

func (s *Server) missingContainers(agentID string, containers []models.Container) ([]models.Container, error) {
	present := make(map[serviceKey]bool, len(containers))
	for _, container := range containers {
		present[serviceKey{project: container.Project, service: container.Service}] = true
	}

	specs, err := s.releasedProjects(agentID)
	if err != nil {
		return nil, err
	}
	missing := make([]models.Container, 0)
	for _, spec := range specs {
		for _, service := range spec.ServiceList() {
			if service.EffectiveMode() == models.ServiceModeJob {
				continue
			}
			if present[serviceKey{project: spec.Name, service: service.Name}] {
				continue
			}
			name := containerName(spec.Name, service.Name)
			missing = append(missing, models.Container{Name: name, Project: spec.Name, Service: service.Name, AgentID: agentID})
		}
	}
	return missing, nil
}

func (s *Server) releasedProjects(agentID string) ([]models.Project, error) {
	projects, err := s.store.ListProjects()
	if err != nil {
		return nil, err
	}
	released := make([]models.Project, 0)
	for index := range projects {
		release, err := s.store.LastSuccessfulRelease(projects[index].Name)
		if err != nil {
			continue
		}
		spec := release.Spec
		if spec.Name == "" {
			spec = projects[index]
		}
		if slices.Contains(spec.Runners, agentID) {
			released = append(released, spec)
		}
	}
	return released, nil
}

func (s *Server) awaitReturn(agentID, agentName string) {
	s.alertMu.Lock()
	defer s.alertMu.Unlock()
	if earlier, found := s.absences[agentID]; found {
		earlier.Stop()
	}
	s.absences[agentID] = time.AfterFunc(s.offlineGrace, func() {
		s.raiseOffline(agentID, agentName)
	})
}

func (s *Server) raiseOffline(agentID, agentName string) {
	s.alertMu.Lock()
	defer s.alertMu.Unlock()
	if s.ctx.Err() != nil || s.Online(agentID) {
		return
	}
	if _, err := s.store.GetAgent(agentID); err != nil {
		return
	}
	open, err := s.openAlerts(agentID)
	if err != nil {
		logger.Error("[LINK] read alerts of %s: %v", agentName, err)
		return
	}
	for _, alert := range open {
		if alert.Type == logic.KindAgentOffline {
			return
		}
	}
	s.settleAlert(nil, logic.AgentOffline(agentID, agentName))
}

func (s *Server) resolveOffline(agentID string) {
	s.alertMu.Lock()
	defer s.alertMu.Unlock()
	open, err := s.openAlerts(agentID)
	if err != nil {
		logger.Error("[LINK] read alerts of %s: %v", agentID, err)
		return
	}
	for index := range open {
		if open[index].Type == logic.KindAgentOffline {
			s.settleAlert(&open[index], nil)
		}
	}
}

func (s *Server) forgetWatch(agentID string) {
	s.alertMu.Lock()
	delete(s.watches, agentID)
	s.alertMu.Unlock()
}

func (s *Server) settleAlert(current, wanted *models.Alert) {
	var err error
	switch {
	case current == nil && wanted == nil:
		return
	case current == nil:
		if err = s.store.CreateAlert(wanted); err == nil {
			s.publishAlert(wanted)
		}
	case wanted == nil:
		err = s.store.ResolveAlert(current.ID)
	case current.Severity != wanted.Severity:
		wanted.ID = current.ID
		err = s.store.UpdateAlert(wanted)
		if err == nil && wanted.Severity == models.SeverityCritical {
			s.publishAlert(wanted)
		}
	}
	if err != nil {
		logger.Error("[LINK] save alert: %v", err)
	}
}

func (s *Server) publishAlert(alert *models.Alert) {
	level := "warning"
	if alert.Severity == models.SeverityCritical {
		level = "error"
	}
	s.publish(activity.Entry{Kind: activity.KindMessage, Time: alert.CreatedAt, Level: level,
		Operation: alert.ID, Source: alert.AgentName, Message: alert.AgentName + " · " + alert.Message})
}
