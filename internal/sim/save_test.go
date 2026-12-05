package sim

import (
	"encoding/json"
	"reflect"
	"testing"
)

// 镜像 TS test/core/save.test.ts（rev 5b450ca）。

// svFixture 镜像 TS fixtureSave：一份最小完整存档。
func svFixture() GameSave {
	smokehouses := []SmokehouseWork{{
		Coord: TileCoord{Col: 1, Row: 2}, RawWood: 3, RawFish: 4, Stored: 5, Progress: 0.25, LastAt: 120,
	}}
	mealChoices := []string{"food", "fish"}
	return GameSave{
		Version:     SaveVersion,
		Seed:        20261113,
		Name:        "Test Hollow",
		Seconds:     3600,
		Props:       MapProps{Trees: []TreePlacement{}, Rocks: []RockPlacement{}},
		Cleared:     []int32{7, 42},
		Fish:        []FishSaveEntry{{Key: "3,4", Stock: FishStock{Cap: 100, Current: 80, Since: 0}}},
		Sites:       []BuildSite{},
		Roads:       []RoadLink{},
		Harvests:    []SiteHarvest{},
		Plantations: []PlantationFarm{},
		Smokehouses: &smokehouses,
		Storage: StoreState{
			Camp:       EmptyResources,
			Warehouses: []WarehouseStore{},
			Past:       EmptyResources,
			SampledAt:  0,
			Trends:     FlatTrends,
		},
		Carts: []CartTrip{},
		Consumption: ConsumptionState{
			LastMealAt: 0,
			Last:       ConsumptionLast{MealTally: MealTally{}, At: 0},
		},
		MealChoices: &mealChoices,
		Villagers:   []Villager{},
	}
}

// svBroken 镜像 TS 的 broken()：打补丁模拟磁盘上真坏的数据（宽松类型）；
// remove 列出要删掉的键（TS `{ ...save, key: undefined }` 序列化时被丢掉）。
func svBroken(save GameSave, patch map[string]any, remove ...string) string {
	var object map[string]any
	data, err := json.Marshal(save)
	if err != nil {
		panic(err)
	}
	if err := json.Unmarshal(data, &object); err != nil {
		panic(err)
	}
	for key, value := range patch {
		object[key] = value
	}
	for _, key := range remove {
		delete(object, key)
	}
	out, err := json.Marshal(object)
	if err != nil {
		panic(err)
	}
	return string(out)
}

// TestSaveTechTaxFields 镜像「tech 可缺省 / 为 null，owned 与 lastTaxAt 类型要对；
// 旧 tax 字段照样认」。
func TestSaveTechTaxFields(t *testing.T) {
	save := svFixture()

	// missing: parseSave(serializeSave(save)) !== null
	if _, ok := ParseSave(SerializeSave(save)); !ok {
		t.Errorf("save without tech should parse")
	}

	// nulled: `?.tech` 为 null ⇔ Go nil（TS `{tech: null}` 与缺省都读作未解锁）
	nulled := svFixture()
	nulled.Tech = nil
	got, ok := ParseSave(SerializeSave(nulled))
	if !ok || got.Tech != nil {
		t.Errorf("nulled tech = %v/%v, want nil", got.Tech, ok)
	}

	// kept: {owned: ['tax'], lastTaxAt: 43200}
	kept := svFixture()
	kept.Tech = &TechState{Owned: []string{"tax"}, LastTaxAt: 43200}
	got, ok = ParseSave(SerializeSave(kept))
	wantTech := TechState{Owned: []string{"tax"}, LastTaxAt: 43200}
	if !ok || got.Tech == nil || !reflect.DeepEqual(*got.Tech, wantTech) {
		t.Errorf("kept tech = %+v/%v, want %+v", got.Tech, ok, wantTech)
	}

	// legacy: {lastTaxAt: 43200}
	legacy := svFixture()
	legacy.Tax = &TaxSave{LastTaxAt: 43200}
	got, ok = ParseSave(SerializeSave(legacy))
	wantTax := TaxSave{LastTaxAt: 43200}
	if !ok || got.Tax == nil || *got.Tax != wantTax {
		t.Errorf("legacy tax = %+v/%v, want %+v", got.Tax, ok, wantTax)
	}

	// badOwned / badTime：类型不对当坏档
	if _, ok := ParseSave(svBroken(save, map[string]any{
		"tech": map[string]any{"owned": "tax", "lastTaxAt": 43200},
	})); ok {
		t.Errorf("bad owned should be rejected")
	}
	if _, ok := ParseSave(svBroken(save, map[string]any{
		"tech": map[string]any{"owned": []any{"tax"}, "lastTaxAt": "noon"},
	})); ok {
		t.Errorf("bad lastTaxAt should be rejected")
	}
}

// TestSavePlantingsField 镜像「plantings 可缺省，必须是数组；坏值当坏档」。
func TestSavePlantingsField(t *testing.T) {
	save := svFixture()
	// missing: parseSave(serializeSave(save)) !== null
	if _, ok := ParseSave(SerializeSave(save)); !ok {
		t.Errorf("save without plantings should parse")
	}
	// array: `?.plantings` 是 []（空形状不掉）
	withEmpty := svFixture()
	empty := []PlantingWork{}
	withEmpty.Plantings = &empty
	got, ok := ParseSave(SerializeSave(withEmpty))
	if !ok || got.Plantings == nil || !reflect.DeepEqual(*got.Plantings, []PlantingWork{}) {
		t.Errorf("plantings = %+v/%v, want []", got.Plantings, ok)
	}
	// bad: 'none' 不是数组
	if _, ok := ParseSave(svBroken(save, map[string]any{"plantings": "none"})); ok {
		t.Errorf("bad plantings should be rejected")
	}
}

// TestSaveSmokehousesField 镜像「smokehouses 可缺省，必须是数组；坏值当坏档」。
func TestSaveSmokehousesField(t *testing.T) {
	save := svFixture()
	// missing: `{...save, smokehouses: undefined}` 仍要能读
	missing := svFixture()
	missing.Smokehouses = nil
	if _, ok := ParseSave(SerializeSave(missing)); !ok {
		t.Errorf("save without smokehouses should parse")
	}
	// kept: `?.smokehouses` 等于原表
	got, ok := ParseSave(SerializeSave(save))
	if !ok || got.Smokehouses == nil || !reflect.DeepEqual(*got.Smokehouses, *save.Smokehouses) {
		t.Errorf("kept smokehouses = %+v/%v, want %+v", got.Smokehouses, ok, *save.Smokehouses)
	}
	// bad
	if _, ok := ParseSave(svBroken(save, map[string]any{"smokehouses": "none"})); ok {
		t.Errorf("bad smokehouses should be rejected")
	}
}

// TestSaveMealChoicesField 镜像「mealChoices 可缺省，必须是数组；坏值当坏档」。
func TestSaveMealChoicesField(t *testing.T) {
	save := svFixture()
	// missing: `?.mealChoices` 是 undefined ⇔ Go nil 指针
	missing := svFixture()
	missing.MealChoices = nil
	got, ok := ParseSave(SerializeSave(missing))
	if !ok || got.MealChoices != nil {
		t.Errorf("missing mealChoices = %+v/%v, want nil", got.MealChoices, ok)
	}
	// kept: ['food', 'fish']
	got, ok = ParseSave(SerializeSave(save))
	if !ok || got.MealChoices == nil || !reflect.DeepEqual(*got.MealChoices, []string{"food", "fish"}) {
		t.Errorf("kept mealChoices = %+v/%v, want [food fish]", got.MealChoices, ok)
	}
	// bad
	if _, ok := ParseSave(svBroken(save, map[string]any{"mealChoices": "food"})); ok {
		t.Errorf("bad mealChoices should be rejected")
	}
}

// TestParseLoadSlot 镜像「?load= 只认 manual / auto，别的值与空值当没传」。
func TestParseLoadSlot(t *testing.T) {
	if slot, ok := ParseLoadSlot("manual"); slot != "manual" || !ok {
		t.Errorf("manual = %q/%v", slot, ok)
	}
	if slot, ok := ParseLoadSlot("auto"); slot != "auto" || !ok {
		t.Errorf("auto = %q/%v", slot, ok)
	}
	// TS 另测 null / undefined：Go 字符串入参收敛为空串，同判不认识
	for _, raw := range []string{"MANUAL", "x", ""} {
		if slot, ok := ParseLoadSlot(raw); ok || slot != "" {
			t.Errorf("parseLoadSlot(%q) = %q/%v, want null", raw, slot, ok)
		}
	}
}

// TestSaveRoundTrip 镜像「存档走一圈 JSON 原样回来」。
func TestSaveRoundTrip(t *testing.T) {
	save := svFixture()
	got, ok := ParseSave(SerializeSave(save))
	// TS toEqual(save) 结构比较 → reflect.DeepEqual（值语义；TS 引用恒等降级为值相等）
	if !ok || !reflect.DeepEqual(got, save) {
		t.Errorf("round trip = %+v (ok=%v), want %+v", got, ok, save)
	}
}

// TestSaveRejectsBroken 镜像「版本不符、截断、缺关键字段都当空槽」。
func TestSaveRejectsBroken(t *testing.T) {
	save := svFixture()
	raw := SerializeSave(save)
	// 坏档是故意的：补丁走宽松类型，模拟磁盘上真坏的数据
	if _, ok := ParseSave(svBroken(save, map[string]any{"version": 999})); ok {
		t.Errorf("version 999 should be rejected")
	}
	if _, ok := ParseSave(raw[:40]); ok {
		t.Errorf("truncated save should be rejected")
	}
	if _, ok := ParseSave("{}"); ok {
		t.Errorf("empty object should be rejected")
	}
	if _, ok := ParseSave(svBroken(save, nil, "storage")); ok {
		t.Errorf("missing storage should be rejected")
	}
	if _, ok := ParseSave(svBroken(save, map[string]any{"name": 7})); ok {
		t.Errorf("numeric name should be rejected")
	}
}
