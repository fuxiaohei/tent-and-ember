package simtest

import (
	"testing"
	"time"
)

func TestFakeClock(t *testing.T) {
	start := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	c := NewFakeClock(start)
	if !c.Now().Equal(start) {
		t.Fatalf("初始时间 = %v, want %v", c.Now(), start)
	}
	c.Advance(90 * time.Second)
	if got := c.Now(); !got.Equal(start.Add(90 * time.Second)) {
		t.Fatalf("Advance 后 = %v", got)
	}
	c.Set(start)
	if !c.Now().Equal(start) {
		t.Fatalf("Set 后 = %v", c.Now())
	}
}

func TestStepperDeterministic(t *testing.T) {
	start := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	newRun := func() []time.Time {
		s := NewStepper(start, 100*time.Millisecond)
		var times []time.Time
		for i := 0; i < 3; i++ {
			s.Advance()
			times = append(times, s.Now())
		}
		return times
	}
	a, b := newRun(), newRun()
	for i := range a {
		if !a[i].Equal(b[i]) {
			t.Fatalf("第 %d 步时间线不一致: %v vs %v", i, a[i], b[i])
		}
	}
	s := NewStepper(start, time.Second)
	s.AdvanceN(5)
	if want := start.Add(5 * time.Second); !s.Now().Equal(want) {
		t.Fatalf("AdvanceN(5) 后 = %v, want %v", s.Now(), want)
	}
	s.AdvanceN(-1) // 负步数视为 0
	if want := start.Add(5 * time.Second); !s.Now().Equal(want) {
		t.Fatalf("AdvanceN(-1) 改变了时间: %v", s.Now())
	}
	if s.Step() != time.Second {
		t.Fatalf("Step() = %v", s.Step())
	}
}

func TestStepperRejectsNonPositiveStep(t *testing.T) {
	defer func() {
		if recover() == nil {
			t.Fatal("步长 0 应 panic")
		}
	}()
	NewStepper(time.Now(), 0)
}
