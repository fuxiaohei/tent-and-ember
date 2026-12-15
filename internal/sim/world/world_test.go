package world

// 镜像 TS test/world/world.test.ts（rev acb1c08，「AGE II 解锁」段 rev e8eced7）。
// 本文件覆盖 describe「游戏世界」（31 it）「经验接线」（3 it）「口粮选择」（5 it）
// 「消耗预估」（2 it）共 41 个 it，加 describe「AGE II 解锁」（3 it）共 44 个；
// describe「营地升级」「锯木厂」「熏鱼坊」（15 it）
// 在 worldsave_test.go。断言值与期望表达式照抄 TS（JS number → float64；
// toBeCloseTo 用 wtCloseTo；toBe 恒等里 View 缓存类是真指针恒等，对象值恒等降级值相等）。

import (
	"encoding/json"
	"math"
	"slices"
	"testing"

	sim "tiny-town-go/internal/sim"
)

// —— 断言小助手 ——

// wtCloseTo 镜像 vitest expect(x).toBeCloseTo(y, digits)：|got-want| < 10^-digits / 2。
func wtCloseTo(t *testing.T, label string, got, want float64, digits int) {
	t.Helper()
	if math.Abs(got-want) >= math.Pow(10, -float64(digits))/2 {
		t.Fatalf("%s = %v，期望 %v（closeTo %d 位）", label, got, want, digits)
	}
}

// wtEq 镜像 expect(...).toBe / toEqual 的值比较。
func wtEq[T comparable](t *testing.T, label string, got, want T) {
	t.Helper()
	if got != want {
		t.Fatalf("%s = %+v，期望 %+v", label, got, want)
	}
}

// wtTrue 镜像 expect(cond).toBe(true)（含 .not.toBeNull 一类布尔化断言）。
func wtTrue(t *testing.T, label string, cond bool) {
	t.Helper()
	if !cond {
		t.Fatalf("%s 不成立", label)
	}
}

// wtSliceEq 镜像 expect(array).toEqual([...]) 的切片值比较。
func wtSliceEq[T comparable](t *testing.T, label string, got, want []T) {
	t.Helper()
	if !slices.Equal(got, want) {
		t.Fatalf("%s = %v，期望 %v", label, got, want)
	}
}

// —— 世界读值小助手 ——

// wtSiteList 把视图里的 SiteView 摊回 BuildSite 列表（TS 结构化类型直接当 BuildSite[] 用）。
func wtSiteList(view *WorldView) []sim.BuildSite {
	sites := make([]sim.BuildSite, len(view.Sites))
	for i := range view.Sites {
		sites[i] = view.Sites[i].BuildSite
	}
	return sites
}

// wtFree 镜像 TS `freeSpot(view, building)!`（harness.FreeSpot，找不到即 fail）。
func wtFree(t *testing.T, view *WorldView, building string) sim.TileCoord {
	t.Helper()
	spot, ok := FreeSpot(view, building)
	if !ok {
		t.Fatalf("freeSpot(%s) 找不到空地", building)
	}
	return spot
}

// wtFirstOK 镜像 TS `grid.cells.find((cell) => buildBlock(building, cell, tiles, sites) === null)!`。
func wtFirstOK(t *testing.T, cells []sim.TileCoord, tiles *sim.TileMap, sites []sim.BuildSite, building string) sim.TileCoord {
	t.Helper()
	for _, cell := range cells {
		if sim.BuildBlock(building, cell, tiles, sites) == "" {
			return cell
		}
	}
	t.Fatalf("buildBlock(%s) 没有能落的格", building)
	return sim.TileCoord{}
}

// wtBlockCell 镜像 TS `cells.find((cell) => buildBlock(...) === reason)`（找不到交 false ⇔ undefined）。
func wtBlockCell(cells []sim.TileCoord, tiles *sim.TileMap, sites []sim.BuildSite, building, reason string) (sim.TileCoord, bool) {
	for _, cell := range cells {
		if sim.BuildBlock(building, cell, tiles, sites) == reason {
			return cell, true
		}
	}
	return sim.TileCoord{}, false
}

// wtFindSite 镜像 TS `sites.find((site) => site.building === building)!`。
func wtFindSite(t *testing.T, view *WorldView, building string) *SiteView {
	t.Helper()
	for i := range view.Sites {
		if view.Sites[i].Building == building {
			return &view.Sites[i]
		}
	}
	t.Fatalf("sites 里没有 %s", building)
	return nil
}

// wtCampSite 镜像 TS `sites.find((site) => isCampBuilding(site.building))!`。
func wtCampSite(t *testing.T, view *WorldView) *SiteView {
	t.Helper()
	for i := range view.Sites {
		if sim.IsCampBuilding(view.Sites[i].Building) {
			return &view.Sites[i]
		}
	}
	t.Fatal("sites 里没有营地")
	return nil
}

// wtHarvestOf 镜像 TS `sites.find(...)!` + `.harvest!`。
func wtHarvestOf(t *testing.T, view *WorldView, building string) *HarvestView {
	t.Helper()
	site := wtFindSite(t, view, building)
	if site.Harvest == nil {
		t.Fatalf("%s 没有 harvest 读值", building)
	}
	return site.Harvest
}

// wtProcessOf 镜像 TS `sites.find(...)!` + `.process!`。
func wtProcessOf(t *testing.T, view *WorldView, building string) *ProcessView {
	t.Helper()
	site := wtFindSite(t, view, building)
	if site.Process == nil {
		t.Fatalf("%s 没有 process 读值", building)
	}
	return site.Process
}

// wtFarmOf 镜像 TS `sites.find(...)!` + `.farm!`。
func wtFarmOf(t *testing.T, view *WorldView, building string) *FarmView {
	t.Helper()
	site := wtFindSite(t, view, building)
	if site.Farm == nil {
		t.Fatalf("%s 没有 farm 读值", building)
	}
	return site.Farm
}

// wtFieldAt 镜像 TS `fields.find((field) => sameCoord(field.coord, coord))!`。
func wtFieldAt(t *testing.T, view *WorldView, coord sim.TileCoord) sim.FarmFieldView {
	t.Helper()
	for _, field := range view.Fields {
		if sim.SameCoord(&field.Coord, &coord) {
			return field
		}
	}
	t.Fatalf("fields 里没有 (%d,%d)", coord.Col, coord.Row)
	return sim.FarmFieldView{}
}

// wtStoreAt 镜像 TS `stores.find((store) => sameCoord(store.coord, coord))!`。
func wtStoreAt(t *testing.T, view *WorldView, coord sim.TileCoord) StoreView {
	t.Helper()
	for _, store := range view.Stores {
		if sim.SameCoord(&store.Coord, &coord) {
			return store
		}
	}
	t.Fatalf("stores 里没有 (%d,%d)", coord.Col, coord.Row)
	return StoreView{}
}

// wtHarvestAt 镜像 TS `harvests.find((harvest) => sameCoord(harvest.camp, coord))!`。
func wtHarvestAt(t *testing.T, harvests []sim.SiteHarvest, coord sim.TileCoord) *sim.SiteHarvest {
	t.Helper()
	for i := range harvests {
		if sim.SameCoord(&harvests[i].Camp, &coord) {
			return &harvests[i]
		}
	}
	t.Fatalf("harvests 里没有 (%d,%d)", coord.Col, coord.Row)
	return nil
}

// —— 存档小助手 ——

// wtRoundTrip 镜像 TS `parseSave(serializeSave(save))!`。
func wtRoundTrip(t *testing.T, save sim.GameSave) sim.GameSave {
	t.Helper()
	out, ok := sim.ParseSave(sim.SerializeSave(save))
	if !ok {
		t.Fatal("存档走一遍 JSON 就读不回来了")
	}
	return out
}

// wtReshape 把存档过一趟 JSON 打补丁，模拟磁盘上缺键的旧档
// （TS 测试手搓旧对象再 parseSave；Go 结构体放不下「缺键」，只能走 JSON）。
func wtReshape(t *testing.T, save sim.GameSave, patch func(map[string]any)) sim.GameSave {
	t.Helper()
	data, err := json.Marshal(save)
	if err != nil {
		t.Fatalf("wtReshape: 序列化失败: %v", err)
	}
	var object map[string]any
	if err := json.Unmarshal(data, &object); err != nil {
		t.Fatalf("wtReshape: 反序列化失败: %v", err)
	}
	patch(object)
	fixed, err := json.Marshal(object)
	if err != nil {
		t.Fatalf("wtReshape: 重新序列化失败: %v", err)
	}
	out, ok := sim.ParseSave(string(fixed))
	if !ok {
		t.Fatalf("wtReshape: 旧档读不回来: %s", fixed)
	}
	return out
}

// wtCampSave 镜像 TS campSave：建好营地的存档（营地周围六格全是空地）。
func wtCampSave(t *testing.T, startSeconds float64) (sim.GameSave, sim.TileCoord) {
	t.Helper()
	seed := u32(11)
	w := CreateGameWorld(GameWorldOptions{
		Frame:        sim.GridFrame,
		Seed:         &seed,
		Name:         "Test Hollow",
		StartSeconds: startSeconds,
	})
	view := w.View()
	var spot sim.TileCoord
	found := false
	for _, cell := range view.Grid.Cells {
		tile, ok := view.Tiles.Get(cell)
		if !ok || tile.Terrain != "flat" || tile.Element != "" {
			continue
		}
		clear := true
		for _, next := range sim.Neighbors(cell.Col, cell.Row) {
			around, aroundOK := view.Tiles.Get(next)
			if !aroundOK || !around.Inside || around.Terrain != "flat" || around.Element != "" {
				clear = false
				break
			}
		}
		if clear {
			spot = cell
			found = true
			break
		}
	}
	if !found {
		t.Fatal("wtCampSave: 找不到周围六格全是空地的营地位")
	}
	w.Input.Place = &sim.PlaceRequest{Building: "base-camp", Coord: spot}
	w.Tick()
	// 升级要求营地已建成：把两段工期走完，顺带长出自己的 4 个村民
	w.Input.RealSeconds = sim.TotalGameSecondsOf("base-camp") / sim.GameSecondsPerRealSecond
	w.Tick()
	return w.Save(), spot
}

// wtFedSave 镜像 TS fedSave：把一份营地存档喂到「经验到顶 + 付得起」。
func wtFedSave(save sim.GameSave) sim.GameSave {
	out := save
	experience := *save.Experience
	experience.Value = sim.ExperienceMax
	out.Experience = &experience
	out.Storage.Camp = sim.ResourceStock{Wood: 100, Stone: 20, Food: 200, Fish: 0} // {...EMPTY_RESOURCES, …}
	return out
}

// —— describe「游戏世界」 ——

func TestWorldSaveRestore(t *testing.T) {
	// 存档恢复：时间 / 仓储 / 建筑 / 采掉的格照存档来，再存不丢
	seed := u32(11)
	w := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Seed: &seed, Name: "Test Hollow", StartSeconds: 3000})
	view := w.View()
	var spot sim.TileCoord
	found := false
	for _, cell := range view.Grid.Cells {
		tile, ok := view.Tiles.Get(cell)
		if ok && tile.Terrain == "flat" && tile.Element == "" {
			spot = cell
			found = true
			break
		}
	}
	if !found {
		t.Fatal("找不到一块平地")
	}
	w.Input.Place = &sim.PlaceRequest{Building: "base-camp", Coord: spot}
	w.Tick()
	wtEq(t, "sites", len(w.View().Sites), 1)

	tree := w.View().Props.Trees[0]
	treeKey := sim.LocalKey(sim.GlobalFrame, tree.Col, tree.Row)
	base := w.Save()
	saved := base
	saved.Seconds = 200_000
	saved.Storage.Camp = sim.ResourceStock{Wood: 5, Stone: 1, Food: 2, Fish: 3} // {...EMPTY_RESOURCES, …}
	saved.Cleared = []int32{treeKey}
	restored := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &saved})
	view2 := restored.View()
	wtEq(t, "seconds", view2.Seconds, 200_000.0)
	wtEq(t, "storage", view2.Storage, sim.ResourceStock{Wood: 5, Stone: 1, Food: 2, Fish: 3})
	buildings := make([]string, len(view2.Sites))
	for i := range view2.Sites {
		buildings[i] = view2.Sites[i].Building
	}
	wtSliceEq(t, "sites.building", buildings, []string{"base-camp"})
	wtTrue(t, "sites[0].coord 是原 spot", sim.SameCoord(&view2.Sites[0].Coord, &spot))
	wtEq(t, "props.trees", len(view2.Props.Trees), len(base.Props.Trees))
	// 采掉的格不再有元素；再存这份痕迹不丢
	clearedTile, _ := view2.Tiles.Get(tree.TileCoord)
	wtTrue(t, "采掉的格没有元素", clearedTile.Element == "")
	wtTrue(t, "cleared 含 treeKey", slices.Contains(restored.Save().Cleared, treeKey))
	wtEq(t, "再存的 seconds", restored.Save().Seconds, 200_000.0)
}

func TestWorldLegacyStockAndTrends(t *testing.T) {
	// 旧档的存量与趋势只有老四项：缺的键补 0 / 补平，存一次再读照旧
	w := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, StartSeconds: 0})
	base := w.Save()
	// 老格式是故意的：JSON 一趟回来就是磁盘上只有四项的旧档
	oldSave := wtReshape(t, base, func(object map[string]any) {
		storage := object["storage"].(map[string]any)
		storage["camp"] = map[string]any{"wood": 5, "stone": 1, "food": 2, "fish": 3}
		storage["past"] = map[string]any{"wood": 5, "stone": 1, "food": 2, "fish": 3}
		storage["trends"] = map[string]any{
			"wood":  map[string]any{"shown": "flat", "pending": nil},
			"stone": map[string]any{"shown": "flat", "pending": nil},
			"food":  map[string]any{"shown": "flat", "pending": nil},
			"fish":  map[string]any{"shown": "flat", "pending": nil},
		}
	})
	restored := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &oldSave})
	view := restored.View()
	wtEq(t, "storage", view.Storage, sim.ResourceStock{Wood: 5, Stone: 1, Food: 2, Fish: 3})
	wtEq(t, "resourceTrends.plank", view.ResourceTrends.Plank, sim.FlatTrend)
	wtEq(t, "storageTotal", sim.StorageTotal(view.Storage), 11.0)

	// 存一次再读回：七项都在，数值照旧
	againSave := wtRoundTrip(t, restored.Save())
	again := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &againSave})
	wtEq(t, "again storage", again.View().Storage, sim.ResourceStock{Wood: 5, Stone: 1, Food: 2, Fish: 3})
	wtEq(t, "again resourceTrends.coin", again.View().ResourceTrends.Coin, sim.FlatTrend)
}

func TestWorldTimeAndSpeedInput(t *testing.T) {
	// 时间与倍率跟着宿主输入走，暂停与非法时长都不推进
	w := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, StartSeconds: 10})

	w.Input.RealSeconds = 0.5
	w.Tick()
	wtCloseTo(t, "seconds", w.View().Seconds, 10+0.5*10*60, 2)
	// realSeconds 读完清零：不再推进
	w.Tick()
	wtCloseTo(t, "seconds", w.View().Seconds, 10+0.5*10*60, 2)

	// 倍率：2× / 4× 按倍率推进，输入应用后清空
	w.Input.Speed = ip(2)
	w.Input.RealSeconds = 1
	w.Tick()
	wtEq(t, "speed", w.View().Speed, 2)
	wtCloseTo(t, "seconds", w.View().Seconds, 10+0.5*10*60+2*10*60, 2)
	// 视图里的时钟按 10 分钟整点向下取
	wtEq(t, "clock", w.View().Clock, sim.GameClock{Hours: 0, Minutes: 20})
	wtTrue(t, "input.speed 清空", w.Input.Speed == nil)

	w.Input.Speed = ip(4)
	w.Tick()
	wtEq(t, "speed", w.View().Speed, 4)
	wtCloseTo(t, "seconds", w.View().Seconds, 10+0.5*10*60+2*10*60, 2)

	// 暂停（倍率 0）不推进时间，恢复倍率后继续走
	paused := w.View().Seconds
	w.Input.Speed = ip(0)
	w.Input.RealSeconds = 1
	w.Tick()
	wtEq(t, "speed", w.View().Speed, 0)
	wtEq(t, "seconds", w.View().Seconds, paused)

	w.Input.Speed = ip(2)
	w.Input.RealSeconds = 0.5
	w.Tick()
	wtEq(t, "speed", w.View().Speed, 2)
	wtCloseTo(t, "seconds", w.View().Seconds, paused+0.5*10*60*2, 2)

	// 非法的现实时长不推进时间
	settled := w.View().Seconds
	w.Input.RealSeconds = math.NaN()
	w.Tick()
	wtEq(t, "seconds", w.View().Seconds, settled)
}

func TestWorldMealEveryTwelveHours(t *testing.T) {
	// 人口每 12 小时吃一餐：食物和鱼从仓储扣，春天只有维护费扣木头
	seed := u32(77)
	w := CreateGameWorld(GameWorldOptions{
		Frame:        sim.GridFrame,
		Seed:         &seed,
		StartSeconds: sim.StartGameSeconds,
	})
	PlaceCamp(w, nil)

	// 每小时按 4 人 × 1/12 份扣，12:00 已结算 09 / 10 / 11 / 12 四次
	AdvanceTo(w, 9*3600)
	wtEq(t, "meal.at", w.View().Meal.At, 9*3600.0)
	wtCloseTo(t, "meal.food", w.View().Meal.Food, 4.0/12, 2)
	wtCloseTo(t, "storage.food", w.View().Storage.Food, float64(sim.DefaultResources["food"])-4.0/12, 2)

	AdvanceTo(w, 12*3600)
	fed := w.View()
	wtEq(t, "fed meal.at", fed.Meal.At, 12*3600.0)
	wtCloseTo(t, "fed meal.food", fed.Meal.Food, 4.0/12, 2)
	wtCloseTo(t, "fed storage.food", fed.Storage.Food, float64(sim.DefaultResources["food"])-4.0/3, 2)
	// 春天不烧柴：木头只走维护费，营地 1 座 × 1/24 每小时
	wtCloseTo(t, "fed storage.wood", fed.Storage.Wood, float64(sim.DefaultResources["wood"])-4.0/24, 2)

	// 同一时刻再 tick 不重复扣
	w.Tick()
	wtCloseTo(t, "storage.food", w.View().Storage.Food, float64(sim.DefaultResources["food"])-4.0/3, 2)

	// 到 14:00 共结算 6 次，4 人一共吃掉 2 点，速度仍是每人 12 小时 1 点
	AdvanceTo(w, 14*3600)
	wtCloseTo(t, "storage.food", w.View().Storage.Food, float64(sim.DefaultResources["food"])-2, 2)

	// 一次跨过 18 个餐点推到次日 08:00：每餐各结算一次，不补扣
	AdvanceTo(w, sim.StartGameSeconds+sim.DayGameSeconds)
	meal := w.View().Meal
	wtEq(t, "meal.at", meal.At, float64(sim.DayGameSeconds+sim.StartGameSeconds))
	wtEq(t, "meal.unfed", meal.Unfed, 0.0)
	wtEq(t, "meal.cold", meal.Cold, 0.0)
	wtCloseTo(t, "meal.food", meal.Food, 4.0/12, 2)
	wtCloseTo(t, "storage.food", w.View().Storage.Food, float64(sim.DefaultResources["food"])-8, 2)
}

func TestWorldWinterMealAndShortfall(t *testing.T) {
	// 冬天餐点扣木材、食物与柴火都按 8 小时 1 点；仓储空时记缺口不出负数
	winter := float64(3 * sim.DaysPerSeason * sim.DayGameSeconds)
	// 柴火受冬景（暖冬 / 严冬）影响：挑一个第 1 年年景不落冬天的种子，这条测的是基础消耗
	seed := uint32(1)
	for sim.OmenSeasonOf(sim.OmenOf(seed, 1)) == "winter" {
		seed++
	}
	w := CreateGameWorld(GameWorldOptions{
		Frame:        sim.GridFrame,
		Seed:         &seed,
		StartSeconds: winter + sim.StartGameSeconds,
	})
	PlaceCamp(w, nil)

	w.Input.RealSeconds = (winter + 12*3600 - w.View().Seconds) / (sim.GameSecondsPerRealSecond * sim.DefaultSpeed)
	w.Tick()
	wtEq(t, "meal.at", w.View().Meal.At, float64(winter+12*3600))
	wtEq(t, "meal.cold", w.View().Meal.Cold, 0.0)
	wtCloseTo(t, "meal.wood", w.View().Meal.Wood, 4.0/8, 2)
	// 柴火 4 人 × 4 小时 × 1/8 + 维护费 4×1/24
	wtCloseTo(t, "storage.wood", w.View().Storage.Wood, float64(sim.DefaultResources["wood"])-2-4.0/24, 2)
	// 冬天每 8 小时 1 点：4 人 × 1/8 = 每小时 0.5 点，09~12 共 2 点
	wtCloseTo(t, "meal.food", w.View().Meal.Food, 1.0/2, 2)
	wtCloseTo(t, "storage.food", w.View().Storage.Food, float64(sim.DefaultResources["food"])-2, 2)

	// 仓储空时记缺口：扣到 0 为止，不出现负数
	emptySeed := u32(77)
	empty := CreateGameWorld(GameWorldOptions{
		Frame:        sim.GridFrame,
		Seed:         &emptySeed,
		StartSeconds: sim.StartGameSeconds,
		Resources:    &sim.ResourceStock{},
	})
	emptyCamp := wtFirstOK(t, empty.View().Grid.Cells, empty.View().Tiles, nil, "base-camp")
	empty.Input.Place = &sim.PlaceRequest{Building: "base-camp", Coord: emptyCamp}
	empty.Tick()
	empty.Input.RealSeconds = sim.TotalGameSecondsOf("base-camp") / sim.GameSecondsPerRealSecond
	empty.Tick()
	empty.Input.RealSeconds = (12*3600 - empty.View().Seconds) / (sim.GameSecondsPerRealSecond * sim.DefaultSpeed)
	empty.Tick()
	wtEq(t, "empty meal.food", empty.View().Meal.Food, 0.0)
	wtEq(t, "empty meal.fish", empty.View().Meal.Fish, 0.0)
	wtCloseTo(t, "empty meal.unfed", empty.View().Meal.Unfed, 4.0/12, 2)
	wtEq(t, "empty storage.wood", empty.View().Storage.Wood, 0.0)
	wtEq(t, "empty storage.stone", empty.View().Storage.Stone, 0.0)
	wtEq(t, "empty storage.food", empty.View().Storage.Food, 0.0)
	wtEq(t, "empty storage.fish", empty.View().Storage.Fish, 0.0)
}

func TestWorldUpkeepPerBuilding(t *testing.T) {
	// 建筑日常维护：每座每天 1 点木柴、每两座向上取整 1 点石头，只算建成的；扣到 0 为止
	// seed 1：这张图放得下五座仓库（77 那张的营地口袋太小）
	seed := u32(1)
	w := CreateGameWorld(GameWorldOptions{
		Frame:     sim.GridFrame,
		Seed:      &seed,
		Resources: &sim.ResourceStock{Wood: 600, Stone: 200, Food: 1000, Fish: 0},
	})
	PlaceCamp(w, nil)

	// 五座仓库：4 个工人各盖一座，第五座没工人，永远停在地基
	for at := 0; at < 5; at++ {
		spot := wtFree(t, w.View(), "warehouse")
		w.Input.Place = &sim.PlaceRequest{Building: "warehouse", Coord: spot}
		w.Tick()
	}
	var doneAt float64
	for _, site := range w.View().Sites {
		if site.Building == "warehouse" && site.StartedAt != nil {
			doneAt = math.Max(doneAt, *site.StartedAt+sim.TotalGameSecondsOf("warehouse"))
		}
	}
	AdvanceTo(w, doneAt)
	// 建成的是营地 + 4 座仓库 = 5 座，维护费按 5 座收，第五座工地不算
	unfinished := 0
	for _, site := range w.View().Sites {
		if site.Stage != "finished" {
			unfinished++
		}
	}
	wtEq(t, "未建成工地", unfinished, 1)

	before := w.View().Storage
	AdvanceTo(w, w.View().Seconds+sim.DayGameSeconds)
	after := w.View().Storage
	wtCloseTo(t, "一天的木柴", before.Wood-after.Wood, 5, 2)
	// AGE1 不收石头
	wtCloseTo(t, "一天的石头", before.Stone-after.Stone, 0, 2)

	// 扣到 0 为止：石头只有 1 点，归 0 后不再往下扣
	bareSeed := u32(77)
	bare := CreateGameWorld(GameWorldOptions{
		Frame:        sim.GridFrame,
		Seed:         &bareSeed,
		StartSeconds: sim.StartGameSeconds,
		Resources:    &sim.ResourceStock{Wood: 10, Stone: 1, Food: 500, Fish: 0},
	})
	bareCamp := wtFirstOK(t, bare.View().Grid.Cells, bare.View().Tiles, nil, "base-camp")
	bare.Input.Place = &sim.PlaceRequest{Building: "base-camp", Coord: bareCamp}
	bare.Tick()
	bare.Input.RealSeconds = sim.TotalGameSecondsOf("base-camp") / sim.GameSecondsPerRealSecond
	bare.Tick()
	bareBefore := bare.View().Storage
	bare.Input.RealSeconds = (2.0 * sim.DayGameSeconds) / (sim.GameSecondsPerRealSecond * sim.DefaultSpeed)
	bare.Tick()
	bareAfter := bare.View().Storage
	wtCloseTo(t, "两天的木柴", bareBefore.Wood-bareAfter.Wood, 2, 2)
	wtCloseTo(t, "AGE1 石头不动", bareAfter.Stone, 1, 2)
}

func TestWorldCampSpacingLumberSpots(t *testing.T) {
	// 建筑要隔一格之后，营地选在最开阔的一格，每张图都还有伐木场可落
	for _, seedValue := range []uint32{1, 2, 3, 12} {
		seed := u32(int64(seedValue))
		w := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Seed: &seed, StartSeconds: sim.StartGameSeconds})
		open := w.View()
		freeAround := func(cell sim.TileCoord) int {
			count := 0
			for _, next := range sim.Neighbors(cell.Col, cell.Row) {
				tile, _ := open.Tiles.Get(next)
				if sim.IsWalkable(tile) {
					count++
				}
			}
			return count
		}
		placeable := make([]sim.TileCoord, 0)
		for _, cell := range open.Grid.Cells {
			if sim.BuildBlock("base-camp", cell, open.Tiles, nil) == "" {
				placeable = append(placeable, cell)
			}
		}
		slices.SortStableFunc(placeable, func(a, b sim.TileCoord) int { return freeAround(b) - freeAround(a) })
		camp := placeable[0]
		w.Input.Place = &sim.PlaceRequest{Building: "base-camp", Coord: camp}
		w.Tick()
		w.Input.RealSeconds = sim.TotalGameSecondsOf("base-camp") / sim.GameSecondsPerRealSecond
		w.Tick()

		view := w.View()
		lumber := 0
		for _, cell := range view.Grid.Cells {
			if sim.BuildBlock("lumber-camp", cell, view.Tiles, wtSiteList(view)) == "" {
				lumber++
			}
		}
		wtTrue(t, "每张图都还有伐木场可落", lumber > 0)
	}
}

func TestWorldPlaceCampOnceAndStages(t *testing.T) {
	// 落营地：只有第一次生效，阶段随游戏时间从地基走到建成
	w := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame})
	open := make([]sim.TileCoord, 0)
	for _, cell := range w.View().Grid.Cells {
		if sim.BuildBlock("base-camp", cell, w.View().Tiles, nil) == "" {
			open = append(open, cell)
		}
	}
	first := open[0]
	second := open[1]

	w.Input.Place = &sim.PlaceRequest{Building: "base-camp", Coord: sim.TileCoord{Col: -1, Row: -1}}
	w.Tick()
	wtEq(t, "越界的落位不生效", len(w.View().Sites), 0)

	w.Input.Place = &sim.PlaceRequest{Building: "base-camp", Coord: first}
	w.Tick()
	wtEq(t, "sites", len(w.View().Sites), 1)
	site := w.View().Sites[0]
	wtEq(t, "sites[0].coord", site.Coord, first)
	wtEq(t, "sites[0].building", site.Building, "base-camp")
	wtEq(t, "sites[0].stage", site.Stage, "foundation")

	w.Input.Place = &sim.PlaceRequest{Building: "base-camp", Coord: second}
	w.Tick()
	wtEq(t, "第二次落营地不生效", len(w.View().Sites), 1)

	w.Input.RealSeconds = sim.TotalGameSecondsOf("base-camp") / sim.GameSecondsPerRealSecond
	w.Tick()
	wtEq(t, "建成 stage", w.View().Sites[0].Stage, "finished")
}

func TestWorldCaravanPostFromMarket(t *testing.T) {
	// 市场落下就定商队出现点：贴边那格不许再盖，存档带上、旧档按规则补算
	stock := sim.ResourceStock{Wood: 200, Stone: 100, Food: 100} // {...EMPTY_RESOURCES, …}
	w := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Resources: &stock})
	PlaceCamp(w, nil)
	market := wtFree(t, w.View(), "market")
	w.Input.Place = &sim.PlaceRequest{Building: "market", Coord: market}
	w.Tick()
	view := w.View()
	post := view.CaravanPost
	sitesAfter := len(view.Sites)

	// 出现点那格再盖仓库：拦「occupied」，工地数不变
	w.Input.Place = &sim.PlaceRequest{Building: "warehouse", Coord: *post}
	w.Tick()
	blocked := len(w.View().Sites) == sitesAfter

	// 存档带上（过一遍 JSON 校验也认）；0.2.7-2 的旧档只有格子、或干脆没带，载入都能补回同一个格
	saved := w.Save()
	roundTripped := wtRoundTrip(t, saved)
	oldSave := saved
	oldSave.CaravanPost = nil
	restored := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &oldSave})
	legacySave := oldSave
	legacySave.CaravanPost = &sim.CaravanPostValue{Legacy: post} // TS 旧档形状：裸 {col,row}
	legacy := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &legacySave})
	// 出现点到市场通一条土路；旧档把路段抹了，读档也会补回来
	linked := post != nil && len(sim.RoadPath(*post, market, w.View().Roads)) > 0
	strippedSave := oldSave
	strippedSave.Roads = []sim.RoadLink{}
	stripped := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &strippedSave})
	backfilledRoad := post != nil && len(sim.RoadPath(*post, market, stripped.View().Roads)) > 0

	onEdge := false
	if post != nil {
		for _, next := range sim.Neighbors(post.Col, post.Row) {
			tile, ok := view.Tiles.Get(next)
			if !(ok && tile.Inside) {
				onEdge = true
			}
		}
	}
	savedPost := roundTripped.CaravanPost
	backfilled := restored.View().CaravanPost
	legacyPost := legacy.View().CaravanPost

	got := struct {
		picked         bool
		onEdge         bool
		blocked        bool
		linked         bool
		backfilledRoad bool
		saved          bool // TS expect.objectContaining({coord: post})
		backfilled     bool
		legacyShape    bool
	}{
		picked:         post != nil,
		onEdge:         onEdge,
		blocked:        blocked,
		linked:         linked,
		backfilledRoad: backfilledRoad,
		saved:          savedPost != nil && savedPost.Spot != nil && sim.SameCoord(&savedPost.Spot.Coord, post),
		backfilled:     backfilled != nil && post != nil && sim.SameCoord(backfilled, post),
		legacyShape:    legacyPost != nil && post != nil && sim.SameCoord(legacyPost, post),
	}
	want := struct {
		picked         bool
		onEdge         bool
		blocked        bool
		linked         bool
		backfilledRoad bool
		saved          bool
		backfilled     bool
		legacyShape    bool
	}{true, true, true, true, true, true, true, true}
	if got != want {
		t.Fatalf("got %+v, want %+v", got, want)
	}
}

func TestWorldCaravanPostReplacedWhenUnreachable(t *testing.T) {
	// 旧档的出现点走不到市场：读档重挑一个走得到的，落成时刻不动
	stock := sim.ResourceStock{Wood: 200, Stone: 100, Food: 100}
	w := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Resources: &stock})
	PlaceCamp(w, nil)
	market := wtFree(t, w.View(), "market")
	w.Input.Place = &sim.PlaceRequest{Building: "market", Coord: market}
	w.Tick()
	view := w.View()
	// 市场走不到的一格：地图外、六邻也全在图外的死角
	var dead *sim.TileCoord
	for row := 0; row < sim.GridFrame.Rows && dead == nil; row++ {
		for col := 0; col < sim.GridFrame.Cols; col++ {
			cell := sim.TileCoord{Col: col, Row: row}
			tile, ok := view.Tiles.Get(cell)
			if ok && tile.Inside {
				continue
			}
			near := false
			for _, next := range sim.Neighbors(col, row) {
				if around, aroundOK := view.Tiles.Get(next); aroundOK && around.Inside {
					near = true
				}
			}
			if near {
				continue
			}
			dead = &cell
			break
		}
	}
	deadOrMarket := market
	if dead != nil {
		deadOrMarket = *dead
	}
	saved := w.Save()
	saved.CaravanPost = &sim.CaravanPostValue{Spot: &sim.CaravanPostSpot{Coord: deadOrMarket, PlacedAt: 987}}
	restored := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &saved})
	back := restored.View().CaravanPost
	spot := restored.Save().CaravanPost

	got := struct {
		found     bool
		moved     bool
		reachable bool
		placedAt  float64
	}{
		found:     dead != nil,
		moved:     back != nil && !sim.SameCoord(back, dead),
		reachable: back != nil && len(sim.ShortestWalk(*back, []sim.TileCoord{market}, restored.View().Tiles)) > 0,
		placedAt:  0,
	}
	if spot != nil && spot.Spot != nil {
		got.placedAt = spot.Spot.PlacedAt
	}
	want := struct {
		found     bool
		moved     bool
		reachable bool
		placedAt  float64
	}{true, true, true, 987}
	if got != want {
		t.Fatalf("got %+v, want %+v", got, want)
	}
}

func TestWorldLumberCampPlacementRules(t *testing.T) {
	// 伐木场只能落在林子边上；没有闲人时一直停在地基，也不占别的建筑
	// 木头给够：后面还要验采石场落不下是地形 / 岗位的原因，而不是钱
	stock := sim.ResourceStock{Wood: 200, Stone: 0, Food: 100, Fish: 0}
	w := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Resources: &stock})
	tiles := w.View().Tiles
	spots := make([]sim.TileCoord, 0)
	for _, cell := range w.View().Grid.Cells {
		if sim.BuildBlock("lumber-camp", cell, tiles, wtSiteList(w.View())) == "" {
			spots = append(spots, cell)
		}
	}
	wtTrue(t, "有能落伐木场的格", len(spots) > 0)
	spot := spots[0]
	away, awayOK := wtBlockCell(w.View().Grid.Cells, tiles, nil, "lumber-camp", "no-trees")
	wtTrue(t, "有 no-trees 的格", awayOK)

	w.Input.Place = &sim.PlaceRequest{Building: "lumber-camp", Coord: away}
	w.Tick()
	wtEq(t, "林子外落不下", len(w.View().Sites), 0)

	w.Input.Place = &sim.PlaceRequest{Building: "lumber-camp", Coord: spot}
	w.Tick()
	site := w.View().Sites[0]
	wtEq(t, "building", site.Building, "lumber-camp")
	wtEq(t, "stage", site.Stage, "foundation")
	wtTrue(t, "startedAt 为 null", site.StartedAt == nil)
	wtEq(t, "workers", len(site.Workers), 0)

	// 没有居民可派：推一整天也还在原地等人
	w.Input.RealSeconds = sim.TotalGameSecondsOf("lumber-camp") / sim.GameSecondsPerRealSecond
	w.Tick()
	wtEq(t, "stage", w.View().Sites[0].Stage, "foundation")
	// 岗位照算
	wtEq(t, "population.jobs", w.View().Population.Jobs, 2)

	w.Input.Place = &sim.PlaceRequest{Building: "base-camp", Coord: spot}
	w.Tick()
	wtEq(t, "工地那格不许再盖", len(w.View().Sites), 1)

	// 采石场同理：贴石头 + 没闲人停在地基
	stoneAway, stoneAwayOK := wtBlockCell(w.View().Grid.Cells, tiles, nil, "quarry", "no-stones")
	wtTrue(t, "有 no-stones 的格", stoneAwayOK)
	w.Input.Place = &sim.PlaceRequest{Building: "quarry", Coord: stoneAway}
	w.Tick()
	wtEq(t, "石滩外落不下", len(w.View().Sites), 1)

	stony := wtFree(t, w.View(), "quarry")
	w.Input.Place = &sim.PlaceRequest{Building: "quarry", Coord: stony}
	w.Tick()
	quarrySite := w.View().Sites[1]
	wtEq(t, "quarry building", quarrySite.Building, "quarry")
	wtEq(t, "quarry stage", quarrySite.Stage, "foundation")
	wtTrue(t, "quarry startedAt 为 null", quarrySite.StartedAt == nil)
	wtEq(t, "quarry workers", len(quarrySite.Workers), 0)
	w.Input.RealSeconds = (24 * 3600.0) / sim.GameSecondsPerRealSecond
	w.Tick()
	wtEq(t, "quarry stage", w.View().Sites[1].Stage, "foundation")
	wtEq(t, "quarry progress", w.View().Sites[1].Progress, 0.0)
}

func TestWorldLumberCampStaffing(t *testing.T) {
	// 伐木场派两个闲人：到岗前停在地基，满员才动工，建成后两人成为工人
	seed := u32(77)
	w := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Seed: &seed})
	PlaceCamp(w, nil)
	wtEq(t, "villagers", len(w.View().Villagers), 4)

	spot := wtFree(t, w.View(), "lumber-camp")
	w.Input.Place = &sim.PlaceRequest{Building: "lumber-camp", Coord: spot}
	w.Tick()

	placed := w.View()
	site := wtFindSite(t, placed, "lumber-camp")
	ids := make([]int, len(site.Workers))
	arriveAts := make([]float64, len(site.Workers))
	for i := range site.Workers {
		ids[i] = site.Workers[i].ID
		arriveAts[i] = site.Workers[i].ArriveAt
	}
	// TS 不钉具体 id（v0.4.0 对口优先排序后序随特质走）：验人数 + 到岗时刻 + 工作地挂对
	wtEq(t, "workers 人数", len(ids), 2)
	wtSliceEq(t, "workers.arriveAt", arriveAts, []float64{*site.StartedAt, *site.StartedAt})
	for _, worker := range site.Workers {
		found := false
		for _, person := range placed.Villagers {
			if person.ID == worker.ID {
				found = true
				if person.Workplace == nil || !sim.SameCoord(person.Workplace, &site.Coord) {
					t.Errorf("worker %d 的工作地没挂到伐木场：%v", worker.ID, person.Workplace)
				}
			}
		}
		if !found {
			t.Errorf("worker %d 不在村民表里", worker.ID)
		}
	}
	wtTrue(t, "startedAt 比现在晚", *site.StartedAt > placed.Seconds)
	wtEq(t, "stage", site.Stage, "foundation")
	wtEq(t, "working", site.Working, false)
	wtEq(t, "population", placed.Population, sim.PopulationCount{People: 4, Working: 2, Jobs: 2})
	for _, worker := range site.Workers {
		for _, villager := range placed.Villagers {
			if villager.ID == worker.ID {
				wtTrue(t, "工人派到工地", villager.Workplace != nil && *villager.Workplace == spot)
			}
		}
	}

	// 到岗前一格：还是地基，进度 0
	AdvanceTo(w, *site.StartedAt-1)
	wtEq(t, "到岗前 stage", w.View().Sites[1].Stage, "foundation")
	wtEq(t, "到岗前 progress", w.View().Sites[1].Progress, 0.0)
	wtEq(t, "到岗前 working", w.View().Sites[1].Working, false)

	AdvanceTo(w, *site.StartedAt)
	wtEq(t, "到岗 working", w.View().Sites[1].Working, true)
	wtEq(t, "到岗 stage", w.View().Sites[1].Stage, "foundation")

	AdvanceTo(w, *site.StartedAt+float64(sim.BuildSpecs["lumber-camp"].StageGameSeconds))
	wtEq(t, "一段后 stage", w.View().Sites[1].Stage, "construction")

	AdvanceTo(w, *site.StartedAt+sim.TotalGameSecondsOf("lumber-camp"))
	done := w.View()
	wtEq(t, "建成 stage", done.Sites[1].Stage, "finished")
	wtEq(t, "建成 working", done.Sites[1].Working, false)
	// 人还在岗位上（这一版没有下班），只是不再出来
	wtEq(t, "population", done.Population, sim.PopulationCount{People: 4, Working: 2, Jobs: 2})
}

func TestWorldLumberHarvest(t *testing.T) {
	// 建成的伐木场开始采伐：最近的林地格、白天一小时 1 点，满仓停
	seed := u32(77)
	w := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Seed: &seed, StartSeconds: sim.StartGameSeconds})
	PlaceCamp(w, nil)

	spot := wtFree(t, w.View(), "lumber-camp")
	w.Input.Place = &sim.PlaceRequest{Building: "lumber-camp", Coord: spot}
	w.Tick()

	placed := wtFindSite(t, w.View(), "lumber-camp")
	AdvanceTo(w, *placed.StartedAt+sim.TotalGameSecondsOf("lumber-camp"))

	finished := w.View()
	harvest := wtHarvestOf(t, finished, "lumber-camp")
	wtEq(t, "stage", wtFindSite(t, finished, "lumber-camp").Stage, "finished")
	wtEq(t, "harvest.stored", harvest.Stored, 0.0)
	wtEq(t, "harvest.full", harvest.Full, false)
	wtTrue(t, "harvest.target 不为 null", harvest.Target != nil)
	target := *harvest.Target
	targetWood := sim.TileWoodOf(finished.Props, target)
	wtEq(t, "harvest.remaining", harvest.Remaining, float64(targetWood))

	// 有建成的伐木场、时间没动：快照还是同一份（暂停不刷世界）
	w.Tick()
	if w.View() != finished {
		t.Fatal("view() 应交回同一份快照")
	}

	// 白天的下一个游戏小时 1 点 × 这座的效率（特质 × 心情，v0.4.0），树还在
	rate := sim.SiteEfficiencyOf("lumber-camp", wtFindSite(t, finished, "lumber-camp").Workers, finished.Villagers, finished.Seconds)
	AdvanceTo(w, finished.Seconds+3600)
	after := w.View()
	wtCloseTo(t, "一小时后 stored", wtHarvestOf(t, after, "lumber-camp").Stored, rate, 2)
	wtEq(t, "一小时后 remaining", wtHarvestOf(t, after, "lumber-camp").Remaining, float64(int(float64(targetWood)-rate)))
	treeThere := false
	for _, tree := range after.Props.Trees {
		if sim.SameCoord(&tree.TileCoord, &target) {
			treeThere = true
		}
	}
	wtTrue(t, "树还在", treeThere)

	// 趋势把场里还没送走的木头算进来：仓储数字不动，持有量在涨；
	// 连着两个整点采样都是 +1，方向翻上来了
	AdvanceTo(w, after.Seconds+3600)
	sampled := w.View()
	wtEq(t, "resourceTrends.wood.shown", sampled.ResourceTrends.Wood, "up")
	AdvanceTo(w, sampled.Seconds+600)
	trending := w.View()
	wtEq(t, "storage.wood 不动", trending.Storage.Wood, sampled.Storage.Wood)
	wtTrue(t, "场里存量在涨",
		wtHarvestOf(t, trending, "lumber-camp").Stored > wtHarvestOf(t, sampled, "lumber-camp").Stored)

	// 一直推：第一格先被采完，树消失；采到的木头陆续被车送进镇上仓储
	woodBefore := w.View().Storage.Wood
	for day := 0; day < 40; day++ {
		// TS 以引用恒等判 target 没换；Go 值语义降级为值比较
		h := wtHarvestOf(t, w.View(), "lumber-camp")
		if h.Target == nil || *h.Target != target {
			break
		}
		AdvanceTo(w, w.View().Seconds+sim.DayGameSeconds)
	}
	harvested := w.View()
	targetGone := true
	for _, tree := range harvested.Props.Trees {
		if sim.SameCoord(&tree.TileCoord, &target) {
			targetGone = false
		}
	}
	wtTrue(t, "目标树被采完", targetGone)
	targetTile, _ := harvested.Tiles.Get(target)
	wtTrue(t, "格子上的元素也没了", targetTile.Element == "")
	// 场里不再顶到 400：攒够 20 就送走，仓储一路往上涨
	wtTrue(t, "场里存量低于上限", wtHarvestOf(t, harvested, "lumber-camp").Stored < sim.GatherCapacity)
	wtTrue(t, "仓储涨了", harvested.Storage.Wood > woodBefore)
	// 送走多少，场里就少多少：场里的存量始终在一车以内加上当天的产量
	wtTrue(t, "净增为正", harvested.Storage.Wood-woodBefore > 0)
}

func TestWorldLumberCartDelivery(t *testing.T) {
	// 攒满一车就送到营地：仓储加 10、场里扣 10，天黑不发车
	seed := u32(77)
	w := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Seed: &seed, StartSeconds: sim.StartGameSeconds})
	PlaceCamp(w, nil)

	spot := wtFree(t, w.View(), "lumber-camp")
	w.Input.Place = &sim.PlaceRequest{Building: "lumber-camp", Coord: spot}
	w.Tick()

	startedAt := *wtFindSite(t, w.View(), "lumber-camp").StartedAt
	// 推到建成之后：从这一刻起按小时攒木头
	AdvanceTo(w, startedAt+sim.TotalGameSecondsOf("lumber-camp"))
	woodStart := w.View().Storage.Wood
	storedStart := wtHarvestOf(t, w.View(), "lumber-camp").Stored

	// 白天一小时 1 点：攒一车 10 点要一整个白天，夜里也攒，给足两天
	outbound := false
	for step := 0; step < 2*24*6 && !outbound; step++ {
		AdvanceTo(w, w.View().Seconds+600)
		site := wtFindSite(t, w.View(), "lumber-camp")
		outbound = site.Cart != nil && !site.Cart.Returning
	}
	wtTrue(t, "发车了", outbound)
	// 发车就把场里的存量扣成在途；车没到仓储前木头不进账（维护费还在扣，只会降）
	wtTrue(t, "场里存量扣成在途", wtHarvestOf(t, w.View(), "lumber-camp").Stored < storedStart+sim.CartLoad)
	wtTrue(t, "车没到不进账", w.View().Storage.Wood <= woodStart)
	woodAtDispatch := w.View().Storage.Wood

	// 车到营地那一拍：仓储 +10（一车），路上维护费扣掉一点
	arrived := false
	for step := 0; step < 60 && !arrived; step++ {
		AdvanceTo(w, w.View().Seconds+60)
		arrived = w.View().Storage.Wood > woodStart
	}
	wtTrue(t, "到货了", arrived)
	wtTrue(t, "到货 ≥ 一车 - 维护费", w.View().Storage.Wood >= woodAtDispatch+sim.CartLoad-1)
}

func TestWorldCartSendThreshold(t *testing.T) {
	// 发车门槛随机：没到门槛不发车，攒过头立刻发一车 10 点并重抽门槛
	seed := u32(77)
	w := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Seed: &seed, StartSeconds: sim.StartGameSeconds})
	PlaceCamp(w, nil)

	spot := wtFree(t, w.View(), "lumber-camp")
	w.Input.Place = &sim.PlaceRequest{Building: "lumber-camp", Coord: spot}
	w.Tick()
	startedAt := *wtFindSite(t, w.View(), "lumber-camp").StartedAt
	AdvanceTo(w, startedAt+sim.TotalGameSecondsOf("lumber-camp"))

	// 停在白天 10:30：发车窗口开着，也不跨整点搅吃饭结算
	dayStart := math.Floor(w.View().Seconds/sim.DayGameSeconds) * sim.DayGameSeconds
	at := dayStart + 10*3600 + 1800
	if at <= w.View().Seconds {
		at += sim.DayGameSeconds
	}
	AdvanceTo(w, at)

	base := w.Save()
	savedWith := func(stored float64) sim.GameSave {
		out := base
		harvests := make([]sim.SiteHarvest, len(base.Harvests))
		copy(harvests, base.Harvests)
		for i := range harvests {
			harvests[i].Stored = stored
			harvests[i].SendAt = fp(12)
		}
		out.Harvests = harvests
		out.Consumption.LastMealAt = at - math.Mod(at, 3600)
		return out
	}

	// 门槛 12、存量 10：再走一小段也不发（白天每小时 1 点，攒不到 12）
	waitingSave := savedWith(10)
	waiting := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &waitingSave})
	waiting.Input.RealSeconds = 300.0 / (sim.GameSecondsPerRealSecond * sim.DefaultSpeed)
	waiting.Tick()
	wtTrue(t, "没到门槛不发车", wtFindSite(t, waiting.View(), "lumber-camp").Cart == nil)
	wtTrue(t, "存量不够门槛", wtHarvestOf(t, waiting.View(), "lumber-camp").Stored < 12)

	// 存量 15（攒过头）：立刻发一车 10 点、场里留 5，并重抽下一车门槛
	backlogSave := savedWith(15)
	backlog := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &backlogSave})
	backlog.Input.RealSeconds = 60.0 / (sim.GameSecondsPerRealSecond * sim.DefaultSpeed)
	backlog.Tick()
	backlogSite := wtFindSite(t, backlog.View(), "lumber-camp")
	if backlogSite.Cart == nil {
		t.Fatal("攒过头应该立刻发车")
	}
	wtEq(t, "cart.load", backlogSite.Cart.Load, float64(sim.CartLoad))
	wtCloseTo(t, "场里留 5", wtHarvestOf(t, backlog.View(), "lumber-camp").Stored, 5, 0)
	next := *wtHarvestAt(t, backlog.Save().Harvests, spot).SendAt
	wtTrue(t, "新门槛 ≥ CART_LOAD", next >= sim.CartLoad)
	wtTrue(t, "新门槛 ≤ CART_LOAD + 抖动", next <= sim.CartLoad+sim.CartDepartJitter)
}

func TestWorldCartCapacityLimit(t *testing.T) {
	// 仓储只空出一车的位：两座场只随机发一辆，剩下的货攒在场里
	seed := u32(1)
	w := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Seed: &seed, StartSeconds: sim.StartGameSeconds})
	PlaceCamp(w, nil)

	// 连放两座伐木场（开局 50 木正好付两座 20）；间隔规则会自动隔开
	for i := 0; i < 2; i++ {
		spot := wtFirstOK(t, w.View().Grid.Cells, w.View().Tiles, wtSiteList(w.View()), "lumber-camp")
		w.Input.Place = &sim.PlaceRequest{Building: "lumber-camp", Coord: spot}
		w.Tick()
	}
	ends := [2]float64{}
	index := 0
	for _, site := range w.View().Sites {
		if site.Building == "lumber-camp" {
			ends[index] = *site.StartedAt + sim.TotalGameSecondsOf("lumber-camp")
			index++
		}
	}
	AdvanceTo(w, math.Max(ends[0], ends[1]))

	// 停在白天 10:30：发车窗口开着，也不跨整点搅吃饭结算
	dayStart := math.Floor(w.View().Seconds/sim.DayGameSeconds) * sim.DayGameSeconds
	at := dayStart + 10*3600 + 1800
	if at <= w.View().Seconds {
		at += sim.DayGameSeconds
	}
	AdvanceTo(w, at)

	// 摆好事故现场：两座场都攒了 15 点（都够门槛），仓储只空出一车的位
	base := w.Save()
	capacity := float64(sim.BuildSpecs["base-camp"].Storage)
	harvests := make([]sim.SiteHarvest, len(base.Harvests))
	copy(harvests, base.Harvests)
	for i := range harvests {
		harvests[i].Stored = 15
	}
	saved := base
	saved.Harvests = harvests
	saved.Storage.Camp = sim.ResourceStock{Wood: capacity - sim.CartLoad} // {...EMPTY_RESOURCES, …}
	saved.Consumption.LastMealAt = at - math.Mod(at, 3600)
	restored := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &saved})
	restored.Input.RealSeconds = 60.0 / (sim.GameSecondsPerRealSecond * sim.DefaultSpeed)
	restored.Tick()

	// 只随机发一辆：一辆车在途、一座场扣了 10，另一座原地攒着等下一批空位
	after := restored.View()
	carts := 0
	for _, site := range after.Sites {
		if site.Cart != nil {
			carts++
		}
	}
	shipped := 0
	for _, site := range after.Sites {
		if site.Building == "lumber-camp" && site.Harvest != nil && site.Harvest.Stored < 10 {
			shipped++
		}
	}
	got := struct {
		carts   int
		shipped int
	}{carts, shipped}
	want := struct {
		carts   int
		shipped int
	}{1, 1}
	if got != want {
		t.Fatalf("got %+v, want %+v", got, want)
	}
}

func TestWorldCartFollowsWorkHours(t *testing.T) {
	// 发车跟着各自建筑的工作时段：伐木场改成 20~04 后，夜里照样发车
	// 临时改这一座的配置，跑完删掉；其余建筑仍是默认 8~18
	spec := sim.BuildSpecs["lumber-camp"]
	hours := sim.WorkHours{Start: 20, End: 4}
	spec.WorkHours = &hours
	sim.BuildSpecs["lumber-camp"] = spec
	defer func() {
		restored := sim.BuildSpecs["lumber-camp"]
		restored.WorkHours = nil
		sim.BuildSpecs["lumber-camp"] = restored
	}()

	seed := u32(1)
	w := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Seed: &seed, StartSeconds: sim.StartGameSeconds})
	PlaceCamp(w, nil)

	spot := wtFree(t, w.View(), "lumber-camp")
	w.Input.Place = &sim.PlaceRequest{Building: "lumber-camp", Coord: spot}
	w.Tick()
	startedAt := *wtFindSite(t, w.View(), "lumber-camp").StartedAt
	AdvanceTo(w, startedAt+sim.TotalGameSecondsOf("lumber-camp"))

	// 夜里 22:00：全村作息已收工，但这座场还在工作时段
	dayStart := math.Floor(w.View().Seconds/sim.DayGameSeconds) * sim.DayGameSeconds
	AdvanceTo(w, dayStart+22*3600)
	wtEq(t, "villagersOut", w.View().VillagersOut, false)

	base := w.Save()
	harvests := make([]sim.SiteHarvest, len(base.Harvests))
	copy(harvests, base.Harvests)
	for i := range harvests {
		harvests[i].Stored = 15
		harvests[i].SendAt = fp(12)
	}
	saved := base
	saved.Harvests = harvests
	saved.Consumption.LastMealAt = dayStart + 22*3600 - math.Mod(dayStart+22*3600, 3600)
	restoredWorld := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &saved})
	restoredWorld.Input.RealSeconds = 60.0 / (sim.GameSecondsPerRealSecond * sim.DefaultSpeed)
	restoredWorld.Tick()
	nightSite := wtFindSite(t, restoredWorld.View(), "lumber-camp")
	if nightSite.Cart == nil {
		t.Fatal("夜里（工作时段内）应该发车")
	}
	wtEq(t, "cart.load", nightSite.Cart.Load, float64(sim.CartLoad))
}

func TestWorldWarehouse(t *testing.T) {
	// 仓库：要 1 个工人，建成后成为最近的仓储，货卸进它自己那份
	// seed 7：营地离伐木场很远，挑离伐木场最近的可落点放仓库，它一定比营地近
	seed := u32(7)
	stock := sim.ResourceStock{Wood: 110, Stone: 30, Food: 0, Fish: 0} // 多备木石付维护费
	w := CreateGameWorld(GameWorldOptions{
		Frame:        sim.GridFrame,
		Seed:         &seed,
		StartSeconds: sim.StartGameSeconds,
		Resources:    &stock,
	})
	camp := PlaceCamp(w, nil)

	tiles := w.View().Tiles
	lumberSpot := wtFree(t, w.View(), "lumber-camp")
	w.Input.Place = &sim.PlaceRequest{Building: "lumber-camp", Coord: lumberSpot}
	w.Tick()

	startedAt := *wtFindSite(t, w.View(), "lumber-camp").StartedAt
	AdvanceTo(w, startedAt+sim.TotalGameSecondsOf("lumber-camp"))
	wtEq(t, "伐木场建成", wtFindSite(t, w.View(), "lumber-camp").Stage, "finished")

	// 建筑要隔一格：放不了贴邻，挑离伐木场最近的一格；只要一个闲人，人没到岗先停在地基
	warehouseCells := make([]sim.TileCoord, 0)
	for _, cell := range w.View().Grid.Cells {
		if sim.BuildBlock("warehouse", cell, tiles, wtSiteList(w.View())) == "" {
			warehouseCells = append(warehouseCells, cell)
		}
	}
	slices.SortStableFunc(warehouseCells, func(a, b sim.TileCoord) int {
		return sim.HexDistance(a, lumberSpot) - sim.HexDistance(b, lumberSpot)
	})
	warehouseSpot := warehouseCells[0]
	jobsBefore := w.View().Population.Jobs
	w.Input.Place = &sim.PlaceRequest{Building: "warehouse", Coord: warehouseSpot}
	w.Tick()
	wtEq(t, "population.jobs", w.View().Population.Jobs, jobsBefore+1)
	wtEq(t, "仓库 stage", wtFindSite(t, w.View(), "warehouse").Stage, "foundation")
	wtEq(t, "仓库 workers", len(wtFindSite(t, w.View(), "warehouse").Workers), 1)

	AdvanceTo(w, *wtFindSite(t, w.View(), "warehouse").StartedAt+sim.TotalGameSecondsOf("warehouse"))
	wtEq(t, "仓库建成", wtFindSite(t, w.View(), "warehouse").Stage, "finished")
	warehouseStore := wtStoreAt(t, w.View(), warehouseSpot)
	wtEq(t, "仓库 building", warehouseStore.Building, "warehouse")
	wtEq(t, "仓库 capacity", warehouseStore.Capacity, 1200)
	wtEq(t, "仓库 total", warehouseStore.Total, 0)
	wtEq(t, "营地 capacity", wtStoreAt(t, w.View(), camp).Capacity, 600)

	// 攒满一车：目的地是离伐木场最近的仓库，不是远处的营地
	var trip *CartView
	for hour := 0; hour < 60 && trip == nil; hour++ {
		AdvanceTo(w, w.View().Seconds+3600)
		trip = wtFindSite(t, w.View(), "lumber-camp").Cart
	}
	if trip == nil {
		t.Fatal("一小时一拍推了 60 小时还没发车")
	}
	wtEq(t, "cart.dest", trip.Dest, warehouseSpot)

	// 到货：仓库那份 +10，营地的数不进账（维护费只会往下扣）
	campStock := wtStoreAt(t, w.View(), camp).Stock
	AdvanceTo(w, w.View().Seconds+6*3600)
	wtTrue(t, "仓库收到一车", wtStoreAt(t, w.View(), warehouseSpot).Stock.Wood >= sim.CartLoad)
	wtTrue(t, "营地的木头不进账", wtStoreAt(t, w.View(), camp).Stock.Wood <= campStock.Wood)
}

func TestWorldQuarry(t *testing.T) {
	// 采石场：派两个工人建成，采石头送进仓储的石头一栏
	// seed 1：营地建成之后还剩下放得下采石场的格子（77 这张图没有）
	seed := u32(1)
	w := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Seed: &seed, StartSeconds: sim.StartGameSeconds})
	PlaceCamp(w, nil)

	spot := wtFree(t, w.View(), "quarry")
	w.Input.Place = &sim.PlaceRequest{Building: "quarry", Coord: spot}
	w.Tick()

	// 和伐木场一样：2 个岗位、到岗才动工
	wtEq(t, "workers", len(wtFindSite(t, w.View(), "quarry").Workers), 2)
	wtEq(t, "population.jobs", w.View().Population.Jobs, 2)
	startedAt := *wtFindSite(t, w.View(), "quarry").StartedAt
	AdvanceTo(w, startedAt+sim.TotalGameSecondsOf("quarry"))
	wtEq(t, "建成 stage", wtFindSite(t, w.View(), "quarry").Stage, "finished")

	quarry := w.View()
	harvest := wtHarvestOf(t, quarry, "quarry")
	wtEq(t, "harvest.resource", harvest.Resource, "stone")
	wtTrue(t, "harvest.target 不为 null", harvest.Target != nil)
	target := *harvest.Target
	// 目标是石头格：这一格有石头，木头是 0
	rockThere := false
	for _, rock := range quarry.Props.Rocks {
		if sim.SameCoord(&rock.TileCoord, &target) {
			rockThere = true
		}
	}
	wtTrue(t, "目标是石头格", rockThere)

	// 白天每 2 游戏小时 1 点 × 这座的效率（特质 × 心情，v0.4.0）
	rate := sim.SiteEfficiencyOf("quarry", wtFindSite(t, w.View(), "quarry").Workers, quarry.Villagers, quarry.Seconds)
	woodBefore := quarry.Storage.Wood
	stoneBefore := quarry.Storage.Stone
	AdvanceTo(w, quarry.Seconds+4*3600)
	wtCloseTo(t, "4 小时采 2×rate 点", wtHarvestOf(t, w.View(), "quarry").Stored, 2*rate, 2)

	// 一直推：攒满一车就发车，到营地进仓储的石头栏
	delivered := false
	for hour := 0; hour < 80 && !delivered; hour++ {
		AdvanceTo(w, w.View().Seconds+3600)
		delivered = wtFindSite(t, w.View(), "quarry").Cart != nil
	}
	wtTrue(t, "发车了", delivered)
	cart := wtFindSite(t, w.View(), "quarry").Cart
	if cart == nil {
		t.Fatal("采石场没有车")
	}
	wtEq(t, "cart.load", cart.Load, float64(sim.CartLoad))
	AdvanceTo(w, w.View().Seconds+6*3600)
	// 一车到货；到货后维护费会往回扣一点
	wtTrue(t, "石头进账", w.View().Storage.Stone >= stoneBefore+sim.CartLoad-1)
	// 木头一栏没被石头顶掉：只有维护费在扣，不会涨
	wtTrue(t, "木头不涨", w.View().Storage.Wood <= woodBefore)
}

func TestWorldStaffWhenCampFinishes(t *testing.T) {
	// 营地在建时放伐木场：营地建成的那一帧就派人，不用再操作
	seed := u32(77)
	w := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Seed: &seed})
	camp := wtFirstOK(t, w.View().Grid.Cells, w.View().Tiles, nil, "base-camp")
	w.Input.Place = &sim.PlaceRequest{Building: "base-camp", Coord: camp}
	w.Tick()

	spot := wtFree(t, w.View(), "lumber-camp")
	w.Input.Place = &sim.PlaceRequest{Building: "lumber-camp", Coord: spot}
	w.Tick()
	wtEq(t, "workers 空", len(w.View().Sites[1].Workers), 0)
	wtTrue(t, "startedAt 为 null", w.View().Sites[1].StartedAt == nil)
	wtEq(t, "population", w.View().Population, sim.PopulationCount{People: 0, Working: 0, Jobs: 2})

	w.Input.RealSeconds = sim.TotalGameSecondsOf("base-camp") / sim.GameSecondsPerRealSecond
	w.Tick()
	view := w.View()
	wtEq(t, "villagers", len(view.Villagers), 4)
	wtEq(t, "sites[1].workers", len(view.Sites[1].Workers), 2)
	wtEq(t, "population", view.Population, sim.PopulationCount{People: 4, Working: 2, Jobs: 2})
}

func TestWorldNoIdleWorkersNoStart(t *testing.T) {
	// 闲人不够就不开工：第三座伐木场一个工人也派不到，岗位照算
	// seed 1：这张图有三个互不贴邻的伐木位（77 那张只有两个），木头备足
	seed := u32(1)
	stock := sim.ResourceStock{Wood: 100, Stone: 0, Food: 100, Fish: 0}
	w := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Seed: &seed, Resources: &stock})
	PlaceCamp(w, nil)

	for index := 0; index < 3; index++ {
		spot := wtFree(t, w.View(), "lumber-camp")
		w.Input.Place = &sim.PlaceRequest{Building: "lumber-camp", Coord: spot}
		w.Tick()
	}

	view := w.View()
	lumber := make([]*SiteView, 0)
	for i := range view.Sites {
		if view.Sites[i].Building == "lumber-camp" {
			lumber = append(lumber, &view.Sites[i])
		}
	}
	wtEq(t, "lumber 数量", len(lumber), 3)
	workerCounts := make([]int, len(lumber))
	for i := range lumber {
		workerCounts[i] = len(lumber[i].Workers)
	}
	wtSliceEq(t, "各场工人", workerCounts, []int{2, 2, 0})
	wtTrue(t, "第三座 startedAt 为 null", lumber[2].StartedAt == nil)
	wtEq(t, "population", view.Population, sim.PopulationCount{People: 4, Working: 4, Jobs: 6})

	w.Input.RealSeconds = (24 * 3600.0) / sim.GameSecondsPerRealSecond
	w.Tick()
	wtEq(t, "第三座停在地基", w.View().Sites[3].Stage, "foundation")
}

func TestWorldFisheryShoreRoads(t *testing.T) {
	// 渔场落在湖边：路段从岸上接进来，不铺进水里
	w := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame})
	tiles := w.View().Tiles
	camp := wtFirstOK(t, w.View().Grid.Cells, tiles, nil, "base-camp")
	w.Input.Place = &sim.PlaceRequest{Building: "base-camp", Coord: camp}
	w.Tick()
	w.Input.RealSeconds = sim.TotalGameSecondsOf("base-camp") / sim.GameSecondsPerRealSecond
	w.Tick()

	lake := wtFree(t, w.View(), "fishery")
	w.Input.Place = &sim.PlaceRequest{Building: "fishery", Coord: lake}
	w.Tick()
	wtEq(t, "sites", len(w.View().Sites), 2)
	site := w.View().Sites[1]
	wtEq(t, "sites[1].building", site.Building, "fishery")
	wtEq(t, "sites[1].coord", site.Coord, lake)
	wtEq(t, "sites[1].stage", site.Stage, "foundation")

	// 路接在岸边那一格：水上那一格自己不进路网，人和车都站岸上
	roads := w.View().Roads
	shore := sim.AccessTileOf(lake, "fishery", tiles)
	inRing := false
	for _, next := range sim.Neighbors(lake.Col, lake.Row) {
		if next == shore {
			inRing = true
		}
	}
	wtTrue(t, "岸格在六邻里", inRing)
	shoreTile, _ := tiles.Get(shore)
	wtTrue(t, "岸格走得到", sim.IsWalkable(shoreTile))
	linked := false
	for _, road := range roads {
		if sim.SameCoord(&road.From, &shore) || sim.SameCoord(&road.To, &shore) {
			linked = true
		}
	}
	wtTrue(t, "路接在岸格", linked)
	// 路的两头都是空地：一格都不上水
	for _, road := range roads {
		for _, end := range []sim.TileCoord{road.From, road.To} {
			endTile, _ := tiles.Get(end)
			wtTrue(t, "路的两头都是空地", sim.IsWalkable(endTile))
		}
	}

	// 和另两座生产建筑一样：两个岗位，人到齐才动工
	wtEq(t, "workers", len(wtFindSite(t, w.View(), "fishery").Workers), 2)
	startedAt := *wtFindSite(t, w.View(), "fishery").StartedAt
	AdvanceTo(w, startedAt+sim.TotalGameSecondsOf("fishery"))
	wtEq(t, "建成 stage", wtFindSite(t, w.View(), "fishery").Stage, "finished")
}

func TestWorldFishery(t *testing.T) {
	// 渔场：捞湖里的鱼，攒满一车送进仓储的鱼一栏
	w := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, StartSeconds: sim.StartGameSeconds})
	PlaceCamp(w, nil)

	tiles := w.View().Tiles
	lake := wtFree(t, w.View(), "fishery")
	w.Input.Place = &sim.PlaceRequest{Building: "fishery", Coord: lake}
	w.Tick()

	startedAt := *wtFindSite(t, w.View(), "fishery").StartedAt
	AdvanceTo(w, startedAt+sim.TotalGameSecondsOf("fishery"))
	wtEq(t, "建成 stage", wtFindSite(t, w.View(), "fishery").Stage, "finished")

	harvest := wtHarvestOf(t, w.View(), "fishery")
	wtEq(t, "harvest.resource", harvest.Resource, "fish")
	// 目标是自己够得着的水格（含脚下这一格）
	wtTrue(t, "harvest.target 不为 null", harvest.Target != nil)
	target := *harvest.Target
	targetTile, _ := tiles.Get(target)
	wtTrue(t, "目标是水格", sim.IsWaterTerrain(targetTile.Terrain))
	wtTrue(t, "目标 ≤ 1 格", sim.HexDistance(lake, target) <= 1)

	// 白天每 1 游戏小时 1 点
	AdvanceTo(w, w.View().Seconds+4*3600)
	wtTrue(t, "4 小时攒 ≥ 3", wtHarvestOf(t, w.View(), "fishery").Stored >= 3)

	// 一直推：攒满一车就发车，到营地进仓储的鱼栏
	fishBefore := w.View().Storage.Fish
	woodBefore := w.View().Storage.Wood
	delivered := false
	for hour := 0; hour < 80 && !delivered; hour++ {
		AdvanceTo(w, w.View().Seconds+3600)
		delivered = wtFindSite(t, w.View(), "fishery").Cart != nil
	}
	wtTrue(t, "发车了", delivered)
	AdvanceTo(w, w.View().Seconds+6*3600)
	// 这 6 小时里有人口消耗：只看鱼栏净增，不再按整车的量卡死；木头只有维护费在扣
	wtTrue(t, "鱼净增", w.View().Storage.Fish > fishBefore)
	wtTrue(t, "木头不涨", w.View().Storage.Wood <= woodBefore)

	// 冬天冻住：目标清空、库存不涨；春天解冻重新挑鱼
	season := float64(sim.DaysPerSeason * sim.DayGameSeconds)
	winter := 3 * season
	spring := 4 * season
	cold := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, StartSeconds: winter - 4*3600})
	coldCamp := wtFirstOK(t, cold.View().Grid.Cells, cold.View().Tiles, nil, "base-camp")
	cold.Input.Place = &sim.PlaceRequest{Building: "base-camp", Coord: coldCamp}
	cold.Tick()
	cold.Input.RealSeconds = sim.TotalGameSecondsOf("base-camp") / sim.GameSecondsPerRealSecond
	cold.Tick()
	coldLake := wtFirstOK(t, cold.View().Grid.Cells, cold.View().Tiles, wtSiteList(cold.View()), "fishery")
	cold.Input.Place = &sim.PlaceRequest{Building: "fishery", Coord: coldLake}
	cold.Tick()
	AdvanceTo(cold, *wtFindSite(t, cold.View(), "fishery").StartedAt+sim.TotalGameSecondsOf("fishery"))
	wtEq(t, "cold 建成 stage", wtFindSite(t, cold.View(), "fishery").Stage, "finished")

	AdvanceTo(cold, winter+8*3600)
	frozen := wtHarvestOf(t, cold.View(), "fishery")
	wtTrue(t, "冬天 target 为 null", frozen.Target == nil)
	frozenStored := frozen.Stored
	AdvanceTo(cold, winter+20*3600)
	wtEq(t, "冬天库存不涨", wtHarvestOf(t, cold.View(), "fishery").Stored, frozenStored)
	AdvanceTo(cold, spring+8*3600)
	wtTrue(t, "春天重新挑鱼", wtHarvestOf(t, cold.View(), "fishery").Target != nil)
	wtTrue(t, "春天开始攒", wtHarvestOf(t, cold.View(), "fishery").Stored > frozenStored)
}

func TestWorldPlantation(t *testing.T) {
	// 种植园：扣费、六邻长出第一块田，冬天枯萎、春天补种
	season := float64(sim.DaysPerSeason * sim.DayGameSeconds)
	seed := u32(77)
	stock := sim.ResourceStock{Wood: 100, Stone: 20, Food: 0, Fish: 0}
	w := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Seed: &seed, Resources: &stock})
	PlaceCamp(w, nil)

	tiles := w.View().Tiles
	freeAround := func(cell sim.TileCoord) int {
		count := 0
		for _, next := range sim.Neighbors(cell.Col, cell.Row) {
			tile, _ := tiles.Get(next)
			occupied := false
			for _, site := range w.View().Sites {
				if sim.SameCoord(&site.Coord, &next) {
					occupied = true
				}
			}
			if sim.IsWalkable(tile) && !occupied {
				count++
			}
		}
		return count
	}
	plantable := make([]sim.TileCoord, 0)
	for _, cell := range w.View().Grid.Cells {
		if sim.BuildBlock("plantation", cell, tiles, wtSiteList(w.View())) == "" {
			plantable = append(plantable, cell)
		}
	}
	slices.SortStableFunc(plantable, func(a, b sim.TileCoord) int { return freeAround(b) - freeAround(a) })
	plantation := plantable[0]
	w.Input.Place = &sim.PlaceRequest{Building: "plantation", Coord: plantation}
	w.Tick()
	wtEq(t, "sites", len(w.View().Sites), 2)
	wtEq(t, "storage.wood", w.View().Storage.Wood, 70.0)
	wtEq(t, "storage.stone", w.View().Storage.Stone, 10.0)

	site := wtFindSite(t, w.View(), "plantation")
	AdvanceTo(w, *site.StartedAt+sim.TotalGameSecondsOf("plantation"))
	wtEq(t, "fields", len(w.View().Fields), 1)
	first := w.View().Fields[0]
	wtEq(t, "first.stage", first.Stage, "sown")
	wtEq(t, "first.progress", first.Progress, 0.0)

	// 田格不能再落建筑
	w.Input.Place = &sim.PlaceRequest{Building: "residence", Coord: first.Coord}
	w.Tick()
	wtEq(t, "田格落不下", len(w.View().Sites), 2)

	// 成熟：进度到 1
	AdvanceTo(w, w.View().Seconds+24*3600)
	ripe := wtFieldAt(t, w.View(), first.Coord)
	wtEq(t, "ripe.stage", ripe.Stage, "ripe")
	wtEq(t, "ripe.progress", ripe.Progress, 1.0)

	// 入冬：成熟 / 在采的田枯萎，田里归 0
	AdvanceTo(w, 3*season)
	withered := wtFieldAt(t, w.View(), first.Coord)
	wtEq(t, "withered.stage", withered.Stage, "harvested")
	wtEq(t, "withered.remaining", withered.Remaining, 0.0)

	// 春天补种下一格
	AdvanceTo(w, 4*season+3600)
	w.Tick()
	wtTrue(t, "补种下一格", len(w.View().Fields) > 1)

	// 白天开始采摘：攒够一车就发车，送到仓储食物栏
	foodBefore := w.View().Storage.Food
	cart := false
	for hour := 0; hour < 72 && !cart; hour++ {
		AdvanceTo(w, w.View().Seconds+3600)
		cart = wtFindSite(t, w.View(), "plantation").Cart != nil
	}
	wtTrue(t, "发车了", cart)
	AdvanceTo(w, w.View().Seconds+8*3600)
	wtTrue(t, "食物进账", w.View().Storage.Food > foodBefore)
}

func TestWorldPlantationWinterDelivery(t *testing.T) {
	// 种植园冬天照样把存货发车：冬天只停产，不拦送货
	seed := u32(77)
	stock := sim.ResourceStock{Wood: 100, Stone: 20, Food: 0, Fish: 0}
	w := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Seed: &seed, Resources: &stock})
	PlaceCamp(w, nil)

	tiles := w.View().Tiles
	freeAround := func(cell sim.TileCoord) int {
		count := 0
		for _, next := range sim.Neighbors(cell.Col, cell.Row) {
			tile, _ := tiles.Get(next)
			occupied := false
			for _, site := range w.View().Sites {
				if sim.SameCoord(&site.Coord, &next) {
					occupied = true
				}
			}
			if sim.IsWalkable(tile) && !occupied {
				count++
			}
		}
		return count
	}
	plantable := make([]sim.TileCoord, 0)
	for _, cell := range w.View().Grid.Cells {
		if sim.BuildBlock("plantation", cell, tiles, wtSiteList(w.View())) == "" {
			plantable = append(plantable, cell)
		}
	}
	slices.SortStableFunc(plantable, func(a, b sim.TileCoord) int { return freeAround(b) - freeAround(a) })
	plantation := plantable[0]
	w.Input.Place = &sim.PlaceRequest{Building: "plantation", Coord: plantation}
	w.Tick()
	AdvanceTo(w, *wtFindSite(t, w.View(), "plantation").StartedAt+sim.TotalGameSecondsOf("plantation"))

	// 入冬后的白天 10:30：田停产了，存货照常发车；旧档 sendAt 按 10 点存，要按一车量归一
	season := float64(sim.DaysPerSeason * sim.DayGameSeconds)
	at := 3*season + 10*3600 + 1800
	AdvanceTo(w, at)
	base := w.Save()
	cartAt := func(stored float64) *CartView {
		saved := base
		saved.Carts = []sim.CartTrip{}
		farms := make([]sim.PlantationFarm, len(base.Plantations))
		copy(farms, base.Plantations)
		for i := range farms {
			farms[i].Stored = stored
			sendAt := 10.0
			farms[i].SendAt = &sendAt
		}
		saved.Plantations = farms
		saved.Consumption.LastMealAt = at - math.Mod(at, 3600)
		restored := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &saved})
		restored.Input.RealSeconds = 60.0 / (sim.GameSecondsPerRealSecond * sim.DefaultSpeed)
		restored.Tick()
		return wtFindSite(t, restored.View(), "plantation").Cart
	}
	if cartAt(15) != nil {
		t.Fatal("种植园一车 20 点：存量 15 不够发")
	}
	winterCart := cartAt(25)
	if winterCart == nil {
		t.Fatal("冬天也应该把存货发车")
	}
	wtEq(t, "cart.load", winterCart.Load, float64(sim.PLANTATION_CART_LOAD))
}

func TestWorldCartOverflowReturned(t *testing.T) {
	// 车到时仓储塞不下：剩下的退回场里，一个点都不丢
	seed := u32(77)
	stock := sim.ResourceStock{Wood: 100, Stone: 20, Food: 0, Fish: 0}
	w := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Seed: &seed, Resources: &stock})
	camp := PlaceCamp(w, nil)

	tiles := w.View().Tiles
	freeAround := func(cell sim.TileCoord) int {
		count := 0
		for _, next := range sim.Neighbors(cell.Col, cell.Row) {
			tile, _ := tiles.Get(next)
			occupied := false
			for _, site := range w.View().Sites {
				if sim.SameCoord(&site.Coord, &next) {
					occupied = true
				}
			}
			if sim.IsWalkable(tile) && !occupied {
				count++
			}
		}
		return count
	}
	plantable := make([]sim.TileCoord, 0)
	for _, cell := range w.View().Grid.Cells {
		if sim.BuildBlock("plantation", cell, tiles, wtSiteList(w.View())) == "" {
			plantable = append(plantable, cell)
		}
	}
	slices.SortStableFunc(plantable, func(a, b sim.TileCoord) int { return freeAround(b) - freeAround(a) })
	plantation := plantable[0]
	w.Input.Place = &sim.PlaceRequest{Building: "plantation", Coord: plantation}
	w.Tick()
	AdvanceTo(w, *wtFindSite(t, w.View(), "plantation").StartedAt+sim.TotalGameSecondsOf("plantation"))

	// 停在半点：量合计的这一小段不跨整点，吃饭结算不来搅局
	at := math.Floor(w.View().Seconds/3600)*3600 + 1800
	if at <= w.View().Seconds {
		at += 3600
	}
	AdvanceTo(w, at)

	// 摆好事故现场：场里存满 100、一车食物在途、营地只剩 5 点空位
	base := w.Save()
	capacity := float64(sim.BuildSpecs["base-camp"].Storage)
	room := 5.0
	farms := make([]sim.PlantationFarm, len(base.Plantations))
	copy(farms, base.Plantations)
	for i := range farms {
		farms[i].Stored = sim.GatherCapacity
	}
	saved := base
	saved.Plantations = farms
	saved.Carts = []sim.CartTrip{{
		Camp:      base.Plantations[0].Coord,
		Dest:      camp,
		Kind:      "food",
		Load:      sim.CartLoad,
		DepartAt:  at,
		ArriveAt:  at + 60,
		BackAt:    at + 120,
		Delivered: false,
	}}
	saved.Storage.Camp = sim.ResourceStock{Wood: capacity - room} // {...EMPTY_RESOURCES, …}
	saved.Consumption.LastMealAt = at - math.Mod(at, 3600)
	restored := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &saved})
	restored.Input.RealSeconds = 300.0 / (sim.GameSecondsPerRealSecond * sim.DefaultSpeed)
	restored.Tick()
	// 仓储进到满、退不下的半车回场存：合计和事故前一个点不差
	after := restored.View()
	farm := wtFarmOf(t, after, "plantation")
	got := struct {
		stores float64
		farm   float64
	}{sim.StorageTotal(after.Storage), farm.Stored}
	want := struct {
		stores float64
		farm   float64
	}{capacity, sim.GatherCapacity + sim.CartLoad - room}
	if got != want {
		t.Fatalf("got %+v, want %+v", got, want)
	}
}

func TestWorldBuildCost(t *testing.T) {
	// 建造从仓储扣费：不够就不落，两种都够就各扣
	seed := u32(1)
	stock55 := sim.ResourceStock{Wood: 55, Stone: 0, Food: 0, Fish: 0}
	w := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Seed: &seed, StartSeconds: sim.StartGameSeconds, Resources: &stock55})
	camp := wtFirstOK(t, w.View().Grid.Cells, w.View().Tiles, nil, "base-camp")
	w.Input.Place = &sim.PlaceRequest{Building: "base-camp", Coord: camp}
	w.Tick()

	lumberSpot := wtFree(t, w.View(), "lumber-camp")
	w.Input.Place = &sim.PlaceRequest{Building: "lumber-camp", Coord: lumberSpot}
	w.Tick()
	// 55 木，伐木场扣 20
	wtEq(t, "sites", len(w.View().Sites), 2)
	wtEq(t, "storage.wood", w.View().Storage.Wood, 35.0)

	// 采石场 40 木：不够就不落，资源原样
	quarrySpot := wtFree(t, w.View(), "quarry")
	w.Input.Place = &sim.PlaceRequest{Building: "quarry", Coord: quarrySpot}
	w.Tick()
	wtEq(t, "sites", len(w.View().Sites), 2)
	wtEq(t, "storage.wood", w.View().Storage.Wood, 35.0)

	// 费用两种都够才落地：仓库 50 木 + 10 石，各扣到 0
	richSeed := u32(1)
	richStock := sim.ResourceStock{Wood: 50, Stone: 10, Food: 0, Fish: 0}
	rich := CreateGameWorld(GameWorldOptions{
		Frame:        sim.GridFrame,
		Seed:         &richSeed,
		StartSeconds: sim.StartGameSeconds,
		Resources:    &richStock,
	})
	richCamp := wtFirstOK(t, rich.View().Grid.Cells, rich.View().Tiles, nil, "base-camp")
	rich.Input.Place = &sim.PlaceRequest{Building: "base-camp", Coord: richCamp}
	rich.Tick()
	richWarehouse := wtFirstOK(t, rich.View().Grid.Cells, rich.View().Tiles, wtSiteList(rich.View()), "warehouse")
	rich.Input.Place = &sim.PlaceRequest{Building: "warehouse", Coord: richWarehouse}
	rich.Tick()
	wtEq(t, "rich sites", len(rich.View().Sites), 2)
	wtEq(t, "rich storage.wood", rich.View().Storage.Wood, 0.0)
	wtEq(t, "rich storage.stone", rich.View().Storage.Stone, 0.0)
}

func TestWorldRoadsFromSecondBuilding(t *testing.T) {
	// 第二座建筑落地时从营地铺一条土路过来，第一座不铺
	stock := sim.ResourceStock{Wood: 200, Stone: 0, Food: 0, Fish: 0} // 给够伐木场 + 采石场的木头
	w := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Resources: &stock})
	tiles := w.View().Tiles
	camp := wtFirstOK(t, w.View().Grid.Cells, tiles, nil, "base-camp")

	w.Input.Place = &sim.PlaceRequest{Building: "base-camp", Coord: camp}
	w.Tick()
	wtEq(t, "第一座不铺路", len(w.View().Roads), 0)

	spot := wtFree(t, w.View(), "lumber-camp")
	w.Input.Place = &sim.PlaceRequest{Building: "lumber-camp", Coord: spot}
	w.Tick()

	roads := w.View().Roads
	if len(roads) == 0 {
		t.Fatal("第二座建筑应该铺路")
	}
	wtEq(t, "roads[0].from", roads[0].From, spot)
	wtEq(t, "roads 末尾 .to", roads[len(roads)-1].To, camp)
	for _, road := range roads {
		adjacent := false
		for _, next := range sim.Neighbors(road.From.Col, road.From.Row) {
			if next == road.To {
				adjacent = true
			}
		}
		wtTrue(t, "路段是邻接边", adjacent)
		fromTile, _ := tiles.Get(road.From)
		toTile, _ := tiles.Get(road.To)
		wtTrue(t, "路的两头都走得到", sim.IsWalkable(fromTile) && sim.IsWalkable(toTile))
	}

	// 第三座接在最近的已有土路上：老路段一段不丢，新路段从尾巴上追加
	next := sim.TileCoord{}
	found := false
	for _, cell := range w.View().Grid.Cells {
		if sim.BuildBlock("quarry", cell, tiles, wtSiteList(w.View())) != "" {
			continue
		}
		onRoad := false
		for _, road := range roads {
			if sim.SameCoord(&road.From, &cell) || sim.SameCoord(&road.To, &cell) {
				onRoad = true
			}
		}
		if !onRoad {
			next = cell
			found = true
			break
		}
	}
	if !found {
		t.Fatal("找不到第三座的落点")
	}
	w.Input.Place = &sim.PlaceRequest{Building: "quarry", Coord: next}
	w.Tick()
	grown := w.View().Roads
	wtTrue(t, "路段变多", len(grown) > len(roads))
	wtSliceEq(t, "老路段一段不丢", grown[:len(roads)], roads)
	wtEq(t, "新路段从尾巴上追加", grown[len(roads)].From, next)
}

func TestWorldViewCacheIdentity(t *testing.T) {
	// 世界没动时 view() 交回同一个对象，推进后换新的；形状与格子表原样带出
	w := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame})
	first := w.View()
	if w.View() != first {
		t.Fatal("世界没动时 view() 应交回同一个指针")
	}

	w.Input.RealSeconds = 1
	w.Tick()
	next := w.View()
	if next == first {
		t.Fatal("推进后 view() 应换新指针")
	}
	// TS 以引用恒等断言 grid / tiles / props；Go 资源即指针，保留真恒等
	if next.Grid != first.Grid {
		t.Fatal("grid 应是同一份资源")
	}
	if next.Tiles != first.Tiles {
		t.Fatal("tiles 应是同一份资源")
	}
	if next.Props != first.Props {
		t.Fatal("props 应是同一份资源")
	}
	wtEq(t, "grid.frame", next.Grid.Frame, sim.GlobalFrame)
	firstTile, _ := next.Tiles.Get(next.Grid.Cells[0])
	wtEq(t, "cells[0].inside", firstTile.Inside, true)
	if w.View() != next {
		t.Fatal("缓存应继续交回同一指针")
	}
}

func TestWorldVillagerGrowth(t *testing.T) {
	// 住址建成才长人：营地 4 个、居住营地再 4 个，各住自己那一格，不会重复长
	seed := u32(77)
	w := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Seed: &seed})
	camp := wtFirstOK(t, w.View().Grid.Cells, w.View().Tiles, nil, "base-camp")

	w.Input.Place = &sim.PlaceRequest{Building: "base-camp", Coord: camp}
	w.Tick()
	wtEq(t, "没建成不长人", len(w.View().Villagers), 0)
	wtEq(t, "population", w.View().Population, sim.PopulationCount{People: 0, Working: 0, Jobs: 0})

	w.Input.RealSeconds = sim.TotalGameSecondsOf("base-camp") / sim.GameSecondsPerRealSecond
	w.Tick()
	grown := w.View()
	wtEq(t, "villagers", len(grown.Villagers), 4)
	for _, villager := range grown.Villagers {
		wtEq(t, "villager.home", villager.Home, camp)
	}
	wtEq(t, "population", grown.Population, sim.PopulationCount{People: 4, Working: 0, Jobs: 0})
	// 营地周围站得下：空位圈挂在营地名下、不是营地自己
	wtEq(t, "villageSpots", len(grown.VillageSpots), 1)
	wtEq(t, "villageSpots[0].home", grown.VillageSpots[0].Home, camp)
	wtTrue(t, "空位圈有格", len(grown.VillageSpots[0].Spots) > 0)
	campInRing := false
	for _, spot := range grown.VillageSpots[0].Spots {
		if sim.SameCoord(&spot, &camp) {
			campInRing = true
		}
	}
	wtTrue(t, "空位圈不含营地自己", !campInRing)

	// 再走一段时间不会重复长人
	w.Input.RealSeconds = 30
	w.Tick()
	wtEq(t, "villagers", len(w.View().Villagers), 4)

	// 居住营地建成再长出 4 个居民：住址是它自己，人口 +4，门口另有一圈空位
	home := wtFree(t, w.View(), "residence")
	woodBefore := w.View().Storage.Wood
	w.Input.Place = &sim.PlaceRequest{Building: "residence", Coord: home}
	w.Tick()
	wtEq(t, "sites", len(w.View().Sites), 2)
	wtEq(t, "residence 扣 40 木", w.View().Storage.Wood, woodBefore-40)

	w.Input.RealSeconds = sim.TotalGameSecondsOf("residence") / sim.GameSecondsPerRealSecond
	w.Tick()
	view := w.View()
	wtEq(t, "villagers", len(view.Villagers), 8)
	homeIDs := make([]int, 0)
	for _, villager := range view.Villagers {
		if sim.SameCoord(&villager.Home, &home) {
			homeIDs = append(homeIDs, villager.ID)
		}
	}
	wtSliceEq(t, "住居住营地的 id", homeIDs, []int{4, 5, 6, 7})
	wtEq(t, "population", view.Population, sim.PopulationCount{People: 8, Working: 0, Jobs: 0})
	wtEq(t, "villageSpots", len(view.VillageSpots), 2)
	hasHomeRing := false
	for _, group := range view.VillageSpots {
		if sim.SameCoord(&group.Home, &home) {
			hasHomeRing = true
		}
	}
	wtTrue(t, "居住营地有自己的空位圈", hasHomeRing)
	names := map[string]struct{}{}
	for _, villager := range view.Villagers {
		names[villager.Name] = struct{}{}
	}
	wtEq(t, "名字不重复", len(names), 8)

	// 再走一段时间不会重复长人
	w.Input.RealSeconds = 30
	w.Tick()
	wtEq(t, "villagers", len(w.View().Villagers), 8)
}

func TestWorldVillagersOutHours(t *testing.T) {
	// 村民守着作息：白天在外面，18:00 之后回屋，第二天 08:00 又出来
	seed := u32(91)
	w := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Seed: &seed, StartSeconds: sim.StartGameSeconds})
	camp := wtFirstOK(t, w.View().Grid.Cells, w.View().Tiles, nil, "base-camp")
	w.Input.Place = &sim.PlaceRequest{Building: "base-camp", Coord: camp}
	w.Tick()
	// 营地 20 分钟建完，正好在 08:20 出门
	w.Input.RealSeconds = sim.TotalGameSecondsOf("base-camp") / sim.GameSecondsPerRealSecond
	w.Tick()
	wtEq(t, "白天在外面", w.View().VillagersOut, true)

	/** 推到当天的某个整点；过了就顺延到第二天 */
	jumpToHour := func(hour int) {
		now := w.View().Seconds
		target := math.Floor(now/sim.DayGameSeconds)*sim.DayGameSeconds + float64(hour)*3600
		if target <= now {
			target += sim.DayGameSeconds
		}
		w.Input.RealSeconds = (target - now) / (sim.GameSecondsPerRealSecond * sim.DefaultSpeed)
		w.Tick()
	}

	jumpToHour(18)
	wtEq(t, "18:00 回屋", w.View().VillagersOut, false)
	// 人只是回屋了，人口没少
	wtEq(t, "villagers", len(w.View().Villagers), 4)
	wtEq(t, "population.people", w.View().Population.People, 4)

	jumpToHour(8)
	wtEq(t, "第二天 08:00 又出来", w.View().VillagersOut, true)
}

// —— describe「经验接线」 ——

// wtOpenTown 镜像 TS openTown：建好营地再说话（没村民没楼就没有断粮 / 欠费的事实）。
func wtOpenTown(t *testing.T, wood, stone, food float64) *GameWorld {
	t.Helper()
	seed := u32(1)
	stock := sim.ResourceStock{Wood: wood, Stone: stone, Food: food} // {...EMPTY_RESOURCES, …}
	w := CreateGameWorld(GameWorldOptions{
		Frame:        sim.GridFrame,
		Seed:         &seed,
		StartSeconds: sim.StartGameSeconds,
		Resources:    &stock,
	})
	camp := wtFirstOK(t, w.View().Grid.Cells, w.View().Tiles, nil, "base-camp")
	w.Input.Place = &sim.PlaceRequest{Building: "base-camp", Coord: camp}
	w.Tick()
	w.Input.RealSeconds = sim.TotalGameSecondsOf("base-camp") / (sim.GameSecondsPerRealSecond * float64(w.View().Speed))
	w.Tick()
	return w
}

// wtJumpHours 镜像 TS jump：按当前倍率往前推若干现实秒对应的游戏小时。
func wtJumpHours(w *GameWorld, hours float64) {
	w.Input.RealSeconds = (hours * 3600) / (sim.GameSecondsPerRealSecond * float64(w.View().Speed))
	w.Tick()
}

func TestWorldExperienceCampAndPenalties(t *testing.T) {
	// 放下营地 +20 并交出一条 camp 变动；断粮满 6 小时、维护欠费满 12 小时各扣 1
	w := wtOpenTown(t, 100, 0, 0)
	wtEq(t, "experience.value", w.View().Experience.Value, float64(sim.ExperienceCampGain))
	notices := w.View().Experience.Notices
	if len(notices) != 1 || notices[0].Reason != "camp" || notices[0].Delta != sim.ExperienceCampGain {
		t.Fatalf("notices = %+v，期望一条 camp +%v", notices, sim.ExperienceCampGain)
	}
	wtJumpHours(w, 6)
	wtEq(t, "断粮 6 小时扣 1", w.View().Experience.Value, float64(sim.ExperienceCampGain)-1)

	// AGE1 只看木柴：清光满 12 小时扣 1，石头在不在都一样
	broke := wtOpenTown(t, 0, 100, 1000)
	wtJumpHours(broke, 12)
	wtEq(t, "AGE1 只缺木柴也欠费", broke.View().Experience.Value, float64(sim.ExperienceCampGain)-1)

	poor := wtOpenTown(t, 0, 0, 1000)
	wtJumpHours(poor, 12)
	wtEq(t, "两样都清光扣 1", poor.View().Experience.Value, float64(sim.ExperienceCampGain)-1)
}

func TestWorldExperienceDailyGain(t *testing.T) {
	// 平安日过凌晨 4 点 +3
	w := wtOpenTown(t, 100, 0, 1000)
	wtJumpHours(w, 20)
	wtEq(t, "平安日 +3", w.View().Experience.Value, float64(sim.ExperienceCampGain+sim.ExperienceDailyGain))
}

func TestWorldExperienceLegacyDefault(t *testing.T) {
	// 旧档没有经验字段：从 0 读起，存回去带上字段
	w := wtOpenTown(t, 100, 0, 1000)
	saved := w.Save()
	if saved.Experience == nil {
		t.Fatal("存档没带经验字段")
	}
	wtEq(t, "save().experience.value", saved.Experience.Value, float64(sim.ExperienceCampGain))
	legacy := saved
	legacy.Experience = nil
	restored := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &legacy})
	wtEq(t, "旧档从 0 读起", restored.View().Experience.Value, 0.0)
	resaved := restored.Save()
	if resaved.Experience == nil {
		t.Fatal("存回去没带经验字段")
	}
	wtEq(t, "存回去带上字段", resaved.Experience.Value, 0.0)
}

// —— describe「口粮选择」 ——

func TestWorldMealChoicesLegacyDefault(t *testing.T) {
	// 旧档没有 mealChoices 读默认，存回去带上字段
	save, _ := wtCampSave(t, 3000)
	legacy := save
	legacy.MealChoices = nil
	w := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &legacy})
	wtSliceEq(t, "view().mealChoices", w.View().MealChoices, sim.DefaultMealKinds)
	resaved := w.Save()
	if resaved.MealChoices == nil {
		t.Fatal("存回去没带 mealChoices")
	}
	wtSliceEq(t, "save().mealChoices", *resaved.MealChoices, sim.DefaultMealKinds)
}

func TestWorldMealChoicesFallback(t *testing.T) {
	// 空数组 / 未知项也读默认（至少一种）
	save, _ := wtCampSave(t, 3000)
	emptySave := save
	emptyChoices := []string{}
	emptySave.MealChoices = &emptyChoices
	empty := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &emptySave})
	wtSliceEq(t, "空数组回默认", empty.View().MealChoices, sim.DefaultMealKinds)
	junkSave := save
	junkChoices := []string{"coin"}
	junkSave.MealChoices = &junkChoices
	junk := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &junkSave})
	wtSliceEq(t, "未知项回默认", junk.View().MealChoices, sim.DefaultMealKinds)
}

func TestWorldMealChoicesApplied(t *testing.T) {
	// 改选择当拍生效并进快照
	save, _ := wtCampSave(t, 3000)
	w := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &save})
	w.Input.MealChoices = []string{"smoked-fish"}
	w.Tick()
	wtSliceEq(t, "view().mealChoices", w.View().MealChoices, []string{"smoked-fish"})
	wtSliceEq(t, "save().mealChoices", *w.Save().MealChoices, []string{"smoked-fish"})
}

func TestWorldMealOnlySelectedKinds(t *testing.T) {
	// 只吃勾选的：只勾鱼时食物一点不动，只勾食物时鱼不动；没得吃就记缺口
	at := 7200.0
	save, _ := wtCampSave(t, 3000)
	fed := func(choices []string, stock sim.ResourceStock) sim.GameSave {
		out := save
		out.Seconds = at - 600
		choiceCopy := append([]string(nil), choices...)
		out.MealChoices = &choiceCopy
		out.Consumption.LastMealAt = 3600
		camp := save.Storage.Camp
		camp.Food = stock.Food
		camp.Fish = stock.Fish
		out.Storage.Camp = camp
		return out
	}
	run := func(choices []string, stock sim.ResourceStock) *WorldView {
		world := fed(choices, stock)
		restored := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &world})
		restored.Input.RealSeconds = 1
		restored.Tick()
		return restored.View()
	}
	// 只勾鱼、鱼是空的：食物 100 一点不动，这一餐记 4/12 份缺口
	fishOnly := run([]string{"fish"}, sim.ResourceStock{Food: 100, Fish: 0})
	wtEq(t, "fishOnly storage.food", fishOnly.Storage.Food, 100.0)
	wtEq(t, "fishOnly meal.food", fishOnly.Meal.Food, 0.0)
	wtEq(t, "fishOnly meal.fish", fishOnly.Meal.Fish, 0.0)
	wtCloseTo(t, "fishOnly meal.unfed", fishOnly.Meal.Unfed, 4.0/12, 2)
	// 只勾食物、食物是空的：鱼 50 一点不动
	foodOnly := run([]string{"food"}, sim.ResourceStock{Food: 0, Fish: 50})
	wtEq(t, "foodOnly storage.fish", foodOnly.Storage.Fish, 50.0)
	wtEq(t, "foodOnly meal.food", foodOnly.Meal.Food, 0.0)
	wtEq(t, "foodOnly meal.fish", foodOnly.Meal.Fish, 0.0)
	wtCloseTo(t, "foodOnly meal.unfed", foodOnly.Meal.Unfed, 4.0/12, 2)
	// 默认两种都吃：4 人共扣 4/12 份，没缺口
	both := run(sim.DefaultMealKinds, sim.ResourceStock{Food: 100, Fish: 50})
	wtEq(t, "both meal.unfed", both.Meal.Unfed, 0.0)
	wtCloseTo(t, "both 合计", both.Storage.Food+both.Storage.Fish, 150-4.0/12, 2)
}

func TestWorldMealSmokedFishPortions(t *testing.T) {
	// 只勾熏鱼：仓储的熏鱼按份扣掉，食物与鱼一点不动
	at := 7200.0
	save, _ := wtCampSave(t, 3000)
	out := save
	out.Seconds = at - 600
	choices := []string{"smoked-fish"}
	out.MealChoices = &choices
	out.Consumption.LastMealAt = 3600
	camp := save.Storage.Camp
	camp.Food = 100
	camp.Fish = 50
	camp.SmokedFish = 10
	out.Storage.Camp = camp
	smoked := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &out})
	smoked.Input.RealSeconds = 1
	smoked.Tick()
	view := smoked.View()
	// 4 人 × 1/12 份 = 1/3 份；1 条熏鱼顶 3 份 → 吃掉 1/9 条
	wtCloseTo(t, "meal.smokedFish", view.Meal.SmokedFish, 1.0/9, 2)
	wtCloseTo(t, "meal.unfed", view.Meal.Unfed, 0, 2)
	wtCloseTo(t, "storage.smoked-fish", view.Storage.SmokedFish, 10-1.0/9, 2)
	wtEq(t, "storage.food", view.Storage.Food, 100.0)
	wtEq(t, "storage.fish", view.Storage.Fish, 50.0)
}

// —— describe「消耗预估」 ——

func TestWorldTownConsumptionEstimate(t *testing.T) {
	// 营地 + 4 人：每天与过冬的数字；再加一座建成建筑后木跟着涨
	save, _ := wtCampSave(t, 3000)
	spring := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &save})
	wtEq(t, "town", spring.View().Town, TownView{
		Daily:      sim.DailyConsumption{Meals: 8, Wood: 1, Stone: 0},
		WinterDays: 5,
		Winter:     sim.DailyConsumption{Meals: 60, Wood: 65, Stone: 0},
	})

	// 加一座建成的仓库：木 +1/天，石两座仍是 1
	probe := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &save})
	view := probe.View()
	camp := wtCampSite(t, view).Coord
	warehouseCells := make([]sim.TileCoord, 0)
	for _, cell := range view.Grid.Cells {
		if sim.BuildBlock("warehouse", cell, view.Tiles, wtSiteList(view)) == "" {
			warehouseCells = append(warehouseCells, cell)
		}
	}
	slices.SortStableFunc(warehouseCells, func(a, b sim.TileCoord) int {
		return sim.HexDistance(a, camp) - sim.HexDistance(b, camp)
	})
	spot := warehouseCells[0]
	two := save
	two.Sites = append(append([]sim.BuildSite(nil), save.Sites...), sim.BuildSite{
		Building: "warehouse", Coord: spot, StartedAt: fp(0),
		Workers: []sim.BuildWorker{}, Paused: false,
	})
	twoWorld := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &two})
	wtEq(t, "两座建筑的 daily", twoWorld.View().Town.Daily, sim.DailyConsumption{Meals: 8, Wood: 2, Stone: 0})
	// AGE2 起预估里才有石头：营地 1 座，每天木 1 石 1
	age2Save := save
	exp := sim.InitialExperience(3000)
	exp.Age = 2
	age2Save.Experience = &exp
	age2 := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &age2Save})
	if got := age2.View().Town.Daily; got != (sim.DailyConsumption{Meals: 8, Wood: 1, Stone: 1}) {
		t.Fatalf("AGE2 daily = %+v", got)
	}
}

func TestWorldTownWinterEstimate(t *testing.T) {
	// 冬天第三天：每天按冬季速率，过冬只剩 3 天
	save, _ := wtCampSave(t, 3000)
	winter := save
	winter.Seconds = 17*sim.DayGameSeconds + 8*3600
	w := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &winter})
	wtEq(t, "town", w.View().Town, TownView{
		Daily:      sim.DailyConsumption{Meals: 12, Wood: 13, Stone: 0},
		WinterDays: 3,
		Winter:     sim.DailyConsumption{Meals: 36, Wood: 39, Stone: 0},
	})
}

// —— describe「AGE II 解锁」（rev e8eced7 新增；TS 里排在 describe「营地升级」之后）——

// wtAge2Save 镜像 TS age2Save：进了 AGE II 的存档——营地升级走完（经验归零、age 2），
// 资源给够建市场与买三张科技；value 是读回时的经验。
func wtAge2Save(t *testing.T, value float64) sim.GameSave {
	t.Helper()
	base, _ := wtCampSave(t, 3000)
	fed := wtFedSave(base)
	upgraded := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &fed})
	wtUpgradeInput(upgraded)
	save := upgraded.Save()
	experience := *save.Experience
	experience.Value = value
	save.Experience = &experience
	save.Storage.Camp = sim.ResourceStock{Wood: 500, Stone: 200, Food: 500, Coin: 500} // {...EMPTY_RESOURCES, …}
	// 存量已经过 wood-stock / coin-purse 的门槛：这两张按更早达成记，用例只盯解锁送的经验（TS 同款）
	save.Chronicle = &ChronicleState{
		Milestones: []MilestoneEntry{{ID: "wood-stock", At: 0}, {ID: "coin-purse", At: 0}},
		Events:     []ChronicleEvent{},
	}
	return save
}

// it「建市场：经验 +10、上限 20 → 40，交出一条 market 变动；经验顶在 20 时再建读数是 30 / 40」
func TestWorldAge2MarketUnlock(t *testing.T) {
	save := wtAge2Save(t, 0)
	w := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &save})
	exp := w.View().Experience
	wtEq(t, "初始 value", exp.Value, 0.0)
	wtEq(t, "初始 age", exp.Age, 2)
	wtEq(t, "初始 cap", exp.Cap, float64(sim.ExperienceAge2Max))
	w.Input.Place = &sim.PlaceRequest{Building: "market", Coord: wtFree(t, w.View(), "market")}
	w.Tick()
	// TS toMatchObject({ value: EXPERIENCE_UNLOCK_GAIN, cap: EXPERIENCE_AGE2_MAX + EXPERIENCE_UNLOCK_CAP })
	exp = w.View().Experience
	wtEq(t, "建市场 value", exp.Value, float64(sim.ExperienceUnlockGain))
	wtEq(t, "建市场 cap", exp.Cap, float64(sim.ExperienceAge2Max+sim.ExperienceUnlockCap))
	// TS toEqual([expect.objectContaining({ reason: 'market', delta: EXPERIENCE_UNLOCK_GAIN })])
	notices := exp.Notices
	if len(notices) != 1 || notices[0].Reason != "market" || notices[0].Delta != float64(sim.ExperienceUnlockGain) {
		t.Fatalf("notices = %+v，期望一条 market +%v", notices, sim.ExperienceUnlockGain)
	}

	// 旧上限已经顶满：先抬上限再给，+10 不被 20 截断
	fullSave := wtAge2Save(t, float64(sim.ExperienceAge2Max))
	full := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &fullSave})
	full.Input.Place = &sim.PlaceRequest{Building: "market", Coord: wtFree(t, full.View(), "market")}
	full.Tick()
	exp = full.View().Experience
	wtEq(t, "顶格建市场 value", exp.Value, float64(sim.ExperienceAge2Max+sim.ExperienceUnlockGain))
	wtEq(t, "顶格建市场 cap", exp.Cap, float64(sim.ExperienceAge2Max+sim.ExperienceUnlockCap))
}

// it「买科技：每张经验 +10、上限 +20，各交一条 tech 变动；三张买齐再建市场，上限到满格」
func TestWorldAge2TechUnlock(t *testing.T) {
	save := wtAge2Save(t, 0)
	w := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &save})
	caps := make([]float64, 0, 3)
	for index, id := range []string{"tree-planting", "corn", "tax"} {
		w.Input.BuyTech = sp(id)
		w.Tick()
		wtEq(t, "买科技 value", w.View().Experience.Value, float64(sim.ExperienceUnlockGain*(index+1)))
		caps = append(caps, w.View().Experience.Cap)
	}
	// TS expect(caps).toEqual([20+20, 20+2*20, 20+3*20])
	wtSliceEq(t, "caps", caps, []float64{
		sim.ExperienceAge2Max + sim.ExperienceUnlockCap,
		sim.ExperienceAge2Max + 2*sim.ExperienceUnlockCap,
		sim.ExperienceAge2Max + 3*sim.ExperienceUnlockCap,
	})
	// TS expect(notices.map((notice) => notice.reason)).toEqual(['tech', 'tech', 'tech'])
	reasons := make([]string, 0, 3)
	for _, notice := range w.View().Experience.Notices {
		reasons = append(reasons, notice.Reason)
	}
	wtSliceEq(t, "notice reasons", reasons, []string{"tech", "tech", "tech"})

	w.Input.Place = &sim.PlaceRequest{Building: "market", Coord: wtFree(t, w.View(), "market")}
	w.Tick()
	exp := w.View().Experience
	wtEq(t, "再建市场 value", exp.Value, float64(4*sim.ExperienceUnlockGain))
	wtEq(t, "再建市场 cap", exp.Cap, float64(sim.ExperienceMax))
}

// it「小时结算按派生上限封顶：顶在 20 时买一张科技，平安过 04:00 涨过 20；上限不入档，读回照解锁项算」
func TestWorldAge2HourlyCapDerived(t *testing.T) {
	save := wtAge2Save(t, float64(sim.ExperienceAge2Max))
	w := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &save})
	w.Input.BuyTech = sp("corn")
	w.Tick()
	// 01:10 往后推 3 小时，跨过 04:00 的日奖励（TS input.realSeconds 直接折算，速度 1）
	w.Input.RealSeconds = (3 * 3600) / sim.GameSecondsPerRealSecond
	w.Tick()
	wtEq(t, "涨过旧上限", w.View().Experience.Value,
		float64(sim.ExperienceAge2Max+sim.ExperienceUnlockGain+sim.ExperienceDailyGain))

	// 上限不入档，读回照解锁项算
	saved := w.Save()
	restored := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &saved})
	exp := restored.View().Experience
	wtEq(t, "读回 value", exp.Value,
		float64(sim.ExperienceAge2Max+sim.ExperienceUnlockGain+sim.ExperienceDailyGain))
	wtEq(t, "读回 cap", exp.Cap, float64(sim.ExperienceAge2Max+sim.ExperienceUnlockCap))
}
