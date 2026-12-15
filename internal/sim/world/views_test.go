package world

// views_test.go：读数面的形状护栏——selectedVillager.wish 是原始 Petition 形状
// （P1-2 教训：零语料覆盖的形状必须有单测钉住）+ 地形档 save 往返（P2-4）。

import (
	"encoding/json"
	"testing"

	sim "tiny-town-go/internal/sim"
)

// TestSelectedVillagerWishShape 名片愿望 = 原始 Petition 五键（无 name/left/result）。
func TestSelectedVillagerWishShape(t *testing.T) {
	due := 5000.0
	raised := 1000.0
	petition := &sim.Petition{
		PetitionWish: sim.PetitionWish{Kind: "building", Building: "fishery"},
		VillagerID:   2,
		RaisedAt:     raised,
		DueAt:        due,
	}
	villagers := []sim.Villager{{ID: 2, Name: "Jory", Seed: 7, Mood: 60}}
	villagers[0].Home = sim.TileCoord{Col: 1, Row: 1}
	sites := []sim.BuildSite{{Building: "base-camp", Coord: sim.TileCoord{Col: 1, Row: 1}}}
	id := 2
	view := SelectedVillagerOf(villagers, sites, &id, petition, nil, 1)
	if view == nil {
		t.Fatal("选中的人该有名片")
	}
	if view.Wish == nil {
		t.Fatal("他提的愿望该带上")
	}
	if view.Wish.VillagerID != 2 || view.Wish.DueAt != due || view.Wish.Building != "fishery" {
		t.Errorf("wish 内容不对：%+v", view.Wish)
	}
	// 形状：wish 只有五键（kind/building/villagerId/raisedAt/dueAt）
	data, err := json.Marshal(view.Wish)
	if err != nil {
		t.Fatal(err)
	}
	wishJSON := string(data)
	for _, key := range []string{`"kind"`, `"building"`, `"villagerId"`, `"raisedAt"`, `"dueAt"`} {
		if !containsKey(wishJSON, key) {
			t.Errorf("wish 缺 %s：%s", key, wishJSON)
		}
	}
	for _, key := range []string{`"name"`, `"left"`, `"result"`} {
		if containsKey(wishJSON, key) {
			t.Errorf("wish 不该带 %s（PetitionView 的键，形状混了）：%s", key, wishJSON)
		}
	}
	// 别人的愿望不带；id 不在村民表里交 nil；没愿望时 wish 是 nil
	other := 3
	if view2 := SelectedVillagerOf(villagers, sites, &other, petition, nil, 1); view2 != nil {
		t.Error("id 3 不在村民表里该交 nil")
	}
	noWish := SelectedVillagerOf(villagers, sites, &id, nil, nil, 1)
	if noWish == nil || noWish.Wish != nil {
		t.Errorf("没愿望时 wish 该 nil：%+v", noWish)
	}
}

// TestTerrainSaveRoundtrip 地形档 save 往返：存 lake 读回 lake，认不出的档归标准。
func TestTerrainSaveRoundtrip(t *testing.T) {
	lake := sim.TerrainKind("lake")
	save := &sim.GameSave{Version: 1, Seed: 5, Name: "T", Terrain: &lake,
		Props: sim.MapProps{}, Storage: sim.StoreState{Camp: sim.ResourceStock{}},
		Consumption: sim.ConsumptionState{Last: sim.ConsumptionLast{MealTally: sim.EmptyMealTally}}}
	parsed, ok := sim.ParseSave(sim.SerializeSave(*save))
	if !ok {
		t.Fatal("该解析成功")
	}
	if parsed.Terrain == nil || *parsed.Terrain != "lake" {
		t.Errorf("terrain 往返丢了：%+v", parsed.Terrain)
	}
	w := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &parsed})
	if got := w.Save().Terrain; got == nil || *got != "lake" {
		t.Errorf("世界读档 terrain = %+v，want lake", got)
	}
	// 认不出的档归标准（TS terrainKindOf 归一）
	weird := sim.TerrainKind("nope")
	save.Terrain = &weird
	w2 := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: save})
	if got := w2.Save().Terrain; got == nil || *got != sim.DefaultTerrain {
		t.Errorf("认不出的档该归标准：%+v", got)
	}
}
