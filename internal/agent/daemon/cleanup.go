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
	"time"

	"github.com/mustafanass/uruflow/internal/agent/builder"
	"github.com/mustafanass/uruflow/internal/docker"
	"github.com/mustafanass/uruflow/pkg/logger"
)

const (
	cleanupInterval     = 5 * time.Minute
	cleanupReadTimeout  = 30 * time.Second
	imageRemovalTimeout = 10 * time.Second
	minimumImageAge     = 2 * time.Minute
	highDiskPercent     = 85.0
	lowDiskPercent      = 80.0
)

func (d *Daemon) runImageCleanup() {
	ticker := time.NewTicker(cleanupInterval)
	defer ticker.Stop()
	for {
		select {
		case <-d.stop:
			return
		case <-ticker.C:
		}
		if err := d.cleanImages(context.Background()); err != nil {
			logger.Warn("[AGENT] image cleanup failed: %v", err)
		}
	}
}

func (d *Daemon) cleanImages(ctx context.Context) error {
	registryHost := d.registryHost()
	if registryHost == "" {
		return nil
	}
	readCtx, cancel := context.WithTimeout(ctx, cleanupReadTimeout)
	defer cancel()
	dataRoot, err := d.docker.DataRoot(readCtx)
	if err != nil {
		return err
	}
	started, err := d.diskPercent(dataRoot)
	if err != nil {
		return err
	}
	if started < highDiskPercent {
		return nil
	}

	images, err := d.docker.Images(readCtx)
	if err != nil {
		return err
	}
	used, err := d.docker.UsedImages(readCtx)
	if err != nil {
		return err
	}
	stale := builder.StaleImages(images, used, registryHost, time.Now().Add(-minimumImageAge))

	current := started
	removed := 0
	for _, image := range stale {
		if current <= lowDiskPercent {
			break
		}
		idle, err := d.removeImageWhenIdle(ctx, image)
		if !idle {
			logger.Info("[AGENT] image cleanup paused after %d image(s): a job is running", removed)
			return nil
		}
		if err != nil {
			logger.Warn("[AGENT] image cleanup: %v", err)
			continue
		}
		removed++
		current, err = d.diskPercent(dataRoot)
		if err != nil {
			return err
		}
	}

	if current > lowDiskPercent {
		logger.Warn("[AGENT] image cleanup removed %d image(s), disk is still %.0f%% full; check the Docker build cache", removed, current)
		return nil
	}
	logger.Info("[AGENT] image cleanup removed %d image(s), disk went from %.0f%% to %.0f%%", removed, started, current)
	return nil
}

func (d *Daemon) removeImageWhenIdle(ctx context.Context, image docker.Image) (bool, error) {
	d.jobMu.Lock()
	defer d.jobMu.Unlock()
	if len(d.jobs) > 0 {
		return false, nil
	}
	removeCtx, cancel := context.WithTimeout(ctx, imageRemovalTimeout)
	defer cancel()
	return true, d.docker.RemoveImage(removeCtx, image)
}
