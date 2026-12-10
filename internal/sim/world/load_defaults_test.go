package world

// load_defaults_test.go（⑩ 读档类用例）：v0.2.16 旧档没有 v0.4.0 的六键与村民
// mood/leavingSince —— 读档按缺省补（TS `saved?.x ?? 缺省` / `mood ?? MOOD_BASE`）；
// 显式值（含 mood: 0）原样保留。

import (
	"testing"

	sim "tiny-town-go/internal/sim"
)

// oldSaveJSON 是 v0.2.16 形状的最小存档：没有 terrain/chronicle/festival/petition/
// orders/arrivals 键，村民没有 mood/leavingSince。
const oldSaveJSON = `{
  "version": 1,
  "seed": 11,
  "name": "Old Hollow",
  "seconds": 3000,
  "props": {"trees": [], "rocks": []},
  "cleared": [],
  "fish": [],
  "sites": [],
  "roads": [],
  "harvests": [],
  "plantations": [],
  "storage": {"camp": {"wood": 10, "stone": 5, "food": 20, "fish": 0, "plank": 0, "smoked-fish": 0, "coin": 0}, "warehouses": [], "past": {"wood": 10, "stone": 5, "food": 20, "fish": 0, "plank": 0, "smoked-fish": 0, "coin": 0}, "sampledAt": 0},
  "carts": [],
  "consumption": {"lastMealAt": 0, "last": {"food": 0, "fish": 0, "smokedFish": 0, "wood": 0, "unfed": 0, "cold": 0, "at": 0}},
  "villagers": [{"id": 0, "name": "Old Tom", "seed": 3, "home": {"col": 8, "row": 8}, "workplace": null}]
}`

// TestLoadOldSaveDefaults 旧档读档：六键按缺省、村民 mood 补 MoodBase、leavingSince 没挂。
func TestLoadOldSaveDefaults(t *testing.T) {
	save, ok := sim.ParseSave(oldSaveJSON)
	if !ok {
		t.Fatal("旧档该解析成功")
	}
	// ParseSave 判缺键：mood 补 MoodBase（TS `?? MOOD_BASE`）
	if save.Villagers[0].Mood != sim.MoodBase {
		t.Errorf("旧档 mood = %v，want %v", save.Villagers[0].Mood, sim.MoodBase)
	}
	if save.Villagers[0].LeavingSince != nil {
		t.Errorf("旧档 leavingSince 该没挂：%v", save.Villagers[0].LeavingSince)
	}
	// 往回写：旧档没有的键不带（TS serializeSave(undefined) 省略）；arrivals 恒输出 null
	resaved := sim.SerializeSave(save)
	for _, key := range []string{`"terrain"`, `"chronicle"`, `"festival"`, `"petition"`, `"orders"`} {
		if containsKey(resaved, key) {
			t.Errorf("旧档回写不该带 %s：%s", key, resaved)
		}
	}
	if !containsKey(resaved, `"arrivals"`) {
		t.Errorf("arrivals 恒输出（null）：%s", resaved)
	}

	w := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &save})
	view := w.View()
	if view.Omen.ID == "" {
		t.Error("年景读数该有")
	}
	// 世界恢复：缺省态各就各位
	saved := w.Save()
	if saved.Terrain == nil || *saved.Terrain != sim.DefaultTerrain {
		t.Errorf("读档 terrain 该归标准档：%+v", saved.Terrain)
	}
	if saved.Chronicle == nil || len(saved.Chronicle.Milestones) != 0 {
		t.Errorf("旧档镇志该是空的：%+v", saved.Chronicle)
	}
	if saved.Festival != nil && saved.Festival.ConfirmedFor != nil {
		t.Error("旧档节庆该没确认")
	}
	if saved.Petition != nil && saved.Petition.Current != nil {
		t.Error("旧档请愿该没有")
	}
	if saved.Orders != nil && len(saved.Orders.Orders) != 0 {
		t.Error("旧档订单该没摇过")
	}
	if saved.Arrivals != nil {
		t.Error("旧档门口该没人")
	}
	if saved.Villagers[0].Mood != sim.MoodBase {
		t.Errorf("读档 mood = %v，want %v", saved.Villagers[0].Mood, sim.MoodBase)
	}
}

// TestLoadSaveMoodZero 显式 mood: 0 原样保留（不是缺键，不能补基准线）。
func TestLoadSaveMoodZero(t *testing.T) {
	raw := `{
	  "version": 1, "seed": 11, "name": "M", "seconds": 0,
	  "props": {"trees": [], "rocks": []}, "cleared": [], "fish": [], "sites": [],
	  "roads": [], "harvests": [], "plantations": [],
	  "storage": {"camp": {"wood": 0, "stone": 0, "food": 0, "fish": 0, "plank": 0, "smoked-fish": 0, "coin": 0}, "warehouses": [], "past": {"wood": 0, "stone": 0, "food": 0, "fish": 0, "plank": 0, "smoked-fish": 0, "coin": 0}, "sampledAt": 0},
	  "carts": [], "consumption": {"lastMealAt": 0, "last": {"food": 0, "fish": 0, "smokedFish": 0, "wood": 0, "unfed": 0, "cold": 0, "at": 0}},
	  "villagers": [{"id": 0, "name": "Z", "seed": 3, "home": {"col": 1, "row": 1}, "workplace": null, "mood": 0, "leavingSince": 25200}]
	}`
	save, ok := sim.ParseSave(raw)
	if !ok {
		t.Fatal("该解析成功")
	}
	if save.Villagers[0].Mood != 0 {
		t.Errorf("显式 mood 0 被改了：%v", save.Villagers[0].Mood)
	}
	if save.Villagers[0].LeavingSince == nil || *save.Villagers[0].LeavingSince != 25200 {
		t.Errorf("leavingSince 没读对：%v", save.Villagers[0].LeavingSince)
	}
}

// containsKey 是序列化文本里有没有这个键（顶层粗查，够本用例用）。
func containsKey(jsonText, key string) bool {
	for i := 0; i+len(key) <= len(jsonText); i++ {
		if jsonText[i:i+len(key)] == key {
			return true
		}
	}
	return false
}
