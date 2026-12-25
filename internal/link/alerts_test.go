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

const reportInterval = 10 * time.Second

type alertHarness struct {
	server   *Server
	store    *sqlite.Store
	identity *ufp.Identity
	now      time.Time
}

func newAlertHarness(t *testing.T, services ...string) *alertHarness {
	t.Helper()
	server, store, _ := newTestServer(t)
	if err := store.CreateAgent(&models.Agent{ID: "a1", Name: "runner-01", Key: "k",
		Roles: []models.Role{models.RoleRunner}}); err != nil {
		t.Fatal(err)
	}
	project := models.Project{Name: "shop", Runners: []string{"a1"}}
	for _, service := range services {
		project.Services = append(project.Services, models.Service{Name: service, Image: "nginx"})
	}
	if err := store.SaveProject(&project); err != nil {
		t.Fatal(err)
	}
	if err := store.CreateRelease(&models.Release{ID: "r1", Project: "shop", Image: builtImageForMetrics,
		Status: models.StatusSucceeded, Spec: project, StartedAt: time.Now()}); err != nil {
		t.Fatal(err)
	}
	identity := &ufp.Identity{AgentID: "a1", Name: "runner-01", Roles: []ufp.Role{ufp.RoleRunner}}
	return &alertHarness{server: server, store: store, identity: identity, now: time.Now()}
}

func (h *alertHarness) report(duration time.Duration, metrics ufp.Metrics) {
	for end := h.now.Add(duration); h.now.Before(end); {
		h.now = h.now.Add(reportInterval)
		h.server.applyMetrics(h.identity, metrics, h.now)
	}
}

func (h *alertHarness) active(t *testing.T) []models.Alert {
	t.Helper()
	alerts, err := h.store.ListActiveAlerts()
	if err != nil {
		t.Fatal(err)
	}
	return alerts
}

func (h *alertHarness) expect(t *testing.T, what string, active, total int) {
	t.Helper()
	recent, err := h.store.ListRecentAlerts(100)
	if err != nil {
		t.Fatal(err)
	}
	if open := h.active(t); len(open) != active || len(recent) != total {
		t.Fatalf("%s: %d active of %d alerts, want %d of %d: %+v", what, len(open), len(recent), active, total, recent)
	}
}

func processorAt(percent float64) ufp.Metrics {
	return ufp.Metrics{System: ufp.SystemMetrics{Available: []string{"cpu", "memory", "disk"}, CPUPercent: percent}}
}

func containersIn(states map[string]string) ufp.Metrics {
	metrics := ufp.Metrics{ContainersAvailable: true}
	for service, state := range states {
		metrics.Containers = append(metrics.Containers, ufp.ContainerStatus{
			ID: service, Name: "uruflow-shop-" + service, Project: "shop", Service: service, State: state,
		})
	}
	return metrics
}

func TestShortResourceJumpsRaiseNothing(t *testing.T) {
	harness := newAlertHarness(t)
	for range 20 {
		harness.report(4*time.Minute, processorAt(97))
		harness.report(reportInterval, processorAt(20))
	}
	harness.expect(t, "jumping processor", 0, 0)
}

func TestOneResourceProblemKeepsOneAlertWhileItsSeverityChanges(t *testing.T) {
	harness := newAlertHarness(t)
	harness.report(6*time.Minute, processorAt(85))
	harness.expect(t, "busy processor", 1, 1)
	first := harness.active(t)[0]
	if first.Severity != models.SeverityWarning || first.Message != "CPU usage above 80%" {
		t.Fatalf("busy processor raised %+v", first)
	}

	harness.report(reportInterval, processorAt(95))
	if open := harness.active(t)[0]; open.Severity != models.SeverityWarning {
		t.Fatalf("one high sample made the alert %s", open.Severity)
	}
	harness.report(6*time.Minute, processorAt(95))
	worse := harness.active(t)[0]
	if worse.ID != first.ID || worse.Severity != models.SeverityCritical || worse.Message != "CPU usage above 90%" {
		t.Fatalf("a worse problem became %+v, first was %+v", worse, first)
	}
	harness.report(2*time.Minute, processorAt(85))
	if eased := harness.active(t)[0]; eased.ID != first.ID || eased.Severity != models.SeverityWarning {
		t.Fatalf("an eased problem became %+v", eased)
	}

	harness.report(reportInterval, processorAt(20))
	harness.expect(t, "one normal sample", 1, 1)
	harness.report(2*time.Minute, processorAt(20))
	harness.expect(t, "recovered processor", 0, 1)
}

func TestUnmeasuredResourcesNeitherRaiseNorResolve(t *testing.T) {
	harness := newAlertHarness(t)
	harness.report(6*time.Minute, processorAt(95))
	unmeasured := ufp.Metrics{System: ufp.SystemMetrics{Available: []string{"memory"}}}
	harness.report(10*time.Minute, unmeasured)
	harness.expect(t, "processor without a sample", 1, 1)

	older := ufp.Metrics{System: ufp.SystemMetrics{CPUPercent: 20}}
	harness.report(2*time.Minute, older)
	harness.expect(t, "agent that does not list its collectors", 0, 1)
}

func TestCrashedContainerRaisesOneAlertUntilItStaysUp(t *testing.T) {
	harness := newAlertHarness(t, "api", "worker")
	up := containersIn(map[string]string{"api": "running", "worker": "running"})
	down := containersIn(map[string]string{"api": "exited", "worker": "running"})

	harness.report(reportInterval, down)
	harness.report(time.Minute, up)
	harness.expect(t, "container back within one report", 0, 0)

	harness.report(10*time.Minute, down)
	harness.expect(t, "crashed container", 1, 1)
	if alert := harness.active(t)[0]; alert.Project != "shop" || alert.Message != "Container uruflow-shop-api is not running" {
		t.Fatalf("crash raised %+v", alert)
	}
	for range 5 {
		harness.report(reportInterval, up)
		harness.report(reportInterval, containersIn(map[string]string{"api": "restarting", "worker": "running"}))
	}
	harness.expect(t, "container that keeps restarting", 1, 1)
	harness.report(2*time.Minute, up)
	harness.expect(t, "container that stays up", 0, 1)
}

func TestIntendedStopStaysQuietUntilAServiceIsStartedAgain(t *testing.T) {
	harness := newAlertHarness(t, "api", "worker", "db")
	stopped := map[string]string{"api": "exited", "worker": "exited"}
	services := make([]models.StoppedService, 0)
	for _, service := range []string{"api", "worker", "db"} {
		services = append(services, models.StoppedService{AgentID: "a1", Project: "shop", Service: service, StoppedAt: harness.now})
	}
	if err := harness.store.SaveStoppedServices(services); err != nil {
		t.Fatal(err)
	}
	harness.report(reportInterval, containersIn(map[string]string{"api": "running", "worker": "running"}))
	harness.report(time.Hour, containersIn(stopped))
	harness.expect(t, "stopped project", 0, 0)

	stopped["api"] = "running"
	harness.report(time.Minute, containersIn(stopped))
	stopped["api"] = "exited"
	harness.report(time.Minute, containersIn(stopped))
	harness.expect(t, "service that crashed after it was started again", 1, 1)
	if alert := harness.active(t)[0]; alert.Message != "Container uruflow-shop-api is not running" {
		t.Fatalf("crash raised %+v", alert)
	}
}

func TestContainersMayComeAndGoWhileTheProjectChanges(t *testing.T) {
	harness := newAlertHarness(t, "api")
	if err := harness.store.CreateRelease(&models.Release{ID: "r2", Project: "shop", Image: builtImageForMetrics,
		Status: models.StatusReleasing, StartedAt: time.Now()}); err != nil {
		t.Fatal(err)
	}
	harness.report(5*time.Minute, containersIn(nil))
	harness.expect(t, "rollout", 0, 0)
	release, err := harness.store.GetRelease("r2")
	if err != nil {
		t.Fatal(err)
	}
	release.Status = models.StatusFailed
	if err := harness.store.UpdateRelease(release); err != nil {
		t.Fatal(err)
	}

	harness.server.PauseAlerts("shop")
	harness.report(5*time.Minute, containersIn(nil))
	harness.expect(t, "stop or restart in progress", 0, 0)
	harness.server.ResumeAlerts("shop")
	harness.report(time.Minute, containersIn(nil))
	harness.expect(t, "container still missing afterwards", 1, 1)
}

func TestOfflineAlertWaitsForTheAgentToReturn(t *testing.T) {
	server, store, caPEM := newTestServer(t)
	server.offlineGrace = 500 * time.Millisecond
	if err := store.CreateAgent(&models.Agent{ID: "a1", Name: "runner-01", Key: "k",
		Roles: []models.Role{models.RoleRunner}}); err != nil {
		t.Fatal(err)
	}
	connect := func() *ufp.Conn {
		conn := dialAgent(t, server, caPEM, ufp.Hello{AgentID: "a1", Roles: []ufp.Role{ufp.RoleRunner}}, "k")
		go conn.Serve(context.Background(), &clientHandler{registry: make(chan ufp.RegistryConfig, 1)})
		if err := conn.SendEvent(ufp.TopicRegistryReady, ufp.Accepted{}); err != nil {
			t.Fatal(err)
		}
		waitUntil(t, "agent to connect", func() bool { return server.Online("a1") })
		return conn
	}
	total := func() int {
		alerts, err := store.ListRecentAlerts(10)
		if err != nil {
			t.Fatal(err)
		}
		return len(alerts)
	}
	open := func() int {
		alerts, err := store.ListActiveAlerts()
		if err != nil {
			t.Fatal(err)
		}
		return len(alerts)
	}

	connect().Close()
	waitUntil(t, "agent to disconnect", func() bool { return !server.Online("a1") })
	conn := connect()
	time.Sleep(2 * server.offlineGrace)
	if total() != 0 {
		t.Fatal("an agent that came back at once raised an alert")
	}

	conn.Close()
	waitUntil(t, "agent to disconnect", func() bool { return !server.Online("a1") })
	conn = connect()
	time.Sleep(server.offlineGrace * 3 / 5)
	conn.Close()
	time.Sleep(server.offlineGrace * 3 / 5)
	if total() != 0 {
		t.Fatal("two short disconnections counted as one long one")
	}

	waitUntil(t, "the offline alert", func() bool { return open() == 1 })
	connect()
	waitUntil(t, "the offline alert to resolve", func() bool { return open() == 0 })

	if err := store.DeleteAgent("a1"); err != nil {
		t.Fatal(err)
	}
	server.Revoke("a1")
	waitUntil(t, "agent to disconnect", func() bool { return !server.Online("a1") })
	time.Sleep(2 * server.offlineGrace)
	if total() != 1 {
		t.Fatal("a removed agent raised an alert")
	}
}

func TestAgentThatNeverReturnsAfterAServerStartRaisesAnAlert(t *testing.T) {
	server, store, _ := newTestServer(t)
	if err := server.Stop(); err != nil {
		t.Fatal(err)
	}
	for _, agent := range []models.Agent{{ID: "seen", Name: "seen", Key: "k1"}, {ID: "new", Name: "new", Key: "k2"}} {
		if err := store.CreateAgent(&agent); err != nil {
			t.Fatal(err)
		}
	}
	if err := store.SetAgentStatus("seen", models.AgentOffline); err != nil {
		t.Fatal(err)
	}

	restarted := NewServer(server.cfg, store, server.checks)
	restarted.offlineGrace = 50 * time.Millisecond
	if err := restarted.Start(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { restarted.Stop() })
	waitUntil(t, "the offline alert", func() bool {
		alerts, err := store.ListActiveAlerts()
		return err == nil && len(alerts) > 0
	})
	time.Sleep(2 * restarted.offlineGrace)
	alerts, err := store.ListActiveAlerts()
	if err != nil || len(alerts) != 1 || alerts[0].AgentID != "seen" || alerts[0].Type != logic.KindAgentOffline {
		t.Fatalf("alerts after a server start = %+v, %v", alerts, err)
	}
}

func waitUntil(t *testing.T, what string, reached func() bool) {
	t.Helper()
	for deadline := time.Now().Add(settleWindow); time.Now().Before(deadline); {
		if reached() {
			return
		}
		time.Sleep(10 * time.Millisecond)
	}
	t.Fatalf("timed out waiting for %s", what)
}
