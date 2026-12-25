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
	"context"
	"testing"
	"time"

	"github.com/mustafanass/uruflow/internal/logic"
	"github.com/mustafanass/uruflow/internal/models"
	"github.com/mustafanass/uruflow/internal/storage/sqlite"
	"github.com/mustafanass/uruflow/internal/ufp"
)

type checkAgent struct {
	registry chan struct{}
	checks   chan []ufp.ServiceCheck
	receipts chan uint64
}

func (c *checkAgent) HandleRequest(*ufp.Request) (any, error) { return ufp.Accepted{}, nil }

func (c *checkAgent) HandleEvent(event *ufp.Event) error {
	switch event.Topic {
	case ufp.TopicRegistryConfig:
		c.registry <- struct{}{}
	case ufp.TopicServiceChecks:
		var payload ufp.ServiceChecks
		if err := event.Decode(&payload); err != nil {
			return err
		}
		c.checks <- payload.Checks
	case ufp.TopicCheckReceipt:
		var payload ufp.CheckReceipt
		if err := event.Decode(&payload); err != nil {
			return err
		}
		c.receipts <- payload.Sequence
	}
	return nil
}

type checkHarness struct {
	t        *testing.T
	server   *Server
	store    *sqlite.Store
	conn     *ufp.Conn
	agent    *checkAgent
	project  models.Project
	sequence uint64
	next     time.Time
}

func newCheckHarness(t *testing.T, version string) *checkHarness {
	t.Helper()
	server, store, caPEM := newTestServer(t)
	if err := store.CreateAgent(&models.Agent{ID: "a1", Name: "runner-01", Key: "k", Roles: []models.Role{models.RoleRunner}}); err != nil {
		t.Fatal(err)
	}
	web := &models.Healthcheck{Type: "http", Scheme: "http", Path: "/ready", Port: 80, Timeout: time.Second, StartPeriod: time.Minute}
	database := &models.Healthcheck{Type: "command", Command: []string{"CMD", "true"}, Timeout: time.Second}
	project := models.Project{Name: "shop", Runners: []string{"a1"}, Services: []models.Service{
		{Name: "web", Image: "nginx", Healthcheck: web},
		{Name: "db", Image: "postgres", Healthcheck: database},
		{Name: "worker", Image: "worker", Healthcheck: &models.Healthcheck{Type: "running", StableFor: time.Second}},
		{Name: "migrate", Image: "app", Mode: models.ServiceModeJob, Healthcheck: web},
		{Name: "plain", Image: "plain"},
	}}
	if err := store.SaveProject(&project); err != nil {
		t.Fatal(err)
	}
	harness := &checkHarness{t: t, server: server, store: store, project: project, next: time.Now().Add(-time.Hour).Truncate(time.Second),
		agent: &checkAgent{registry: make(chan struct{}, 1), checks: make(chan []ufp.ServiceCheck, 4), receipts: make(chan uint64, 4)}}
	harness.release("r1", models.StatusSucceeded)

	hello := ufp.Hello{AgentID: "a1", Version: version, Roles: []ufp.Role{ufp.RoleRunner}}
	harness.conn = dialAgent(t, server, caPEM, hello, "k")
	t.Cleanup(func() { harness.conn.Close() })
	go harness.conn.Serve(context.Background(), harness.agent)
	receive(t, "the registry", harness.agent.registry)
	harness.send(ufp.TopicRegistryReady, ufp.Accepted{})
	harness.metrics()
	return harness
}

func receive[T any](t *testing.T, what string, from chan T) T {
	t.Helper()
	select {
	case value := <-from:
		return value
	case <-time.After(settleWindow):
		t.Fatalf("timed out waiting for %s", what)
		panic("unreachable")
	}
}

func (h *checkHarness) release(id string, status models.Status) {
	h.t.Helper()
	release := &models.Release{ID: id, Project: "shop", Image: builtImageForMetrics, Status: status, Spec: h.project, StartedAt: time.Now()}
	if err := h.store.CreateRelease(release); err != nil {
		h.t.Fatal(err)
	}
}

func (h *checkHarness) send(topic string, payload any) {
	h.t.Helper()
	if err := h.conn.SendEvent(topic, payload); err != nil {
		h.t.Fatal(err)
	}
}

func (h *checkHarness) metrics() {
	h.t.Helper()
	h.send(ufp.TopicMetrics, ufp.Metrics{Timestamp: time.Now().Unix()})
}

func (h *checkHarness) results(service string, outcomes ...ufp.CheckOutcome) []ufp.CheckResult {
	results := make([]ufp.CheckResult, 0, len(outcomes))
	for _, outcome := range outcomes {
		h.sequence++
		h.next = h.next.Add(time.Minute)
		results = append(results, ufp.CheckResult{Sequence: h.sequence, Project: "shop", Service: service, Outcome: outcome, CheckedAt: h.next.Unix()})
	}
	return results
}

func (h *checkHarness) report(results []ufp.CheckResult) {
	h.t.Helper()
	h.send(ufp.TopicCheckReport, ufp.CheckReport{Results: results})
	if stored := receive(h.t, "a receipt", h.agent.receipts); stored != results[len(results)-1].Sequence {
		h.t.Fatalf("server confirmed %d, want %d", stored, results[len(results)-1].Sequence)
	}
}

func (h *checkHarness) serviceAlerts() []models.Alert {
	h.t.Helper()
	alerts, err := h.store.ListActiveAlerts()
	if err != nil {
		h.t.Fatal(err)
	}
	found := make([]models.Alert, 0)
	for _, alert := range alerts {
		if alert.Type == logic.KindServiceDown {
			found = append(found, alert)
		}
	}
	return found
}

func (h *checkHarness) state(service string) *models.CheckState {
	h.t.Helper()
	states, err := h.server.checks.ListCheckStates()
	if err != nil {
		h.t.Fatal(err)
	}
	for index := range states {
		if states[index].Service == service {
			return &states[index]
		}
	}
	return nil
}

func (h *checkHarness) saved(service string) int {
	h.t.Helper()
	results, err := h.server.checks.ListCheckResults(models.ServiceRef{AgentID: "a1", Project: "shop", Service: service}, time.Time{})
	if err != nil {
		h.t.Fatal(err)
	}
	return len(results)
}

func TestAgentIsToldOnlyAboutServicesWithACheck(t *testing.T) {
	harness := newCheckHarness(t, ufp.ServiceChecksSince)
	checks := receive(t, "the checks", harness.agent.checks)
	want := []ufp.ServiceCheck{
		{Project: "shop", Service: "web", Type: ufp.CheckHTTP, Scheme: "http", Path: "/ready", Port: 80, Timeout: time.Second, StartPeriod: time.Minute},
		{Project: "shop", Service: "db", Type: ufp.CheckCommand, Timeout: time.Second},
	}
	if len(checks) != len(want) || checks[0] != want[0] || checks[1] != want[1] {
		t.Fatalf("checks = %+v, want %+v", checks, want)
	}

	harness.metrics()
	harness.project.Services[0].Healthcheck.Port = 8080
	harness.release("r2", models.StatusSucceeded)
	harness.metrics()
	if changed := receive(t, "the changed checks", harness.agent.checks); changed[0].Port != 8080 {
		t.Fatalf("an unchanged list was sent again: %+v", changed)
	}
}

func TestOneAlertFollowsAServiceUntilItAnswersAgain(t *testing.T) {
	harness := newCheckHarness(t, ufp.ServiceChecksSince)
	receive(t, "the checks", harness.agent.checks)

	harness.report(harness.results("web", ufp.CheckPassed, ufp.CheckFailed, ufp.CheckFailed))
	if alerts := harness.serviceAlerts(); len(alerts) != 0 {
		t.Fatalf("two failures raised %+v", alerts)
	}
	harness.report(harness.results("web", ufp.CheckFailed, ufp.CheckFailed))
	alerts := harness.serviceAlerts()
	if len(alerts) != 1 || alerts[0].Project != "shop" || alerts[0].Message != "Service shop-web fails its health check" {
		t.Fatalf("service that stopped answering raised %+v", alerts)
	}
	harness.report(harness.results("web", ufp.CheckNotRunning, ufp.CheckPassed))
	if again := harness.serviceAlerts(); len(again) != 1 || again[0].ID != alerts[0].ID {
		t.Fatalf("the same problem became %+v", again)
	}
	harness.report(harness.results("web", ufp.CheckPassed))
	if left := harness.serviceAlerts(); len(left) != 0 {
		t.Fatalf("a recovered service still has %+v", left)
	}
}

func TestRepeatedAndUnexpectedResultsAreNotStored(t *testing.T) {
	harness := newCheckHarness(t, ufp.ServiceChecksSince)
	receive(t, "the checks", harness.agent.checks)

	results := harness.results("web", ufp.CheckPassed, ufp.CheckFailed)
	harness.report(results)
	harness.report(results)
	if saved := harness.saved("web"); saved != 2 {
		t.Fatalf("a repeated report stored %d results", saved)
	}

	unknown := harness.results("plain", ufp.CheckFailed)
	foreign := harness.results("web", ufp.CheckFailed)
	foreign[0].Project = "other"
	invalid := harness.results("web", "broken")
	future := harness.results("web", ufp.CheckFailed)
	future[0].CheckedAt = time.Now().Add(time.Hour).Unix()
	for _, rejected := range [][]ufp.CheckResult{unknown, foreign, invalid, future} {
		harness.report(rejected)
	}
	if harness.saved("web") != 2 || harness.saved("plain") != 0 {
		t.Fatalf("unexpected results were stored: %d and %d", harness.saved("web"), harness.saved("plain"))
	}
	states, err := harness.server.checks.ListCheckStates()
	if err != nil || len(states) != 1 {
		t.Fatalf("states = %+v, %v", states, err)
	}
}

func TestChecksPauseDuringADeployAndAfterAStop(t *testing.T) {
	harness := newCheckHarness(t, ufp.ServiceChecksSince)
	receive(t, "the checks", harness.agent.checks)
	harness.report(harness.results("web", ufp.CheckPassed))

	harness.release("r2", models.StatusReleasing)
	harness.report(harness.results("web", ufp.CheckFailed, ufp.CheckFailed, ufp.CheckFailed))
	if state := harness.state("web"); state.Status != models.CheckUp || harness.saved("web") != 1 || len(harness.serviceAlerts()) != 0 {
		t.Fatalf("a deploy counted as a failure: %+v", state)
	}
	if err := harness.store.UpdateRelease(&models.Release{ID: "r2", Project: "shop", Status: models.StatusSucceeded, Spec: harness.project, StartedAt: time.Now()}); err != nil {
		t.Fatal(err)
	}
	harness.report(harness.results("web", ufp.CheckFailed, ufp.CheckFailed, ufp.CheckFailed))
	if len(harness.serviceAlerts()) != 1 {
		t.Fatal("a problem after the deploy raised nothing")
	}

	stopped := []models.StoppedService{
		{AgentID: "a1", Project: "shop", Service: "web", StoppedAt: time.Now()},
		{AgentID: "a1", Project: "shop", Service: "db", StoppedAt: time.Now()},
	}
	if err := harness.store.SaveStoppedServices(stopped); err != nil {
		t.Fatal(err)
	}
	saved := harness.saved("web")
	harness.report(harness.results("web", ufp.CheckNotRunning))
	if checks := receive(t, "the empty list", harness.agent.checks); len(checks) != 0 {
		t.Fatalf("stopped services are still checked: %+v", checks)
	}
	if harness.state("web") != nil || harness.saved("web") != saved || len(harness.serviceAlerts()) != 0 {
		t.Fatalf("a stop left %+v and %+v", harness.state("web"), harness.serviceAlerts())
	}
}

func TestAStoppedContainerKeepsOnlyItsOwnAlert(t *testing.T) {
	harness := newCheckHarness(t, ufp.ServiceChecksSince)
	receive(t, "the checks", harness.agent.checks)
	harness.report(harness.results("web", ufp.CheckNotRunning, ufp.CheckNotRunning, ufp.CheckNotRunning))
	if alerts := harness.serviceAlerts(); len(alerts) != 0 {
		t.Fatalf("a stopped container raised %+v", alerts)
	}

	crash := logic.ContainerDown("a1", "runner-01", "uruflow-shop-web")
	crash.Project = "shop"
	if err := harness.store.CreateAlert(crash); err != nil {
		t.Fatal(err)
	}
	harness.report(harness.results("web", ufp.CheckFailed))
	if alerts := harness.serviceAlerts(); len(alerts) != 0 {
		t.Fatalf("a crashing container has a second alert: %+v", alerts)
	}
	if err := harness.store.ResolveAlert(crash.ID); err != nil {
		t.Fatal(err)
	}
	harness.report(harness.results("web", ufp.CheckFailed))
	if alerts := harness.serviceAlerts(); len(alerts) != 1 {
		t.Fatalf("a running service that does not answer raised %+v", alerts)
	}
}

func TestOlderAgentsAreNotAskedToCheck(t *testing.T) {
	harness := newCheckHarness(t, "3.2.1")
	select {
	case checks := <-harness.agent.checks:
		t.Fatalf("an older agent received %+v", checks)
	case <-time.After(300 * time.Millisecond):
	}
	if !harness.server.Online("a1") {
		t.Fatal("the older agent lost its connection")
	}
}
