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
	"path/filepath"
	"testing"
	"time"

	"github.com/mustafanass/uruflow/internal/models"
	"github.com/mustafanass/uruflow/internal/ufp"
)

func newCheckStore(t *testing.T) *CheckStore {
	t.Helper()
	store, err := NewCheckStore(filepath.Join(t.TempDir(), "observe.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { store.Close() })
	return store
}

func TestCheckHistoryKeepsRecentResultsAndHourlyTotals(t *testing.T) {
	store := newCheckStore(t)
	service := models.ServiceRef{AgentID: "a1", Project: "shop", Service: "api"}
	hour := time.Now().Truncate(time.Hour).Add(-2 * time.Hour)
	old := time.Now().Add(-checkResultRetention - time.Hour)
	results := []ufp.CheckResult{
		{Project: "shop", Service: "api", Outcome: ufp.CheckPassed, CheckedAt: old.Unix(), LatencyMS: 5},
		{Project: "shop", Service: "api", Outcome: ufp.CheckPassed, CheckedAt: hour.Unix(), LatencyMS: 10},
		{Project: "shop", Service: "api", Outcome: ufp.CheckPassed, CheckedAt: hour.Add(time.Minute).Unix(), LatencyMS: 30},
		{Project: "shop", Service: "api", Outcome: ufp.CheckFailed, CheckedAt: hour.Add(2 * time.Minute).Unix(), Error: "Connection refused"},
	}
	state := models.CheckState{ServiceRef: service, Status: models.CheckUp, Outcome: ufp.CheckFailed, Error: "Connection refused",
		Since: hour, CheckedAt: hour.Add(2 * time.Minute), OppositeRun: 1, OppositeFrom: hour.Add(2 * time.Minute)}
	if err := store.SaveChecks("a1", results, []models.CheckState{state}); err != nil {
		t.Fatal(err)
	}

	states, err := store.ListCheckStates()
	if err != nil || len(states) != 1 || states[0] != state {
		t.Fatalf("states = %+v, %v; want %+v", states, err, state)
	}
	recent, err := store.ListCheckResults(service, time.Time{})
	if err != nil || len(recent) != 3 || recent[2].Error != "Connection refused" {
		t.Fatalf("results = %+v, %v", recent, err)
	}
	hours, err := store.ListCheckHours(service, time.Time{})
	if err != nil || len(hours) != 2 {
		t.Fatalf("hours = %+v, %v", hours, err)
	}
	want := models.CheckTotals{Start: hour, Passed: 2, Failed: 1, Timed: 2, LatencyMS: 40, SlowestMS: 30}
	if hours[1] != want {
		t.Fatalf("hour = %+v, want %+v", hours[1], want)
	}
}

func TestRepeatedCheckResultsCountOnce(t *testing.T) {
	store := newCheckStore(t)
	service := models.ServiceRef{AgentID: "a1", Project: "shop", Service: "api"}
	first := time.Now().Add(-time.Minute)
	result := ufp.CheckResult{Project: "shop", Service: "api", Outcome: ufp.CheckFailed, CheckedAt: first.Unix(), LatencyMS: 10}
	repeated := result
	repeated.Outcome = ufp.CheckPassed
	next := result
	next.CheckedAt = time.Now().Unix()

	if err := store.SaveChecks("a1", []ufp.CheckResult{result}, nil); err != nil {
		t.Fatal(err)
	}
	if err := store.SaveChecks("a1", []ufp.CheckResult{repeated, next}, nil); err != nil {
		t.Fatal(err)
	}
	results, err := store.ListCheckResults(service, time.Time{})
	if err != nil || len(results) != 2 || results[0].Outcome != ufp.CheckFailed {
		t.Fatalf("results = %+v, %v", results, err)
	}
	hours, err := store.ListCheckHours(service, time.Time{})
	if err != nil {
		t.Fatal(err)
	}
	failed := 0
	for _, hour := range hours {
		failed += hour.Failed
		if hour.Passed != 0 {
			t.Fatalf("a repeated result was counted: %+v", hour)
		}
	}
	if failed != 2 {
		t.Fatalf("failed = %d, want 2", failed)
	}
}

func TestDeletedProjectsAndAgentsLeaveNoCheckHistory(t *testing.T) {
	store := newCheckStore(t)
	now := time.Now().Truncate(time.Second)
	services := []models.ServiceRef{{AgentID: "a1", Project: "shop"}, {AgentID: "a2", Project: "shop"}, {AgentID: "a2", Project: "blog"}}
	for _, service := range services {
		result := ufp.CheckResult{Project: service.Project, Outcome: ufp.CheckPassed, CheckedAt: now.Unix()}
		state := models.CheckState{ServiceRef: service, Status: models.CheckUp, Outcome: ufp.CheckPassed, Since: now, CheckedAt: now}
		if err := store.SaveChecks(service.AgentID, []ufp.CheckResult{result}, []models.CheckState{state}); err != nil {
			t.Fatal(err)
		}
	}
	count := func(service models.ServiceRef) int {
		results, err := store.ListCheckResults(service, time.Time{})
		if err != nil {
			t.Fatal(err)
		}
		hours, err := store.ListCheckHours(service, time.Time{})
		if err != nil {
			t.Fatal(err)
		}
		return len(results) + len(hours)
	}

	if err := store.DeleteAgentChecks("a1"); err != nil {
		t.Fatal(err)
	}
	if count(services[0]) != 0 || count(services[1]) != 2 {
		t.Fatalf("after removing an agent: %d and %d rows", count(services[0]), count(services[1]))
	}
	if err := store.DeleteProjectChecks("shop"); err != nil {
		t.Fatal(err)
	}
	if count(services[1]) != 0 || count(services[2]) != 2 {
		t.Fatalf("after removing a project: %d and %d rows", count(services[1]), count(services[2]))
	}
	if err := store.DeleteCheckStates([]models.ServiceRef{services[2]}); err != nil {
		t.Fatal(err)
	}
	states, err := store.ListCheckStates()
	if err != nil || len(states) != 0 || count(services[2]) != 2 {
		t.Fatalf("forgotten state left %+v with %d rows of history, %v", states, count(services[2]), err)
	}
}
