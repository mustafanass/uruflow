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
	"slices"
	"time"

	"github.com/mustafanass/uruflow/internal/models"
	"github.com/mustafanass/uruflow/internal/ufp"
)

const (
	checkFailuresToDown = 3
	checkPassesToUp     = 2
	checkGap            = 5 * ufp.CheckInterval
	CheckFreshness      = 3 * ufp.CheckInterval
)

func ApplyCheck(state models.CheckState, result ufp.CheckResult) models.CheckState {
	checkedAt := time.Unix(result.CheckedAt, 0)
	if checkedAt.Sub(state.CheckedAt) > checkGap {
		state.OppositeRun = 0
	}
	state.CheckedAt = checkedAt
	state.Outcome = result.Outcome
	state.LatencyMS = result.LatencyMS
	state.Error = result.Error

	observed, needed := models.CheckDown, checkFailuresToDown
	if result.Outcome == ufp.CheckPassed {
		observed, needed = models.CheckUp, checkPassesToUp
	}
	if state.Status == models.CheckPending && observed == models.CheckUp {
		state.Status = models.CheckUp
		state.Since = checkedAt
		state.OppositeRun = 0
		return state
	}
	if observed == state.Status {
		state.OppositeRun = 0
		return state
	}
	if state.OppositeRun == 0 {
		state.OppositeFrom = checkedAt
	}
	state.OppositeRun++
	if state.OppositeRun >= needed {
		state.Status = observed
		state.Since = state.OppositeFrom
		state.OppositeRun = 0
	}
	return state
}

func CheckSlots(totals []models.CheckTotals, from time.Time, length time.Duration, count int) []models.CheckSlot {
	merged := make([]models.CheckTotals, count)
	for _, part := range totals {
		index := int(part.Start.Sub(from) / length)
		if part.Start.Before(from) || index >= count {
			continue
		}
		slot := &merged[index]
		slot.Passed += part.Passed
		slot.Failed += part.Failed
		slot.Timed += part.Timed
		slot.LatencyMS += part.LatencyMS
		slot.SlowestMS = max(slot.SlowestMS, part.SlowestMS)
	}

	slots := make([]models.CheckSlot, 0, count)
	for index, total := range merged {
		slot := models.CheckSlot{
			Start:     from.Add(time.Duration(index) * length),
			Passed:    total.Passed,
			Failed:    total.Failed,
			SlowestMS: total.SlowestMS,
		}
		if total.Timed > 0 {
			slot.AverageMS = total.LatencyMS / int64(total.Timed)
		}
		slots = append(slots, slot)
	}
	return slots
}

func CheckFailures(results []ufp.CheckResult, limit int) []models.CheckFailure {
	failures := make([]models.CheckFailure, 0)
	failing := false
	for _, result := range results {
		if result.Outcome == ufp.CheckPassed {
			failing = false
			continue
		}
		checkedAt := time.Unix(result.CheckedAt, 0)
		if failing && checkedAt.Sub(failures[len(failures)-1].Until) > checkGap {
			failing = false
		}
		if !failing {
			failing = true
			failures = append(failures, models.CheckFailure{From: checkedAt})
		}
		current := &failures[len(failures)-1]
		current.Until = checkedAt
		current.Checks++
		current.Error = failureText(result)
	}
	slices.Reverse(failures)
	return failures[:min(len(failures), limit)]
}

func failureText(result ufp.CheckResult) string {
	if result.Outcome == ufp.CheckNotRunning {
		return "Its container was not running"
	}
	return result.Error
}
