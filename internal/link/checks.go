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
	"slices"
	"time"

	"github.com/mustafanass/uruflow/internal/logic"
	"github.com/mustafanass/uruflow/internal/models"
	"github.com/mustafanass/uruflow/internal/ufp"
	"github.com/mustafanass/uruflow/internal/version"
	"github.com/mustafanass/uruflow/pkg/logger"
)

const checkClockTolerance = 5 * time.Minute

func (s *Session) syncChecks() error {
	supported := version.AtLeast(s.identity.Version, ufp.ServiceChecksSince)
	checks := make([]ufp.ServiceCheck, 0)
	if supported && ufp.HasRole(s.identity.Roles, ufp.RoleRunner) {
		expected, err := s.server.expectedChecks(s.identity.AgentID)
		if err != nil {
			return err
		}
		checks = expected
	}
	if s.checks != nil && slices.Equal(s.checks, checks) {
		return nil
	}
	if err := s.server.forgetChecks(s.identity.AgentID, checks); err != nil {
		return err
	}
	if supported {
		if err := s.conn.SendEvent(ufp.TopicServiceChecks, ufp.ServiceChecks{Checks: checks}); err != nil {
			return err
		}
	}
	s.checks = checks
	return nil
}

func (s *Server) expectedChecks(agentID string) ([]ufp.ServiceCheck, error) {
	specs, err := s.releasedProjects(agentID)
	if err != nil {
		return nil, err
	}
	stopped, err := s.stoppedServices(agentID)
	if err != nil {
		return nil, err
	}
	checks := make([]ufp.ServiceCheck, 0)
	for _, spec := range specs {
		for _, service := range spec.ServiceList() {
			_, paused := stopped[serviceKey{project: spec.Name, service: service.Name}]
			if paused || service.Healthcheck == nil || service.EffectiveMode() == models.ServiceModeJob {
				continue
			}
			kind := ufp.CheckType(service.Healthcheck.Type)
			if !kind.Valid() {
				continue
			}
			checks = append(checks, ufp.ServiceCheck{
				Project: spec.Name, Service: service.Name, Type: kind,
				Scheme: service.Healthcheck.Scheme, Path: service.Healthcheck.Path, Port: service.Healthcheck.Port,
				Timeout: service.Healthcheck.Timeout, StartPeriod: service.Healthcheck.StartPeriod,
			})
		}
	}
	return checks, nil
}

func (s *Server) forgetChecks(agentID string, checks []ufp.ServiceCheck) error {
	s.alertMu.Lock()
	defer s.alertMu.Unlock()

	expected := make(map[serviceKey]bool, len(checks))
	messages := make(map[string]bool, len(checks))
	for _, check := range checks {
		expected[serviceKey{project: check.Project, service: check.Service}] = true
		messages[logic.ServiceDown(agentID, "", serviceName(check.Project, check.Service)).Message] = true
	}

	states, err := s.checks.ListCheckStates()
	if err != nil {
		return err
	}
	removed := make([]models.ServiceRef, 0)
	for _, state := range states {
		if state.AgentID == agentID && !expected[serviceKey{project: state.Project, service: state.Service}] {
			removed = append(removed, state.ServiceRef)
		}
	}
	if err := s.checks.DeleteCheckStates(removed); err != nil {
		return err
	}

	open, err := s.openAlerts(agentID)
	if err != nil {
		return err
	}
	for index := range open {
		if open[index].Type == logic.KindServiceDown && !messages[open[index].Message] {
			s.settleAlert(&open[index], nil)
		}
	}
	return nil
}

func (s *Session) receiveChecks(report ufp.CheckReport, now time.Time) {
	if len(report.Results) == 0 || len(report.Results) > ufp.MaxCheckResults {
		logger.Warn("[LINK] ignored a check report of %d results from %s", len(report.Results), s.identity.Name)
		return
	}
	if err := s.syncChecks(); err != nil {
		logger.Error("[LINK] service checks of %s: %v", s.identity.Name, err)
		return
	}
	if err := s.server.applyChecks(s.identity, s.checks, report.Results, now); err != nil {
		logger.Error("[LINK] save service checks of %s: %v", s.identity.Name, err)
		return
	}
	last := report.Results[len(report.Results)-1].Sequence
	if err := s.conn.SendEvent(ufp.TopicCheckReceipt, ufp.CheckReceipt{Sequence: last}); err != nil {
		logger.Warn("[LINK] check receipt to %s failed: %v", s.identity.Name, err)
	}
}

func (s *Server) applyChecks(identity *ufp.Identity, checks []ufp.ServiceCheck, results []ufp.CheckResult, now time.Time) error {
	s.alertMu.Lock()
	defer s.alertMu.Unlock()

	states, err := s.checkStates(identity.AgentID, checks)
	if err != nil {
		return err
	}
	changing, err := s.changingProjects()
	if err != nil {
		return err
	}
	accepted := make([]ufp.CheckResult, 0, len(results))
	changed := make(map[serviceKey]bool)
	for _, result := range results {
		key := serviceKey{project: result.Project, service: result.Service}
		state, expected := states[key]
		checkedAt := time.Unix(result.CheckedAt, 0)
		if !expected || changing[result.Project] || !result.Outcome.Valid() || result.LatencyMS < 0 {
			continue
		}
		if !checkedAt.After(state.CheckedAt) || checkedAt.After(now.Add(checkClockTolerance)) {
			continue
		}
		if len(result.Error) > ufp.MaxCheckError {
			result.Error = result.Error[:ufp.MaxCheckError]
		}
		states[key] = logic.ApplyCheck(state, result)
		accepted = append(accepted, result)
		changed[key] = true
	}

	updated := make([]models.CheckState, 0, len(changed))
	for key := range changed {
		updated = append(updated, states[key])
	}
	if err := s.checks.SaveChecks(identity.AgentID, accepted, updated); err != nil {
		return err
	}
	return s.settleChecks(identity, updated)
}

func (s *Server) checkStates(agentID string, checks []ufp.ServiceCheck) (map[serviceKey]models.CheckState, error) {
	saved, err := s.checks.ListCheckStates()
	if err != nil {
		return nil, err
	}
	states := make(map[serviceKey]models.CheckState, len(checks))
	for _, check := range checks {
		states[serviceKey{project: check.Project, service: check.Service}] = models.CheckState{
			ServiceRef: models.ServiceRef{AgentID: agentID, Project: check.Project, Service: check.Service},
			Status:     models.CheckPending,
		}
	}
	for _, state := range saved {
		key := serviceKey{project: state.Project, service: state.Service}
		if _, expected := states[key]; expected && state.AgentID == agentID {
			states[key] = state
		}
	}
	return states, nil
}

func (s *Server) settleChecks(identity *ufp.Identity, states []models.CheckState) error {
	open, err := s.openAlerts(identity.AgentID)
	if err != nil {
		return err
	}
	current := make(map[string]*models.Alert, len(open))
	for index := range open {
		current[open[index].Message] = &open[index]
	}

	for _, state := range states {
		down := logic.ServiceDown(identity.AgentID, identity.Name, serviceName(state.Project, state.Service))
		down.Project = state.Project
		alert := current[down.Message]
		if state.Status != models.CheckDown {
			s.settleAlert(alert, nil)
			continue
		}
		stopped := logic.ContainerDown(identity.AgentID, identity.Name, containerName(state.Project, state.Service))
		covered := state.Outcome == ufp.CheckNotRunning || current[stopped.Message] != nil
		if alert == nil && !covered {
			s.settleAlert(nil, down)
		}
	}
	return nil
}

func containerName(project, service string) string {
	return "uruflow-" + serviceName(project, service)
}

func serviceName(project, service string) string {
	if service == "" {
		return project
	}
	return project + "-" + service
}
