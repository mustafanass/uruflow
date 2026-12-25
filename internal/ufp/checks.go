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

package ufp

import "time"

type CheckType string

const (
	CheckHTTP    CheckType = "http"
	CheckTCP     CheckType = "tcp"
	CheckCommand CheckType = "command"
)

type CheckOutcome string

const (
	CheckPassed     CheckOutcome = "passed"
	CheckFailed     CheckOutcome = "failed"
	CheckNotRunning CheckOutcome = "not_running"
)

const (
	CheckInterval   = time.Minute
	MaxCheckTimeout = 30 * time.Second
	MaxCheckResults = 500
	MaxCheckError   = 200
)

type ServiceCheck struct {
	Project     string        `json:"project"`
	Service     string        `json:"service"`
	Type        CheckType     `json:"type"`
	Scheme      string        `json:"scheme,omitempty"`
	Path        string        `json:"path,omitempty"`
	Port        int           `json:"port,omitempty"`
	Timeout     time.Duration `json:"timeout,omitempty"`
	StartPeriod time.Duration `json:"start_period,omitempty"`
}

type ServiceChecks struct {
	Checks []ServiceCheck `json:"checks"`
}

type CheckResult struct {
	Sequence  uint64       `json:"sequence"`
	Project   string       `json:"project"`
	Service   string       `json:"service"`
	Outcome   CheckOutcome `json:"outcome"`
	CheckedAt int64        `json:"checked_at"`
	LatencyMS int64        `json:"latency_ms,omitempty"`
	Error     string       `json:"error,omitempty"`
}

type CheckReport struct {
	Results []CheckResult `json:"results"`
}

type CheckReceipt struct {
	Sequence uint64 `json:"sequence"`
}

func (c CheckType) Valid() bool {
	return c == CheckHTTP || c == CheckTCP || c == CheckCommand
}

func (c CheckOutcome) Valid() bool {
	return c == CheckPassed || c == CheckFailed || c == CheckNotRunning
}
