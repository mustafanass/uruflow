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

package logic

import (
	"testing"
	"time"

	"github.com/mustafanass/uruflow/internal/models"
	"github.com/mustafanass/uruflow/internal/ufp"
)

var checkStart = time.Unix(1_800_000_000, 0)

func resultAt(minute int, outcome ufp.CheckOutcome) ufp.CheckResult {
	return ufp.CheckResult{Outcome: outcome, CheckedAt: checkStart.Add(time.Duration(minute) * time.Minute).Unix()}
}

func applyChecks(state models.CheckState, first int, outcomes ...ufp.CheckOutcome) models.CheckState {
	for index, outcome := range outcomes {
		state = ApplyCheck(state, resultAt(first+index, outcome))
	}
	return state
}

func TestServiceIsDownAfterThreeFailuresAndUpAfterTwoAnswers(t *testing.T) {
	pending := models.CheckState{Status: models.CheckPending}
	up := applyChecks(pending, 0, ufp.CheckPassed)
	if up.Status != models.CheckUp || !up.Since.Equal(checkStart) {
		t.Fatalf("first answer = %+v", up)
	}

	short := applyChecks(up, 1, ufp.CheckFailed, ufp.CheckFailed, ufp.CheckPassed, ufp.CheckFailed, ufp.CheckFailed)
	if short.Status != models.CheckUp {
		t.Fatalf("two failures in a row made the service %s", short.Status)
	}

	down := applyChecks(up, 1, ufp.CheckFailed, ufp.CheckNotRunning, ufp.CheckFailed)
	if down.Status != models.CheckDown || !down.Since.Equal(checkStart.Add(time.Minute)) || !down.Failing() {
		t.Fatalf("three failures = %+v", down)
	}

	answered := applyChecks(down, 4, ufp.CheckPassed)
	if answered.Status != models.CheckDown || answered.Failing() {
		t.Fatalf("one answer after a problem = %+v", answered)
	}
	recovered := applyChecks(answered, 5, ufp.CheckPassed)
	if recovered.Status != models.CheckUp || !recovered.Since.Equal(checkStart.Add(4*time.Minute)) {
		t.Fatalf("two answers = %+v", recovered)
	}
}

func TestPendingServiceStartsFromItsFirstAnswer(t *testing.T) {
	state := applyChecks(models.CheckState{Status: models.CheckPending}, 0, ufp.CheckFailed, ufp.CheckFailed, ufp.CheckPassed)
	if state.Status != models.CheckUp || !state.Since.Equal(checkStart.Add(2*time.Minute)) {
		t.Fatalf("slow start = %+v", state)
	}
	failed := applyChecks(models.CheckState{Status: models.CheckPending}, 0, ufp.CheckFailed, ufp.CheckFailed, ufp.CheckFailed)
	if failed.Status != models.CheckDown || !failed.Since.Equal(checkStart) {
		t.Fatalf("service that never answered = %+v", failed)
	}
}

func TestFailuresBeforeAGapDoNotCount(t *testing.T) {
	state := applyChecks(models.CheckState{Status: models.CheckPending}, 0, ufp.CheckPassed, ufp.CheckFailed, ufp.CheckFailed)
	state = applyChecks(state, 90, ufp.CheckFailed)
	if state.Status != models.CheckUp {
		t.Fatalf("failures an hour apart made the service %s", state.Status)
	}
	state = applyChecks(state, 91, ufp.CheckFailed, ufp.CheckFailed)
	if state.Status != models.CheckDown || !state.Since.Equal(checkStart.Add(90*time.Minute)) {
		t.Fatalf("failures after the gap = %+v", state)
	}
}

func TestCheckSlotsKeepEmptyTimeEmpty(t *testing.T) {
	totals := []models.CheckTotals{
		{Start: checkStart.Add(-time.Minute), Failed: 9},
		{Start: checkStart, Passed: 2, Timed: 2, LatencyMS: 30, SlowestMS: 20},
		{Start: checkStart.Add(59 * time.Minute), Passed: 1, Failed: 1, Timed: 1, LatencyMS: 60, SlowestMS: 60},
		{Start: checkStart.Add(2 * time.Hour), Failed: 3},
		{Start: checkStart.Add(3 * time.Hour), Passed: 9},
	}
	slots := CheckSlots(totals, checkStart, time.Hour, 3)
	want := []models.CheckSlot{
		{Start: checkStart, Passed: 3, Failed: 1, AverageMS: 30, SlowestMS: 60},
		{Start: checkStart.Add(time.Hour)},
		{Start: checkStart.Add(2 * time.Hour), Failed: 3},
	}
	if len(slots) != len(want) {
		t.Fatalf("slots = %+v", slots)
	}
	for index := range want {
		if slots[index] != want[index] {
			t.Fatalf("slot %d = %+v, want %+v", index, slots[index], want[index])
		}
	}
}

func TestCheckFailuresGroupOneProblem(t *testing.T) {
	refused := resultAt(1, ufp.CheckFailed)
	refused.Error = "Connection refused"
	results := []ufp.CheckResult{
		resultAt(0, ufp.CheckPassed), refused, resultAt(2, ufp.CheckNotRunning), resultAt(3, ufp.CheckPassed),
		resultAt(4, ufp.CheckNotRunning), resultAt(60, ufp.CheckNotRunning),
	}
	failures := CheckFailures(results, 2)
	if len(failures) != 2 || !failures[0].From.Equal(checkStart.Add(time.Hour)) || !failures[1].From.Equal(checkStart.Add(4*time.Minute)) {
		t.Fatalf("latest failures = %+v", failures)
	}
	first := CheckFailures(results, 5)[2]
	if first.Checks != 2 || !first.Until.Equal(checkStart.Add(2*time.Minute)) || first.Error != "Its container was not running" {
		t.Fatalf("grouped failure = %+v", first)
	}
}
