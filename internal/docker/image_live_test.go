//go:build live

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

package docker

import (
	"context"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

func TestLiveImageRemovalKeepsImagesInUse(t *testing.T) {
	client := liveClient(t)
	ctx := context.Background()
	const reference = "registry.uruflow-livetest.invalid:5000/uruflow/shop:0123456789ab"

	if err := client.Pull(ctx, liveImage, nil, nil); err != nil {
		t.Fatalf("pull %s: %v", liveImage, err)
	}
	build := exec.Command("docker", "build", "-t", reference, "-")
	build.Stdin = strings.NewReader("FROM " + liveImage + "\nLABEL uruflow.livetest=cleanup\n")
	if output, err := build.CombinedOutput(); err != nil {
		t.Fatalf("build: %v\n%s", err, output)
	}
	t.Cleanup(func() { exec.Command("docker", "image", "rm", reference).Run() })

	image := findImage(t, client, reference)
	if image == nil {
		t.Fatal("the built image is not listed")
	}
	container := Spec{Name: "uruflow-livetest-image-user", Image: reference, Command: []string{"true"}, Labels: ManagedLabels("livetest", "", "images")}
	t.Cleanup(func() { client.Remove(context.Background(), container.Name, true) })
	id, err := client.Create(ctx, container)
	if err != nil {
		t.Fatalf("create: %v", err)
	}
	used, err := client.UsedImages(ctx)
	if err != nil || !used[image.ID] || !used[reference] {
		t.Fatalf("a stopped container's image is not reported as used: id=%v name=%v err=%v", used[image.ID], used[reference], err)
	}
	if err := client.RemoveImage(ctx, *image); err == nil {
		t.Fatal("docker removed an image that a container uses")
	}

	if err := client.Remove(ctx, id, true); err != nil {
		t.Fatalf("remove container: %v", err)
	}
	if err := client.RemoveImage(ctx, *image); err != nil {
		t.Fatalf("remove image: %v", err)
	}
	if findImage(t, client, reference) != nil {
		t.Fatal("the removed image is still listed")
	}

	root, err := client.DataRoot(ctx)
	if err != nil || !filepath.IsAbs(root) {
		t.Fatalf("data directory = %q, err = %v", root, err)
	}
}

func findImage(t *testing.T, client *Client, reference string) *Image {
	t.Helper()
	images, err := client.Images(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	for _, image := range images {
		if slices.Contains(image.Tags, reference) {
			return &image
		}
	}
	return nil
}
