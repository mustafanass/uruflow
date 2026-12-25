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

package link

import (
	"time"

	"github.com/mustafanass/uruflow/internal/models"
	"github.com/mustafanass/uruflow/internal/ufp"
)

func (s *Server) applyMetrics(identity *ufp.Identity, metrics ufp.Metrics, now time.Time) {
	system := &models.Metrics{
		MetricsSec: metrics.System.MetricsSec, ContainersAvailable: metrics.ContainersAvailable,
		CollectedAt: time.Unix(metrics.Timestamp, 0), Available: metrics.System.Available, Errors: metrics.System.Errors, CPUCores: metrics.System.CPUCores, HostUptime: metrics.System.HostUptime,
		CPUPercent:    metrics.System.CPUPercent,
		MemoryPercent: metrics.System.MemoryPercent,
		MemoryUsed:    metrics.System.MemoryUsed,
		MemoryTotal:   metrics.System.MemoryTotal,
		DiskPercent:   metrics.System.DiskPercent,
		DiskUsed:      metrics.System.DiskUsed,
		DiskTotal:     metrics.System.DiskTotal,
		LoadAvg:       metrics.System.LoadAvg,
		Uptime:        metrics.System.Uptime,
	}
	if err := s.store.SetAgentMetrics(identity.AgentID, system); err != nil {
		return
	}

	containers := make([]models.Container, 0, len(metrics.Containers))
	for _, reported := range metrics.Containers {
		containers = append(containers, models.Container{
			ID:         reported.ID,
			ObservedAt: system.CollectedAt, Details: reported.Details, StatsAvailable: reported.StatsAvailable, PIDs: reported.PIDs, BlockRead: reported.BlockRead, BlockWrite: reported.BlockWrite,
			AgentID:      identity.AgentID,
			Name:         reported.Name,
			Project:      reported.Project,
			Service:      reported.Service,
			Image:        reported.Image,
			State:        reported.State,
			Health:       reported.Health,
			CPUPercent:   reported.CPUPercent,
			MemoryUsage:  reported.MemoryUsage,
			MemoryLimit:  reported.MemoryLimit,
			NetworkRx:    reported.NetworkRx,
			NetworkTx:    reported.NetworkTx,
			RestartCount: reported.RestartCount,
			StartedAt:    time.Unix(reported.StartedAt, 0),
		})
	}
	if metrics.ContainersAvailable {
		if err := s.store.ReplaceContainers(identity.AgentID, containers); err != nil {
			return
		}
	}

	s.evaluateAlerts(identity, metrics, containers, now)
}
