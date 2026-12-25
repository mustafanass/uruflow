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

package sqlite

import (
	"encoding/json"
	"fmt"
	"path/filepath"
	"testing"
	"time"

	"github.com/mustafanass/uruflow/internal/models"
	"github.com/mustafanass/uruflow/internal/observe"
)

func TestSnapshotReleaseProjectionAndRevision(t *testing.T) {
	store, err := New(filepath.Join(t.TempDir(), "test.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
	before, _ := store.ReleaseRevision()
	r := models.Release{ID: "r1", Project: "p1", Status: models.StatusSucceeded, StartedAt: time.Now(), Spec: models.Project{Runners: []string{"runner1"}, Services: []models.Service{{Name: "job", Mode: models.ServiceModeJob, Env: map[string]string{"SECRET": "never-on-the-wire"}}}}}
	if err = store.CreateRelease(&r); err != nil {
		t.Fatal(err)
	}
	if err = store.SaveReleaseTarget(&models.ReleaseTarget{ReleaseID: r.ID, AgentID: "runner1", AgentName: "Runner 1", Status: models.StatusSucceeded, Containers: map[string]string{"web": "container-01"}}); err != nil {
		t.Fatal(err)
	}
	after, _ := store.ReleaseRevision()
	if after <= before {
		t.Fatal("release revision did not change")
	}
	rows, err := store.SnapshotReleases()
	if err != nil || len(rows) != 1 {
		t.Fatal(rows, err)
	}
	if len(rows[0].Targets) != 1 || rows[0].RunnerCount != 1 || rows[0].Spec.Services[0].Env != nil {
		t.Fatal("projection lost outcomes or included configuration")
	}
	if rows[0].Targets[0].Containers["web"] != "container-01" {
		t.Fatal("snapshot lost applied container identities")
	}
	rows[0].Spec = models.Project{}
	wire, err := json.Marshal(rows[0])
	if err != nil {
		t.Fatal(err)
	}
	var fields map[string]any
	_ = json.Unmarshal(wire, &fields)
	if _, ok := fields["spec"]; ok {
		t.Fatal("snapshot included a release specification")
	}
}

func TestReleasedSpecsDetectEditsMadeAfterTheLastSuccess(t *testing.T) {
	store, err := New(filepath.Join(t.TempDir(), "released.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()

	saveAndLoad := func(project models.Project) models.Project {
		t.Helper()
		if err := store.SaveProject(&project); err != nil {
			t.Fatal(err)
		}
		loaded, err := store.GetProject(project.Name)
		if err != nil {
			t.Fatal(err)
		}
		return *loaded
	}
	release := func(id string, status models.Status, age time.Duration, spec models.Project) {
		t.Helper()
		record := models.Release{ID: id, Project: spec.Name, Status: status, StartedAt: time.Now().Add(-age), Spec: spec}
		if err := store.CreateRelease(&record); err != nil {
			t.Fatal(err)
		}
	}
	state := func(saved models.Project) observe.ConfigState {
		t.Helper()
		specs, err := store.ReleasedSpecs()
		if err != nil {
			t.Fatal(err)
		}
		var released *models.Project
		if spec, found := specs[saved.Name]; found {
			released = &spec
		}
		result, err := observe.CompareConfig(saved, released)
		if err != nil {
			t.Fatal(err)
		}
		return result
	}

	project := models.Project{Name: "api", Branch: "main", Runners: []string{"runner"}, BuildArgs: map[string]string{},
		Services: []models.Service{{Name: "web", Image: "nginx:1", Env: map[string]string{"TOKEN": "${secret:token}"},
			Networks: []models.NetworkAttachment{{Name: "public"}}, Healthcheck: &models.Healthcheck{Type: "http", Port: 80, Interval: 10 * time.Second}}},
		Networks: map[string]models.NetworkResource{"public": {}}}
	first := saveAndLoad(project)
	if got := state(first); got != observe.ConfigUndeployed {
		t.Fatalf("before any release: %s", got)
	}
	release("first", models.StatusSucceeded, 3*time.Hour, first)
	if got := state(saveAndLoad(project)); got != observe.ConfigDeployed {
		t.Fatalf("after deploying the saved configuration: %s", got)
	}
	project.Services[0].Image = "nginx:2"
	second := saveAndLoad(project)
	release("failed", models.StatusFailed, 2*time.Hour, second)
	if got := state(second); got != observe.ConfigChanged {
		t.Fatalf("a failed release counted as deployed: %s", got)
	}
	release("second", models.StatusSucceeded, time.Hour, second)
	if got := state(second); got != observe.ConfigDeployed {
		t.Fatalf("after the edit succeeded: %s", got)
	}
	release("rollback", models.StatusSucceeded, time.Minute, first)
	if got := state(second); got != observe.ConfigChanged {
		t.Fatalf("a rollback left the saved configuration marked as deployed: %s", got)
	}
}

func TestProjectHistoryKeepsRollbackCandidatesBeyondRecentFailures(t *testing.T) {
	store, err := New(filepath.Join(t.TempDir(), "history.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
	now := time.Now()
	for i := 0; i < 105; i++ {
		release := models.Release{ID: fmt.Sprintf("r-%03d", i), Project: "project", Status: models.StatusFailed, StartedAt: now.Add(time.Duration(i) * time.Minute)}
		if i < 2 {
			release.Status = models.StatusSucceeded
			release.Images = map[string]string{"api": "image@sha256:artifact"}
		}
		if err := store.CreateRelease(&release); err != nil {
			t.Fatal(err)
		}
	}
	rows, err := store.ProjectReleaseSummaries("project")
	if err != nil || len(rows) != 102 {
		t.Fatal("rollback candidates fell outside the history window", len(rows), err)
	}
	if rows[len(rows)-1].ID != "r-000" || rows[len(rows)-2].ID != "r-001" {
		t.Fatal("successful artifacts missing from history")
	}
	rows, err = store.ProjectReleaseSummaries("another")
	if err != nil || len(rows) != 0 {
		t.Fatal("project history included another project", rows, err)
	}
}
