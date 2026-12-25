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
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"time"
)

const missingReference = "<none>"

type Auth struct {
	Username      string `json:"username"`
	Password      string `json:"password"`
	ServerAddress string `json:"serveraddress"`
}

type pullProgress struct {
	Status string `json:"status"`
	Error  string `json:"error"`
}

type imageDetails struct {
	RepoDigests []string `json:"RepoDigests"`
}

type Image struct {
	ID        string
	Tags      []string
	Digests   []string
	CreatedAt time.Time
}

type imageEntry struct {
	ID          string   `json:"Id"`
	RepoTags    []string `json:"RepoTags"`
	RepoDigests []string `json:"RepoDigests"`
	Created     int64    `json:"Created"`
}

func (c *Client) Images(ctx context.Context) ([]Image, error) {
	var entries []imageEntry
	if err := c.get(ctx, "/images/json", &entries); err != nil {
		return nil, fmt.Errorf("list images: %w", err)
	}

	images := make([]Image, 0, len(entries))
	for _, entry := range entries {
		images = append(images, Image{
			ID:        entry.ID,
			Tags:      presentReferences(entry.RepoTags),
			Digests:   presentReferences(entry.RepoDigests),
			CreatedAt: time.Unix(entry.Created, 0),
		})
	}
	return images, nil
}

func (c *Client) UsedImages(ctx context.Context) (map[string]bool, error) {
	var entries []listEntry
	if err := c.get(ctx, "/containers/json?all=true", &entries); err != nil {
		return nil, fmt.Errorf("list images in use: %w", err)
	}

	used := make(map[string]bool, len(entries)*2)
	for _, entry := range entries {
		used[entry.ImageID] = true
		used[entry.Image] = true
	}
	return used, nil
}

func (c *Client) RemoveImage(ctx context.Context, image Image) error {
	for _, reference := range slices.Concat(image.Tags, image.Digests) {
		err := c.delete(ctx, "/images/"+url.PathEscape(reference))
		if err != nil && !errors.Is(err, ErrNotFound) {
			return fmt.Errorf("remove image %s: %w", reference, err)
		}
	}
	return nil
}

func presentReferences(references []string) []string {
	present := make([]string, 0, len(references))
	for _, reference := range references {
		if !strings.HasPrefix(reference, missingReference) {
			present = append(present, reference)
		}
	}
	return present
}

func (c *Client) Pull(ctx context.Context, image string, auth *Auth, onProgress func(string)) error {
	repository, tag := SplitTag(image)

	query := url.Values{}
	query.Set("fromImage", repository)
	query.Set("tag", tag)

	headers := map[string]string{}
	if auth != nil {
		encoded, err := json.Marshal(auth)
		if err != nil {
			return err
		}
		headers["X-Registry-Auth"] = base64.URLEncoding.EncodeToString(encoded)
	}

	response, err := c.do(ctx, http.MethodPost, "/images/create?"+query.Encode(), nil, headers)
	if err != nil {
		return err
	}
	defer response.Body.Close()

	decoder := json.NewDecoder(response.Body)
	for {
		var progress pullProgress
		if err := decoder.Decode(&progress); err != nil {
			if err == io.EOF {
				break
			}
			return fmt.Errorf("pull %s: decode progress: %w", image, err)
		}
		if progress.Error != "" {
			return fmt.Errorf("pull %s: %s", image, progress.Error)
		}
		if onProgress != nil && progress.Status != "" {
			onProgress(progress.Status)
		}
	}

	return nil
}

func (c *Client) HasImage(ctx context.Context, image string) bool {
	return c.get(ctx, "/images/"+url.PathEscape(image)+"/json", nil) == nil
}

func (c *Client) ImageDigest(ctx context.Context, image string) (string, error) {
	var details imageDetails
	if err := c.get(ctx, "/images/"+url.PathEscape(image)+"/json", &details); err != nil {
		return "", err
	}
	if len(details.RepoDigests) == 0 {
		return "", fmt.Errorf("docker image %s has no repository digest", image)
	}
	return details.RepoDigests[0], nil
}

func SplitTag(image string) (repository, tag string) {
	if separator := strings.LastIndex(image, "@"); separator >= 0 {
		return image[:separator], image[separator+1:]
	}
	separator := strings.LastIndex(image, ":")
	if separator < 0 || strings.Contains(image[separator+1:], "/") {
		return image, "latest"
	}
	return image[:separator], image[separator+1:]
}
