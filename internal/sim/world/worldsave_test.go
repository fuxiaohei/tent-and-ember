package world

// 镜像 TS test/world/world.test.ts（rev acb1c08）。
// 本文件覆盖 describe「营地升级」（3 it）「锯木厂」（4 it）「熏鱼坊」（8 it）共 15 个 it
// ——都是「存档夹具叠一座建筑 / 改几笔状态」的存档往返与旧档兼容用例；
// 其余 41 个 it 在 world_test.go。断言值与期望表达式照抄 TS（JS number → float64）。

import (
	"math"
	"slices"
	"testing"

	sim "tiny-town-go/internal/sim"
)

// —— describe「营地升级」 ——

// wtUpgradeInput 镜像 TS `input.upgradeCamp = true; tick()`。
func wtUpgradeInput(w *GameWorld) {
	w.Input.UpgradeCamp = bp(true)
	w.Tick()
}

func TestWorldSaveCampUpgradeFull(t *testing.T) {
	// 全兑现：扣资源、经验归零进 AGE II、+4 人，工地变 grand camp 带附属格；建完是建成态
	save, spot := wtCampSave(t, 3000)
	fed := wtFedSave(save)
	restored := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &fed})
	before := restored.View()
	// toBeNull ⇔ 空串（UpgradeBlock 空串 ⇔ TS null，见 sim/construction.go）
	if before.CampUpgrade != "" {
		t.Fatalf("campUpgrade = %q，期望 null（空串）", before.CampUpgrade)
	}
	wtUpgradeInput(restored)
	after := restored.View()
	site := after.Sites[0]
	wtEq(t, "building", site.Building, "grand-camp")
	if site.Stage == "finished" {
		t.Fatal("工地不该是建成态")
	}
	annexOK := false
	if site.FirstAnnex() != nil {
		for _, next := range sim.Neighbors(spot.Col, spot.Row) {
			if next == *site.FirstAnnex() {
				annexOK = true
			}
		}
	}
	wtTrue(t, "附属格在营地六邻里", annexOK)
	wtEq(t, "experience.value", after.Experience.Value, 0.0)
	wtEq(t, "experience.age", after.Experience.Age, 2)
	wtEq(t, "experience.cap", after.Experience.Cap, float64(sim.ExperienceAge2Max))
	wtEq(t, "storage 扣空", after.Storage, sim.ResourceStock{})
	wtEq(t, "population.people", after.Population.People, before.Population.People+sim.CampUpgradePop)
	if after.CampUpgrade == "" {
		t.Fatal("campUpgrade 不该是 null")
	}
	// v0.4.0：grand-camp 住房 = 每住址 + 升营送的闲人（4+4=8，不再是 base-camp 同款）
	wtEq(t, "housing", sim.HousingOf(site.Building), sim.VillagersPerHome+sim.CampUpgradePop)
	gotCapacity, _ := sim.StorageCapacityOf(site.Building)
	wantCapacity, _ := sim.StorageCapacityOf("base-camp")
	wtEq(t, "storageCapacity", gotCapacity, wantCapacity)
	// 建完就是 grand camp
	restored.Input.RealSeconds = 10
	restored.Tick()
	wtEq(t, "建完 stage", restored.View().Sites[0].Stage, "finished")
}

func TestWorldSaveCampUpgradeBlocked(t *testing.T) {
	// 条件不满足不生效并报出缺项：经验没满、资源差一档、边上没空位都拦得住
	save, spot := wtCampSave(t, 3000)
	rich := wtFedSave(save)

	// 经验没满
	noXP := rich
	noXP.Experience = save.Experience
	noXPWorld := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &noXP})
	wtUpgradeInput(noXPWorld)
	wtEq(t, "经验没满不升级", noXPWorld.View().Sites[0].Building, "base-camp")
	wtEq(t, "campUpgrade", noXPWorld.View().CampUpgrade, "experience")

	// 资源差一档（木 99）
	noWood := rich
	noWood.Storage.Camp = sim.ResourceStock{Wood: 99, Stone: 20, Food: 200, Fish: 0}
	noWoodWorld := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &noWood})
	wtUpgradeInput(noWoodWorld)
	wtEq(t, "差一档不升级", noWoodWorld.View().Sites[0].Building, "base-camp")
	wtEq(t, "campUpgrade", noWoodWorld.View().CampUpgrade, "wood")

	// 边上没空位：六个邻居全占
	locked := rich
	extra := make([]sim.BuildSite, 0, 6)
	for _, coord := range sim.Neighbors(spot.Col, spot.Row) {
		extra = append(extra, sim.BuildSite{
			Building: "residence", Coord: coord, StartedAt: fp(0),
			Workers: []sim.BuildWorker{}, Paused: false,
		})
	}
	locked.Sites = append(append([]sim.BuildSite(nil), rich.Sites...), extra...)
	lockedWorld := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &locked})
	wtUpgradeInput(lockedWorld)
	wtEq(t, "没空位不升级", lockedWorld.View().Sites[0].Building, "base-camp")
	wtEq(t, "campUpgrade", lockedWorld.View().CampUpgrade, "no-annex")
}

func TestWorldSaveCampUpgradeLegacyAge(t *testing.T) {
	// 旧档兼容：经验没有 age 读回 AGE I、上限照旧，工地没有 annex 照常
	save, _ := wtCampSave(t, 3000)
	legacy := save
	// TS 以 cast 造「没有 age 字段」的旧档；Go 结构体 Age 零值即缺字段
	legacy.Experience = &sim.ExperienceState{
		Value: 7, SettledAt: 0, Incident: false, StarveHours: 0, UpkeepHours: 0,
	}
	restored := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &legacy})
	view := restored.View()
	wtEq(t, "experience.value", view.Experience.Value, 7.0)
	wtEq(t, "experience.age", view.Experience.Age, 1)
	wtEq(t, "experience.cap", view.Experience.Cap, float64(sim.ExperienceMax))
	if view.Sites[0].FirstAnnex() != nil {
		t.Fatal("annex 应为 undefined")
	}
	// 存回去也还是 AGE I
	resaved := restored.Save()
	if resaved.Experience == nil {
		t.Fatal("存回去没带经验字段")
	}
	wtEq(t, "save().experience.age", resaved.Experience.Age, 1)
}

// —— describe「锯木厂」 ——

// wtMillSave 镜像 TS 锯木厂 describe 的 millSave：
// 营地存档上叠一座建成的锯木厂，位置挑离营地最近的普通空地。
func wtMillSave(t *testing.T, raw, campWood, startSeconds float64) (sim.GameSave, sim.TileCoord) {
	t.Helper()
	save, _ := wtCampSave(t, startSeconds)
	probe := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &save})
	view := probe.View()
	camp := wtCampSite(t, view)
	cells := make([]sim.TileCoord, 0)
	for _, cell := range view.Grid.Cells {
		if sim.BuildBlock("residence", cell, view.Tiles, wtSiteList(view)) == "" {
			cells = append(cells, cell)
		}
	}
	slices.SortStableFunc(cells, func(a, b sim.TileCoord) int {
		return sim.HexDistance(a, camp.Coord) - sim.HexDistance(b, camp.Coord)
	})
	coord := cells[0]
	out := save
	out.Sites = append(append([]sim.BuildSite(nil), save.Sites...), sim.BuildSite{
		Building: "sawmill", Coord: coord, StartedAt: fp(0),
		// 满编 3 人：缺员减产（系数和 ÷ 满编）之后时间断言只在满编时成立（v0.4.0）
		Workers: []sim.BuildWorker{{ID: 1, ArriveAt: 0}, {ID: 2, ArriveAt: 0}, {ID: 3, ArriveAt: 0}}, Paused: false,
	})
	works := []sim.SawmillWork{{Coord: coord, Raw: raw, Stored: 0, Progress: 0, LastAt: save.Seconds}}
	out.Sawmills = &works
	campStock := save.Storage.Camp
	campStock.Wood = campWood
	out.Storage.Camp = campStock
	return out, coord
}

func TestWorldSaveSawmillFetch(t *testing.T) {
	// 原料低于 10 就从仓储搬一车：资源栏当场扣 10；来源拿不出一车就等
	save, _ := wtMillSave(t, 5, 50, 3000)
	w := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &save})
	w.Input.RealSeconds = 1
	w.Tick()
	view := w.View()
	wtEq(t, "storage.wood", view.Storage.Wood, 40.0)
	wtEq(t, "raws[0].stored", wtProcessOf(t, view, "sawmill").Raws[0].Stored, 15.0)

	// 营地只剩一车：搬不动，资源栏与原料都不动
	poor, _ := wtMillSave(t, 5, sim.SawmillFetchAmount, 3000)
	waiting := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &poor})
	waiting.Input.RealSeconds = 1
	waiting.Tick()
	wtEq(t, "waiting storage.wood", waiting.View().Storage.Wood, float64(sim.SawmillFetchAmount))
	wtEq(t, "waiting raws[0].stored", wtProcessOf(t, waiting.View(), "sawmill").Raws[0].Stored, 5.0)

	// 产品满仓 = 工作停了：也不补料
	full, _ := wtMillSave(t, 5, 50, 3000)
	works := *full.Sawmills
	entry := works[0]
	entry.Stored = sim.GatherCapacity
	full.Sawmills = &[]sim.SawmillWork{entry}
	idle := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &full})
	idle.Input.RealSeconds = 1
	idle.Tick()
	wtEq(t, "idle storage.wood", idle.View().Storage.Wood, 50.0)
	wtEq(t, "idle raws[0].stored", wtProcessOf(t, idle.View(), "sawmill").Raws[0].Stored, 5.0)
}

func TestWorldSaveSawmillProcess(t *testing.T) {
	// 白天 3 小时一块板、每块吃 2 木：产品与原料分开记账
	save, _ := wtMillSave(t, 10, 50, sim.StartGameSeconds)
	w := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &save})
	w.Input.RealSeconds = 21 // 3.5 游戏小时，全在白天（工作时段 8~18）
	w.Tick()
	mill := wtProcessOf(t, w.View(), "sawmill")
	got := struct {
		raw    float64
		stored float64
	}{mill.Raws[0].Stored, mill.Stored}
	want := struct {
		raw    float64
		stored float64
	}{8, 1}
	if got != want {
		t.Fatalf("got %+v, want %+v", got, want)
	}
}

func TestWorldSaveSawmillDelivery(t *testing.T) {
	// 产品攒够一车就送进资源栏：发车扣场里、到货进仓储
	// 原料与营地木头都给 0：只有这一车在路上，到货量精确可断言
	save, coord := wtMillSave(t, 0, 0, sim.StartGameSeconds)
	works := []sim.SawmillWork{{Coord: coord, Raw: 0, Stored: 15, Progress: 0, LastAt: save.Seconds}}
	save.Sawmills = &works
	w := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &save})
	// 白天发车窗口开着：10 分钟一拍，等到装车出发
	dispatched := false
	for step := 0; step < 24*6 && !dispatched; step++ {
		AdvanceTo(w, w.View().Seconds+600)
		site := wtFindSite(t, w.View(), "sawmill")
		dispatched = site.Cart != nil && !site.Cart.Returning
	}
	wtTrue(t, "发车了", dispatched)
	wtEq(t, "发车扣场里", wtProcessOf(t, w.View(), "sawmill").Stored, 5.0)
	// 到货那一拍：资源栏 +10 木板
	arrived := false
	for step := 0; step < 120 && !arrived; step++ {
		AdvanceTo(w, w.View().Seconds+60)
		arrived = w.View().Storage.Plank > 0
	}
	wtTrue(t, "到货了", arrived)
	wtEq(t, "storage.plank", w.View().Storage.Plank, 10.0)
}

func TestWorldSaveSawmillLegacyRebuild(t *testing.T) {
	// 旧档没有 sawmills 字段读成空表；有工地就照工地重建一条
	save, _ := wtCampSave(t, 3000)
	empty := save
	empty.Sawmills = nil
	w := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &empty})
	w.Input.RealSeconds = 1
	w.Tick()
	sawmills := w.Save().Sawmills
	if sawmills == nil || len(*sawmills) != 0 {
		t.Fatalf("save().sawmills = %v，期望 []", sawmills)
	}

	// 有建成的锯木厂但字段没了：从 0 重建一条，当场补一车
	mill, coord := wtMillSave(t, 5, 50, 3000)
	rebuiltSave := mill
	rebuiltSave.Sawmills = nil
	rebuilt := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &rebuiltSave})
	rebuilt.Input.RealSeconds = 1
	rebuilt.Tick()
	rebuiltSawmills := rebuilt.Save().Sawmills
	if rebuiltSawmills == nil || len(*rebuiltSawmills) == 0 {
		t.Fatal("有工地就该重建一条 sawmill 记录")
	}
	wtEq(t, "rebuilt coord", (*rebuiltSawmills)[0].Coord, coord)
	wtEq(t, "rebuilt raw", (*rebuiltSawmills)[0].Raw, 10.0)
}

// —— describe「熏鱼坊」 ——

// wtShopSave 镜像 TS 熏鱼坊 describe 的 shopSave：
// 营地存档上叠一座建成的熏鱼坊，位置挑离营地最近的普通空地。
func wtShopSave(t *testing.T, rawWood, rawFish, campWood, campFish, startSeconds float64) (sim.GameSave, sim.TileCoord) {
	t.Helper()
	save, _ := wtCampSave(t, startSeconds)
	probe := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &save})
	view := probe.View()
	camp := wtCampSite(t, view)
	cells := make([]sim.TileCoord, 0)
	for _, cell := range view.Grid.Cells {
		if sim.BuildBlock("residence", cell, view.Tiles, wtSiteList(view)) == "" {
			cells = append(cells, cell)
		}
	}
	slices.SortStableFunc(cells, func(a, b sim.TileCoord) int {
		return sim.HexDistance(a, camp.Coord) - sim.HexDistance(b, camp.Coord)
	})
	coord := cells[0]
	out := save
	out.Sites = append(append([]sim.BuildSite(nil), save.Sites...), sim.BuildSite{
		Building: "smokehouse", Coord: coord, StartedAt: fp(0),
		// 满编 2 人：缺员减产之后时间断言只在满编时成立（v0.4.0）
		Workers: []sim.BuildWorker{{ID: 1, ArriveAt: 0}, {ID: 2, ArriveAt: 0}}, Paused: false,
	})
	works := []sim.SmokehouseWork{{
		Coord: coord, RawWood: rawWood, RawFish: rawFish, Stored: 0, Progress: 0, LastAt: save.Seconds,
	}}
	out.Smokehouses = &works
	campStock := save.Storage.Camp
	campStock.Wood = campWood
	campStock.Fish = campFish
	out.Storage.Camp = campStock
	return out, coord
}

// wtShopRaws 镜像 TS rawsOf：场内原料两栏按木头 / 鱼读。
func wtShopRaws(t *testing.T, w *GameWorld) (wood, fish float64) {
	t.Helper()
	process := wtProcessOf(t, w.View(), "smokehouse")
	return process.Raws[0].Stored, process.Raws[1].Stored
}

func TestWorldSaveSmokehouseFetchOneKind(t *testing.T) {
	// 补料一趟只搬一种：先补存量低的（平手先木），下一拍再补另一种
	save, _ := wtShopSave(t, 5, 5, 50, 50, 3000)
	w := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &save})
	w.Input.RealSeconds = 1
	w.Tick()
	// 平手先木：这一拍只到账木头，鱼与营地鱼都没动
	rawWood, rawFish := wtShopRaws(t, w)
	got := struct {
		rawWood float64
		rawFish float64
		wood    float64
		fish    float64
	}{rawWood, rawFish, w.View().Storage.Wood, w.View().Storage.Fish}
	want := struct {
		rawWood float64
		rawFish float64
		wood    float64
		fish    float64
	}{15, 5, 40, 50}
	if got != want {
		t.Fatalf("got %+v, want %+v", got, want)
	}
	w.Input.RealSeconds = 1
	w.Tick()
	rawWood, rawFish = wtShopRaws(t, w)
	got2 := struct {
		rawWood float64
		rawFish float64
		fish    float64
	}{rawWood, rawFish, w.View().Storage.Fish}
	want2 := struct {
		rawWood float64
		rawFish float64
		fish    float64
	}{15, 15, 40}
	if got2 != want2 {
		t.Fatalf("got %+v, want %+v", got2, want2)
	}
}

func TestWorldSaveSmokehouseFetchPriority(t *testing.T) {
	// 存量低的先补；来源拿不出一车的原料不参与挑选
	save, _ := wtShopSave(t, 3, 8, 50, 50, 3000)
	w := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &save})
	w.Input.RealSeconds = 1
	w.Tick()
	rawWood, rawFish := wtShopRaws(t, w)
	wtEq(t, "rawWood", rawWood, 13.0)
	wtEq(t, "rawFish", rawFish, 8.0)

	// 木更低，但营地只剩一车（10）不够搬：改补鱼，营地木不动
	poor, _ := wtShopSave(t, 3, 8, sim.SmokehouseFetchAmount, 50, 3000)
	pick := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &poor})
	pick.Input.RealSeconds = 1
	pick.Tick()
	pickWood, pickFish := wtShopRaws(t, pick)
	got := struct {
		rawWood float64
		rawFish float64
		wood    float64
	}{pickWood, pickFish, pick.View().Storage.Wood}
	want := struct {
		rawWood float64
		rawFish float64
		wood    float64
	}{3, 18, sim.SmokehouseFetchAmount}
	if got != want {
		t.Fatalf("got %+v, want %+v", got, want)
	}
}

func TestWorldSaveSmokehouseFetchCap(t *testing.T) {
	// 原料补一车封顶 20；产品满仓就停下不补料
	save, _ := wtShopSave(t, 9, 15, 50, 50, 3000)
	w := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &save})
	w.Input.RealSeconds = 1
	w.Tick()
	rawWood, rawFish := wtShopRaws(t, w)
	got := struct {
		rawWood float64
		rawFish float64
		wood    float64
	}{rawWood, rawFish, w.View().Storage.Wood}
	want := struct {
		rawWood float64
		rawFish float64
		wood    float64
	}{19, 15, 40}
	if got != want {
		t.Fatalf("got %+v, want %+v", got, want)
	}

	full, coord := wtShopSave(t, 5, 5, 50, 50, 3000)
	works := []sim.SmokehouseWork{{
		Coord: coord, RawWood: 5, RawFish: 5, Stored: sim.GatherCapacity, Progress: 0, LastAt: full.Seconds,
	}}
	full.Smokehouses = &works
	idle := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &full})
	idle.Input.RealSeconds = 1
	idle.Tick()
	idleWood, idleFish := wtShopRaws(t, idle)
	got2 := struct {
		rawWood float64
		rawFish float64
		wood    float64
		fish    float64
	}{idleWood, idleFish, idle.View().Storage.Wood, idle.View().Storage.Fish}
	want2 := struct {
		rawWood float64
		rawFish float64
		wood    float64
		fish    float64
	}{5, 5, 50, 50}
	if got2 != want2 {
		t.Fatalf("got %+v, want %+v", got2, want2)
	}
}

func TestWorldSaveSmokehouseProcess(t *testing.T) {
	// 白天 3 小时一条熏鱼，每条吃 1 鱼 + 1 木：两种原料与产品分开记账
	save, _ := wtShopSave(t, 10, 10, 50, 50, sim.StartGameSeconds)
	w := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &save})
	w.Input.RealSeconds = 21 // 3.5 游戏小时，全在白天（工作时段 8~18）
	w.Tick()
	rawWood, rawFish := wtShopRaws(t, w)
	got := struct {
		rawWood float64
		rawFish float64
		stored  float64
	}{rawWood, rawFish, wtProcessOf(t, w.View(), "smokehouse").Stored}
	want := struct {
		rawWood float64
		rawFish float64
		stored  float64
	}{9, 9, 1}
	if got != want {
		t.Fatalf("got %+v, want %+v", got, want)
	}
}

func TestWorldSaveSmokehousePaused(t *testing.T) {
	// 暂停就停产、不进料：原料与仓储都不动
	save, _ := wtShopSave(t, 5, 5, 50, 50, 3000)
	paused := save
	sites := make([]sim.BuildSite, len(save.Sites))
	copy(sites, save.Sites)
	for i := range sites {
		if sites[i].Building == "smokehouse" {
			sites[i].Paused = true
		}
	}
	paused.Sites = sites
	w := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &paused})
	w.Input.RealSeconds = 1
	w.Tick()
	rawWood, rawFish := wtShopRaws(t, w)
	got := struct {
		rawWood float64
		rawFish float64
		wood    float64
		fish    float64
	}{rawWood, rawFish, w.View().Storage.Wood, w.View().Storage.Fish}
	want := struct {
		rawWood float64
		rawFish float64
		wood    float64
		fish    float64
	}{5, 5, 50, 50}
	if got != want {
		t.Fatalf("got %+v, want %+v", got, want)
	}
}

func TestWorldSaveSmokehouseDelivery(t *testing.T) {
	// 产品攒够一车就送进资源栏：发车扣场里、到货进仓储
	// 原料与营地都给 0：只有这一车在路上，到货量精确可断言
	save, coord := wtShopSave(t, 0, 0, 0, 0, sim.StartGameSeconds)
	works := []sim.SmokehouseWork{{
		Coord: coord, RawWood: 0, RawFish: 0, Stored: 15, Progress: 0, LastAt: save.Seconds,
	}}
	save.Smokehouses = &works
	w := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &save})
	dispatched := false
	for step := 0; step < 24*6 && !dispatched; step++ {
		AdvanceTo(w, w.View().Seconds+600)
		site := wtFindSite(t, w.View(), "smokehouse")
		dispatched = site.Cart != nil && !site.Cart.Returning
	}
	wtTrue(t, "发车了", dispatched)
	wtEq(t, "发车扣场里", wtProcessOf(t, w.View(), "smokehouse").Stored, 5.0)
	arrived := false
	for step := 0; step < 120 && !arrived; step++ {
		AdvanceTo(w, w.View().Seconds+60)
		arrived = w.View().Storage.SmokedFish > 0
	}
	wtTrue(t, "到货了", arrived)
	wtEq(t, "storage.smoked-fish", w.View().Storage.SmokedFish, float64(sim.CartLoad))
}

func TestWorldSaveSmokehouseOverflow(t *testing.T) {
	// 车到时仓储塞不下：剩下的退回场里，一个点都不丢
	save, coord := wtShopSave(t, 0, 0, 0, 0, sim.StartGameSeconds)
	camp := sim.TileCoord{}
	for _, site := range save.Sites {
		if sim.IsCampBuilding(site.Building) {
			camp = site.Coord
		}
	}
	capacity := float64(sim.BuildSpecs["base-camp"].Storage)
	room := 5.0
	at := save.Seconds
	saved := save
	// 暂停：这一拍不走补料 / 发车，只看到货
	sites := make([]sim.BuildSite, len(save.Sites))
	copy(sites, save.Sites)
	for i := range sites {
		if sites[i].Building == "smokehouse" {
			sites[i].Paused = true
		}
	}
	saved.Sites = sites
	works := []sim.SmokehouseWork{{
		Coord: coord, RawWood: 0, RawFish: 0, Stored: sim.GatherCapacity, Progress: 0, LastAt: at,
	}}
	saved.Smokehouses = &works
	saved.Carts = []sim.CartTrip{{
		Camp:      coord,
		Dest:      camp,
		Kind:      "smoked-fish",
		Load:      sim.CartLoad,
		DepartAt:  at,
		ArriveAt:  at + 60,
		BackAt:    at + 120,
		Delivered: false,
	}}
	saved.Storage.Camp = sim.ResourceStock{Wood: capacity - room} // {...EMPTY_RESOURCES, …}
	saved.Consumption.LastMealAt = at - math.Mod(at, 3600)
	w := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &saved})
	w.Input.RealSeconds = 300.0 / (sim.GameSecondsPerRealSecond * sim.DefaultSpeed)
	w.Tick()
	after := w.View()
	got := struct {
		stores float64
		shop   float64
	}{sim.StorageTotal(after.Storage), wtProcessOf(t, after, "smokehouse").Stored}
	want := struct {
		stores float64
		shop   float64
	}{capacity, sim.GatherCapacity + sim.CartLoad - room}
	if got != want {
		t.Fatalf("got %+v, want %+v", got, want)
	}
}

func TestWorldSaveSmokehouseLegacyRebuild(t *testing.T) {
	// 旧档没有 smokehouses 字段读成空表；有工地就从 0 重建，缺原料字段按 0 补
	save, _ := wtCampSave(t, 3000)
	empty := save
	empty.Smokehouses = nil
	w := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &empty})
	w.Tick()
	smokehouses := w.Save().Smokehouses
	if smokehouses == nil || len(*smokehouses) != 0 {
		t.Fatalf("save().smokehouses = %v，期望 []", smokehouses)
	}

	// 有建成的熏鱼坊但字段没了：从 0 重建一条，当场补一车木头
	shop, coord := wtShopSave(t, 5, 5, 50, 50, 3000)
	rebuiltSave := shop
	rebuiltSave.Smokehouses = nil
	rebuilt := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &rebuiltSave})
	rebuilt.Input.RealSeconds = 1
	rebuilt.Tick()
	rebuiltShops := rebuilt.Save().Smokehouses
	if rebuiltShops == nil || len(*rebuiltShops) == 0 {
		t.Fatal("有工地就该重建一条 smokehouse 记录")
	}
	wtEq(t, "rebuilt coord", (*rebuiltShops)[0].Coord, coord)
	wtEq(t, "rebuilt rawWood", (*rebuiltShops)[0].RawWood, float64(sim.SmokehouseFetchAmount))
	wtEq(t, "rebuilt rawFish", (*rebuiltShops)[0].RawFish, 0.0)

	// 条目缺原料字段：读成 0，不变成 NaN
	// TS 以 cast 造缺 rawWood / rawFish 键的条目；Go 结构体零值即「缺字段按 0 补」的结果
	partial := shop
	entries := []sim.SmokehouseWork{{Coord: coord, Stored: 4, Progress: 0, LastAt: shop.Seconds}}
	partial.Smokehouses = &entries
	partialWorld := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &partial})
	partialShops := partialWorld.Save().Smokehouses
	if partialShops == nil || len(*partialShops) == 0 {
		t.Fatal("partial 应保留一条 smokehouse 记录")
	}
	wtEq(t, "partial rawWood", (*partialShops)[0].RawWood, 0.0)
	wtEq(t, "partial rawFish", (*partialShops)[0].RawFish, 0.0)
	wtEq(t, "partial stored", (*partialShops)[0].Stored, 4.0)
}
