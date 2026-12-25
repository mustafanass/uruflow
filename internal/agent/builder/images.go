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

package builder

import (
	"encoding/hex"
	"slices"
	"strings"
	"time"

	"github.com/mustafanass/uruflow/internal/docker"
)

func StaleImages(images []docker.Image, used map[string]bool, registryHost string, builtBefore time.Time) []docker.Image {
	stale := make([]docker.Image, 0, len(images))
	for _, image := range images {
		if image.CreatedAt.After(builtBefore) {
			continue
		}
		if !replacedBuild(image, registryHost) || imageUsed(image, used) {
			continue
		}
		stale = append(stale, image)
	}
	slices.SortStableFunc(stale, func(first, second docker.Image) int {
		return first.CreatedAt.Compare(second.CreatedAt)
	})
	return stale
}

func replacedBuild(image docker.Image, registryHost string) bool {
	if len(image.Tags) == 0 && len(image.Digests) == 0 {
		return false
	}
	registryPrefix := registryHost + "/"
	for _, reference := range image.Tags {
		_, tag := docker.SplitTag(reference)
		if !strings.HasPrefix(reference, registryPrefix) || !commitTag(tag) {
			return false
		}
	}
	for _, reference := range image.Digests {
		if !strings.HasPrefix(reference, registryPrefix) {
			return false
		}
	}
	return true
}

func commitTag(tag string) bool {
	if len(tag) != shortCommitLength {
		return false
	}
	_, err := hex.DecodeString(tag)
	return err == nil
}

func imageUsed(image docker.Image, used map[string]bool) bool {
	if used[image.ID] {
		return true
	}
	for _, reference := range slices.Concat(image.Tags, image.Digests) {
		if used[reference] {
			return true
		}
	}
	return false
}
