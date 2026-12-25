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

package observe

import (
	"encoding/json"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/mustafanass/uruflow/internal/models"
	"github.com/mustafanass/uruflow/internal/ufp"
)

func TestEmptyPlacementsCoverOnlyServicesWithoutAContainer(t *testing.T) {
	now := time.Now()
	p := models.Project{Name: "api-prod", Builder: "b", Runners: []string{"r", "offline"}, Services: []models.Service{{Name: "web", Image: "nginx:alpine", DependsOn: []models.Dependency{{Service: "db", Condition: "healthy"}}}, {Name: "db", Image: "postgres:17"}, {Name: "migrate", Image: "app:1", Mode: models.ServiceModeJob}}}
	s := Snapshot{At: now, Registry: "healthy", Agents: []models.Agent{{ID: "r", Name: "runner", Status: models.AgentOnline, Metrics: &models.Metrics{CollectedAt: now, ContainersAvailable: true}}, {ID: "offline", Status: models.AgentOffline}}, Projects: []models.Project{p}, Releases: []models.Release{{ID: "release", Project: p.Name, Status: models.StatusSucceeded, Spec: p}}, Containers: []models.Container{{ID: "web", AgentID: "r", Project: p.Name, Service: "web", Name: "web", State: "running", Health: "none", ObservedAt: now}, {ID: "extra", AgentID: "r", Project: p.Name, Service: "removed", Name: "old-workload", State: "running", ObservedAt: now}}}
	want := []Placement{
		{Service: "web", AgentID: "offline", State: "unknown"},
		{Service: "db", AgentID: "r", State: "missing"},
		{Service: "db", AgentID: "offline", State: "unknown"},
		{Service: "migrate", AgentID: "r", State: "completed"},
		{Service: "migrate", AgentID: "offline", State: "completed"},
	}
	if got := s.FindEmptyPlacements(p); !slices.Equal(got, want) {
		t.Fatalf("empty placements = %+v, want %+v", got, want)
	}

	if got := s.ContainerState(s.Containers[0], false); got != "running" {
		t.Fatalf("running without a check became %s", got)
	}
	s.Agents[0].Status = models.AgentOffline
	if got := s.ContainerState(s.Containers[0], false); got != "unknown" {
		t.Fatalf("offline workload state=%s", got)
	}
}

func TestActiveRolloutPrecedesTemporaryRuntimeDegradation(t *testing.T) {
	now := time.Now()
	p := models.Project{Name: "p", Runners: []string{"r"}, Services: []models.Service{{Name: "web", Image: "image"}}}
	s := Snapshot{At: now, Agents: []models.Agent{{ID: "r", Status: models.AgentOnline, Metrics: &models.Metrics{CollectedAt: now, ContainersAvailable: true}}}, Releases: []models.Release{{Project: "p", Status: models.StatusReleasing}}, Containers: []models.Container{{AgentID: "r", Project: "p", Service: "web", State: "exited", ObservedAt: now}}}
	for status, want := range map[models.Status]string{models.StatusPending: "pending", models.StatusBuilding: "building", models.StatusReleasing: "deploying"} {
		s.Releases[0].Status = status
		if got := s.ProjectState(p); got != want {
			t.Fatalf("project during %s = %s, want %s", status, got, want)
		}
		if got := s.ExpectedState(p, p.Services[0], "r"); got != "deploying" {
			t.Fatalf("replacement during rollout = %s", got)
		}
		if got := s.ContainerState(s.Containers[0], false); got != "exited" {
			t.Fatalf("actual container state hidden: %s", got)
		}
	}
	s.Releases[0].Status = models.StatusFailed
	if got := s.ProjectState(p); got != "degraded" {
		t.Fatalf("unhealthy runtime after failed rollout = %s", got)
	}
	s.Containers = nil
	s.Releases[0].Status = models.StatusSucceeded
	if got := s.ProjectState(p); got != "degraded" {
		t.Fatalf("missing runtime after completed rollout = %s", got)
	}
}

func TestSavedPlacementsWaitForADeployWithoutDegradingTheProject(t *testing.T) {
	now := time.Now()
	released := models.Project{Name: "shop", Runners: []string{"r"}, Services: []models.Service{{Name: "web", Image: "web:1"}, {Name: "worker", Image: "worker:1"}}}
	saved := released
	saved.Runners = []string{"r", "added"}
	saved.Services = append([]models.Service{{Name: "reports", Image: "reports:1"}}, released.Services...)
	metrics := &models.Metrics{CollectedAt: now, ContainersAvailable: true}
	s := Snapshot{
		At:       now,
		Agents:   []models.Agent{{ID: "r", Status: models.AgentOnline, Metrics: metrics}, {ID: "added", Status: models.AgentOnline, Metrics: metrics}},
		Releases: []models.Release{{Project: "shop", Status: models.StatusSucceeded, Spec: released}},
		Containers: []models.Container{
			{ID: "web", AgentID: "r", Project: "shop", Service: "web", State: "running", ObservedAt: now},
			{ID: "worker", AgentID: "r", Project: "shop", Service: "worker", State: "running", ObservedAt: now},
		},
	}
	if got := s.ProjectState(saved); got != "running" {
		t.Fatalf("project with an undeployed service and runner = %s", got)
	}
	if got := s.ExpectedState(saved, saved.Services[0], "r"); got != "undeployed" {
		t.Fatalf("undeployed service = %s", got)
	}
	if got := s.ExpectedState(saved, saved.Services[1], "added"); got != "undeployed" {
		t.Fatalf("service on an undeployed runner = %s", got)
	}

	s.Containers = s.Containers[:1]
	if got := s.ProjectState(saved); got != "degraded" {
		t.Fatalf("project missing a released service = %s", got)
	}
	s.Releases[0].Status, s.Releases[0].Spec = models.StatusFailed, saved
	if got := s.ExpectedState(saved, saved.Services[0], "r"); got != "missing" {
		t.Fatalf("service missing after its deploy failed = %s", got)
	}
	s.Releases[0].Spec = models.Project{}
	if got := s.ExpectedState(saved, saved.Services[0], "r"); got != "missing" {
		t.Fatalf("missing service of a release without a saved definition = %s", got)
	}
}

func TestFinishedJobSurvivesAFailedDeploy(t *testing.T) {
	now := time.Now()
	running := models.Project{Name: "shop", Runners: []string{"r"}, Services: []models.Service{
		{Name: "web", Image: "web:1"}, {Name: "migrate", Image: "web:1", Mode: models.ServiceModeJob},
	}}
	withNewJob := running
	withNewJob.Services = append([]models.Service{{Name: "import", Image: "web:2", Mode: models.ServiceModeJob}}, running.Services...)
	withNewRunner := running
	withNewRunner.Runners = []string{"r", "added"}
	migrateAsService := running
	migrateAsService.Services = []models.Service{{Name: "web", Image: "web:1"}, {Name: "migrate", Image: "web:1"}}
	metrics := &models.Metrics{CollectedAt: now, ContainersAvailable: true}
	webOn := func(runner string) models.Container {
		return models.Container{ID: "web-" + runner, AgentID: runner, Project: "shop", Service: "web", State: "running", ObservedAt: now}
	}
	for _, scenario := range []struct {
		name     string
		status   models.Status
		deployed models.Project
		released map[string]models.Project
		runtime  []models.Container
		want     string
	}{
		{name: "failed deploy", status: models.StatusFailed, deployed: running, released: map[string]models.Project{"shop": running}, runtime: []models.Container{webOn("r")}, want: "running"},
		{name: "skipped deploy", status: models.StatusSkipped, deployed: running, released: map[string]models.Project{"shop": running}, runtime: []models.Container{webOn("r")}, want: "running"},
		{name: "old containers not restored", status: models.StatusFailed, deployed: running, released: map[string]models.Project{"shop": running}, want: "degraded"},
		{name: "first deploy failed", status: models.StatusFailed, deployed: running, runtime: []models.Container{webOn("r")}, want: "degraded"},
		{name: "job added by the failed deploy", status: models.StatusFailed, deployed: withNewJob, released: map[string]models.Project{"shop": running}, runtime: []models.Container{webOn("r")}, want: "degraded"},
		{name: "runner added by the failed deploy", status: models.StatusFailed, deployed: withNewRunner, released: map[string]models.Project{"shop": running}, runtime: []models.Container{webOn("r"), webOn("added")}, want: "degraded"},
		{name: "service turned into a job by the failed deploy", status: models.StatusFailed, deployed: running, released: map[string]models.Project{"shop": migrateAsService}, runtime: []models.Container{webOn("r")}, want: "degraded"},
	} {
		s := Snapshot{
			At:         now,
			Agents:     []models.Agent{{ID: "r", Status: models.AgentOnline, Metrics: metrics}, {ID: "added", Status: models.AgentOnline, Metrics: metrics}},
			Releases:   []models.Release{{Project: "shop", Status: scenario.status, Spec: scenario.deployed}},
			Containers: scenario.runtime,
		}
		s.MarkReleased(scenario.released)
		if got := s.ProjectState(scenario.deployed); got != scenario.want {
			t.Fatalf("%s = %s, want %s", scenario.name, got, scenario.want)
		}
	}
	s := Snapshot{At: now, Agents: []models.Agent{{ID: "r", Status: models.AgentOnline, Metrics: metrics}}, Releases: []models.Release{{Project: "shop", Status: models.StatusReleasing, Spec: running}}}
	s.MarkReleased(map[string]models.Project{"shop": running})
	if got := s.ExpectedState(running, running.Services[1], "r"); got != "deploying" {
		t.Fatalf("job during a deploy = %s", got)
	}
}

func TestStoppedOnPurposeIsNotDegraded(t *testing.T) {
	now := time.Now()
	p := models.Project{Name: "shop", Runners: []string{"r"}, Services: []models.Service{
		{Name: "web", Image: "web:1"}, {Name: "worker", Image: "worker:1"}, {Name: "db", Image: "db:1"}, {Name: "migrate", Image: "web:1", Mode: models.ServiceModeJob},
	}}
	observe := func(web, worker string, services ...string) Snapshot {
		s := Snapshot{
			At:       now,
			Agents:   []models.Agent{{ID: "r", Status: models.AgentOnline, Metrics: &models.Metrics{CollectedAt: now, ContainersAvailable: true}}},
			Releases: []models.Release{{Project: "shop", Status: models.StatusSucceeded, Spec: p}},
			Containers: []models.Container{
				{ID: "web", AgentID: "r", Project: "shop", Service: "web", State: web, ObservedAt: now},
				{ID: "worker", AgentID: "r", Project: "shop", Service: "worker", State: worker, ObservedAt: now},
			},
		}
		stopped := make([]models.StoppedService, 0)
		for _, service := range services {
			stopped = append(stopped, models.StoppedService{AgentID: "r", Project: "shop", Service: service})
		}
		s.MarkStopped(stopped)
		return s
	}
	for _, scenario := range []struct {
		name     string
		snapshot Snapshot
		want     string
	}{
		{name: "stopped project", snapshot: observe("exited", "exited", "web", "worker", "db"), want: "stopped"},
		{name: "one service started again", snapshot: observe("running", "exited", "web", "worker", "db"), want: "running"},
		{name: "started service that crashed", snapshot: observe("exited", "exited", "worker", "db"), want: "degraded"},
		{name: "started service that keeps restarting", snapshot: observe("restarting", "exited", "web", "worker", "db"), want: "degraded"},
		{name: "nothing stopped on purpose", snapshot: observe("exited", "exited"), want: "degraded"},
	} {
		if got := scenario.snapshot.ProjectState(p); got != scenario.want {
			t.Fatalf("%s = %s, want %s", scenario.name, got, scenario.want)
		}
	}
	s := observe("exited", "exited", "web", "worker", "db")
	if got := s.ContainerState(s.Containers[0], false); got != "stopped" {
		t.Fatalf("stopped container = %s", got)
	}
	if got := s.ExpectedState(p, p.Services[2], "r"); got != "stopped" {
		t.Fatalf("stopped service without a container = %s", got)
	}
}

func TestFreshnessUsesAgentCadenceAndCollectionAvailability(t *testing.T) {
	now := time.Now()
	p := models.Project{Name: "p", Runners: []string{"r"}, Services: []models.Service{{Name: "web", Image: "image"}}}
	s := Snapshot{At: now, Agents: []models.Agent{{ID: "r", Status: models.AgentOnline, Metrics: &models.Metrics{CollectedAt: now.Add(-time.Minute), MetricsSec: 60, ContainersAvailable: true}}}, Releases: []models.Release{{Project: "p", Status: models.StatusSucceeded, Spec: p}}}
	if !s.Fresh("r", now.Add(-time.Minute)) {
		t.Fatal("valid slow collector marked stale")
	}
	s.Agents[0].Metrics.ContainersAvailable = false
	if got := s.ExpectedState(p, p.Services[0], "r"); got != "unknown" {
		t.Fatalf("failed inventory treated as %s", got)
	}
	if s.Fresh("r", time.Time{}) || s.Fresh("r", now.Add(time.Hour)) {
		t.Fatal("missing or future sample accepted")
	}
	c := models.Container{AgentID: "r", State: "exited", ObservedAt: now, Details: &ufp.ContainerDetails{ExitCode: 0}}
	if got := s.ContainerState(c, true); got != "completed" {
		t.Fatalf("completed job=%s", got)
	}
	if got := s.ContainerState(c, false); got != "exited" {
		t.Fatalf("long-running service=%s", got)
	}
}
func TestSnapshotRedactionDoesNotMutateAuthoritativeConfiguration(t *testing.T) {
	p := models.Project{GitURL: "https://user:token@example.test/repo?access_token=hidden", BuildArgs: map[string]string{"TOKEN": "build-secret"}, Runtime: models.Runtime{Env: map[string]string{"PASSWORD": "plain-secret", "DB": "${secret:prod/db}"}}, Services: []models.Service{{Env: map[string]string{"KEY": "service-secret"}}}}
	safe := RedactProject(p)
	data, err := json.Marshal(safe)
	if err != nil {
		t.Fatal(err)
	}
	for _, secret := range []string{"token@", "access_token", "build-secret", "plain-secret", "service-secret"} {
		if strings.Contains(string(data), secret) {
			t.Fatalf("snapshot exposed %q", secret)
		}
	}
	if p.Runtime.Env["PASSWORD"] != "plain-secret" || p.BuildArgs["TOKEN"] != "build-secret" || p.Services[0].Env["KEY"] != "service-secret" {
		t.Fatal("redaction mutated original maps")
	}
	if safe.Runtime.Env["DB"] != "${secret:prod/db}" {
		t.Fatal("secret reference lost")
	}
}

func TestRepositoryAddressesAreShownWithoutCredentials(t *testing.T) {
	const private = "private-value"
	addresses := map[string]string{
		"git@github.com:acme/shop.git":                              "github.com:acme/shop.git",
		private + "@github.com:acme/shop.git":                       "github.com:acme/shop.git",
		"git@git.example:shop.git":                                  "git.example:shop.git",
		"git@git.example:~lab/team/shop.git":                        "git.example:~lab/team/shop.git",
		"work_host:acme/shop.git":                                   "work_host:acme/shop.git",
		"ssh://git@github.com:22/acme/shop.git":                     "ssh://github.com:22/acme/shop.git",
		"https://user:" + private + "@git.example/acme/shop.git":    "https://git.example/acme/shop.git",
		"https://git.example/acme/shop.git?token=" + private:        "https://git.example/acme/shop.git",
		"file:///srv/git/shop.git":                                  "file:///srv/git/shop.git",
		"/srv/git/shop.git":                                         "/srv/git/shop.git",
		"":                                                          "",
		"git@git.example:acme/shop.git?token=" + private:            hiddenSource,
		"git@git.example:acme/shop.git#" + private:                  hiddenSource,
		"my_user:" + private + "@git.example/acme/shop.git":         hiddenSource,
		"https://user:" + private + "%zz@git.example/acme/shop.git": hiddenSource,
	}
	for address, want := range addresses {
		shown := SafeURL(address)
		if shown != want {
			t.Errorf("SafeURL(%q) = %q, want %q", address, shown, want)
		}
		if strings.Contains(shown, private) {
			t.Errorf("SafeURL(%q) disclosed a protected value", address)
		}
	}
}

func TestRedactionRetainsSharedReferenceMetadataWithoutItsSurroundingValue(t *testing.T) {
	p := models.Project{Runtime: models.Runtime{Env: map[string]string{"CONNECTION": "private-prefix-${secret:shared.TOKEN}-private-suffix"}}}
	redacted := RedactProject(p).Runtime.Env["CONNECTION"]
	if !strings.Contains(redacted, "${secret:shared.TOKEN}") || strings.Contains(redacted, "private-prefix") || strings.Contains(redacted, "private-suffix") {
		t.Fatalf("unsafe or missing reference metadata: %s", redacted)
	}
}

func TestFailedChecksChangeWhatAServiceShows(t *testing.T) {
	now := time.Now()
	project := models.Project{Name: "shop", Runners: []string{"r"}, Services: []models.Service{{Name: "web", Image: "nginx"}}}
	service := models.ServiceRef{AgentID: "r", Project: "shop", Service: "web"}
	cases := []struct {
		name      string
		state     models.CheckState
		container string
		want      string
	}{
		{"answers", models.CheckState{Status: models.CheckUp, Outcome: ufp.CheckPassed, CheckedAt: now}, "running", "healthy"},
		{"one failure", models.CheckState{Status: models.CheckUp, Outcome: ufp.CheckFailed, CheckedAt: now}, "running", "healthy"},
		{"down", models.CheckState{Status: models.CheckDown, Outcome: ufp.CheckFailed, CheckedAt: now}, "running", "unhealthy"},
		{"answers again", models.CheckState{Status: models.CheckDown, Outcome: ufp.CheckPassed, CheckedAt: now}, "running", "running"},
		{"never answered yet", models.CheckState{Status: models.CheckPending, Outcome: ufp.CheckFailed, CheckedAt: now}, "running", "running"},
		{"old result", models.CheckState{Status: models.CheckDown, Outcome: ufp.CheckFailed, CheckedAt: now.Add(-time.Hour)}, "running", "running"},
		{"stopped container", models.CheckState{Status: models.CheckDown, Outcome: ufp.CheckNotRunning, CheckedAt: now}, "exited", "exited"},
	}
	for _, test := range cases {
		snapshot := Snapshot{At: now,
			Agents:     []models.Agent{{ID: "r", Status: models.AgentOnline}},
			Containers: []models.Container{{AgentID: "r", Project: "shop", Service: "web", State: test.container, Health: "none", ObservedAt: now}},
			Releases:   []models.Release{{Project: "shop", Status: models.StatusSucceeded}},
		}
		test.state.ServiceRef = service
		snapshot.MarkChecks([]models.CheckState{test.state})
		if got := snapshot.ContainerState(snapshot.Containers[0], false); got != test.want {
			t.Fatalf("%s: container is %s, want %s", test.name, got, test.want)
		}
		degraded := test.want == "unhealthy" || test.want == "exited"
		if got := snapshot.ProjectState(project); (got == "degraded") != degraded {
			t.Fatalf("%s: project is %s", test.name, got)
		}
	}
}
