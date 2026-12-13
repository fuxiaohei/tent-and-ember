package world

// save_corpus_test.go（P6.2 真档语料回归）：「旧档可读」验收钉实。
//
// 语料 A 是 v0.2.16 真形态密度（不是最小档）：带建筑工地 / 鱼 / 采集 / 种植园 /
// 多村民，且带两处旧形——caravanPost 是 0.2.7-2 的格子形（无市场键）、
// plantation 无 crop（0.2.13-1 前，读档按莓果补）；v0.4.0 的全部可选键都缺。
// 语料 B 是 0.4.0 全字段实产档（新世界跑几步 Save()）。
// 三关：ParseSave 读 → CreateGameWorld 开局可用 → SerializeSave 往返再读稳定。

import (
	"testing"

	"tiny-town-go/internal/sim"
)

// oldDenseSaveJSON 是 v0.2.16 真形态密度存档。
const oldDenseSaveJSON = `{
  "version": 1,
  "seed": 20261213,
  "name": "旧镇回归",
  "seconds": 259200,
  "props": {
    "trees": [{"col": 3, "row": 3, "left": 2}, {"col": 4, "row": 3, "left": 1}],
    "rocks": [{"col": 5, "row": 5, "left": 3}]
  },
  "cleared": [17, 18],
  "fish": [["8,8", {"stock": 5, "max": 9}], ["9,8", {"stock": 3, "max": 9}]],
  "sites": [
    {"coord": {"col": 8, "row": 8}, "building": "base-camp", "stage": "finished", "workers": []},
    {"coord": {"col": 10, "row": 8}, "building": "plantation", "stage": "finished", "workers": [{"id": 0}]},
    {"coord": {"col": 11, "row": 8}, "building": "residence", "stage": "construction", "workers": []}
  ],
  "caravanPost": {"col": 14, "row": 9},
  "roads": [{"a": {"col": 8, "row": 8}, "b": {"col": 9, "row": 8}}],
  "harvests": [{"coord": {"col": 3, "row": 3}, "site": {"col": 8, "row": 8}, "left": 1, "state": "grown"}],
  "plantations": [
    {"coord": {"col": 10, "row": 8}, "fields": [{"coord": {"col": 12, "row": 8}, "stage": 1}, {"coord": {"col": 12, "row": 9}, "stage": 0}]}
  ],
  "storage": {"camp": {"wood": 40, "stone": 12, "food": 60, "fish": 8, "plank": 2, "smoked-fish": 0, "coin": 5}, "warehouses": [], "past": {"wood": 40, "stone": 12, "food": 60, "fish": 8, "plank": 2, "smoked-fish": 0, "coin": 5}, "sampledAt": 200000},
  "carts": [],
  "consumption": {"lastMealAt": 250000, "last": {"food": 2, "fish": 1, "smokedFish": 0, "wood": 1, "unfed": 0, "cold": 0, "at": 250000}},
  "villagers": [
    {"id": 0, "name": "老周", "seed": 7, "home": {"col": 8, "row": 8}, "workplace": {"col": 10, "row": 8}, "tool": "hoe"},
    {"id": 1, "name": "阿霞", "seed": 11, "home": {"col": 8, "row": 8}, "workplace": null},
    {"id": 2, "name": "小林", "seed": 23, "home": {"col": 8, "row": 8}, "workplace": {"col": 3, "row": 3}, "out": true}
  ]
}`

// TestOldDenseSaveCorpus 旧档真形态三关：读 → 开局 → 往返。
func TestOldDenseSaveCorpus(t *testing.T) {
	save, ok := sim.ParseSave(oldDenseSaveJSON)
	if !ok {
		t.Fatal("0.2.16 真形态档该解析成功")
	}
	if save.Name != "旧镇回归" || save.Seed != 20261213 {
		t.Errorf("身份字段不符：%s/%d", save.Name, save.Seed)
	}
	// 迁移细查①：caravanPost 格子形（0.2.7-2）被读
	if save.CaravanPost == nil {
		t.Fatal("旧形 caravanPost 该读到")
	}
	// 迁移细查②：plantation 无 crop → 按莓果补（0.2.13-1）
	if len(save.Plantations) != 1 || string(save.Plantations[0].Crop) != "berry" {
		t.Errorf("plantation crop 该补 berry：%+v", save.Plantations)
	}
	// 迁移细查③：村民 mood 补 MoodBase、v0.4.0 可选键全缺省
	if save.Villagers[0].Mood != sim.MoodBase {
		t.Errorf("mood 该补基线：%v", save.Villagers[0].Mood)
	}
	if save.MealChoices != nil || save.Experience != nil || save.Tech != nil {
		t.Error("v0.4.0 可选键该缺省（nil）")
	}
	// 第二关：开局可用（View 正常、时钟 / 种子对）
	w := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &save})
	view := w.View()
	if got := w.Save().Seed; got != 20261213 {
		t.Errorf("开局种子 %d，want 20261213", got)
	}
	if view.Seconds < 259200 {
		t.Errorf("开局时间 %.0f，want ≥259200（存档时间为准）", view.Seconds)
	}
	// 第三关：往返再读稳定
	round1 := w.Save()
	text := sim.SerializeSave(round1)
	again, ok := sim.ParseSave(text)
	if !ok {
		t.Fatalf("往返档该解析成功：%s", text[:200])
	}
	if again.Name != round1.Name || again.Seed != round1.Seed || again.Seconds != round1.Seconds {
		t.Errorf("往返身份不符：want %+v got %+v", round1, again)
	}
	w2 := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &again})
	if v := w2.Save().Seed; v != 20261213 {
		t.Errorf("往返开局种子 %d", v)
	}
}

// TestFullSaveRoundtrip 0.4.0 全字段实产档：新世界跑几步 → Save → 往返稳定。
func TestFullSaveRoundtrip(t *testing.T) {
	w := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Seed: uint32Ptr(4242)})
	for i := 0; i < 8; i++ {
		w.Tick() // 跑几拍（让状态非平凡；全字段档的"全"是键全，与拍数无关）
	}
	first := w.Save()
	text := sim.SerializeSave(first)
	again, ok := sim.ParseSave(text)
	if !ok {
		t.Fatal("全字段档往返该解析成功")
	}
	second := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &again}).Save()
	// 恒等字段（时间 / 身份 / 村民数）
	if second.Seconds != first.Seconds || second.Name != first.Name || second.Seed != first.Seed {
		t.Errorf("往返身份不符")
	}
	if len(second.Villagers) != len(first.Villagers) {
		t.Errorf("村民数 %d≠%d", len(second.Villagers), len(first.Villagers))
	}
	// 二次序列化逐字节稳定（normalize 后无漂移）
	if sim.SerializeSave(second) != text {
		t.Error("二次序列化该逐字节稳定")
	}
}

func uint32Ptr(v uint32) *uint32 { return &v }
