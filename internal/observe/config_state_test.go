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
	"testing"
	"time"

	"github.com/mustafanass/uruflow/internal/models"
)

func configFixture() models.Project {
	return models.Project{
		Name:    "api-prod",
		Branch:  "main",
		Runners: []string{"runner"},
		Services: []models.Service{
			{Name: "web", Image: "nginx:1", Env: map[string]string{"MODE": "live"}, Watch: []string{"src/**"}},
		},
	}
}

func TestConfigStateFollowsTheLastReleasedConfiguration(t *testing.T) {
	released := configFixture()
	unrecorded := models.Project{}
	environment := configFixture()
	environment.Services[0].Env = map[string]string{"MODE": "debug"}
	placement := configFixture()
	placement.Runners = []string{"runner", "second"}

	cases := []struct {
		name     string
		saved    models.Project
		released *models.Project
		want     ConfigState
	}{
		{"never released", configFixture(), nil, ConfigUndeployed},
		{"release without a recorded definition", configFixture(), &unrecorded, ConfigUnknown},
		{"unchanged", configFixture(), &released, ConfigDeployed},
		{"changed variable", environment, &released, ConfigChanged},
		{"changed placement", placement, &released, ConfigChanged},
	}
	for _, test := range cases {
		got, err := CompareConfig(test.saved, test.released)
		if err != nil {
			t.Fatal(test.name, err)
		}
		if got != test.want || !got.Valid() {
			t.Fatalf("%s: state=%s want=%s", test.name, got, test.want)
		}
	}
}

func TestConfigStateIgnoresSettingsThatDoNotReachContainers(t *testing.T) {
	released := configFixture()
	saved := configFixture()
	saved.AutoDeploy = true
	saved.Timeout = time.Hour
	saved.Source = "/moved/prod.yaml"
	saved.CreatedAt = time.Now()
	saved.Services[0].Watch = []string{"other/**"}
	got, err := CompareConfig(saved, &released)
	if err != nil || got != ConfigDeployed {
		t.Fatalf("state=%s err=%v", got, err)
	}
	if len(saved.Services[0].Watch) != 1 || len(released.Services[0].Watch) != 1 {
		t.Fatal("comparison changed the configuration it was given")
	}
}
