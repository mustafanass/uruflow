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

package runner

import (
	"context"
	"errors"
	"fmt"
	"net"
	"net/url"
	"syscall"
	"time"

	"github.com/mustafanass/uruflow/internal/docker"
	"github.com/mustafanass/uruflow/internal/ufp"
)

func (r *Runner) Check(ctx context.Context, check ufp.ServiceCheck) (ufp.CheckResult, bool, error) {
	result := ufp.CheckResult{Project: check.Project, Service: check.Service, CheckedAt: time.Now().Unix()}
	name := ContainerName(check.Project, check.Service)

	inspectCtx, cancelInspect := context.WithTimeout(ctx, inspectTimeout)
	defer cancelInspect()
	state, err := r.docker.State(inspectCtx, name)
	if err != nil && !errors.Is(err, docker.ErrNotFound) {
		return result, false, err
	}
	if err != nil || state.Status != docker.StateRunning {
		result.Outcome = ufp.CheckNotRunning
		return result, true, nil
	}
	if check.Type == ufp.CheckCommand {
		outcome, known := commandOutcome(state.Health)
		result.Outcome = outcome
		return result, known, nil
	}

	endpoint, err := r.docker.Endpoint(inspectCtx, name, check.Port)
	if err == nil {
		result.LatencyMS, err = timedProbe(ctx, check, endpoint)
	}
	if ctx.Err() != nil {
		return result, false, ctx.Err()
	}
	if err == nil {
		result.Outcome = ufp.CheckPassed
		return result, true, nil
	}
	if time.Since(state.StartedAt) < check.StartPeriod {
		return result, false, nil
	}
	result.Outcome = ufp.CheckFailed
	result.Error = checkFailure(err, checkTimeout(check))
	return result, true, nil
}

func commandOutcome(health string) (ufp.CheckOutcome, bool) {
	switch health {
	case docker.HealthHealthy:
		return ufp.CheckPassed, true
	case docker.HealthUnhealthy:
		return ufp.CheckFailed, true
	default:
		return "", false
	}
}

func timedProbe(ctx context.Context, check ufp.ServiceCheck, endpoint string) (int64, error) {
	probeCtx, cancel := context.WithTimeout(ctx, checkTimeout(check))
	defer cancel()
	started := time.Now()
	if err := probe(probeCtx, check.Type, check.Scheme, endpoint, check.Path); err != nil {
		return 0, err
	}
	return max(1, time.Since(started).Milliseconds()), nil
}

func checkTimeout(check ufp.ServiceCheck) time.Duration {
	return min(check.Timeout, ufp.MaxCheckTimeout)
}

func checkFailure(err error, timeout time.Duration) string {
	var request *url.Error
	if errors.As(err, &request) {
		err = request.Err
	}
	var status statusError
	if errors.As(err, &status) {
		return fmt.Sprintf("Answered with HTTP status %d", int(status))
	}
	var network net.Error
	if errors.Is(err, context.DeadlineExceeded) || errors.As(err, &network) && network.Timeout() {
		return fmt.Sprintf("No answer within %s", timeout)
	}
	if errors.Is(err, syscall.ECONNREFUSED) {
		return "Connection refused"
	}
	message := err.Error()
	if len(message) > ufp.MaxCheckError {
		message = message[:ufp.MaxCheckError]
	}
	return message
}
