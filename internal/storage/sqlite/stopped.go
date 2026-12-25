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

package sqlite

import "github.com/mustafanass/uruflow/internal/models"

func (s *Store) SaveStoppedServices(services []models.StoppedService) error {
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()

	for _, service := range services {
		if _, err := tx.Exec(`
			INSERT INTO stopped_services (agent_id, project, service, stopped_at) VALUES (?, ?, ?, ?)
			ON CONFLICT(agent_id, project, service) DO UPDATE SET stopped_at = excluded.stopped_at`,
			service.AgentID, service.Project, service.Service, service.StoppedAt); err != nil {
			return err
		}
	}
	return tx.Commit()
}

func (s *Store) ListStoppedServices() ([]models.StoppedService, error) {
	rows, err := s.db.Query(`SELECT agent_id, project, service, stopped_at FROM stopped_services`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	services := make([]models.StoppedService, 0)
	for rows.Next() {
		var service models.StoppedService
		if err := rows.Scan(&service.AgentID, &service.Project, &service.Service, &service.StoppedAt); err != nil {
			return nil, err
		}
		services = append(services, service)
	}
	return services, rows.Err()
}

func (s *Store) DeleteStoppedService(service models.StoppedService) error {
	_, err := s.db.Exec(`DELETE FROM stopped_services WHERE agent_id = ? AND project = ? AND service = ?`,
		service.AgentID, service.Project, service.Service)
	return err
}

func (s *Store) DeleteStoppedServices(project string) error {
	_, err := s.db.Exec(`DELETE FROM stopped_services WHERE project = ?`, project)
	return err
}
