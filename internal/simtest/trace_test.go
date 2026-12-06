package simtest

import (
	"bytes"
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
)

const miniScenario = `{
  "name": "seed-42-30days",
  "seed": 42,
  "steps": 4,
  "commands": [
    {"at": 1, "kind": "place", "building": "lumber-camp", "tile": [3, 4]},
    {"at": 3, "kind": "speed", "value": 2}
  ],
  "checkpoints": [
    {"step": 0, "state": {"resources": {"wood": 0}}},
    {"step": 4, "state": {"resources": {"wood": 5}}}
  ]
}`

func TestLoadScenario(t *testing.T) {
	sc, err := LoadScenario(writeTemp(t, "scene.json", miniScenario))
	if err != nil {
		t.Fatalf("LoadScenario: %v", err)
	}
	if sc.Name != "seed-42-30days" || sc.Seed != 42 || sc.Steps != 4 {
		t.Fatalf("头部解析不对: %+v", sc)
	}
	c := sc.Commands[0]
	if c.At != 1 || c.Kind != "place" {
		t.Fatalf("命令解析不对: %+v", c)
	}
	if b, _ := c.Args["building"].(string); b != "lumber-camp" {
		t.Fatalf("扁平参数丢失: %+v", c.Args)
	}
	if _, ok := c.Args["at"]; ok {
		t.Fatal("at 不应进 Args")
	}
	if sc.Checkpoints[1].Step != 4 {
		t.Fatalf("checkpoint 解析不对: %+v", sc.Checkpoints[1])
	}
}

func TestCommandRoundTrip(t *testing.T) {
	var c Command
	data := []byte(`{"at": 2, "kind": "speed", "value": 2}`)
	if err := json.Unmarshal(data, &c); err != nil {
		t.Fatal(err)
	}
	out, err := json.Marshal(c)
	if err != nil {
		t.Fatal(err)
	}
	var c2 Command
	if err := json.Unmarshal(out, &c2); err != nil {
		t.Fatalf("回环解析: %v (%s)", err, out)
	}
	if c2.At != 2 || c2.Kind != "speed" {
		t.Fatalf("回环后 = %+v", c2)
	}
	if v, ok := c2.Args["value"].(json.Number); !ok || v.String() != "2" {
		t.Fatalf("回环后参数 = %+v", c2.Args)
	}
}

// TestScenarioRoundTrip 钉死序列化形状：marshal 出的必须是可被严格解析读回的
// 小写扁平 JSON（Checkpoint 曾漏 json 标签导致 "Step"/"State" 大写断往返）。
func TestScenarioRoundTrip(t *testing.T) {
	sc := &Scenario{
		Name:  "x",
		Seed:  1,
		Steps: 2,
		Commands: []Command{
			{At: 0, Kind: "k", Args: map[string]any{"v": 1}},
		},
		Checkpoints: []Checkpoint{
			{Step: 0, State: mustJSON(t, `{"a": 1}`)},
			{Step: 2, State: mustJSON(t, `{"a": 2}`)},
		},
	}
	data, err := json.Marshal(sc)
	if err != nil {
		t.Fatal(err)
	}
	if bytes.Contains(data, []byte(`"Step"`)) || bytes.Contains(data, []byte(`"State"`)) {
		t.Fatalf("序列化出现大写键: %s", data)
	}
	var back Scenario
	dec := json.NewDecoder(bytes.NewReader(data))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&back); err != nil {
		t.Fatalf("严格解析读回失败: %v (%s)", err, data)
	}
	if back.Checkpoints[1].Step != 2 || back.Commands[0].Kind != "k" {
		t.Fatalf("回环后 = %+v", back)
	}
}

// TestScenarioMetadataRoundTrip 钉死 P2.6 合同的元数据字段形状：解析 + 序列化
// 往返后逐项一致；realSecondsPerStep 是必带键（0 也要输出），note/tsRev 缺省省略。
func TestScenarioMetadataRoundTrip(t *testing.T) {
	raw := `{
  "name": "seed-20261113-30d",
  "note": "30 游戏日全链路",
  "tsRev": "6c3e64d",
  "frame": {"cols": 32, "rows": 40},
  "seed": 20261113,
  "startSeconds": 120.5,
  "realSecondsPerStep": 2.4,
  "steps": 1,
  "commands": [],
  "checkpoints": []
}`
	sc, err := LoadScenario(writeTemp(t, "meta.json", raw))
	if err != nil {
		t.Fatalf("LoadScenario: %v", err)
	}
	if sc.Note != "30 游戏日全链路" || sc.TSRev != "6c3e64d" {
		t.Fatalf("note/tsRev 解析不对: %+v", sc)
	}
	if sc.Frame == nil || sc.Frame.Cols != 32 || sc.Frame.Rows != 40 {
		t.Fatalf("frame 解析不对: %+v", sc.Frame)
	}
	if sc.StartSeconds != 120.5 || sc.RealSecondsPerStep != 2.4 {
		t.Fatalf("startSeconds/realSecondsPerStep 解析不对: %+v", sc)
	}
	out, err := json.Marshal(sc)
	if err != nil {
		t.Fatal(err)
	}
	for _, key := range []string{`"note"`, `"tsRev"`, `"frame"`, `"startSeconds"`, `"realSecondsPerStep"`} {
		if !bytes.Contains(out, []byte(key)) {
			t.Fatalf("序列化缺键 %s: %s", key, out)
		}
	}
	var back Scenario
	dec := json.NewDecoder(bytes.NewReader(out))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&back); err != nil {
		t.Fatalf("严格解析读回失败: %v (%s)", err, out)
	}
	if back.Note != sc.Note || back.TSRev != sc.TSRev || back.StartSeconds != sc.StartSeconds ||
		back.RealSecondsPerStep != sc.RealSecondsPerStep ||
		back.Frame == nil || *back.Frame != *sc.Frame {
		t.Fatalf("回环后 = %+v", back)
	}

	// 老场景（没有元数据键）照常解析；realSecondsPerStep 是必带键，序列化恒输出。
	old, err := LoadScenario(writeTemp(t, "old.json", miniScenario))
	if err != nil {
		t.Fatalf("老场景 LoadScenario: %v", err)
	}
	oldOut, err := json.Marshal(old)
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Contains(oldOut, []byte(`"realSecondsPerStep"`)) {
		t.Fatalf("realSecondsPerStep 序列化恒输出: %s", oldOut)
	}
	if bytes.Contains(oldOut, []byte(`"note"`)) || bytes.Contains(oldOut, []byte(`"tsRev"`)) ||
		bytes.Contains(oldOut, []byte(`"frame"`)) {
		t.Fatalf("缺省元数据应省略: %s", oldOut)
	}
}

func TestCommandReservedArgs(t *testing.T) {
	c := Command{Kind: "x", Args: map[string]any{"at": 1}}
	if _, err := json.Marshal(c); err == nil {
		t.Fatal("参数名 at 应拒绝")
	}
}

func TestScenarioValidate(t *testing.T) {
	cases := map[string]string{
		"at 越界":         `{"name":"x","seed":1,"steps":2,"commands":[{"at":2,"kind":"k"}],"checkpoints":[]}`,
		"checkpoint 越界": `{"name":"x","seed":1,"steps":2,"commands":[],"checkpoints":[{"step":3,"state":{}}]}`,
		"checkpoint 乱序": `{"name":"x","seed":1,"steps":4,"commands":[],"checkpoints":[{"step":2,"state":{}},{"step":1,"state":{}}]}`,
		"缺 kind":        `{"name":"x","seed":1,"steps":2,"commands":[{"at":1}],"checkpoints":[]}`,
		"缺 state":       `{"name":"x","seed":1,"steps":2,"commands":[],"checkpoints":[{"step":1}]}`,
		"未知字段":          `{"name":"x","seed":1,"steps":2,"commands":[],"checkpoints":[],"bogus":1}`,
	}
	for name, raw := range cases {
		if _, err := LoadScenario(writeTemp(t, "bad.json", raw)); err == nil {
			t.Errorf("%s: 应报错", name)
		}
	}
}

func TestLoadScenariosDir(t *testing.T) {
	dir := t.TempDir()
	for name, raw := range map[string]string{
		"a.json": miniScenario,
		"b.json": `{"name":"y","seed":2,"steps":1,"commands":[],"checkpoints":[]}`,
	} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(raw), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.WriteFile(filepath.Join(dir, "notes.txt"), []byte("x"), 0o644); err != nil {
		t.Fatal(err)
	}
	list, err := LoadScenarios(dir)
	if err != nil {
		t.Fatal(err)
	}
	if len(list) != 2 || list[0].Name != "seed-42-30days" || list[1].Name != "y" {
		t.Fatalf("目录加载 = %+v", list)
	}
}
