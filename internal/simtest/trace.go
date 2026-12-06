package simtest

import (
	"bytes"
	"encoding/json"
	"fmt"
	"math"
	"os"
	"path/filepath"
	"sort"
	"strconv"
)

// Scenario 是一条命令脚本（场景 trace，计划 §P2.6）：同 seed 同命令序列，
// Go 与 TS 必须在每个 checkpoint 给出同一状态。
//
// P2.6 合同「场景 JSON」表的元数据字段（Note/TSRev/Frame/StartSeconds/
// RealSecondsPerStep）是 additive 扩展：老场景缺这些键照常解析，LoadScenario
// 的 DisallowUnknownFields 语义不变（TS 不得输出本表以外的键）。
type Scenario struct {
	Name string `json:"name"`
	// Note 是这条场景的语义摘要（人读的注释，不参与比对）。
	Note string `json:"note,omitempty"`
	// TSRev 是语料生成时 ../tiny-town 的 git rev（对拍时与 Go 侧 pin 的值核对）。
	TSRev string `json:"tsRev,omitempty"`
	// Frame 是地图帧（TS TileFrame，合同固定 {cols:32, rows:40}）；缺省 nil。
	Frame *ScenarioFrame `json:"frame,omitempty"`
	Seed  int64          `json:"seed"`
	// StartSeconds 是开局游戏秒数，缺省 0。
	StartSeconds float64 `json:"startSeconds,omitempty"`
	// RealSecondsPerStep 是每步喂给 input.realSeconds 的现实秒数（合同必带键：
	// 序列化恒输出，读取端不强求老场景带上）。
	RealSecondsPerStep float64      `json:"realSecondsPerStep"`
	Steps              int          `json:"steps"`
	Commands           []Command    `json:"commands"`
	Checkpoints        []Checkpoint `json:"checkpoints"`
}

// ScenarioFrame 是场景的地图帧（合同 `*struct{Cols, Rows}`，具名化不改 JSON 形状）。
type ScenarioFrame struct {
	Cols int `json:"cols"`
	Rows int `json:"rows"`
}

// Command 是一条注入命令：扁平 JSON 对象，`at` 是注入步，`kind` 是命令名，
// 其余字段原样进 Args（参数形状由各 kind 的语义决定，基座不解释）。
type Command struct {
	At   int
	Kind string
	Args map[string]any
}

// Checkpoint 是某一步的期望状态快照（state 为任意 JSON 值，通常为对象）。
type Checkpoint struct {
	Step  int `json:"step"`
	State any `json:"state"`
}

// UnmarshalJSON 解析扁平命令对象（at/kind 提出，其余进 Args）。
func (c *Command) UnmarshalJSON(data []byte) error {
	var m map[string]any
	if err := decodeUseNumber(data, &m); err != nil {
		return err
	}
	at, ok := m["at"]
	if !ok {
		return fmt.Errorf("命令缺少 at")
	}
	atN, err := anyToInt(at)
	if err != nil {
		return fmt.Errorf("命令的 at 不是整数: %w", err)
	}
	kind, ok := m["kind"].(string)
	if !ok || kind == "" {
		return fmt.Errorf("命令缺少 kind")
	}
	delete(m, "at")
	delete(m, "kind")
	c.At, c.Kind, c.Args = atN, kind, m
	return nil
}

// MarshalJSON 把命令展平回扁平对象。
func (c Command) MarshalJSON() ([]byte, error) {
	if c.Kind == "" {
		return nil, fmt.Errorf("命令缺少 kind")
	}
	m := make(map[string]any, len(c.Args)+2)
	for k, v := range c.Args {
		if k == "at" || k == "kind" {
			return nil, fmt.Errorf("命令参数不能用保留名 %q", k)
		}
		m[k] = v
	}
	m["at"], m["kind"] = c.At, c.Kind
	return json.Marshal(m)
}

// UnmarshalJSON 解析 checkpoint（step + state）。
func (k *Checkpoint) UnmarshalJSON(data []byte) error {
	var m map[string]any
	if err := decodeUseNumber(data, &m); err != nil {
		return err
	}
	step, ok := m["step"]
	if !ok {
		return fmt.Errorf("checkpoint 缺少 step")
	}
	stepN, err := anyToInt(step)
	if err != nil {
		return fmt.Errorf("checkpoint 的 step 不是整数: %w", err)
	}
	state, ok := m["state"]
	if !ok {
		return fmt.Errorf("checkpoint 缺少 state")
	}
	k.Step, k.State = stepN, state
	return nil
}

// LoadScenario 读取并严格解析一条场景 trace。
func LoadScenario(path string) (*Scenario, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, fmt.Errorf("simtest: 读取场景 %s: %w", path, err)
	}
	dec := json.NewDecoder(bytes.NewReader(data))
	dec.DisallowUnknownFields()
	var sc Scenario
	if err := dec.Decode(&sc); err != nil {
		return nil, fmt.Errorf("simtest: 解析场景 %s: %w", path, err)
	}
	if err := sc.Validate(); err != nil {
		return nil, fmt.Errorf("simtest: 场景 %s 不合法: %w", path, err)
	}
	return &sc, nil
}

// LoadScenarios 读取目录下全部 *.json 场景（按文件名排序）。
func LoadScenarios(dir string) ([]*Scenario, error) {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil, fmt.Errorf("simtest: 列取场景目录 %s: %w", dir, err)
	}
	var names []string
	for _, e := range entries {
		if !e.IsDir() && filepath.Ext(e.Name()) == ".json" {
			names = append(names, e.Name())
		}
	}
	sort.Strings(names)
	scenarios := make([]*Scenario, 0, len(names))
	for _, name := range names {
		sc, err := LoadScenario(filepath.Join(dir, name))
		if err != nil {
			return nil, err
		}
		scenarios = append(scenarios, sc)
	}
	return scenarios, nil
}

// Validate 校验场景自洽：步数非负、命令注入步在 [0, Steps)、
// checkpoint 的 step 在 [0, Steps] 且严格升序。
func (sc *Scenario) Validate() error {
	if sc.Seed == 0 && sc.Name == "" {
		return fmt.Errorf("name 与 seed 不能同时为空")
	}
	if sc.Steps < 0 {
		return fmt.Errorf("steps 不能为负: %d", sc.Steps)
	}
	for i, c := range sc.Commands {
		if c.At < 0 || c.At >= sc.Steps {
			return fmt.Errorf("commands[%d].at=%d 超出 [0, %d)", i, c.At, sc.Steps)
		}
		if c.Kind == "" {
			return fmt.Errorf("commands[%d] 缺少 kind", i)
		}
	}
	prev := -1
	for i, k := range sc.Checkpoints {
		if k.Step < 0 || k.Step > sc.Steps {
			return fmt.Errorf("checkpoints[%d].step=%d 超出 [0, %d]", i, k.Step, sc.Steps)
		}
		if k.Step <= prev {
			return fmt.Errorf("checkpoints[%d].step=%d 未严格升序", i, k.Step)
		}
		prev = k.Step
	}
	return nil
}

// decodeUseNumber 解析 JSON 到 v，数字保留为 json.Number（整数不丢精度）。
func decodeUseNumber(data []byte, v any) error {
	dec := json.NewDecoder(bytes.NewReader(data))
	dec.UseNumber()
	if err := dec.Decode(v); err != nil {
		return err
	}
	return nil
}

// anyToInt 把 JSON 数字收口成 int。
func anyToInt(v any) (int, error) {
	switch x := v.(type) {
	case json.Number:
		i, err := strconv.ParseInt(x.String(), 10, 64)
		if err != nil {
			return 0, err
		}
		return int(i), nil
	case float64:
		if x != math.Trunc(x) {
			return 0, fmt.Errorf("%v 不是整数", x)
		}
		return int(x), nil
	case int:
		return x, nil
	default:
		return 0, fmt.Errorf("%T 不是数字", v)
	}
}
