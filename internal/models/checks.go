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

package models

import (
	"time"

	"github.com/mustafanass/uruflow/internal/ufp"
)

type CheckStatus string

const (
	CheckPending CheckStatus = "pending"
	CheckUp      CheckStatus = "up"
	CheckDown    CheckStatus = "down"
)

type CheckRange string

const (
	CheckRangeDay   CheckRange = "day"
	CheckRangeMonth CheckRange = "month"
)

type ServiceRef struct {
	AgentID string `json:"agent_id"`
	Project string `json:"project"`
	Service string `json:"service"`
}

type CheckState struct {
	ServiceRef
	Status       CheckStatus      `json:"status"`
	Since        time.Time        `json:"since"`
	Outcome      ufp.CheckOutcome `json:"outcome"`
	CheckedAt    time.Time        `json:"checked_at"`
	LatencyMS    int64            `json:"latency_ms"`
	Error        string           `json:"error,omitempty"`
	OppositeRun  int              `json:"-"`
	OppositeFrom time.Time        `json:"-"`
}

type CheckTotals struct {
	Start     time.Time
	Passed    int
	Failed    int
	Timed     int
	LatencyMS int64
	SlowestMS int64
}

type CheckSlot struct {
	Start     time.Time `json:"start"`
	Passed    int       `json:"passed"`
	Failed    int       `json:"failed"`
	AverageMS int64     `json:"average_ms"`
	SlowestMS int64     `json:"slowest_ms"`
}

type CheckFailure struct {
	From   time.Time `json:"from"`
	Until  time.Time `json:"until"`
	Checks int       `json:"checks"`
	Error  string    `json:"error"`
}

type CheckHistory struct {
	SlotSeconds int64          `json:"slot_seconds"`
	Slots       []CheckSlot    `json:"slots"`
	Failures    []CheckFailure `json:"failures"`
}

func (r CheckRange) Valid() bool {
	return r == CheckRangeDay || r == CheckRangeMonth
}

func (s CheckState) Failing() bool {
	return s.Status == CheckDown && s.Outcome != ufp.CheckPassed
}

func TotalsOf(result ufp.CheckResult) CheckTotals {
	totals := CheckTotals{Start: time.Unix(result.CheckedAt, 0), LatencyMS: result.LatencyMS, SlowestMS: result.LatencyMS}
	if result.LatencyMS > 0 {
		totals.Timed = 1
	}
	if result.Outcome == ufp.CheckPassed {
		totals.Passed = 1
	} else {
		totals.Failed = 1
	}
	return totals
}
