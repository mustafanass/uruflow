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
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/mustafanass/uruflow/internal/models"
)

func describe(t *testing.T, edit func(*models.Project)) []ConfigChange {
	t.Helper()
	released := configFixture()
	saved := configFixture()
	edit(&saved)
	result, err := DescribeChanges(saved, &released)
	if err != nil {
		t.Fatal(err)
	}
	for _, change := range result.Changes {
		if !change.Kind.Valid() || !change.Setting.Valid() {
			t.Fatalf("unknown kind or setting: %+v", change)
		}
	}
	return result.Changes
}

func TestChangesNameWhatWasEdited(t *testing.T) {
	got := describe(t, func(project *models.Project) {
		project.Runners = []string{"second"}
		web := &project.Services[0]
		web.Image = "nginx:2"
		web.Env = map[string]string{"MODE": "debug", "EXTRA": ""}
		web.Ports = []models.Port{{Host: 8080, Container: 80}}
		web.Resources.MemoryBytes = 1 << 30
		project.Services = append(project.Services, models.Service{Name: "worker", Image: "worker:1"})
	})
	want := []ConfigChange{
		{Setting: SettingMachine, Name: "second", Kind: ChangeAdded},
		{Setting: SettingMachine, Name: "runner", Kind: ChangeRemoved},
		{Service: "web", Setting: SettingImage, Kind: ChangeEdited, Before: "nginx:1", After: "nginx:2"},
		{Service: "web", Setting: SettingMemory, Kind: ChangeAdded, After: "1073741824"},
		{Service: "web", Setting: SettingPort, Name: "8080:80", Kind: ChangeAdded},
		{Service: "web", Setting: SettingVariable, Name: "EXTRA", Kind: ChangeAdded},
		{Service: "web", Setting: SettingVariable, Name: "MODE", Kind: ChangeEdited},
		{Service: "worker", Setting: SettingService, Kind: ChangeAdded},
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("changes=%+v\nwant=%+v", got, want)
	}
}

func TestChangesNameARemovedService(t *testing.T) {
	got := describe(t, func(project *models.Project) {
		project.Services[0].Name = "site"
	})
	want := []ConfigChange{
		{Service: "site", Setting: SettingService, Kind: ChangeAdded},
		{Service: "web", Setting: SettingService, Kind: ChangeRemoved},
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("changes=%+v", got)
	}
}

func TestChangesNeverDiscloseProtectedValues(t *testing.T) {
	const private = "private-value"
	changes := describe(t, func(project *models.Project) {
		values := map[string]string{"TOKEN": private, "MODE": private}
		web := &project.Services[0]
		web.Env = values
		web.BuildArgs = values
		web.Labels = values
		web.Command = private
		web.Entrypoint = []string{private}
		web.Healthcheck = &models.Healthcheck{Type: "command", Path: private, Command: []string{private}}
		web.Logging = models.LogConfig{Driver: "syslog", Options: values}
		web.GitURL = "https://user:" + private + "@git.example/lab/shop.git?token=" + private
		project.GitURL = web.GitURL
		project.Networks = map[string]models.NetworkResource{"front": {Name: "front", Options: values}}
		project.Volumes = map[string]models.VolumeResource{"data": {Name: "data", Labels: values}}
	})
	encoded, err := json.Marshal(changes)
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(encoded), private) {
		t.Fatalf("protected value disclosed: %s", encoded)
	}
	if len(changes) != 14 {
		t.Fatalf("changes=%d: %s", len(changes), encoded)
	}
}

func TestEveryServiceSettingIsNamed(t *testing.T) {
	edits := map[string]func(*models.Service){
		"Image":       func(service *models.Service) { service.Image = "nginx:2" },
		"Dockerfile":  func(service *models.Service) { service.Dockerfile = "web.Dockerfile" },
		"Context":     func(service *models.Service) { service.Context = "web" },
		"BuildArgs":   func(service *models.Service) { service.BuildArgs = map[string]string{"A": "1"} },
		"GitURL":      func(service *models.Service) { service.GitURL = "https://git.example/shop" },
		"Branch":      func(service *models.Service) { service.Branch = "next" },
		"Command":     func(service *models.Service) { service.Command = "serve" },
		"CommandExec": func(service *models.Service) { service.CommandExec = []string{"serve"} },
		"Entrypoint":  func(service *models.Service) { service.Entrypoint = []string{"serve"} },
		"Ports":       func(service *models.Service) { service.Ports = []models.Port{{Host: 80, Container: 80}} },
		"Volumes":     func(service *models.Service) { service.Volumes = []models.Volume{{Source: "data", Target: "/data"}} },
		"Env":         func(service *models.Service) { service.Env = map[string]string{"MODE": "debug"} },
		"Network":     func(service *models.Service) { service.Network = "front" },
		"Networks":    func(service *models.Service) { service.Networks = []models.NetworkAttachment{{Name: "front"}} },
		"Restart":     func(service *models.Service) { service.Restart = "always" },
		"Mode":        func(service *models.Service) { service.Mode = "job" },
		"DependsOn":   func(service *models.Service) { service.DependsOn = []models.Dependency{{Service: "cache"}} },
		"Resources":   func(service *models.Service) { service.Resources.CPUs = 0.5 },
		"Security":    func(service *models.Service) { service.Security.ReadOnlyRootFS = true },
		"Logging":     func(service *models.Service) { service.Logging.Driver = "syslog" },
		"Job":         func(service *models.Service) { service.Job.Timeout = time.Minute },
		"Healthcheck": func(service *models.Service) { service.Healthcheck = &models.Healthcheck{Type: "tcp"} },
		"Labels":      func(service *models.Service) { service.Labels = map[string]string{"a": "b"} },
	}
	ignored := map[string]bool{"Name": true, "Watch": true}
	fields := reflect.TypeFor[models.Service]()
	for index := range fields.NumField() {
		field := fields.Field(index).Name
		if ignored[field] {
			continue
		}
		edit, found := edits[field]
		if !found {
			t.Fatalf("service setting %s has no named change", field)
		}
		changes := describe(t, func(project *models.Project) { edit(&project.Services[0]) })
		if len(changes) != 1 || changes[0].Service != "web" || changes[0].Setting == SettingOther {
			t.Fatalf("%s: changes=%+v", field, changes)
		}
	}
}

func TestChangesAreNeverEmptyWhenTheConfigurationDiffers(t *testing.T) {
	changes := describe(t, func(project *models.Project) { project.Env = "staging" })
	if len(changes) != 1 || changes[0].Setting != SettingOther {
		t.Fatalf("changes=%+v", changes)
	}
	if changes := describe(t, func(*models.Project) {}); len(changes) != 0 {
		t.Fatalf("unchanged configuration reported %+v", changes)
	}
	result, err := DescribeChanges(configFixture(), nil)
	if err != nil || result.State != ConfigUndeployed || len(result.Changes) != 0 {
		t.Fatalf("result=%+v err=%v", result, err)
	}
}

func TestSingleServiceProjectsDescribeTheirRuntime(t *testing.T) {
	released := models.Project{Name: "site-prod", Dockerfile: "Dockerfile", Runtime: models.Runtime{Restart: "always"}}
	saved := released
	saved.Runtime.Restart = "no"
	result, err := DescribeChanges(saved, &released)
	if err != nil {
		t.Fatal(err)
	}
	want := []ConfigChange{{Service: "site-prod", Setting: SettingRestart, Kind: ChangeEdited, Before: "always", After: "no"}}
	if !reflect.DeepEqual(result.Changes, want) {
		t.Fatalf("changes=%+v", result.Changes)
	}
}
