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

package observe

import (
	"encoding/json"
	"fmt"
	"sort"
	"strconv"
	"strings"

	"github.com/mustafanass/uruflow/internal/models"
)

type ChangeKind string

const (
	ChangeAdded   ChangeKind = "added"
	ChangeRemoved ChangeKind = "removed"
	ChangeEdited  ChangeKind = "edited"
)

func (kind ChangeKind) Valid() bool {
	switch kind {
	case ChangeAdded, ChangeRemoved, ChangeEdited:
		return true
	}
	return false
}

type Setting string

const (
	SettingBranch      Setting = "branch"
	SettingBuildArg    Setting = "build_argument"
	SettingBuilder     Setting = "builder"
	SettingCommand     Setting = "command"
	SettingContext     Setting = "context"
	SettingCPU         Setting = "cpu"
	SettingDependency  Setting = "dependency"
	SettingDockerfile  Setting = "dockerfile"
	SettingEntrypoint  Setting = "entrypoint"
	SettingHealthcheck Setting = "healthcheck"
	SettingImage       Setting = "image"
	SettingJobTimeout  Setting = "job_timeout"
	SettingLabel       Setting = "label"
	SettingLogging     Setting = "logging"
	SettingMachine     Setting = "machine"
	SettingMemory      Setting = "memory"
	SettingMode        Setting = "mode"
	SettingNetwork     Setting = "network"
	SettingOther       Setting = "other"
	SettingPort        Setting = "port"
	SettingProcesses   Setting = "processes"
	SettingRepository  Setting = "repository"
	SettingRestart     Setting = "restart"
	SettingSecurity    Setting = "security"
	SettingService     Setting = "service"
	SettingVariable    Setting = "variable"
	SettingVolume      Setting = "volume"
	SettingWorkflow    Setting = "workflow"
)

func (setting Setting) Valid() bool {
	switch setting {
	case SettingBranch, SettingBuildArg, SettingBuilder, SettingCommand, SettingContext, SettingCPU,
		SettingDependency, SettingDockerfile, SettingEntrypoint, SettingHealthcheck, SettingImage,
		SettingJobTimeout, SettingLabel, SettingLogging, SettingMachine, SettingMemory, SettingMode,
		SettingNetwork, SettingOther, SettingPort, SettingProcesses, SettingRepository, SettingRestart,
		SettingSecurity, SettingService, SettingVariable, SettingVolume, SettingWorkflow:
		return true
	}
	return false
}

type ConfigChange struct {
	Service string     `json:"service,omitempty"`
	Setting Setting    `json:"setting"`
	Name    string     `json:"name,omitempty"`
	Kind    ChangeKind `json:"kind"`
	Before  string     `json:"before,omitempty"`
	After   string     `json:"after,omitempty"`
}

type ConfigChanges struct {
	State   ConfigState    `json:"state"`
	Changes []ConfigChange `json:"changes"`
}

type configEntry struct {
	setting Setting
	name    string
	value   string
	shown   string
}

func DescribeChanges(saved models.Project, released *models.Project) (ConfigChanges, error) {
	state, err := CompareConfig(saved, released)
	result := ConfigChanges{State: state, Changes: []ConfigChange{}}
	if err != nil || state != ConfigChanged {
		return result, err
	}

	before, err := projectEntries(*released)
	if err != nil {
		return result, err
	}
	after, err := projectEntries(saved)
	if err != nil {
		return result, err
	}
	result.Changes = append(result.Changes, compareEntries("", before, after)...)

	services, err := compareServices(saved, *released)
	if err != nil {
		return result, err
	}
	result.Changes = append(result.Changes, services...)
	if len(result.Changes) == 0 {
		result.Changes = append(result.Changes, ConfigChange{Setting: SettingOther, Kind: ChangeEdited})
	}
	return result, nil
}

func compareServices(saved, released models.Project) ([]ConfigChange, error) {
	previous := make(map[string]models.Service)
	for _, service := range released.ServiceList() {
		previous[serviceName(released, service)] = service
	}

	changes := make([]ConfigChange, 0)
	kept := make(map[string]bool)
	for _, service := range saved.ServiceList() {
		name := serviceName(saved, service)
		kept[name] = true
		old, found := previous[name]
		if !found {
			changes = append(changes, ConfigChange{Service: name, Setting: SettingService, Kind: ChangeAdded})
			continue
		}
		before, err := serviceEntries(released, old)
		if err != nil {
			return nil, err
		}
		after, err := serviceEntries(saved, service)
		if err != nil {
			return nil, err
		}
		changes = append(changes, compareEntries(name, before, after)...)
	}
	for _, service := range released.ServiceList() {
		name := serviceName(released, service)
		if !kept[name] {
			changes = append(changes, ConfigChange{Service: name, Setting: SettingService, Kind: ChangeRemoved})
		}
	}
	return changes, nil
}

func serviceName(project models.Project, service models.Service) string {
	if service.Name == "" {
		return project.Name
	}
	return service.Name
}

func compareEntries(service string, before, after []configEntry) []ConfigChange {
	type entryKey struct {
		setting Setting
		name    string
	}
	previous := make(map[entryKey]configEntry, len(before))
	for _, entry := range before {
		previous[entryKey{entry.setting, entry.name}] = entry
	}

	changes := make([]ConfigChange, 0)
	kept := make(map[entryKey]bool, len(after))
	for _, entry := range after {
		key := entryKey{entry.setting, entry.name}
		kept[key] = true
		change := ConfigChange{Service: service, Setting: entry.setting, Name: entry.name, After: entry.shown}
		old, found := previous[key]
		switch {
		case !found:
			change.Kind = ChangeAdded
		case old.value == entry.value:
			continue
		default:
			change.Kind = ChangeEdited
			change.Before = old.shown
			if change.Before == change.After {
				change.Before = ""
				change.After = ""
			}
		}
		changes = append(changes, change)
	}
	for _, entry := range before {
		if !kept[entryKey{entry.setting, entry.name}] {
			changes = append(changes, ConfigChange{Service: service, Setting: entry.setting, Name: entry.name, Kind: ChangeRemoved, Before: entry.shown})
		}
	}
	return changes
}

func projectEntries(project models.Project) ([]configEntry, error) {
	entries := presentEntries(
		openEntry(SettingWorkflow, "", project.Workflow),
		openEntry(SettingBuilder, "", project.Builder),
		configEntry{setting: SettingRepository, value: project.GitURL, shown: SafeURL(project.GitURL)},
		openEntry(SettingBranch, "", project.Branch),
	)
	for _, runner := range project.Runners {
		entries = append(entries, configEntry{setting: SettingMachine, name: runner})
	}
	for _, key := range sortedKeys(project.Networks) {
		entry, err := closedEntry(SettingNetwork, key, project.Networks[key])
		if err != nil {
			return nil, err
		}
		entries = append(entries, entry)
	}
	for _, key := range sortedKeys(project.Volumes) {
		entry, err := closedEntry(SettingVolume, key, project.Volumes[key])
		if err != nil {
			return nil, err
		}
		entries = append(entries, entry)
	}
	return entries, nil
}

func serviceEntries(project models.Project, service models.Service) ([]configEntry, error) {
	entries := presentEntries(
		openEntry(SettingMode, "", service.Mode),
		openEntry(SettingImage, "", service.Image),
		configEntry{setting: SettingRepository, value: service.GitURL, shown: SafeURL(service.GitURL)},
		openEntry(SettingBranch, "", service.Branch),
		openEntry(SettingDockerfile, "", service.Dockerfile),
		openEntry(SettingContext, "", service.Context),
		openEntry(SettingRestart, "", service.Restart),
		openEntry(SettingMemory, "", positiveNumber(service.Resources.MemoryBytes)),
		openEntry(SettingProcesses, "", positiveNumber(service.Resources.PIDs)),
	)
	if service.Resources.CPUs > 0 {
		entries = append(entries, openEntry(SettingCPU, "", strconv.FormatFloat(service.Resources.CPUs, 'f', -1, 64)))
	}
	if service.Job.Timeout > 0 {
		entries = append(entries, openEntry(SettingJobTimeout, "", service.Job.Timeout.String()))
	}
	for _, port := range models.FormatPorts(service.Ports) {
		entries = append(entries, configEntry{setting: SettingPort, name: port})
	}
	for _, volume := range service.Volumes {
		entry, err := closedEntry(SettingVolume, volume.Target, volume)
		if err != nil {
			return nil, err
		}
		entry.shown = volumeText(volume)
		entries = append(entries, entry)
	}
	for _, network := range service.EffectiveNetworks() {
		entries = append(entries, openEntry(SettingNetwork, network.Name, strings.Join(network.Aliases, ", ")))
	}
	for _, dependency := range service.DependsOn {
		entries = append(entries, openEntry(SettingDependency, dependency.Service, dependency.Condition))
	}
	entries = append(entries, valueEntries(SettingVariable, project.ServiceEnv(service))...)
	entries = append(entries, valueEntries(SettingBuildArg, service.BuildArgs)...)
	entries = append(entries, valueEntries(SettingLabel, service.Labels)...)

	details := []struct {
		setting Setting
		value   any
		present bool
	}{
		{SettingCommand, []any{service.Command, service.CommandExec}, service.Command != "" || len(service.CommandExec) > 0},
		{SettingEntrypoint, service.Entrypoint, len(service.Entrypoint) > 0},
		{SettingHealthcheck, service.Healthcheck, service.Healthcheck != nil},
		{SettingLogging, service.Logging, service.Logging.Driver != "" || len(service.Logging.Options) > 0},
		{SettingSecurity, service.Security, true},
	}
	for _, detail := range details {
		if !detail.present {
			continue
		}
		entry, err := closedEntry(detail.setting, "", detail.value)
		if err != nil {
			return nil, err
		}
		entries = append(entries, entry)
	}
	return entries, nil
}

func openEntry(setting Setting, name, value string) configEntry {
	return configEntry{setting: setting, name: name, value: value, shown: value}
}

func closedEntry(setting Setting, name string, value any) (configEntry, error) {
	encoded, err := json.Marshal(value)
	if err != nil {
		return configEntry{}, fmt.Errorf("encode %s %s: %w", setting, name, err)
	}
	return configEntry{setting: setting, name: name, value: string(encoded)}, nil
}

func valueEntries(setting Setting, values map[string]string) []configEntry {
	entries := make([]configEntry, 0, len(values))
	for _, key := range sortedKeys(values) {
		entries = append(entries, configEntry{setting: setting, name: key, value: values[key]})
	}
	return entries
}

func presentEntries(candidates ...configEntry) []configEntry {
	entries := make([]configEntry, 0, len(candidates))
	for _, entry := range candidates {
		if entry.value != "" {
			entries = append(entries, entry)
		}
	}
	return entries
}

func sortedKeys[Value any](values map[string]Value) []string {
	keys := make([]string, 0, len(values))
	for key := range values {
		keys = append(keys, key)
	}
	sort.Strings(keys)
	return keys
}

func positiveNumber(value int64) string {
	if value <= 0 {
		return ""
	}
	return strconv.FormatInt(value, 10)
}

func volumeText(volume models.Volume) string {
	if volume.ReadOnly {
		return volume.Source + " (read only)"
	}
	return volume.Source
}
