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
	"bytes"
	"encoding/json"
	"fmt"
	"time"

	"github.com/mustafanass/uruflow/internal/models"
)

type ConfigState string

const (
	ConfigDeployed   ConfigState = "deployed"
	ConfigChanged    ConfigState = "changed"
	ConfigUndeployed ConfigState = "undeployed"
	ConfigUnknown    ConfigState = "unknown"
)

func (state ConfigState) Valid() bool {
	switch state {
	case ConfigDeployed, ConfigChanged, ConfigUndeployed, ConfigUnknown:
		return true
	}
	return false
}

func CompareConfig(saved models.Project, released *models.Project) (ConfigState, error) {
	if released == nil {
		return ConfigUndeployed, nil
	}
	if released.Name == "" {
		return ConfigUnknown, nil
	}
	savedConfig, err := runtimeConfig(saved)
	if err != nil {
		return ConfigUnknown, err
	}
	releasedConfig, err := runtimeConfig(*released)
	if err != nil {
		return ConfigUnknown, err
	}
	if bytes.Equal(savedConfig, releasedConfig) {
		return ConfigDeployed, nil
	}
	return ConfigChanged, nil
}

func runtimeConfig(project models.Project) ([]byte, error) {
	project.AutoDeploy = false
	project.Timeout = 0
	project.Source = ""
	project.CreatedAt = time.Time{}
	services := make([]models.Service, len(project.Services))
	copy(services, project.Services)
	for index := range services {
		services[index].Watch = nil
	}
	project.Services = services
	encoded, err := json.Marshal(project)
	if err != nil {
		return nil, fmt.Errorf("encode configuration of %s: %w", project.Name, err)
	}
	return encoded, nil
}
