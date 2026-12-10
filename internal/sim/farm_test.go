package sim

import (
	"slices"
	"testing"
)

// 镜像 TS test/core/farm.test.ts（rev acb1c08+corn/age2（工作区））。
// 坐标经 mockCoord20（villagers_test.go）平移进帧，理由同 villagers_test.go；断言值照抄 TS。

const (
	farmTestSeed   = 4242
	farmTestWinter = 3 * DaysPerSeason * DayGameSeconds
	farmTestSpring = 4 * DaysPerSeason * DayGameSeconds
)

// createFreshFarm 镜像 TS 测试的 freshFarm：HOME 在 TS (0,0)、六格邻位、SEED 固定。
// TS createFarm 缺省 crop = DEFAULT_PLANTATION_CROP，Go 显式传。
func createFreshFarm(now float64, frozen bool) PlantationFarm {
	home := mockCoord20(0, 0)
	slots := Neighbors(home.Col, home.Row)
	return CreateFarm(home, slots[:], now, farmTestSeed, frozen, DefaultPlantationCrop)
}

// firstPlantedField 是第一块已经种下的田（TS find(candidate => candidate.plantedAt !== null)）。
func firstPlantedField(t *testing.T, farm PlantationFarm) FarmField {
	t.Helper()
	for _, candidate := range farm.Fields {
		if candidate.PlantedAt != nil {
			return candidate
		}
	}
	t.Fatal("没有已种下的田")
	return FarmField{}
}

// fieldAtCoord 按坐标找田（TS 以引用恒等 candidate.coord === field.coord；Go 值语义按坐标找）。
func fieldAtCoord(t *testing.T, farm PlantationFarm, coord TileCoord) FarmField {
	t.Helper()
	for _, candidate := range farm.Fields {
		if candidate.Coord == coord {
			return candidate
		}
	}
	t.Fatalf("找不到田 %+v", coord)
	return FarmField{}
}

func TestFarmSlotsExcludePost(t *testing.T) {
	// 商队出现点那格不给种田
	flat := TileInfo{Inside: true, Terrain: TerrainFlat}
	tiles := mockTilesAt(nil, flat, flat)
	home := mockCoord20(0, 0)
	post := Neighbors(home.Col, home.Row)[0]

	plantedOnPost := false
	for _, coord := range FarmSlots(home, tiles, nil, map[string]struct{}{}, cp(post)) {
		if coord == post {
			plantedOnPost = true
		}
	}
	if plantedOnPost {
		t.Fatal("商队出现点那格不该给种田")
	}
	if got := FarmSlots(home, tiles, nil, map[string]struct{}{}, nil); len(got) != 6 {
		t.Fatalf("没商队点应 6 格可种，得到 %d", len(got))
	}
}

func TestFarmCreateAndGrow(t *testing.T) {
	// 开局先种一格、产量 30~60；18h 成熟时种下一格；生长进度从 0 长到 1 封顶
	farm := createFreshFarm(0, false)
	planted := 0
	plantedField := FarmField{}
	for _, field := range farm.Fields {
		if field.PlantedAt != nil {
			planted++
			plantedField = field
		}
	}
	if planted != 1 {
		t.Fatalf("开局应种 1 格，得到 %d", planted)
	}
	if plantedField.Yield < CropSpecs["berry"].YieldMin || plantedField.Yield > CropSpecs["berry"].YieldMax {
		t.Fatalf("产量 %v 越界 [%v,%v]", plantedField.Yield, CropSpecs["berry"].YieldMin, CropSpecs["berry"].YieldMax)
	}

	coord := plantedField.Coord
	progressOf := func(state PlantationFarm) float64 {
		return FieldProgressOf(fieldAtCoord(t, state, coord))
	}
	if progressOf(farm) != 0 {
		t.Fatalf("开局进度 = %v", progressOf(farm))
	}

	// TS 缺省 paused=false、staffed=true
	half := AdvanceFarm(farm, CropGrowGameSeconds/2, farmTestSeed, false, false, true, 1, 1)
	if !closeTo(progressOf(half), 0.5, 2) {
		t.Fatalf("半程进度 = %v", progressOf(half))
	}

	next := AdvanceFarm(half, CropGrowGameSeconds, farmTestSeed, false, false, true, 1, 1)
	if progressOf(next) != 1 {
		t.Fatalf("熟透进度 = %v", progressOf(next))
	}
	ripe := 0
	planted = 0
	for _, field := range next.Fields {
		if stage, ok := FieldStageOf(field); ok && stage == "ripe" {
			ripe++
		}
		if field.PlantedAt != nil {
			planted++
		}
	}
	if ripe != 1 {
		t.Fatalf("熟的应 1 格，得到 %d", ripe)
	}
	if planted != 2 {
		t.Fatalf("18h 成熟时应补种，种下格数 %d", planted)
	}
}

func TestFarmHarvestWindow(t *testing.T) {
	// 08:00~18:00 才采，每小时采一份先进场地库存
	farm := createFreshFarm(0, false)
	farm = AdvanceFarm(farm, CropGrowGameSeconds, farmTestSeed, false, false, true, 1, 1)
	// 18:00 不采，等到第二天 08:00
	farm = AdvanceFarm(farm, 32*3600, farmTestSeed, false, false, true, 1, 1)
	if farm.Harvest == nil {
		t.Fatal("08:00 应开采")
	}
	before := farm.Stored
	farm = AdvanceFarm(farm, 33*3600, farmTestSeed, false, false, true, 1, 1)
	if !closeTo(farm.Stored, before+CropSpecs["berry"].HarvestPerHour, 2) {
		t.Fatalf("一小时应采 %v 份，stored = %v（原 %v）", CropSpecs["berry"].HarvestPerHour, farm.Stored, before)
	}
	if farm.Harvest == nil {
		t.Fatal("产量未满应继续采")
	}
	if !(farm.Fields[farm.Harvest.Field].Collected > 0) {
		t.Fatal("田里应采到量")
	}
}

func TestFarmWinterWither(t *testing.T) {
	// 冬天：未熟的停止生长，成熟 / 在采的枯萎归 0，库存不倒退；跨冬只算解冻后的时间
	growing := AdvanceFarm(createFreshFarm(farmTestWinter-10*3600, false), farmTestWinter, farmTestSeed, true, false, true, 1, 1)
	field := firstPlantedField(t, growing)
	if !closeTo(field.GrownSeconds, 10*3600, 2) {
		t.Fatalf("入冬前长了 %v，期望 %v", field.GrownSeconds, 10*3600)
	}
	if stage, ok := FieldStageOf(field); !ok || stage != "growing" {
		t.Fatalf("应还在长，得到 %q,%v", stage, ok)
	}
	if field.HarvestedAt != nil {
		t.Fatal("未熟的不该枯萎")
	}

	frozen := AdvanceFarm(growing, farmTestWinter+3600, farmTestSeed, true, false, true, 1, 1)
	if got := fieldAtCoord(t, frozen, field.Coord).GrownSeconds; !closeTo(got, 10*3600, 2) {
		t.Fatalf("冬天不该生长，得到 %v", got)
	}

	thawed := AdvanceFarm(frozen, farmTestSpring+3600, farmTestSeed, false, false, true, 1, 1)
	if got := fieldAtCoord(t, thawed, field.Coord).GrownSeconds; !closeTo(got, 11*3600, 2) {
		t.Fatalf("跨冬应只算解冻后，得到 %v", got)
	}
	if got := FarmWorkSecondsBetween(farmTestWinter, farmTestSpring); got != 0 {
		t.Fatalf("整冬工作秒应 0，得到 %v", got)
	}
	if got := ActiveFarmSecondsBetween(farmTestWinter-3600, farmTestWinter+3600); !closeTo(got, 3600, 2) {
		t.Fatalf("跨冬活跃秒 = %v，期望 3600", got)
	}

	// 到点成熟的直接枯萎：田里产量归 0、库存不倒退
	ripe := createFreshFarm(farmTestWinter-20*3600, false)
	ripe.Stored = 7
	ripe = AdvanceFarm(ripe, farmTestWinter, farmTestSeed, true, false, true, 1, 1)
	withered := firstPlantedField(t, ripe)
	if withered.HarvestedAt == nil || *withered.HarvestedAt != farmTestWinter {
		t.Fatalf("枯萎时刻 = %v，期望 %v", withered.HarvestedAt, farmTestWinter)
	}
	if withered.Yield != 0 {
		t.Fatalf("枯萎产量应归 0，得到 %v", withered.Yield)
	}
	if FieldRemainingOf(withered) != 0 {
		t.Fatalf("枯萎不该还有可采，得到 %v", FieldRemainingOf(withered))
	}
	if ripe.Stored != 7 {
		t.Fatalf("库存不该倒退，得到 %v", ripe.Stored)
	}
	if ripe.Harvest != nil {
		t.Fatal("枯萎应清掉采摘")
	}

	views := FarmFieldViews([]PlantationFarm{ripe})
	found := false
	for _, view := range views {
		if view.Coord == withered.Coord {
			found = true
			if view.Stage != "harvested" {
				t.Fatalf("视图阶段 = %q，期望 harvested", view.Stage)
			}
		}
	}
	if !found {
		t.Fatal("枯萎的田应进建视图")
	}
}

// —— 玉米田（describe「玉米田」） ——

func TestCornSpecMultiplier(t *testing.T) {
	// 玉米比莓果多一半：产量区间与采摘速度都放大 1.5 倍
	berry := CropSpecs["berry"]
	corn := CropSpecs["corn"]
	// TS toEqual({ yieldMin: 1.5, yieldMax: 1.5, harvestPerHour: 1.5 })
	got := struct {
		yieldMin, yieldMax, harvestPerHour float64
	}{
		corn.YieldMin / berry.YieldMin,
		corn.YieldMax / berry.YieldMax,
		corn.HarvestPerHour / berry.HarvestPerHour,
	}
	want := struct {
		yieldMin, yieldMax, harvestPerHour float64
	}{1.5, 1.5, 1.5}
	if got != want {
		t.Fatalf("玉米/莓果 = %+v，期望 %+v", got, want)
	}
}

func TestCornFieldYieldAndHarvest(t *testing.T) {
	// 玉米田的产量与采摘速度都按玉米算，成熟时间与莓果一样
	home := mockCoord20(0, 0)
	slots := Neighbors(home.Col, home.Row)
	// TS createFarm(HOME, SLOTS, 0, SEED, false, 'corn')
	farm := CreateFarm(home, slots[:], 0, farmTestSeed, false, "corn")
	first := firstPlantedField(t, farm)
	if first.Crop != "corn" {
		t.Fatalf("第一格作物 = %q，期望 corn", first.Crop)
	}
	if first.Yield < CropSpecs["corn"].YieldMin || first.Yield > CropSpecs["corn"].YieldMax {
		t.Fatalf("玉米产量 %v 越界 [%v,%v]", first.Yield, CropSpecs["corn"].YieldMin, CropSpecs["corn"].YieldMax)
	}

	farm = AdvanceFarm(farm, CropGrowGameSeconds, farmTestSeed, false, false, true, 1, 1)
	if stage, ok := FieldStageOf(fieldAtCoord(t, farm, first.Coord)); !ok || stage != "ripe" {
		t.Fatalf("18h 应成熟，得到 %q,%v", stage, ok)
	}

	// 第二天 08:00 开始采，采一小时的量按玉米算
	farm = AdvanceFarm(farm, 32*3600, farmTestSeed, false, false, true, 1, 1)
	if farm.Harvest == nil {
		t.Fatal("08:00 应开采")
	}
	before := farm.Stored
	farm = AdvanceFarm(farm, 33*3600, farmTestSeed, false, false, true, 1, 1)
	if !closeTo(farm.Stored-before, CropSpecs["corn"].HarvestPerHour, 2) {
		t.Fatalf("一小时应采 %v 份，stored-baseline = %v", CropSpecs["corn"].HarvestPerHour, farm.Stored-before)
	}
}

func TestCornSwitchKeepsPlantedFields(t *testing.T) {
	// 改成玉米只管以后新种的田：已种下的莓果田作物、产量、采摘速度都不动
	farm := createFreshFarm(0, false)
	farm = AdvanceFarm(farm, CropGrowGameSeconds, farmTestSeed, false, false, true, 1, 1)
	berry := firstPlantedField(t, farm)
	berryYield := berry.Yield

	// 换成玉米：这座园以后新种的田是玉米（TS { ...farm, crop: 'corn' }）
	farm.Crop = "corn"
	farm = AdvanceFarm(farm, 32*3600, farmTestSeed, false, false, true, 1, 1)
	before := farm.Stored
	farm = AdvanceFarm(farm, 33*3600, farmTestSeed, false, false, true, 1, 1)
	// 旧田照旧按莓果的速度采
	if !closeTo(farm.Stored-before, CropSpecs["berry"].HarvestPerHour, 2) {
		t.Fatalf("旧田应按莓果速度采 %v 份，stored-baseline = %v", CropSpecs["berry"].HarvestPerHour, farm.Stored-before)
	}
	after := fieldAtCoord(t, farm, berry.Coord)
	if after.Crop != "berry" || after.Yield != berryYield {
		t.Fatalf("已种下的田不该变：crop=%q yield=%v，期望 berry/%v", after.Crop, after.Yield, berryYield)
	}

	// 下一茬成熟后新种的田按玉米来
	farm = AdvanceFarm(farm, 37*3600, farmTestSeed, false, false, true, 1, 1)
	corn := FarmField{}
	found := false
	for _, field := range farm.Fields {
		if field.Crop == "corn" {
			corn = field
			found = true
		}
	}
	if !found {
		t.Fatal("应有按玉米种下的新田")
	}
	if corn.Yield < CropSpecs["corn"].YieldMin || corn.Yield > CropSpecs["corn"].YieldMax {
		t.Fatalf("玉米田产量 %v 越界 [%v,%v]", corn.Yield, CropSpecs["corn"].YieldMin, CropSpecs["corn"].YieldMax)
	}
}

func TestCropChoicesOf(t *testing.T) {
	// 没买下 Corn 科技就只给莓果一种
	// TS toEqual({ before: ['berry'], after: ['berry', 'corn'] })
	if got := CropChoicesOf([]string{}); !slices.Equal(got, []string{"berry"}) {
		t.Fatalf("没买 corn 时可选 = %v，期望 [berry]", got)
	}
	if got := CropChoicesOf([]string{"corn"}); !slices.Equal(got, []string{"berry", "corn"}) {
		t.Fatalf("买下 corn 后可选 = %v，期望 [berry corn]", got)
	}
}
