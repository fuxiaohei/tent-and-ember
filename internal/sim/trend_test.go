package sim

import "testing"

// 镜像 TS test/core/trend.test.ts（rev acb1c08+corn/age2（工作区））。
// 本文件不查地图，坐标照 TS 原样（trendAt 就是 TS 的 at）。

// trendAt 镜像 TS 测试的 at()。
func trendAt(col, row int) TileCoord { return TileCoord{Col: col, Row: row} }

// trendSite 镜像 TS 测试的 site()：工地（startedAt 0、无工人、未暂停）。
func trendSite(building string, coord TileCoord) BuildSite {
	return consSite(building, fp(0), coord)
}

// trendHarvest 镜像 TS 测试的 harvest()。
func trendHarvest(camp TileCoord, stored float64) SiteHarvest {
	return SiteHarvest{
		Camp:         camp,
		Target:       nil,
		TargetAmount: 0,
		Taken:        0,
		Stored:       stored,
		SendAt:       nil,
		LastAt:       0,
	}
}

// trendCart 镜像 TS 测试的 cart()。
func trendCart(kind string, load float64, delivered bool) CartTrip {
	return CartTrip{
		Camp:      trendAt(0, 0),
		Dest:      trendAt(1, 0),
		Kind:      kind,
		Load:      load,
		DepartAt:  0,
		ArriveAt:  1,
		BackAt:    2,
		Delivered: delivered,
	}
}

// trendFarm 镜像 TS 测试的 farm()。
func trendFarm(stored float64, fields []FarmField) PlantationFarm {
	if fields == nil {
		fields = []FarmField{}
	}
	return PlantationFarm{
		Coord:        trendAt(5, 5),
		Order:        []TileCoord{},
		Fields:       fields,
		NextIndex:    0,
		PlantSeq:     0,
		Crop:         "berry",
		Stored:       stored,
		SendAt:       nil,
		PendingPlant: false,
		Harvest:      nil,
		LastAt:       0,
	}
}

// trendField 镜像 TS 测试的 field()：一格田的默认形态（熟透没采）。
// TS 的 `{ ...field({}), ...over }` 局部覆盖在 Go 侧直接改字段。
func trendField(coord TileCoord) FarmField {
	return FarmField{
		Coord:        coord,
		Home:         trendAt(5, 5),
		Crop:         "berry",
		PlantedAt:    fp(0),
		Yield:        60,
		GrownSeconds: CropGrowGameSeconds,
		RipenedAt:    nil,
		HarvestedAt:  nil,
		Collected:    0,
	}
}

// TestTotalHeldStorageFieldAndCarts 镜像「把仓储、场内库存和未卸货的车加起来；
// 已卸货返程的车不重复算」。
func TestTotalHeldStorageFieldAndCarts(t *testing.T) {
	storage := ResourceStock{Wood: 5, Stone: 1, Food: 2, Fish: 3}
	sites := []BuildSite{
		trendSite("lumber-camp", trendAt(0, 0)),
		trendSite("quarry", trendAt(1, 0)),
		trendSite("fishery", trendAt(2, 0)),
		trendSite("plantation", trendAt(3, 0)),
	}
	total := TotalHeldResources(
		storage,
		sites,
		[]SiteHarvest{
			trendHarvest(trendAt(0, 0), 7),
			trendHarvest(trendAt(1, 0), 4),
			trendHarvest(trendAt(2, 0), 6),
		},
		[]PlantationFarm{trendFarm(8, nil)},
		nil,
		nil,
		[]CartTrip{
			trendCart("wood", 10, false),
			trendCart("stone", 2, true),
			trendCart("food", 3, false),
			trendCart("fish", 4, false),
		},
	)
	// TS toEqual({…EMPTY_RESOURCES, wood: 22, stone: 5, food: 13, fish: 13})
	want := ResourceStock{Wood: 22, Stone: 5, Food: 13, Fish: 13}
	if total != want {
		t.Errorf("total = %+v, want %+v", total, want)
	}
}

// TestTotalHeldRipeFields 镜像「成熟田里没采的产量算进持有量；采进库存、采完都
// 不重复算」。
func TestTotalHeldRipeFields(t *testing.T) {
	storage := EmptyResources
	// 还在长的不计入
	growingField := trendField(trendAt(6, 6))
	growingField.GrownSeconds = 100
	growing := TotalHeldResources(storage, nil, nil,
		[]PlantationFarm{trendFarm(0, []FarmField{growingField})},
		nil, nil, nil)
	if growing.Food != 0 {
		t.Errorf("growing food = %v, want 0", growing.Food)
	}
	// 熟了的剩余整份计入；采进种植园库存后改记库存，合计不动
	ripe := TotalHeldResources(storage, nil, nil,
		[]PlantationFarm{trendFarm(0, []FarmField{trendField(trendAt(6, 6))})},
		nil, nil, nil)
	if ripe.Food != 60 {
		t.Errorf("ripe food = %v, want 60", ripe.Food)
	}
	partialField := trendField(trendAt(6, 6))
	partialField.Collected = 25
	partial := TotalHeldResources(storage, nil, nil,
		[]PlantationFarm{trendFarm(25, []FarmField{partialField})},
		nil, nil, nil)
	if partial.Food != 60 {
		t.Errorf("partial food = %v, want 60", partial.Food)
	}
	// 采完的田不再算，产量都在库存里
	harvestedField := trendField(trendAt(6, 6))
	harvestedField.Collected = 60
	harvestedField.HarvestedAt = fp(3600)
	harvested := TotalHeldResources(storage, nil, nil,
		[]PlantationFarm{trendFarm(60, []FarmField{harvestedField})},
		nil, nil, nil)
	if harvested.Food != 60 {
		t.Errorf("harvested food = %v, want 60", harvested.Food)
	}
}

// TestTotalHeldSawmill 镜像「锯木厂的原料算木头持有、产品算木板持有」。
func TestTotalHeldSawmill(t *testing.T) {
	storage := ResourceStock{Wood: 10}
	mill := SawmillWork{Coord: trendAt(4, 0), Raw: 10, Stored: 3, Progress: 0, LastAt: 0}
	got := TotalHeldResources(storage, nil, nil, nil, []SawmillWork{mill}, nil, nil)
	// TS toEqual({…EMPTY_RESOURCES, wood: 20, plank: 3})
	want := ResourceStock{Wood: 20, Plank: 3}
	if got != want {
		t.Errorf("total = %+v, want %+v", got, want)
	}
}

// TestTotalHeldSmokehouse 镜像「熏鱼坊的两种原料与产品都算持有：木头 / 鱼 / 熏鱼
// 分开记」。
func TestTotalHeldSmokehouse(t *testing.T) {
	storage := ResourceStock{Wood: 10, Fish: 5}
	shop := SmokehouseWork{Coord: trendAt(4, 0), RawWood: 7, RawFish: 2, Stored: 4, Progress: 0, LastAt: 0}
	got := TotalHeldResources(storage, nil, nil, nil, nil, []SmokehouseWork{shop}, nil)
	// TS toEqual({…EMPTY_RESOURCES, wood: 17, fish: 7, 'smoked-fish': 4})
	want := ResourceStock{Wood: 17, Fish: 7, SmokedFish: 4}
	if got != want {
		t.Errorf("total = %+v, want %+v", got, want)
	}
}

// TestTotalHeldMatchesStorageAlone 镜像「没有生产设施时与仓储合计一致」。
func TestTotalHeldMatchesStorageAlone(t *testing.T) {
	storage := ResourceStock{Wood: 5, Stone: 1, Food: 2, Fish: 3}
	got := TotalHeldResources(storage, nil, nil, nil, nil, nil, nil)
	if got != storage {
		t.Errorf("total = %+v, want %+v", got, storage)
	}
}
