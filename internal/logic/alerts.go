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
	"fmt"
	"time"

	"github.com/mustafanass/uruflow/internal/models"
	"github.com/mustafanass/uruflow/pkg/helper"
)

const (
	KindCPU           = "high_cpu"
	KindMemory        = "high_memory"
	KindDisk          = "high_disk"
	KindContainerDown = "container_down"
	KindAgentOffline  = "agent_offline"
	KindServiceDown   = "service_down"
)

const (
	ContainerGrace = 30 * time.Second
	OfflineGrace   = 90 * time.Second
	recoveryGrace  = time.Minute
)

const (
	CPUWarning     = 80.0
	CPUCritical    = 90.0
	MemoryWarning  = 90.0
	MemoryCritical = 95.0
	DiskWarning    = 85.0
	DiskCritical   = 95.0
)

type threshold struct {
	label    string
	warning  float64
	critical float64
	grace    time.Duration
}

var resourceThresholds = map[string]threshold{
	KindCPU:    {label: "CPU", warning: CPUWarning, critical: CPUCritical, grace: 5 * time.Minute},
	KindMemory: {label: "Memory", warning: MemoryWarning, critical: MemoryCritical, grace: 2 * time.Minute},
	KindDisk:   {label: "Disk", warning: DiskWarning, critical: DiskCritical, grace: 2 * time.Minute},
}

func (t threshold) limit(severity models.Severity) float64 {
	if severity == models.SeverityCritical {
		return t.critical
	}
	return t.warning
}

func ResourceExceeds(kind string, severity models.Severity, percent float64) bool {
	return percent >= resourceThresholds[kind].limit(severity)
}

func ResourceGrace(kind string) time.Duration {
	return resourceThresholds[kind].grace
}

func Confirm(changes map[string]time.Time, key string, active, failing bool, grace time.Duration, now time.Time) bool {
	if failing == active {
		delete(changes, key)
		return active
	}
	since, changing := changes[key]
	if !changing {
		changes[key] = now
		return active
	}
	if active {
		grace = recoveryGrace
	}
	if now.Sub(since) < grace {
		return active
	}
	delete(changes, key)
	return failing
}

func ResourceHigh(agentID, agentName, kind string, severity models.Severity) *models.Alert {
	limits := resourceThresholds[kind]
	return newAlert(agentID, agentName, kind,
		fmt.Sprintf("%s usage above %.0f%%", limits.label, limits.limit(severity)), severity)
}

func ContainerDown(agentID, agentName, container string) *models.Alert {
	return newAlert(agentID, agentName, KindContainerDown,
		fmt.Sprintf("Container %s is not running", container), models.SeverityCritical)
}

func ServiceDown(agentID, agentName, service string) *models.Alert {
	return newAlert(agentID, agentName, KindServiceDown,
		fmt.Sprintf("Service %s fails its health check", service), models.SeverityCritical)
}

func AgentOffline(agentID, agentName string) *models.Alert {
	return newAlert(agentID, agentName, KindAgentOffline,
		fmt.Sprintf("Agent %s went offline", agentName), models.SeverityCritical)
}

func newAlert(agentID, agentName, kind, message string, severity models.Severity) *models.Alert {
	return &models.Alert{
		ID:        helper.GenerateID(),
		AgentID:   agentID,
		AgentName: agentName,
		Type:      kind,
		Message:   message,
		Severity:  severity,
		CreatedAt: time.Now(),
	}
}
