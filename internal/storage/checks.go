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

package storage

import (
	"time"

	"github.com/mustafanass/uruflow/internal/models"
	"github.com/mustafanass/uruflow/internal/ufp"
)

type CheckStore interface {
	ListCheckStates() ([]models.CheckState, error)
	SaveChecks(agentID string, results []ufp.CheckResult, states []models.CheckState) error
	DeleteCheckStates(services []models.ServiceRef) error
	ListCheckResults(service models.ServiceRef, since time.Time) ([]ufp.CheckResult, error)
	ListCheckHours(service models.ServiceRef, since time.Time) ([]models.CheckTotals, error)
	DeleteProjectChecks(project string) error
	DeleteAgentChecks(agentID string) error
	Close() error
}
