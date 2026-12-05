package simtest

import (
	"fmt"
	"testing"
)

// fakeSim 是一个可预测的假模拟：状态是 {step, seen}，每步 +1 并记录收到的命令。
type fakeSim struct {
	step int
	seen []string
}

func (f *fakeSim) Step(commands []Command) error {
	f.step++
	for _, c := range commands {
		f.seen = append(f.seen, fmt.Sprintf("%d:%s", c.At, c.Kind))
	}
	return nil
}

func (f *fakeSim) Snapshot() (any, error) {
	state := map[string]any{"step": f.step, "seen": f.seen}
	return marshalToAny(state)
}

func TestRunCapturesCheckpoints(t *testing.T) {
	sc := &Scenario{
		Name:  "t",
		Seed:  1,
		Steps: 4,
		Commands: []Command{
			{At: 0, Kind: "place"},
			{At: 2, Kind: "speed"},
		},
		Checkpoints: []Checkpoint{
			{Step: 0, State: mustJSON(t, `{"step": 0}`)},
			{Step: 2, State: mustJSON(t, `{"step": 2}`)},
			{Step: 4, State: mustJSON(t, `{"step": 4}`)},
		},
	}
	sim := &fakeSim{}
	got, err := Run(sc, sim)
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 3 || got[0].Step != 0 || got[1].Step != 2 || got[2].Step != 4 {
		t.Fatalf("采样步不对: %+v", got)
	}
	if sim.step != 4 {
		t.Fatalf("推进了 %d 步, want 4", sim.step)
	}
	// 命令在正确的步注入。
	want := []string{"0:place", "2:speed"}
	if fmt.Sprint(sim.seen) != fmt.Sprint(want) {
		t.Fatalf("命令注入 = %v, want %v", sim.seen, want)
	}
}

func TestRunCommandAtLastStepBoundary(t *testing.T) {
	// at 指最后一步（Steps-1）的命令应被注入；at==Steps 越界由 Validate 拦。
	sc := &Scenario{
		Name:     "t",
		Seed:     1,
		Steps:    1,
		Commands: []Command{{At: 0, Kind: "end"}},
	}
	sim := &fakeSim{}
	if _, err := Run(sc, sim); err != nil {
		t.Fatal(err)
	}
	if fmt.Sprint(sim.seen) != "[0:end]" {
		t.Fatalf("命令注入 = %v", sim.seen)
	}
	bad := &Scenario{Name: "t", Seed: 1, Steps: 1, Commands: []Command{{At: 1, Kind: "x"}}}
	if _, err := Run(bad, &fakeSim{}); err == nil {
		t.Fatal("at==Steps 应报错")
	}
}

func TestCompareCheckpoints(t *testing.T) {
	want := []Checkpoint{
		{Step: 0, State: mustJSON(t, `{"step": 0}`)},
		{Step: 2, State: mustJSON(t, `{"step": 2}`)},
	}
	good := []Capture{
		{Step: 0, State: mustJSON(t, `{"step": 0}`)},
		{Step: 2, State: mustJSON(t, `{"step": 2}`)},
	}
	if diffs := CompareCheckpoints(want, good, nil); len(diffs) != 0 {
		t.Fatalf("一致快照应无差异: %s", FormatDiffs(diffs))
	}

	// 状态差异带 step 前缀。
	bad := []Capture{
		{Step: 0, State: mustJSON(t, `{"step": 0}`)},
		{Step: 2, State: mustJSON(t, `{"step": 3}`)},
	}
	diffs := CompareCheckpoints(want, bad, nil)
	if len(diffs) != 1 || diffs[0].Path != "checkpoint(step=2).step" {
		t.Fatalf("差异路径应带 step 前缀: %+v", diffs)
	}

	// 缺步 / 多步。
	diffs = CompareCheckpoints(want, good[:1], nil)
	found := false
	for _, d := range diffs {
		if d.Reason == "缺少该步快照" && d.Path == "checkpoint(step=2)" {
			found = true
		}
	}
	if !found {
		t.Fatalf("缺步未报: %s", FormatDiffs(diffs))
	}
	diffs = CompareCheckpoints(want[:1], good, nil)
	found = false
	for _, d := range diffs {
		if d.Reason == "多出该步快照" && d.Path == "checkpoint(step=2)" {
			found = true
		}
	}
	if !found {
		t.Fatalf("多步未报: %s", FormatDiffs(diffs))
	}
}
