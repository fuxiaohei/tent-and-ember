// 镜像 TS test/driver.test.ts（rev e8eced7）。
// 本文件覆盖 describe「游戏驱动层」全部 12 it（含新增 2 个 crop 用例与 1 个 age2 经验变动用例）；
// 断言值与期望表达式照抄 TS（toBeCloseTo 用 gdCloseTo；toMatchObject → 逐字段断言；
// toBeUndefined → 指针 nil / 空串断言 + 注释；toEqual 对象 → 逐字段断言 + 缺席项断言）。
// TS 测试完全不碰 mount / scene——本文件同样不加场景用例（合同 §B.4 要点 5）。
package game

import (
	"math"
	"slices"
	"testing"

	"tiny-town-go/internal/sim"
	"tiny-town-go/internal/sim/world"
)

// —— 断言小助手（gd 前缀防撞名；harness 的 fp/cp/ip/bp/sp 与 build.go 的 u32 勿重复定义）——

// gdCloseTo 镜像 expect(x).toBeCloseTo(y)（默认 2 位）：|got-want| < 10^-2 / 2。
func gdCloseTo(t *testing.T, label string, got, want float64) {
	t.Helper()
	if math.Abs(got-want) >= math.Pow(10, -2)/2 {
		t.Fatalf("%s = %v，期望 %v（closeTo 2 位）", label, got, want)
	}
}

// gdEq 镜像 expect(got).toBe(want) 的可比值断言。
func gdEq[T comparable](t *testing.T, label string, got, want T) {
	t.Helper()
	if got != want {
		t.Fatalf("%s = %+v，期望 %+v", label, got, want)
	}
}

// gdSliceEq 镜像 expect(got).toEqual([...]) 的切片断言。
func gdSliceEq[T comparable](t *testing.T, label string, got, want []T) {
	t.Helper()
	if !slices.Equal(got, want) {
		t.Fatalf("%s = %v，期望 %v", label, got, want)
	}
}

// gdTrue 镜像布尔化断言（toBe(true) / toBeUndefined 的指针判空等）。
func gdTrue(t *testing.T, label string, cond bool) {
	t.Helper()
	if !cond {
		t.Fatalf("%s 不成立", label)
	}
}

// —— 夹具小助手 ——

// gdPtr 是可选字段指针小助手（mock 的 startedAt / target 等）。
func gdPtr[T any](v T) *T { return &v }

// gdDriver 是 TS makeDriver 的返回 { driver, events }。
type gdDriver struct {
	driver *GameDriver
	events []GameEvent
}

// gdMakeDriver（TS makeDriver 1:1）：开一局 + 记事件流。
func gdMakeDriver(startSeconds float64) *gdDriver {
	harness := &gdDriver{}
	harness.driver = NewGameDriver(GameDriverOptions{
		Frame:        sim.GridFrame,
		StartSeconds: startSeconds,
		OnEvent:      func(event GameEvent) { harness.events = append(harness.events, event) },
	})
	return harness
}

// gdLastEvent 镜像 events.at(-1)。
func gdLastEvent(t *testing.T, events []GameEvent) GameEvent {
	t.Helper()
	if len(events) == 0 {
		t.Fatal("事件流为空")
	}
	return events[len(events)-1]
}

// gdDayCount 数事件流里的 day-started 条数（TS days()）。
func gdDayCount(events []GameEvent) int {
	count := 0
	for _, event := range events {
		if _, ok := event.(DayStartedEvent); ok {
			count++
		}
	}
	return count
}

// gdFlatTiles 是 TS 测试 `get: () => ({ inside: true, terrain: 'flat' })` 的 TileMap mock
// （TS mock 另带 withoutElement / withElement，Go 的 TileGetter 只要 Get）。
type gdFlatTiles struct{}

func (gdFlatTiles) Get(sim.TileCoord) (sim.TileInfo, bool) {
	return sim.TileInfo{Inside: true, Terrain: sim.TerrainFlat}, true
}

// gdTilesFunc 是按格查表的 TileGetter mock（TS 测试就是 mock TileMap；合同 §B TileGetter）。
type gdTilesFunc func(sim.TileCoord) (sim.TileInfo, bool)

func (f gdTilesFunc) Get(coord sim.TileCoord) (sim.TileInfo, bool) { return f(coord) }

// gdView 是 TS 测试里的 SelectionView 夹具字面量：plantings / stores / fields 空表、
// caravanPost / caravan null、experience 初始、fish 空表照 TS new Map()。
func gdView(tiles TileGetter, props *sim.MapProps, fish *sim.FishMap, sites []world.SiteView) SelectionView {
	return SelectionView{
		Frame:       sim.GridFrame,
		Tiles:       tiles,
		Props:       props,
		Fish:        fish,
		Sites:       sites,
		CaravanPost: nil,
		Caravan:     nil,
		Stores:      []world.StoreView{},
		Fields:      []sim.FarmFieldView{},
		CampUpgrade: "",
		Experience:  sim.ExperienceViewOf(sim.InitialExperience(0), 0, nil),
		Plantings:   []world.PlantingView{},
	}
}

// gdSite 是 TS 测试里的 SiteView mock（base 字面量：startedAt: 0、workers: []、
// stage 'finished'、progress 1、working false、workNow true）。
func gdSite(building string, coord sim.TileCoord) world.SiteView {
	startedAt := 0.0
	return world.SiteView{
		BuildSite: sim.BuildSite{
			Building:  building,
			Coord:     coord,
			StartedAt: &startedAt,
			Workers:   []sim.BuildWorker{},
		},
		Stage:    "finished",
		Progress: 1,
		Working:  false,
		WorkNow:  true,
	}
}

// gdAdvanceBy 按游戏秒往前推一段（TS harness advanceBy）。
func gdAdvanceBy(w *world.GameWorld, seconds float64) {
	w.Input.RealSeconds = seconds / (sim.GameSecondsPerRealSecond * float64(sim.DefaultSpeed))
	w.Tick()
}

// gdFreeSpot 是能落这座建筑的第一格（TS harness freeSpot；找不到即 fail）。
func gdFreeSpot(t *testing.T, view *world.WorldView, building string) sim.TileCoord {
	t.Helper()
	for _, cell := range view.Grid.Cells {
		if sim.BuildBlock(building, cell, view.Tiles, siteStatesOf(view)) == "" {
			return cell
		}
	}
	t.Fatalf("freeSpot(%s) 找不到空地", building)
	return sim.TileCoord{}
}

// gdPlaceCamp 落营地并推到建成，交出营地那一格（TS harness placeCamp）。
func gdPlaceCamp(t *testing.T, w *world.GameWorld) sim.TileCoord {
	t.Helper()
	at := gdFreeSpot(t, w.View(), "base-camp")
	w.Input.Place = &sim.PlaceRequest{Building: "base-camp", Coord: at}
	w.Tick()
	gdAdvanceBy(w, sim.TotalGameSecondsOf("base-camp"))
	return at
}

// gdPlacePlantation 落一座种植园并推到建成（TS harness placePlantation）：
// 工人要走到位才起算施工；不给格子就挑第一块能落的。
func gdPlacePlantation(t *testing.T, w *world.GameWorld) sim.TileCoord {
	t.Helper()
	at := gdFreeSpot(t, w.View(), "plantation")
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
		gdAdvanceBy(w, 3600)
	}
	return at
}

// —— 12 it（describe「游戏驱动层」）——

// it「倍率与暂停只改宿主输入，step 后从快照读回；继续回到暂停前倍率」
func TestDriverSpeedAndPause(t *testing.T) {
	h := gdMakeDriver(0)

	h.driver.SetSpeed(2)
	gdEq(t, "speed()", h.driver.Speed(), 2)
	h.driver.Step(1)
	gdEq(t, "view().speed", h.driver.View().Speed, 2)
	gdCloseTo(t, "view().seconds", h.driver.View().Seconds, 2*10*60)

	h.driver.TogglePause()
	gdEq(t, "暂停 speed()", h.driver.Speed(), 0)
	h.driver.Step(1)
	gdCloseTo(t, "暂停不推进", h.driver.View().Seconds, 2*10*60)

	h.driver.TogglePause()
	gdEq(t, "继续回到 2", h.driver.Speed(), 2)
	h.driver.Step(1)
	gdCloseTo(t, "继续推进", h.driver.View().Seconds, 4*10*60)
}

// it「选中变化时发事件，点空白不发」
func TestDriverSelectEvents(t *testing.T) {
	h := gdMakeDriver(0)
	cells := h.driver.View().Grid.Cells
	first := cells[0]
	second := cells[len(cells)-1]

	h.driver.Select(&first)
	selected, ok := gdLastEvent(t, h.events).(TileSelectedEvent)
	gdTrue(t, "第一条是 tile-selected", ok)
	gdEq(t, "changed", selected.Changed, true)
	if selected.Tile == nil {
		t.Fatal("tile 不该是 nil")
	}
	gdEq(t, "tile.coord", selected.Tile.Coord, first)

	h.driver.Select(&second)
	selected, ok = gdLastEvent(t, h.events).(TileSelectedEvent)
	gdTrue(t, "第二条是 tile-selected", ok)
	gdEq(t, "changed", selected.Changed, true)
	if selected.Tile == nil {
		t.Fatal("tile 不该是 nil")
	}
	gdEq(t, "tile.coord", selected.Tile.Coord, second)

	// 点空白不改变选中：面板不会因为点背景消失
	h.driver.Select(nil)
	gdEq(t, "事件条数", len(h.events), 2)
}

// it「游戏日翻页发一条 day-started：同一天与暂停不发，一次 tick 跨多天也只发一条」
func TestDriverDayStarted(t *testing.T) {
	h := gdMakeDriver(0)

	// 两步共 20 游戏小时：还在第一天
	h.driver.Step(60)
	h.driver.Step(60)
	gdEq(t, "还在第一天", gdDayCount(h.events), 0)

	// 跨过一次 0 点
	h.driver.Step(24)
	gdEq(t, "跨天一条", gdDayCount(h.events), 1)

	// 一次 tick 跨多天也只发一条
	h.driver.Step(360)
	gdEq(t, "跨多天也只一条", gdDayCount(h.events), 2)

	// 暂停不推进、不发
	h.driver.SetSpeed(0)
	h.driver.Step(400)
	gdEq(t, "暂停不发", gdDayCount(h.events), 2)
}

// it「loadGame 整局换到存档时刻，倍率保留，之后照常推进」
func TestDriverLoadGame(t *testing.T) {
	source := gdMakeDriver(5000)
	source.driver.SetSpeed(2)
	save := source.driver.SaveGame()

	target := gdMakeDriver(0)
	target.driver.SetSpeed(2)
	target.driver.LoadGame(save)
	gdEq(t, "载入到存档时刻", target.driver.View().Seconds, 5000.0)
	gdEq(t, "倍率保留", target.driver.Speed(), 2)

	target.driver.Step(1)
	gdCloseTo(t, "之后照常推进", target.driver.View().Seconds, 5000+2*10*60)
}

// it「经验变动按 notice 发 experience-changed：AGE II 顶格时买科技发一条 tech +10，上限跟着涨，同一条不重发」
func TestDriverExperienceChangedNotice(t *testing.T) {
	stock := sim.ResourceStock{Coin: 500, Food: 500} // TS {...EMPTY_RESOURCES, coin: 500, food: 500}
	w := world.CreateGameWorld(world.GameWorldOptions{Frame: sim.GridFrame, Resources: &stock})
	gdPlaceCamp(t, w)
	saved := w.Save()
	// TS `{ ...saved.experience!, age: 2, value: EXPERIENCE_AGE2_MAX }`：值字段改副本
	experience := *saved.Experience
	experience.Age = 2
	experience.Value = float64(sim.ExperienceAge2Max)
	saved.Experience = &experience

	h := gdMakeDriver(0)
	h.driver.LoadGame(saved)
	xpEvents := func() []ExperienceChangedEvent {
		var out []ExperienceChangedEvent
		for _, event := range h.events {
			if changed, ok := event.(ExperienceChangedEvent); ok {
				out = append(out, changed)
			}
		}
		return out
	}

	h.driver.BuyTech("tax")
	h.driver.Step(0)
	// TS toEqual([{ type: 'experience-changed', reason: 'tech', delta: EXPERIENCE_UNLOCK_GAIN }])
	notices := xpEvents()
	if len(notices) != 1 || notices[0].Reason != "tech" || notices[0].Delta != float64(sim.ExperienceUnlockGain) {
		t.Fatalf("experience-changed = %+v，期望一条 tech +%v", notices, sim.ExperienceUnlockGain)
	}
	exp := h.driver.View().Experience
	// TS toMatchObject({ value: 20+10, cap: 20+20 })
	gdEq(t, "value", exp.Value, float64(sim.ExperienceAge2Max+sim.ExperienceUnlockGain))
	gdEq(t, "cap", exp.Cap, float64(sim.ExperienceAge2Max+sim.ExperienceUnlockCap))

	// 同一条不重发
	h.driver.Step(0)
	gdEq(t, "同一条不重发", len(xpEvents()), 1)
}

// it「暂停开关只给建成的生产建筑：暂停时不带 Workers 与 Gathering」
func TestDriverPauseSelection(t *testing.T) {
	camp := sim.TileCoord{Col: 0, Row: 0}
	tiles := gdFlatTiles{}
	props := &sim.MapProps{}
	fish := sim.FishMapOf(sim.GridFrame, nil)

	pausedSite := gdSite("lumber-camp", camp)
	pausedSite.Paused = true
	pausedSite.Harvest = &world.HarvestView{
		Camp: camp, Resource: "wood", Target: gdPtr(camp),
		Remaining: 12, Stored: 4, Capacity: 100, Full: false, Exhausted: false,
	}
	view := gdView(tiles, props, fish, []world.SiteView{pausedSite})
	view.CampUpgrade = "experience"
	selection := SelectionOf(view, camp)
	if selection == nil {
		t.Fatal("selection 不该是 nil")
	}
	gdTrue(t, "pause = {paused: true}", selection.Pause != nil && selection.Pause.Paused)
	// 暂停时不显示 0 工人的 Workers 行，也不标 Gathering
	// TS expect(selection.job).toBeUndefined() → 指针 nil = absent
	gdTrue(t, "job 缺席", selection.Job == nil)
	// TS expect(selection.gathering).toBeUndefined() → 空串 = absent
	gdEq(t, "gathering 缺席", selection.Gathering, "")

	// 仓库没有暂停开关
	warehouse := gdSite("warehouse", camp)
	warehouseView := gdView(tiles, props, fish, []world.SiteView{warehouse})
	// TS expect(...?.pause).toBeUndefined() → 指针 nil
	gdTrue(t, "仓库 pause 缺席", SelectionOf(warehouseView, camp).Pause == nil)

	// 没建成的伐木场也没有
	foundation := gdSite("lumber-camp", camp)
	foundation.Stage = "foundation"
	foundationView := gdView(tiles, props, fish, []world.SiteView{foundation})
	gdTrue(t, "工地 pause 缺席", SelectionOf(foundationView, camp).Pause == nil)
}

// it「商队出现点那格标 Caravan post 建筑，别的格不标」
func TestDriverCaravanPostSelection(t *testing.T) {
	post := sim.TileCoord{Col: 1, Row: 0}
	camp := sim.TileCoord{Col: 0, Row: 0}
	view := gdView(gdFlatTiles{}, &sim.MapProps{}, sim.FishMapOf(sim.GridFrame, nil), nil)
	view.CaravanPost = &post

	atPost := SelectionOf(view, post)
	elsewhere := SelectionOf(view, camp)
	// TS toEqual({ atPost: 'caravan-post', elsewhere: undefined })
	gdEq(t, "atPost", atPost.Building, "caravan-post")
	// TS elsewhere: undefined → 空串 = absent
	gdEq(t, "elsewhere", elsewhere.Building, "")
}

// it「商队驻在的那格多一行 Caravan：歇脚 / 过夜才有，走在路上与别格都不带」
func TestDriverCaravanSelection(t *testing.T) {
	at := sim.TileCoord{Col: 1, Row: 0}
	elsewhere := sim.TileCoord{Col: 0, Row: 0}
	tiles := gdFlatTiles{}
	props := &sim.MapProps{}
	fish := sim.FishMapOf(sim.GridFrame, nil)
	trip := func(stage string) *world.CaravanView {
		return &world.CaravanView{Stage: stage, Target: at, Route: []sim.TileCoord{at}, Progress: 0}
	}

	restingView := gdView(tiles, props, fish, nil)
	restingView.Caravan = trip("resting")
	resting := SelectionOf(restingView, at)

	campedView := gdView(tiles, props, fish, nil)
	campedView.Caravan = trip("camped")
	camped := SelectionOf(campedView, at)

	walkingView := gdView(tiles, props, fish, nil)
	walkingView.Caravan = trip("walking")
	walking := SelectionOf(walkingView, at)

	returningView := gdView(tiles, props, fish, nil)
	returningView.Caravan = trip("returning")
	returning := SelectionOf(returningView, at)

	elsewhereView := gdView(tiles, props, fish, nil)
	elsewhereView.Caravan = trip("camped")
	away := SelectionOf(elsewhereView, elsewhere)

	// TS toEqual({ resting: 'resting', camped: 'camped', walking: undefined, ... })
	gdTrue(t, "resting", resting.Caravan != nil && *resting.Caravan == "resting")
	gdTrue(t, "camped", camped.Caravan != nil && *camped.Caravan == "camped")
	// TS walking / returning / elsewhere: undefined → 指针 nil = absent
	gdTrue(t, "walking 缺席", walking.Caravan == nil)
	gdTrue(t, "returning 缺席", returning.Caravan == nil)
	gdTrue(t, "elsewhere 缺席", away.Caravan == nil)
}

// it「选中的是采集目标格：那一项资源扣掉已采部分，并带上采的是什么」
func TestDriverGatheringSelection(t *testing.T) {
	at := sim.TileCoord{Col: 1, Row: 0}
	camp := sim.TileCoord{Col: 0, Row: 0}
	tiles := gdTilesFunc(func(coord sim.TileCoord) (sim.TileInfo, bool) {
		if coord != at && coord != camp {
			return sim.TileInfo{}, false
		}
		if coord == at {
			return sim.TileInfo{Inside: true, Terrain: sim.TerrainForest, Element: sim.GroundDenseForest}, true
		}
		return sim.TileInfo{Inside: true, Terrain: sim.TerrainFlat}, true
	})
	props := &sim.MapProps{Trees: []sim.TreePlacement{{TileCoord: at, Wood: 30}}}
	fish := sim.FishMapOf(sim.GridFrame, nil)

	site := gdSite("lumber-camp", camp)
	site.Workers = []sim.BuildWorker{{ID: 0, ArriveAt: 0}}
	site.Harvest = &world.HarvestView{
		Camp: camp, Resource: "wood", Target: gdPtr(at),
		Remaining: 12, Stored: 8.7, Capacity: 400, Full: false, Exhausted: false,
	}
	view := gdView(tiles, props, fish, []world.SiteView{site})
	view.CampUpgrade = "experience"

	selection := SelectionOf(view, at)
	if selection == nil {
		t.Fatal("selection 不该是 nil")
	}
	gdEq(t, "gathering", selection.Gathering, "wood")
	gdEq(t, "resources.wood", selection.Resources.Wood, 12)

	// 伐木场自己那一格不是目标格，但卡片要带库存 / 上限
	atCamp := SelectionOf(view, camp)
	gdEq(t, "camp 不标 gathering", atCamp.Gathering, "") // TS toBeUndefined → 空串
	// TS expect(...inventory).toEqual({resource:'wood', stored:8, capacity:400, full:false, exhausted:false})
	// toEqual 不带 crop / cropChoices / raws → 三项缺席也要断言
	inventory := atCamp.Inventory
	if inventory == nil {
		t.Fatal("camp inventory 不该是 nil")
	}
	gdEq(t, "inventory.resource", inventory.Resource, "wood")
	gdEq(t, "inventory.stored", inventory.Stored, 8.0) // TS Math.floor(8.7)
	gdEq(t, "inventory.capacity", inventory.Capacity, 400.0)
	gdEq(t, "inventory.full", inventory.Full, false)
	gdTrue(t, "inventory.exhausted = false（harvest 库存恒带）", inventory.Exhausted != nil && !*inventory.Exhausted)
	gdEq(t, "inventory.crop 缺席", inventory.Crop, "")
	gdTrue(t, "inventory.cropChoices 缺席", inventory.CropChoices == nil)
	gdTrue(t, "inventory.raws 缺席", inventory.Raws == nil)

	// 范围里采光了：卡片带 exhausted，界面据此把状态行改成红色提示
	depleted := site
	depleted.Harvest = &world.HarvestView{
		Camp: camp, Resource: "wood", Target: nil,
		Remaining: 0, Stored: 8.7, Capacity: 400, Full: false, Exhausted: true,
	}
	depletedView := gdView(tiles, props, fish, []world.SiteView{depleted})
	depletedSelection := SelectionOf(depletedView, camp)
	gdTrue(t, "exhausted = true", depletedSelection.Inventory != nil &&
		depletedSelection.Inventory.Exhausted != nil && *depletedSelection.Inventory.Exhausted)

	idleView := gdView(tiles, props, fish, nil)
	plain := SelectionOf(idleView, at)
	gdEq(t, "plain gathering 缺席", plain.Gathering, "") // TS toBeUndefined
	gdEq(t, "plain wood", plain.Resources.Wood, 30)

	// 采石场的目标格：扣的是石头，不是木头
	stony := gdTilesFunc(func(coord sim.TileCoord) (sim.TileInfo, bool) {
		if coord == at {
			return sim.TileInfo{Inside: true, Terrain: sim.TerrainGravel, Element: sim.GroundFewStones}, true
		}
		return sim.TileInfo{Inside: true, Terrain: sim.TerrainFlat}, true
	})
	rocks := &sim.MapProps{Rocks: []sim.RockPlacement{{TileCoord: at, Stone: 40}}}
	quarry := site
	quarry.Building = "quarry"
	quarry.Harvest = &world.HarvestView{
		Camp: camp, Resource: "stone", Target: gdPtr(at),
		Remaining: 25, Stored: 8.7, Capacity: 400, Full: false, Exhausted: false,
	}
	stoneView := gdView(stony, rocks, fish, []world.SiteView{quarry})
	stoneView.CampUpgrade = "experience"
	stonePick := SelectionOf(stoneView, at)
	gdEq(t, "stone gathering", stonePick.Gathering, "stone")
	gdEq(t, "stone", stonePick.Resources.Stone, 25)
	gdEq(t, "wood", stonePick.Resources.Wood, 0)

	// 渔场的目标格：扣的是鱼（现值满、被捞掉的部分单独扣）
	water := gdTilesFunc(func(coord sim.TileCoord) (sim.TileInfo, bool) {
		if coord == at {
			return sim.TileInfo{Inside: true, Terrain: sim.TerrainLake}, true
		}
		return sim.TileInfo{Inside: true, Terrain: sim.TerrainFlat}, true
	})
	fishMap := sim.FishMapOf(sim.GridFrame, []sim.FishSaveEntry{
		{Key: sim.TileKey(at), Stock: sim.FishStock{Cap: 120, Current: 120}},
	})
	fishery := site
	fishery.Building = "fishery"
	fishery.Harvest = &world.HarvestView{
		Camp: camp, Resource: "fish", Target: gdPtr(at),
		Remaining: 90, Stored: 8.7, Capacity: 400, Full: false, Exhausted: false,
	}
	fishView := gdView(water, &sim.MapProps{}, fishMap, []world.SiteView{fishery})
	fishPick := SelectionOf(fishView, at)
	gdEq(t, "fish gathering", fishPick.Gathering, "fish")
	// TS expect(fishPick.resources.fish).toEqual({ current: 90, cap: 120 })
	gdEq(t, "fish.current", fishPick.Resources.Fish.Current, 90)
	gdEq(t, "fish.cap", fishPick.Resources.Fish.Cap, 120)
	gdEq(t, "fish wood", fishPick.Resources.Wood, 0)
}

// it「选中营地与仓库：卡片各带这一份仓储的合计与上限」
func TestDriverStorageSelection(t *testing.T) {
	camp := sim.TileCoord{Col: 0, Row: 0}
	store := sim.TileCoord{Col: 1, Row: 0}
	tiles := gdTilesFunc(func(coord sim.TileCoord) (sim.TileInfo, bool) {
		if coord != camp && coord != store {
			return sim.TileInfo{}, false
		}
		return sim.TileInfo{Inside: true, Terrain: sim.TerrainFlat}, true
	})
	campStock := sim.ResourceStock{Wood: 60, Food: 100}
	warehouseStock := sim.ResourceStock{Stone: 5, Fish: 3}
	view := gdView(tiles, &sim.MapProps{}, sim.FishMapOf(sim.GridFrame, nil), []world.SiteView{
		gdSite("base-camp", camp),
		gdSite("warehouse", store),
	})
	view.CampUpgrade = "experience"
	view.Stores = []world.StoreView{
		{Coord: camp, Building: "base-camp", Stock: campStock, Capacity: 400, Total: 120},
		{Coord: store, Building: "warehouse", Stock: warehouseStock, Capacity: 600, Total: 8},
	}

	// kinds = resourceRowsOf(age) 拍平滤 coin（TS selection.ts）；v0.4.16 AGE I/II 统一两行 → 六种
	campStorage := SelectionOf(view, camp).Storage
	if campStorage == nil {
		t.Fatal("camp storage 不该是 nil")
	}
	gdEq(t, "camp total", campStorage.Total, 120.0)
	gdEq(t, "camp capacity", campStorage.Capacity, 400.0)
	gdEq(t, "camp stock", campStorage.Stock, campStock)
	gdSliceEq(t, "camp kinds", campStorage.Kinds,
		[]string{"wood", "stone", "food", "fish", "plank", "smoked-fish"})

	warehouseStorage := SelectionOf(view, store).Storage
	if warehouseStorage == nil {
		t.Fatal("warehouse storage 不该是 nil")
	}
	gdEq(t, "warehouse total", warehouseStorage.Total, 8.0)
	gdEq(t, "warehouse capacity", warehouseStorage.Capacity, 600.0)
	gdEq(t, "warehouse stock", warehouseStorage.Stock, warehouseStock)
	gdSliceEq(t, "warehouse kinds", warehouseStorage.Kinds,
		[]string{"wood", "stone", "food", "fish", "plank", "smoked-fish"})

	// 明细的种类随纪元（v0.4.16）：AGE I / II 六种（统一两行，金币在资源栏），AGE III 十种
	// TS `{ ...view.experience, age: 2 }`：Experience 是值字段，改副本即可
	age2 := view
	age2.Experience.Age = 2
	gdSliceEq(t, "AGE II kinds", SelectionOf(age2, camp).Storage.Kinds,
		[]string{"wood", "stone", "food", "fish", "plank", "smoked-fish"})
	age3 := view
	age3.Experience.Age = 3
	gdSliceEq(t, "AGE III kinds", SelectionOf(age3, camp).Storage.Kinds, sim.StoredResourceKinds)
}

// it「换种植园的作物：命令走一圈，下一帧快照就换掉」（crop 用例 1）
func TestDriverPlantationCrop(t *testing.T) {
	stock := sim.ResourceStock{Wood: 200, Stone: 200, Food: 200, Coin: 200}
	w := world.CreateGameWorld(world.GameWorldOptions{
		Frame:        sim.GridFrame,
		StartSeconds: 8 * 3600,
		Resources:    &stock,
	})
	gdPlaceCamp(t, w)
	plantation := gdPlacePlantation(t, w)
	w.Input.BuyTech = gdPtr("corn")
	w.Tick()

	save := w.Save()
	driver := NewGameDriver(GameDriverOptions{Frame: sim.GridFrame, Save: &save})
	driver.SetPlantationCrop(plantation, "corn")
	driver.Step(1)
	var farm *world.FarmView
	for _, site := range driver.View().Sites {
		if site.Building == "plantation" {
			farm = site.Farm
			break
		}
	}
	if farm == nil {
		t.Fatal("种植园 farm 不该是 nil")
	}
	// TS expect({ crop, choices }).toEqual({ crop: 'corn', choices: ['berry', 'corn'] })
	gdEq(t, "crop", farm.Crop, "corn")
	gdSliceEq(t, "cropChoices", farm.CropChoices, []string{"berry", "corn"})
}

// it「地块卡拿种植园现在种的作物与能选的几种」（crop 用例 2）
func TestDriverPlantationInventory(t *testing.T) {
	camp := sim.TileCoord{Col: 0, Row: 0}
	site := gdSite("plantation", camp)
	site.Farm = &world.FarmView{
		Crop: "corn", CropChoices: []string{"berry", "corn"},
		Target: nil, Harvesting: false, Stored: 0, Capacity: 100, Full: false,
	}
	view := gdView(gdFlatTiles{}, &sim.MapProps{}, sim.FishMapOf(sim.GridFrame, nil), []world.SiteView{site})
	selection := SelectionOf(view, camp)
	// TS expect(...inventory).toMatchObject({ crop: 'corn', cropChoices: ['berry', 'corn'] })
	// → 逐字段断言 toMatchObject 列出的字段
	if selection.Inventory == nil {
		t.Fatal("inventory 不该是 nil")
	}
	gdEq(t, "inventory.crop", selection.Inventory.Crop, "corn")
	gdSliceEq(t, "inventory.cropChoices", selection.Inventory.CropChoices, []string{"berry", "corn"})
}
