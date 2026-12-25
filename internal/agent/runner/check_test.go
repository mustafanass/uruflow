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

package runner

import (
	"context"
	"errors"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/mustafanass/uruflow/internal/docker"
	"github.com/mustafanass/uruflow/internal/ufp"
)

func TestCheckReportsWhatAServiceAnswers(t *testing.T) {
	status := http.StatusOK
	server := httptest.NewServer(http.HandlerFunc(func(response http.ResponseWriter, _ *http.Request) {
		response.WriteHeader(status)
	}))
	defer server.Close()
	engine := &fakeEngine{endpoint: server.Listener.Addr().String()}
	check := ufp.ServiceCheck{Project: "shop", Service: "api", Type: ufp.CheckHTTP, Scheme: "http", Path: "/health?token=private", Port: 80, Timeout: time.Second}

	result, reported, err := New(engine, nil).Check(context.Background(), check)
	if err != nil || !reported || result.Outcome != ufp.CheckPassed || result.LatencyMS < 1 || result.Error != "" {
		t.Fatalf("answering service = %+v, %t, %v", result, reported, err)
	}
	if result.Project != "shop" || result.Service != "api" || time.Since(time.Unix(result.CheckedAt, 0)) > time.Minute {
		t.Fatalf("result does not name its service and time: %+v", result)
	}

	status = http.StatusServiceUnavailable
	result, _, _ = New(engine, nil).Check(context.Background(), check)
	if result.Outcome != ufp.CheckFailed || result.Error != "Answered with HTTP status 503" || result.LatencyMS != 0 {
		t.Fatalf("failing service = %+v", result)
	}

	server.Close()
	result, _, _ = New(engine, nil).Check(context.Background(), check)
	if result.Outcome != ufp.CheckFailed || result.Error != "Connection refused" {
		t.Fatalf("closed service = %+v", result)
	}
}

func TestCheckNamesASlowAnswerWithoutItsAddress(t *testing.T) {
	release := make(chan struct{})
	server := httptest.NewServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {
		<-release
	}))
	defer server.Close()
	defer close(release)
	engine := &fakeEngine{endpoint: server.Listener.Addr().String()}
	check := ufp.ServiceCheck{Project: "shop", Type: ufp.CheckHTTP, Scheme: "http", Path: "/health?token=private", Timeout: 50 * time.Millisecond}
	result, reported, err := New(engine, nil).Check(context.Background(), check)
	if err != nil || !reported || result.Error != "No answer within 50ms" {
		t.Fatalf("slow service = %+v, %t, %v", result, reported, err)
	}
	check.Scheme = "unknown"
	result, _, _ = New(engine, nil).Check(context.Background(), check)
	if result.Outcome != ufp.CheckFailed || strings.Contains(result.Error, "private") {
		t.Fatalf("error exposes the checked path: %+v", result)
	}
}

func TestCheckReadsPortsAndDockerHealth(t *testing.T) {
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer listener.Close()
	engine := &fakeEngine{endpoint: listener.Addr().String()}
	result, _, _ := New(engine, nil).Check(context.Background(), ufp.ServiceCheck{Type: ufp.CheckTCP, Timeout: time.Second})
	if result.Outcome != ufp.CheckPassed || result.LatencyMS < 1 {
		t.Fatalf("open port = %+v", result)
	}

	cases := []struct {
		health   string
		outcome  ufp.CheckOutcome
		reported bool
	}{
		{docker.HealthHealthy, ufp.CheckPassed, true},
		{docker.HealthUnhealthy, ufp.CheckFailed, true},
		{"starting", "", false},
	}
	for _, test := range cases {
		engine.state = &docker.State{Status: docker.StateRunning, Health: test.health}
		result, reported, err := New(engine, nil).Check(context.Background(), ufp.ServiceCheck{Type: ufp.CheckCommand})
		if err != nil || reported != test.reported || result.Outcome != test.outcome || result.LatencyMS != 0 {
			t.Fatalf("docker health %s = %+v, %t, %v", test.health, result, reported, err)
		}
	}
}

func TestCheckSeparatesAStoppedContainerFromAnUnknownOne(t *testing.T) {
	check := ufp.ServiceCheck{Type: ufp.CheckTCP, Timeout: time.Second}
	stopped := &fakeEngine{state: &docker.State{Status: docker.StateExited}}
	if result, reported, err := New(stopped, nil).Check(context.Background(), check); err != nil || !reported || result.Outcome != ufp.CheckNotRunning {
		t.Fatalf("stopped container = %+v, %t, %v", result, reported, err)
	}
	missing := &fakeEngine{stateErr: docker.ErrNotFound}
	if result, reported, err := New(missing, nil).Check(context.Background(), check); err != nil || !reported || result.Outcome != ufp.CheckNotRunning {
		t.Fatalf("missing container = %+v, %t, %v", result, reported, err)
	}
	busy := &fakeEngine{stateErr: errors.New("docker did not answer")}
	if _, reported, err := New(busy, nil).Check(context.Background(), check); err == nil || reported {
		t.Fatalf("a silent docker became a result: %t, %v", reported, err)
	}
}

func TestCheckWaitsForTheStartPeriodBeforeReportingAFailure(t *testing.T) {
	engine := &fakeEngine{state: &docker.State{Status: docker.StateRunning, StartedAt: time.Now().Add(-time.Minute)}}
	check := ufp.ServiceCheck{Type: ufp.CheckTCP, Timeout: time.Second, StartPeriod: 5 * time.Minute}
	if result, reported, err := New(engine, nil).Check(context.Background(), check); err != nil || reported {
		t.Fatalf("starting service = %+v, %t, %v", result, reported, err)
	}
	engine.state.StartedAt = time.Now().Add(-10 * time.Minute)
	if result, reported, _ := New(engine, nil).Check(context.Background(), check); !reported || result.Outcome != ufp.CheckFailed {
		t.Fatalf("started service = %+v, %t", result, reported)
	}
}
