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
	"slices"
	"testing"
	"time"

	"github.com/mustafanass/uruflow/internal/docker"
)

func TestStaleImagesSelectsOldBuilds(t *testing.T) {
	const (
		host       = "registry.test:5000"
		repository = host + "/uruflow/shop"
		commit     = ":0123456789ab"
		digest     = "@sha256:aaaa"
	)
	now := time.Now()
	old := now.Add(-24 * time.Hour)
	images := []docker.Image{
		{ID: "newer", Tags: []string{repository + commit}, Digests: []string{repository + digest}, CreatedAt: now.Add(-time.Hour)},
		{ID: "older", Tags: []string{repository + commit}, CreatedAt: old},
		{ID: "untagged-build", Digests: []string{repository + digest}, CreatedAt: now.Add(-2 * time.Hour)},
		{ID: "current", Tags: []string{repository + commit, repository + ":latest"}, CreatedAt: old},
		{ID: "too-young", Tags: []string{repository + commit}, CreatedAt: now},
		{ID: "running", Tags: []string{repository + commit}, CreatedAt: old},
		{ID: "running-by-digest", Digests: []string{repository + "@sha256:bbbb"}, CreatedAt: old},
		{ID: "manual-tag", Tags: []string{repository + ":keep"}, CreatedAt: old},
		{ID: "also-tagged-elsewhere", Tags: []string{repository + commit, "shop:0123456789ab"}, CreatedAt: old},
		{ID: "other-registry", Tags: []string{"registry.test:50001/uruflow/shop" + commit}, CreatedAt: old},
		{ID: "base-image", Tags: []string{"alpine:3.23"}, Digests: []string{"alpine" + digest}, CreatedAt: old},
		{ID: "no-name", CreatedAt: old},
	}
	used := map[string]bool{"running": true, repository + "@sha256:bbbb": true}

	selected := []string{}
	for _, image := range StaleImages(images, used, host, now.Add(-2*time.Minute)) {
		selected = append(selected, image.ID)
	}
	if want := []string{"older", "untagged-build", "newer"}; !slices.Equal(selected, want) {
		t.Fatalf("selected %v, want %v", selected, want)
	}
}
