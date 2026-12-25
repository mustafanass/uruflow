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

package ops

import (
	"time"

	"github.com/mustafanass/uruflow/internal/logic"
	"github.com/mustafanass/uruflow/internal/models"
)

const (
	daySlots         = 48
	daySlotLength    = 30 * time.Minute
	monthSlots       = 30
	monthSlotLength  = 24 * time.Hour
	failureWindow    = 48 * time.Hour
	shownFailures    = 5
	checkHourPadding = time.Hour
)

func (e *Engine) ServiceHealth(service models.ServiceRef, span models.CheckRange) (models.CheckHistory, error) {
	store := e.server.Checks()
	now := time.Now()
	results, err := store.ListCheckResults(service, now.Add(-failureWindow))
	if err != nil {
		return models.CheckHistory{}, err
	}
	history := models.CheckHistory{Failures: logic.CheckFailures(results, shownFailures)}

	if span == models.CheckRangeMonth {
		from := now.Truncate(time.Hour).Add(checkHourPadding - monthSlots*monthSlotLength)
		hours, err := store.ListCheckHours(service, from)
		if err != nil {
			return models.CheckHistory{}, err
		}
		history.SlotSeconds = int64(monthSlotLength.Seconds())
		history.Slots = logic.CheckSlots(hours, from, monthSlotLength, monthSlots)
		return history, nil
	}

	from := now.Truncate(daySlotLength).Add(-(daySlots - 1) * daySlotLength)
	totals := make([]models.CheckTotals, 0, len(results))
	for _, result := range results {
		totals = append(totals, models.TotalsOf(result))
	}
	history.SlotSeconds = int64(daySlotLength.Seconds())
	history.Slots = logic.CheckSlots(totals, from, daySlotLength, daySlots)
	return history, nil
}
