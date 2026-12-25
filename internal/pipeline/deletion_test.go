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

package pipeline

import (
	"crypto/sha256"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/mustafanass/uruflow/internal/models"
)

func TestDeleteWaitsForAnIdleFleetAndRemovesOnlyItsOwnResources(t *testing.T) {
	h := newHarness(t)
	project, err := h.store.GetProject("api")
	if err != nil {
		t.Fatal(err)
	}
	project.Networks = map[string]models.NetworkResource{
		"backend": {Name: "api_backend"},
		"shared":  {Name: "shared-net"},
		"edge":    {Name: "edge", External: true},
	}
	project.Volumes = map[string]models.VolumeResource{"data": {Name: "api_data"}}
	if err = h.store.SaveProject(project); err != nil {
		t.Fatal(err)
	}
	if err = h.store.SaveProject(&models.Project{Name: "web", Runners: []string{"a1"},
		Networks: map[string]models.NetworkResource{"shared": {Name: "shared-net"}}}); err != nil {
		t.Fatal(err)
	}
	cleaned := []string{}
	cleanup := func(deleted *models.Project) error {
		cleaned = append(cleaned, deleted.Name)
		return nil
	}

	if err = h.store.CreateRelease(&models.Release{ID: "web-release", Project: "web", Status: models.StatusBuilding, StartedAt: time.Now()}); err != nil {
		t.Fatal(err)
	}
	if err = h.pipeline.Delete("api", false, false, cleanup); !errors.Is(err, ErrRegistryBusy) {
		t.Fatalf("delete during another release = %v", err)
	}
	if err = h.store.FailUnfinishedReleases("interrupted"); err != nil {
		t.Fatal(err)
	}
	if err = h.pipeline.Delete("api", true, false, cleanup); err == nil || !strings.Contains(err.Error(), "upgrade it") {
		t.Fatalf("volume removal on an older runner = %v", err)
	}
	select {
	case removal := <-h.agent.removals:
		t.Fatalf("a refused delete reached the runner: %+v", removal)
	default:
	}
	if len(cleaned) != 0 {
		t.Fatal("a refused delete ran its cleanup")
	}

	if err = h.pipeline.Delete("api", false, false, cleanup); err != nil {
		t.Fatal(err)
	}
	select {
	case removal := <-h.agent.removals:
		if removal.Project != "api" || strings.Join(removal.Networks, ",") != "api_backend" || len(removal.Volumes) != 0 {
			t.Fatalf("removal = %+v", removal)
		}
	case <-time.After(settleWindow):
		t.Fatal("the runner never received the removal")
	}
	if len(cleaned) != 1 || cleaned[0] != "api" {
		t.Fatalf("cleanup = %v", cleaned)
	}
	if len(h.pipeline.collect) != 0 {
		t.Fatal("a delete that kept its images queued a layer collection")
	}
}

func TestImageDeletionReturnsBeforeLayerCollection(t *testing.T) {
	h := newHarness(t)
	manifest := `{"schemaVersion":2,"mediaType":"application/vnd.oci.image.manifest.v1+json","config":{"digest":"sha256:` + strings.Repeat("c", 64) + `","size":2},"layers":[]}`
	digest := fmt.Sprintf("sha256:%x", sha256.Sum256([]byte(manifest)))
	commit := strings.Repeat("a", 40)
	deleted := make(chan string, 1)
	address := fakeRegistry(t, h, func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.Method == http.MethodGet && r.URL.Path == "/v2/uruflow/api/tags/list":
			w.Write([]byte(`{"tags":["` + commit[:12] + `"]}`))
		case r.Method == http.MethodGet && strings.HasPrefix(r.URL.Path, "/v2/uruflow/api/manifests/"):
			w.Header().Set("Docker-Content-Digest", digest)
			w.Write([]byte(manifest))
		case r.Method == http.MethodDelete && r.URL.Path == "/v2/uruflow/api/manifests/"+digest:
			deleted <- digest
			w.WriteHeader(http.StatusAccepted)
		default:
			t.Errorf("unexpected registry request: %s %s", r.Method, r.URL.Path)
			w.WriteHeader(http.StatusInternalServerError)
		}
	})
	if err := h.store.CreateRelease(&models.Release{ID: "shipped", Project: "api", Status: models.StatusSucceeded, Commit: commit,
		Images: map[string]string{"": address + "/uruflow/api@" + digest}, StartedAt: time.Now()}); err != nil {
		t.Fatal(err)
	}

	if err := h.pipeline.Delete("api", false, true, func(*models.Project) error { return nil }); err != nil {
		t.Fatal(err)
	}
	select {
	case <-deleted:
	default:
		t.Fatal("the project's manifest was not deleted")
	}
	if len(h.pipeline.collect) != 1 {
		t.Fatal("layer collection was not queued for the maintenance loop")
	}
	if err := h.pipeline.reserve("next"); err != nil {
		t.Fatalf("the registry stayed locked after the delete: %v", err)
	}
}

func TestProjectImagesKeepWhatOtherProjectsStillUse(t *testing.T) {
	reference := func(n int) string { return fmt.Sprintf("registry/uruflow/api-web@sha256:%064x", n) }
	releases := []models.Release{
		{Project: "api", Images: map[string]string{"web": reference(1)}},
		{Project: "api", Images: map[string]string{"web": reference(2)}},
		{Project: "api", Images: map[string]string{"cache": "redis@sha256:" + strings.Repeat("b", 64)}},
		{Project: "billing", Images: map[string]string{"web": reference(2)}},
	}
	projects := []models.Project{{Name: "api", Services: []models.Service{{Image: reference(4)}}}}
	containers := []models.Container{{Project: "api", Image: reference(1)}, {Project: "billing", Image: reference(3)}}
	candidates, protected := projectImages("api", releases, projects, containers, func(ref string) bool { return strings.HasPrefix(ref, "registry/") })
	slices.Sort(candidates)
	if strings.Join(candidates, ",") != reference(1)+","+reference(4) {
		t.Fatalf("candidates = %v", candidates)
	}
	if !slices.Contains(protected, reference(2)) || !slices.Contains(protected, reference(3)) || slices.Contains(protected, reference(1)) {
		t.Fatalf("protected = %v", protected)
	}
}
