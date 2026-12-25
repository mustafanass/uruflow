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
	"testing"

	"github.com/mustafanass/uruflow/internal/ufp"
)

func TestCheckResultsStayUntilTheServerStoresThem(t *testing.T) {
	var queue checkQueue
	for range ufp.MaxCheckResults + 10 {
		queue.record(ufp.CheckResult{Project: "shop", Outcome: ufp.CheckPassed})
	}
	if sent := queue.next(); sent != nil {
		t.Fatalf("%d results were sent without a server that asked for them", len(sent))
	}

	if first := queue.configure([]ufp.ServiceCheck{{Project: "shop"}}); !first {
		t.Fatal("the first list of checks did not start a round")
	}
	if again := queue.configure([]ufp.ServiceCheck{{Project: "shop"}, {Project: "blog"}}); again {
		t.Fatal("a changed list started an extra round")
	}
	batch := queue.next()
	if len(batch) != ufp.MaxCheckResults || batch[0].Sequence != 1 {
		t.Fatalf("first batch has %d results from %d", len(batch), batch[0].Sequence)
	}

	queue.disconnect()
	if sent := queue.next(); sent != nil {
		t.Fatalf("%d results were sent without a connection", len(sent))
	}
	queue.configure([]ufp.ServiceCheck{{Project: "shop"}})
	if repeated := queue.next(); len(repeated) != ufp.MaxCheckResults || repeated[0].Sequence != 1 {
		t.Fatalf("unconfirmed results were lost: %d from %d", len(repeated), repeated[0].Sequence)
	}

	queue.confirm(batch[len(batch)-1].Sequence)
	if rest := queue.next(); len(rest) != 10 || rest[0].Sequence != ufp.MaxCheckResults+1 {
		t.Fatalf("remaining results = %+v", rest)
	}
	queue.confirm(ufp.MaxCheckResults + 10)
	if rest := queue.next(); len(rest) != 0 {
		t.Fatalf("stored results are still waiting: %+v", rest)
	}
}

func TestCheckResultsAreBoundedWhileTheServerIsAway(t *testing.T) {
	var queue checkQueue
	for range maxPendingResults + 25 {
		queue.record(ufp.CheckResult{Project: "shop"})
	}
	if len(queue.pending) != maxPendingResults || queue.pending[0].Sequence != 26 {
		t.Fatalf("queue keeps %d results from %d", len(queue.pending), queue.pending[0].Sequence)
	}
}
