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

package daemon

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"testing"

	"github.com/mustafanass/uruflow/internal/docker"
	"github.com/mustafanass/uruflow/internal/ufp"
)

const (
	testRegistryHost = "registry.test:5000"
	testRepository   = testRegistryHost + "/uruflow/shop"
)

type fakeImage struct {
	ID       string   `json:"Id"`
	RepoTags []string `json:"RepoTags"`
	Created  int64    `json:"Created"`
}

type fakeEngine struct {
	mu       sync.Mutex
	images   []fakeImage
	removed  []string
	refused  string
	onRemove func()
}

func (e *fakeEngine) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	e.mu.Lock()
	defer e.mu.Unlock()
	switch {
	case r.Method == http.MethodDelete:
		reference := strings.TrimPrefix(r.URL.Path, "/images/")
		if reference == e.refused {
			w.WriteHeader(http.StatusConflict)
			return
		}
		e.removed = append(e.removed, reference)
		if e.onRemove != nil {
			e.onRemove()
		}
	case r.URL.Path == "/info":
		json.NewEncoder(w).Encode(map[string]string{"DockerRootDir": "/data/docker"})
	case r.URL.Path == "/images/json":
		json.NewEncoder(w).Encode(e.images)
	case r.URL.Path == "/containers/json":
		json.NewEncoder(w).Encode([]map[string]string{{"ImageID": "in-use"}})
	}
}

func (e *fakeEngine) removals() []string {
	e.mu.Lock()
	defer e.mu.Unlock()
	return slices.Clone(e.removed)
}

func cleanupDaemon(t *testing.T, engine *fakeEngine) *Daemon {
	t.Helper()
	directory, err := os.MkdirTemp("", "uruflow")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { os.RemoveAll(directory) })
	socket := filepath.Join(directory, "docker.sock")
	listener, err := net.Listen("unix", socket)
	if err != nil {
		t.Fatal(err)
	}
	server := httptest.NewUnstartedServer(engine)
	server.Listener.Close()
	server.Listener = listener
	server.Start()
	t.Cleanup(server.Close)

	client, err := docker.New(socket)
	if err != nil {
		t.Fatal(err)
	}
	return &Daemon{
		docker:   client,
		jobs:     make(map[string]*activeJob),
		registry: ufp.RegistryConfig{Host: testRegistryHost},
	}
}

func diskThatFrees(t *testing.T, engine *fakeEngine, start, perImage float64) func(string) (float64, error) {
	t.Helper()
	return func(path string) (float64, error) {
		if path != "/data/docker" {
			return 0, fmt.Errorf("measured %s instead of the Docker data directory", path)
		}
		return start - float64(len(engine.removals()))*perImage, nil
	}
}

func oldBuilds() []fakeImage {
	return []fakeImage{
		{ID: "third", RepoTags: []string{testRepository + ":000000000003"}, Created: 300},
		{ID: "first", RepoTags: []string{testRepository + ":000000000001"}, Created: 100},
		{ID: "in-use", RepoTags: []string{testRepository + ":000000000000"}, Created: 50},
		{ID: "second", RepoTags: []string{testRepository + ":000000000002"}, Created: 200},
		{ID: "current", RepoTags: []string{testRepository + ":000000000004", testRepository + ":latest"}, Created: 10},
	}
}

func TestImageCleanupStopsAtLowMark(t *testing.T) {
	first, second, third := testRepository+":000000000001", testRepository+":000000000002", testRepository+":000000000003"
	for _, test := range []struct {
		name     string
		start    float64
		perImage float64
		refused  string
		want     []string
	}{
		{name: "below the high mark", start: 84.9, perImage: 3},
		{name: "stops at the low mark", start: 85, perImage: 3, want: []string{first, second}},
		{name: "keeps used and current images", start: 95, perImage: 1, want: []string{first, second, third}},
		{name: "continues after a refusal", start: 86, perImage: 3, refused: first, want: []string{second, third}},
	} {
		t.Run(test.name, func(t *testing.T) {
			engine := &fakeEngine{images: oldBuilds(), refused: test.refused}
			daemon := cleanupDaemon(t, engine)
			daemon.diskPercent = diskThatFrees(t, engine, test.start, test.perImage)
			if err := daemon.cleanImages(context.Background()); err != nil {
				t.Fatal(err)
			}
			if removed := engine.removals(); !slices.Equal(removed, test.want) {
				t.Fatalf("removed %v, want %v", removed, test.want)
			}
		})
	}
}

func TestImageCleanupStopsWhenAJobStarts(t *testing.T) {
	engine := &fakeEngine{images: oldBuilds()}
	daemon := cleanupDaemon(t, engine)
	daemon.sessionCtx = context.Background()
	jobStarted := make(chan error, 1)
	engine.onRemove = func() {
		go func() {
			_, _, err := daemon.beginJob("shop", "release-1")
			jobStarted <- err
		}()
	}
	daemon.diskPercent = func(string) (float64, error) {
		if len(engine.removals()) > 0 {
			if err := <-jobStarted; err != nil {
				return 0, err
			}
		}
		return 95, nil
	}

	if err := daemon.cleanImages(context.Background()); err != nil {
		t.Fatal(err)
	}
	if removed := engine.removals(); len(removed) != 1 {
		t.Fatalf("removed %v while a job was running", removed)
	}
}

func TestImageCleanupNeedsDiskAndRegistry(t *testing.T) {
	engine := &fakeEngine{images: oldBuilds()}
	daemon := cleanupDaemon(t, engine)
	unreadable := errors.New("disk is unreadable")
	daemon.diskPercent = func(string) (float64, error) {
		return 0, unreadable
	}
	if err := daemon.cleanImages(context.Background()); !errors.Is(err, unreadable) {
		t.Fatalf("error = %v, want %v", err, unreadable)
	}

	daemon.registry.Host = ""
	if err := daemon.cleanImages(context.Background()); err != nil {
		t.Fatal(err)
	}
	if removed := engine.removals(); len(removed) != 0 {
		t.Fatalf("removed %v", removed)
	}
}
