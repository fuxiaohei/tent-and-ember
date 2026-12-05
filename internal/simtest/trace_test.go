package simtest

import (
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
	if v, _ := c2.Args["value"].(json.Number); v.String() != "2" {
		t.Fatalf("回环后参数 = %+v", c2.Args)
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
