package sim

import (
	"encoding/json"
	"reflect"
	"strings"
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
		Props:       MapProps{Trees: []TreePlacement{}, Rocks: []RockPlacement{}, Deposits: []DepositPlacement{}},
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

// TestParseLoadSlot 镜像「?load= 认 manual / manual2 / auto，别的值与空值当没传」。
func TestParseLoadSlot(t *testing.T) {
	for _, slot := range []string{"manual", "manual2", "auto"} {
		if got, ok := ParseLoadSlot(slot); got != slot || !ok {
			t.Errorf("%s = %q/%v", slot, got, ok)
		}
	}
	// TS 另测 null / undefined：Go 字符串入参收敛为空串，同判不认识
	for _, raw := range []string{"MANUAL", "x", ""} {
		if slot, ok := ParseLoadSlot(raw); ok || slot != "" {
			t.Errorf("parseLoadSlot(%q) = %q/%v, want null", raw, slot, ok)
		}
	}
}

// TestSaveV048OptionalContract 钉 v0.4.8 存档合同（7B.0）：
// storage 不再要求 past/sampledAt；brickKilns/workshops/supplies 可选但形状要对。
func TestSaveV048OptionalContract(t *testing.T) {
	save := svFixture()
	raw := SerializeSave(save)
	var object map[string]any
	if err := json.Unmarshal([]byte(raw), &object); err != nil {
		t.Fatal(err)
	}
	storage := object["storage"].(map[string]any)
	delete(storage, "past")
	delete(storage, "sampledAt")
	object["brickKilns"] = []any{}
	object["workshops"] = []any{}
	object["supplies"] = map[string]any{"homes": []any{}, "carts": []any{}}
	cleaned, _ := json.Marshal(object)
	if _, ok := ParseSave(string(cleaned)); !ok {
		t.Fatal("v0.4.8 可选档（无 past/sampledAt、带新可选键）应可解析")
	}
	for _, patch := range []map[string]any{
		{"brickKilns": "none"},
		{"workshops": "none"},
		{"supplies": map[string]any{"homes": []any{}}},
		{"supplies": "none"},
	} {
		broken := map[string]any{}
		_ = json.Unmarshal(cleaned, &broken)
		for k, v := range patch {
			broken[k] = v
		}
		text, _ := json.Marshal(broken)
		if _, ok := ParseSave(string(text)); ok {
			t.Errorf("坏可选字段应拒收: %v", patch)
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

// TestSaveSerializeShape 字节级钉住 TS saveGame() 的序列化键形（P2 review 补测：
// conformance 的 map 比较不看键序、代偿式归一会掩盖回归）：字段序 = TS 字面量序、
// tech/caravanPost/caravanTrip 恒输出（无值 null）、tax 从不输出、数组恒 [] 不为 null。
func TestSaveSerializeShape(t *testing.T) {
	save := svFixture()
	// 模拟世界 Save() 的全键输出面：数组/状态字段恒在（TS saveGame() 恒输出），
	// 三键保持 nil（没买科技 / 没市场 / 没来访 ⇔ TS 显式 null）。
	sawmills := []SawmillWork{}
	plantings := []PlantingWork{}
	save.Sawmills = &sawmills
	save.Plantings = &plantings
	exp := InitialExperience(0)
	save.Experience = &exp

	// v0.4.0 全键输出面（ff0bfb4 语料键序）：terrain 插 name 后、chronicle 插
	// experience 后、festival/petition/orders/arrivals 收尾（arrivals 没人 = null）。
	chronicle := ChronicleState{Milestones: []MilestoneEntry{}, Events: []ChronicleEvent{}}
	save.Chronicle = &chronicle
	festival := FestivalState{}
	save.Festival = &festival
	petition := PetitionState{}
	save.Petition = &petition
	orders := OrdersState{Orders: []TradeOrder{}, Done: []int{}}
	save.Orders = &orders
	terrain := DefaultTerrain
	save.Terrain = &terrain

	got := SerializeSave(save)
	wantOrder := []string{
		"version", "seed", "name", "terrain", "seconds", "props", "cleared", "fish",
		"sites", "roads", "harvests", "plantations", "sawmills", "smokehouses", "storage",
		"carts", "consumption", "mealChoices", "experience", "chronicle", "tech", "plantings",
		"caravanPost", "caravanTrip", "villagers", "festival", "petition", "orders", "arrivals",
	}
	dec := json.NewDecoder(strings.NewReader(got))
	if tok, err := dec.Token(); err != nil || tok != json.Delim('{') {
		t.Fatalf("序列化结果不是对象: %v / %v", tok, err)
	}
	var order []string
	values := map[string]json.RawMessage{}
	for dec.More() {
		tok, err := dec.Token()
		if err != nil {
			t.Fatal(err)
		}
		key := tok.(string)
		var raw json.RawMessage
		if err := dec.Decode(&raw); err != nil {
			t.Fatal(err)
		}
		order = append(order, key)
		values[key] = raw
	}
	if !reflect.DeepEqual(order, wantOrder) {
		t.Errorf("键序 =\n%v\nwant\n%v", order, wantOrder)
	}
	for _, key := range []string{"tech", "caravanPost", "caravanTrip", "arrivals"} {
		raw, ok := values[key]
		switch {
		case !ok:
			t.Errorf("缺 %s 键（TS saveGame() 恒输出）", key)
		case string(raw) != "null":
			t.Errorf("%s = %s, want null（nil 时 TS 输出 null）", key, raw)
		}
	}
	if raw, ok := values["tax"]; ok {
		t.Errorf("出现 tax 键 %s（TS saveGame() 从不输出）", raw)
	}
	for _, key := range []string{"cleared", "fish", "sites", "roads", "harvests", "plantations", "sawmills", "smokehouses", "carts", "plantings", "villagers"} {
		if raw, ok := values[key]; ok && string(raw) == "null" {
			t.Errorf("%s = null，应为 []", key)
		}
	}
}
