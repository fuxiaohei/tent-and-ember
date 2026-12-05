package simtest

import "fmt"

// Sim 是重放器驱动的最小模拟接口：P2 起由 internal/game 的驱动（driver 移植）
// 适配。Step 恰好推进一步并消费该步命令；Snapshot 返回可与 checkpoint 比较的
// 状态（JSON 形状，通常来自 view() 快照）。
type Sim interface {
	Step(commands []Command) error
	Snapshot() (any, error)
}

// Capture 是重放实际采到的一步快照。
type Capture struct {
	Step  int
	State any
}

// Run 按场景重放 sim：第 k 步（k 从 0 计）先把 At==k 的命令交给 Step，
// 再推进一步。checkpoint 的 step=0 是初始态（未走任何步），step=k>0 是
// 第 k 步推进后的状态。返回按 step 升序的实采快照。
func Run(sc *Scenario, sim Sim) ([]Capture, error) {
	if err := sc.Validate(); err != nil {
		return nil, err
	}
	byStep := make(map[int][]Command, len(sc.Commands))
	for _, c := range sc.Commands {
		byStep[c.At] = append(byStep[c.At], c)
	}
	wantSteps := make(map[int]bool, len(sc.Checkpoints))
	for _, k := range sc.Checkpoints {
		wantSteps[k.Step] = true
	}

	var out []Capture
	capture := func(step int) error {
		state, err := sim.Snapshot()
		if err != nil {
			return fmt.Errorf("simtest: 第 %d 步快照失败: %w", step, err)
		}
		out = append(out, Capture{Step: step, State: state})
		return nil
	}

	if wantSteps[0] {
		if err := capture(0); err != nil {
			return nil, err
		}
	}
	for step := 1; step <= sc.Steps; step++ {
		if err := sim.Step(byStep[step-1]); err != nil {
			return nil, fmt.Errorf("simtest: 第 %d 步推进失败: %w", step-1, err)
		}
		if wantSteps[step] {
			if err := capture(step); err != nil {
				return nil, err
			}
		}
	}
	return out, nil
}

// CompareCheckpoints 把实采快照与期望 checkpoint 逐个比对（规则同 Compare）。
// step 集合不一致也算差异；状态内的差异路径带 step 前缀，便于定位。
func CompareCheckpoints(want []Checkpoint, got []Capture, opts *CompareOptions) []Diff {
	var diffs []Diff
	wi, gi := 0, 0
	for wi < len(want) || gi < len(got) {
		switch {
		case wi < len(want) && gi < len(got) && want[wi].Step == got[gi].Step:
			prefix := fmt.Sprintf("checkpoint(step=%d)", want[wi].Step)
			for _, d := range Compare(want[wi].State, got[gi].State, opts) {
				if d.Path == "" {
					d.Path = prefix
				} else {
					d.Path = prefix + "." + d.Path
				}
				diffs = append(diffs, d)
			}
			wi++
			gi++
		case gi >= len(got) || (wi < len(want) && want[wi].Step < got[gi].Step):
			diffs = append(diffs, Diff{
				Path:   fmt.Sprintf("checkpoint(step=%d)", want[wi].Step),
				Want:   "<有>",
				Got:    "<缺失>",
				Reason: "缺少该步快照",
			})
			wi++
		default:
			diffs = append(diffs, Diff{
				Path:   fmt.Sprintf("checkpoint(step=%d)", got[gi].Step),
				Want:   "<缺失>",
				Got:    "<有>",
				Reason: "多出该步快照",
			})
			gi++
		}
	}
	return diffs
}
