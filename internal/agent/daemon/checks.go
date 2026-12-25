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

package daemon

import (
	"context"
	"slices"
	"sync"
	"time"

	"github.com/mustafanass/uruflow/internal/ufp"
	"github.com/mustafanass/uruflow/pkg/logger"
)

const (
	checkSlots        = 4
	maxPendingResults = 10000
)

type checkQueue struct {
	mu        sync.Mutex
	checks    []ufp.ServiceCheck
	pending   []ufp.CheckResult
	sequence  uint64
	connected bool
}

func (q *checkQueue) configure(checks []ufp.ServiceCheck) bool {
	q.mu.Lock()
	defer q.mu.Unlock()
	first := len(q.checks) == 0 && len(checks) > 0
	q.checks = checks
	q.connected = true
	return first
}

func (q *checkQueue) disconnect() {
	q.mu.Lock()
	q.connected = false
	q.mu.Unlock()
}

func (q *checkQueue) list() []ufp.ServiceCheck {
	q.mu.Lock()
	defer q.mu.Unlock()
	return q.checks
}

func (q *checkQueue) record(result ufp.CheckResult) {
	q.mu.Lock()
	defer q.mu.Unlock()
	q.sequence++
	result.Sequence = q.sequence
	q.pending = append(q.pending, result)
	if excess := len(q.pending) - maxPendingResults; excess > 0 {
		q.pending = slices.Delete(q.pending, 0, excess)
	}
}

func (q *checkQueue) next() []ufp.CheckResult {
	q.mu.Lock()
	defer q.mu.Unlock()
	if !q.connected {
		return nil
	}
	return slices.Clone(q.pending[:min(len(q.pending), ufp.MaxCheckResults)])
}

func (q *checkQueue) confirm(sequence uint64) {
	q.mu.Lock()
	defer q.mu.Unlock()
	stored := 0
	for stored < len(q.pending) && q.pending[stored].Sequence <= sequence {
		stored++
	}
	q.pending = slices.Delete(q.pending, 0, stored)
}

func (d *Daemon) runChecks() {
	timer := time.NewTimer(ufp.CheckInterval)
	defer timer.Stop()
	for {
		select {
		case <-d.stop:
			return
		case <-d.checkNow:
		case <-timer.C:
		}
		d.checkServices(context.Background())
		timer.Reset(ufp.CheckInterval)
	}
}

func (d *Daemon) checkServices(ctx context.Context) {
	var group sync.WaitGroup
	slots := make(chan struct{}, checkSlots)
	for _, check := range d.checks.list() {
		slots <- struct{}{}
		group.Add(1)
		go func() {
			defer group.Done()
			d.checkService(ctx, check)
			<-slots
		}()
	}
	group.Wait()
	d.sendCheckReport()
}

func (d *Daemon) checkService(ctx context.Context, check ufp.ServiceCheck) {
	if d.projectBusy(check.Project) {
		return
	}
	result, reported, err := d.runner.Check(ctx, check)
	if err != nil {
		logger.Debug("[AGENT] check of %s/%s was not possible: %v", check.Project, check.Service, err)
		return
	}
	if !reported || d.projectBusy(check.Project) {
		return
	}
	d.checks.record(result)
}

func (d *Daemon) sendCheckReport() {
	results := d.checks.next()
	if len(results) > 0 {
		d.send(ufp.TopicCheckReport, ufp.CheckReport{Results: results})
	}
}

func (d *Daemon) handleServiceChecks(event *ufp.Event) error {
	var payload ufp.ServiceChecks
	if err := event.Decode(&payload); err != nil {
		return err
	}
	checks := make([]ufp.ServiceCheck, 0, len(payload.Checks))
	for _, check := range payload.Checks {
		if check.Project == "" || !check.Type.Valid() {
			logger.Warn("[AGENT] ignored an unsupported check of %s/%s", check.Project, check.Service)
			continue
		}
		checks = append(checks, check)
	}
	if d.checks.configure(checks) {
		select {
		case d.checkNow <- struct{}{}:
		default:
		}
	}
	d.sendCheckReport()
	logger.Info("[AGENT] checking %d service(s)", len(checks))
	return nil
}

func (d *Daemon) handleCheckReceipt(event *ufp.Event) error {
	var payload ufp.CheckReceipt
	if err := event.Decode(&payload); err != nil {
		return err
	}
	d.checks.confirm(payload.Sequence)
	d.sendCheckReport()
	return nil
}
