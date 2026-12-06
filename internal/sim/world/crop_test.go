// 镜像 TS test/world/crop.test.ts（rev acb1c08+corn/age2（工作区））。
// 种植园的作物（世界）：换种要买下 Corn 科技、改种只管以后新种的田、每园各记各的、旧档按莓果读。
// 测试助手带 crop 前缀防撞名：placePlantation 在 TS 落 harness.ts，Go 的 harness_test.go
// 不在本组写范围，故带前缀落在本文件；其余动作复用 harness 助手（AdvanceTo/AdvanceBy/
// FreeSpot/PlaceCamp/sp），不重复定义。
package world

import (
	"reflect"
	"slices"
	"testing"

	sim "tiny-town-go/internal/sim"
)

// cropTown 是 TS 测试的 town()：资源给足，营地 + 一座建成的种植园。
func cropTown(t *testing.T) (*GameWorld, sim.TileCoord) {
	t.Helper()
	stock := sim.ResourceStock{Wood: 200, Stone: 200, Food: 200, Coin: 200}
	w := CreateGameWorld(GameWorldOptions{
		Frame:        sim.GridFrame,
		StartSeconds: 8 * 3600,
		Resources:    &stock,
	})
	PlaceCamp(w, nil)
	plantation := cropPlacePlantation(t, w, nil)
	return w, plantation
}

// cropPlacePlantation 落一座种植园并推到建成：工人要走到位才起算施工；
// 不给格子就挑第一块能落的（TS harness.placePlantation）。
func cropPlacePlantation(t *testing.T, w *GameWorld, coord *sim.TileCoord) sim.TileCoord {
	t.Helper()
	at := sim.TileCoord{}
	if coord != nil {
		at = *coord
	} else {
		var ok bool
		at, ok = FreeSpot(w.View(), "plantation")
		if !ok {
			t.Fatal("cropPlacePlantation：没有能落种植园的空地")
		}
	}
	w.Input.Place = &sim.PlaceRequest{Building: "plantation", Coord: at}
	w.Tick()
	siteOf := func() string {
		for _, site := range w.View().Sites {
			if sim.SameCoord(&site.Coord, &at) {
				return site.Stage
			}
		}
		return ""
	}
	for hour := 0; hour < 12 && siteOf() != "finished"; hour++ {
		AdvanceBy(w, 3600)
	}
	return at
}

// cropFarmRead 是某一座种植园在快照里的作物与可选项（TS farmOf 的返回形状）。
type cropFarmRead struct {
	Crop    string
	Choices []string
}

// cropFarmOf 是 TS 测试的 farmOf()：coord = nil 取第一座种植园。
func cropFarmOf(t *testing.T, w *GameWorld, coord *sim.TileCoord) cropFarmRead {
	t.Helper()
	for _, site := range w.View().Sites {
		if site.Building != "plantation" {
			continue
		}
		if coord != nil && !sim.SameCoord(&site.Coord, coord) {
			continue
		}
		if site.Farm == nil {
			t.Fatalf("种植园 (%d,%d) 快照里没有 farm", site.Coord.Col, site.Coord.Row)
		}
		return cropFarmRead{Crop: site.Farm.Crop, Choices: site.Farm.CropChoices}
	}
	t.Fatal("快照里没有这座种植园")
	return cropFarmRead{}
}

// cropFieldAt 是 TS fields.find((field) => sameCoord(field.coord, coord))（找不到即失败）。
func cropFieldAt(t *testing.T, w *GameWorld, coord sim.TileCoord) sim.FarmFieldView {
	t.Helper()
	for _, field := range w.View().Fields {
		if sim.SameCoord(&field.Coord, &coord) {
			return field
		}
	}
	t.Fatalf("fields 里没有 (%d,%d)", coord.Col, coord.Row)
	return sim.FarmFieldView{}
}

// cropHasField 是 TS fields.some((field) => field.crop === crop)。
func cropHasField(w *GameWorld, crop string) bool {
	for _, field := range w.View().Fields {
		if field.Crop == crop {
			return true
		}
	}
	return false
}

// it「没买下 Corn 科技就换不成玉米」
func TestCropNeedsCornTech(t *testing.T) {
	w, plantation := cropTown(t)
	// TS toEqual({ crop: 'berry', choices: ['berry'] })
	want := cropFarmRead{Crop: "berry", Choices: []string{"berry"}}
	if got := cropFarmOf(t, w, nil); !reflect.DeepEqual(got, want) {
		t.Fatalf("开局 = %+v，期望 %+v", got, want)
	}

	w.Input.PlantationCrop = &PlantationCropRequest{Coord: plantation, Crop: "corn"}
	w.Tick()
	if got := cropFarmOf(t, w, nil); !reflect.DeepEqual(got, want) {
		t.Fatalf("没买科技换种应不生效：%+v", got)
	}
}

// it「买下 Corn 科技后能改种玉米；改回去也认」
func TestCropSwitchAfterCornTech(t *testing.T) {
	w, plantation := cropTown(t)
	w.Input.BuyTech = sp("corn")
	w.Tick()
	if !slices.Contains(w.View().Trade.Tech.Owned, "corn") {
		t.Fatal("买下后 tech.owned 应含 corn")
	}

	w.Input.PlantationCrop = &PlantationCropRequest{Coord: plantation, Crop: "corn"}
	w.Tick()
	want := cropFarmRead{Crop: "corn", Choices: []string{"berry", "corn"}}
	if got := cropFarmOf(t, w, nil); !reflect.DeepEqual(got, want) {
		t.Fatalf("改种后 = %+v，期望 %+v", got, want)
	}

	w.Input.PlantationCrop = &PlantationCropRequest{Coord: plantation, Crop: "berry"}
	w.Tick()
	if got := cropFarmOf(t, w, nil); got.Crop != "berry" {
		t.Fatalf("改回去后作物 = %q，期望 berry", got.Crop)
	}
}

// it「改作物只管以后新种的田：已种下的莓果田还是莓果，存档读回来也不变」
func TestCropKeepsPlantedFields(t *testing.T) {
	w, plantation := cropTown(t)
	if len(w.View().Fields) == 0 {
		t.Fatal("开局应有一块种下的田")
	}
	first := w.View().Fields[0]
	if first.Crop != "berry" {
		t.Fatalf("第一块田作物 = %q，期望 berry", first.Crop)
	}

	w.Input.BuyTech = sp("corn")
	w.Tick()
	w.Input.PlantationCrop = &PlantationCropRequest{Coord: plantation, Crop: "corn"}
	w.Tick()

	// 长到下一茬成熟：那时新种的田才按玉米来
	AdvanceTo(w, w.View().Seconds+24*3600)
	if !cropHasField(w, "corn") {
		t.Fatal("24 小时后应有按玉米种下的田")
	}
	if got := cropFieldAt(t, w, first.Coord).Crop; got != "berry" {
		t.Fatalf("已种下的田被改成 %q，应还是 berry", got)
	}

	// 存档带着作物：读回来园还是玉米、玉米田还是玉米
	save := w.Save()
	loaded := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &save})
	got := struct {
		farm    string
		hasCorn bool
	}{cropFarmOf(t, loaded, nil).Crop, cropHasField(loaded, "corn")}
	want := struct {
		farm    string
		hasCorn bool
	}{"corn", true}
	if got != want {
		t.Fatalf("读档回来 = %+v，期望 %+v", got, want)
	}
}

// it「每座种植园各记各的：A 场改成玉米，B 场还是莓果」
func TestCropPerPlantation(t *testing.T) {
	w, plantation := cropTown(t)
	view := w.View()
	// 第二座离第一座远一点：两家的田格不挨着
	second := sim.TileCoord{}
	found := false
	for _, cell := range view.Grid.Cells {
		if sim.HexDistance(cell, plantation) > 2 &&
			sim.BuildBlock("plantation", cell, view.Tiles, buildSitesOf(view)) == "" {
			second = cell
			found = true
			break
		}
	}
	if !found {
		t.Fatal("找不到第二座种植园的落点")
	}
	cropPlacePlantation(t, w, &second)

	w.Input.BuyTech = sp("corn")
	w.Tick()
	w.Input.PlantationCrop = &PlantationCropRequest{Coord: plantation, Crop: "corn"}
	w.Tick()
	// TS toEqual({ a: 'corn', b: 'berry' })
	got := struct{ a, b string }{cropFarmOf(t, w, &plantation).Crop, cropFarmOf(t, w, &second).Crop}
	want := struct{ a, b string }{"corn", "berry"}
	if got != want {
		t.Fatalf("两园作物 = %+v，期望 %+v", got, want)
	}
}

// it「旧档没有作物字段：读档后按莓果读」
func TestCropLegacySaveDefaultsBerry(t *testing.T) {
	w, _ := cropTown(t)
	saved := w.Save()
	// TS { ...farm, crop: undefined, fields: [...{ ...field, crop: undefined }] }：
	// Go 无法表达 undefined，空串 ⇔ 缺键（合同 §2/§4 字符串惯例），等价打掉这两个字段。
	farms := make([]sim.PlantationFarm, len(saved.Plantations))
	copy(farms, saved.Plantations)
	for i := range farms {
		farms[i].Crop = ""
		fields := make([]sim.FarmField, len(farms[i].Fields))
		copy(fields, farms[i].Fields)
		for j := range fields {
			fields[j].Crop = ""
		}
		farms[i].Fields = fields
	}
	legacy := saved
	legacy.Plantations = farms

	loaded := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &legacy})
	if len(loaded.View().Fields) == 0 {
		t.Fatal("读档后应有田")
	}
	// TS toEqual({ crop: 'berry', field: 'berry' })
	got := struct {
		crop  string
		field string
	}{cropFarmOf(t, loaded, nil).Crop, loaded.View().Fields[0].Crop}
	want := struct {
		crop  string
		field string
	}{"berry", "berry"}
	if got != want {
		t.Fatalf("旧档读回 = %+v，期望 %+v", got, want)
	}
}
