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
	"database/sql"
	"fmt"
	"time"

	"github.com/mustafanass/uruflow/internal/models"
	"github.com/mustafanass/uruflow/internal/storage"
	"github.com/mustafanass/uruflow/internal/ufp"
)

const (
	checkResultRetention = 48 * time.Hour
	checkHourRetention   = 365 * 24 * time.Hour
)

const checkSchema = `
PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS check_states (
	agent_id      TEXT NOT NULL,
	project       TEXT NOT NULL,
	service       TEXT NOT NULL,
	status        TEXT NOT NULL,
	since         INTEGER NOT NULL,
	outcome       TEXT NOT NULL,
	checked_at    INTEGER NOT NULL,
	latency_ms    INTEGER NOT NULL,
	error         TEXT NOT NULL,
	opposite_run  INTEGER NOT NULL,
	opposite_from INTEGER NOT NULL,
	PRIMARY KEY (agent_id, project, service)
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS check_results (
	agent_id   TEXT NOT NULL,
	project    TEXT NOT NULL,
	service    TEXT NOT NULL,
	checked_at INTEGER NOT NULL,
	outcome    TEXT NOT NULL,
	latency_ms INTEGER NOT NULL,
	error      TEXT NOT NULL,
	PRIMARY KEY (agent_id, project, service, checked_at)
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS check_hours (
	agent_id   TEXT NOT NULL,
	project    TEXT NOT NULL,
	service    TEXT NOT NULL,
	hour       INTEGER NOT NULL,
	passed     INTEGER NOT NULL,
	failed     INTEGER NOT NULL,
	timed      INTEGER NOT NULL,
	latency_ms INTEGER NOT NULL,
	slowest_ms INTEGER NOT NULL,
	PRIMARY KEY (agent_id, project, service, hour)
) WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS idx_check_results_age ON check_results(checked_at);
CREATE INDEX IF NOT EXISTS idx_check_hours_age ON check_hours(hour);
`

var _ storage.CheckStore = (*CheckStore)(nil)

type CheckStore struct {
	db *sql.DB
}

func NewCheckStore(path string) (*CheckStore, error) {
	db, err := open(path, checkSchema)
	if err != nil {
		return nil, fmt.Errorf("service health history %s: %w", path, err)
	}
	return &CheckStore{db: db}, nil
}

func (s *CheckStore) Close() error {
	return s.db.Close()
}

func (s *CheckStore) ListCheckStates() ([]models.CheckState, error) {
	rows, err := s.db.Query(`
		SELECT agent_id, project, service, status, since, outcome, checked_at, latency_ms, error, opposite_run, opposite_from
		FROM check_states ORDER BY project, service, agent_id`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	states := make([]models.CheckState, 0)
	for rows.Next() {
		var state models.CheckState
		var since, checkedAt, oppositeFrom int64
		if err := rows.Scan(&state.AgentID, &state.Project, &state.Service, &state.Status, &since, &state.Outcome,
			&checkedAt, &state.LatencyMS, &state.Error, &state.OppositeRun, &oppositeFrom); err != nil {
			return nil, err
		}
		state.Since = time.Unix(since, 0)
		state.CheckedAt = time.Unix(checkedAt, 0)
		state.OppositeFrom = time.Unix(oppositeFrom, 0)
		states = append(states, state)
	}
	return states, rows.Err()
}

func (s *CheckStore) SaveChecks(agentID string, results []ufp.CheckResult, states []models.CheckState) error {
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()

	for _, result := range results {
		if err := saveCheckResult(tx, agentID, result); err != nil {
			return err
		}
	}
	for _, state := range states {
		if err := saveCheckState(tx, state); err != nil {
			return err
		}
	}
	now := time.Now()
	if _, err := tx.Exec(`DELETE FROM check_results WHERE checked_at < ?`, now.Add(-checkResultRetention).Unix()); err != nil {
		return err
	}
	if _, err := tx.Exec(`DELETE FROM check_hours WHERE hour < ?`, now.Add(-checkHourRetention).Unix()); err != nil {
		return err
	}
	return tx.Commit()
}

func saveCheckResult(tx *sql.Tx, agentID string, result ufp.CheckResult) error {
	inserted, err := tx.Exec(`
		INSERT OR IGNORE INTO check_results (agent_id, project, service, checked_at, outcome, latency_ms, error)
		VALUES (?, ?, ?, ?, ?, ?, ?)`,
		agentID, result.Project, result.Service, result.CheckedAt, result.Outcome, result.LatencyMS, result.Error)
	if err != nil {
		return err
	}
	added, err := inserted.RowsAffected()
	if err != nil {
		return err
	}
	if added == 0 {
		return nil
	}
	totals := models.TotalsOf(result)
	_, err = tx.Exec(`
		INSERT INTO check_hours (agent_id, project, service, hour, passed, failed, timed, latency_ms, slowest_ms)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
		ON CONFLICT(agent_id, project, service, hour) DO UPDATE SET
			passed = passed + excluded.passed,
			failed = failed + excluded.failed,
			timed = timed + excluded.timed,
			latency_ms = latency_ms + excluded.latency_ms,
			slowest_ms = MAX(slowest_ms, excluded.slowest_ms)`,
		agentID, result.Project, result.Service, totals.Start.Truncate(time.Hour).Unix(),
		totals.Passed, totals.Failed, totals.Timed, totals.LatencyMS, totals.SlowestMS)
	return err
}

func saveCheckState(tx *sql.Tx, state models.CheckState) error {
	_, err := tx.Exec(`
		INSERT OR REPLACE INTO check_states
			(agent_id, project, service, status, since, outcome, checked_at, latency_ms, error, opposite_run, opposite_from)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		state.AgentID, state.Project, state.Service, state.Status, state.Since.Unix(), state.Outcome,
		state.CheckedAt.Unix(), state.LatencyMS, state.Error, state.OppositeRun, state.OppositeFrom.Unix())
	return err
}

func (s *CheckStore) DeleteCheckStates(services []models.ServiceRef) error {
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()

	for _, service := range services {
		if _, err := tx.Exec(`DELETE FROM check_states WHERE agent_id = ? AND project = ? AND service = ?`,
			service.AgentID, service.Project, service.Service); err != nil {
			return err
		}
	}
	return tx.Commit()
}

func (s *CheckStore) ListCheckResults(service models.ServiceRef, since time.Time) ([]ufp.CheckResult, error) {
	rows, err := s.db.Query(`
		SELECT checked_at, outcome, latency_ms, error FROM check_results
		WHERE agent_id = ? AND project = ? AND service = ? AND checked_at >= ? ORDER BY checked_at`,
		service.AgentID, service.Project, service.Service, since.Unix())
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	results := make([]ufp.CheckResult, 0)
	for rows.Next() {
		result := ufp.CheckResult{Project: service.Project, Service: service.Service}
		if err := rows.Scan(&result.CheckedAt, &result.Outcome, &result.LatencyMS, &result.Error); err != nil {
			return nil, err
		}
		results = append(results, result)
	}
	return results, rows.Err()
}

func (s *CheckStore) ListCheckHours(service models.ServiceRef, since time.Time) ([]models.CheckTotals, error) {
	rows, err := s.db.Query(`
		SELECT hour, passed, failed, timed, latency_ms, slowest_ms FROM check_hours
		WHERE agent_id = ? AND project = ? AND service = ? AND hour >= ? ORDER BY hour`,
		service.AgentID, service.Project, service.Service, since.Unix())
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	hours := make([]models.CheckTotals, 0)
	for rows.Next() {
		var totals models.CheckTotals
		var hour int64
		if err := rows.Scan(&hour, &totals.Passed, &totals.Failed, &totals.Timed, &totals.LatencyMS, &totals.SlowestMS); err != nil {
			return nil, err
		}
		totals.Start = time.Unix(hour, 0)
		hours = append(hours, totals)
	}
	return hours, rows.Err()
}

func (s *CheckStore) DeleteProjectChecks(project string) error {
	return s.deleteChecks("project", project)
}

func (s *CheckStore) DeleteAgentChecks(agentID string) error {
	return s.deleteChecks("agent_id", agentID)
}

func (s *CheckStore) deleteChecks(column, value string) error {
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()

	for _, table := range []string{"check_states", "check_results", "check_hours"} {
		if _, err := tx.Exec(fmt.Sprintf(`DELETE FROM %s WHERE %s = ?`, table, column), value); err != nil {
			return err
		}
	}
	return tx.Commit()
}
