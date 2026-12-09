package render

// 场景层行为基准（P4.5-3a）：对位移植 TS test/render/sceneVillagers.test.ts 的 6 个 it()
// （渔场冬歇 / 种植园采摘两条是 3b，跟采集分支一起补）。
// 用法照 TS：真世界 tick 驱动 + 逐帧喂 setVillagers/advance，验位姿 / 可见性 / 节奏数字。
// 纯 CPU 不开 GPU（行为不需要画面），跑得快。

import (
	"math"
	"testing"

	"tiny-town-go/internal/game"
	"tiny-town-go/internal/sim"
	"tiny-town-go/internal/sim/world"
)

// —— 世界小 harness（TS test/world/harness 的 placeCamp 等价，抄 driver_test 的 gd* 样板）——

// vbSiteStates 快照站点 → BuildBlock 的判定入参。
func vbSiteStates(view *world.WorldView) []sim.BuildSite {
	sites := make([]sim.BuildSite, len(view.Sites))
	for i := range view.Sites {
		sites[i] = view.Sites[i].BuildSite
	}
	return sites
}

// vbFreeSpot 能落这座建筑的第一格（TS harness freeSpot；找不到即 fail）。
func vbFreeSpot(t *testing.T, view *world.WorldView, building string) sim.TileCoord {
	t.Helper()
	for _, cell := range view.Grid.Cells {
		if sim.BuildBlock(building, cell, view.Tiles, vbSiteStates(view)) == "" {
			return cell
		}
	}
	t.Fatalf("freeSpot(%s) 找不到空地", building)
	return sim.TileCoord{}
}

// vbAdvanceBy 世界往前推游戏秒（TS harness advanceBy）。
func vbAdvanceBy(w *world.GameWorld, seconds float64) {
	w.Input.RealSeconds = seconds / (sim.GameSecondsPerRealSecond * float64(sim.DefaultSpeed))
	w.Tick()
}

// vbPlaceCamp 落营地并推到建成，交出营地那一格（TS harness placeCamp）。
func vbPlaceCamp(t *testing.T, w *world.GameWorld) sim.TileCoord {
	t.Helper()
	at := vbFreeSpot(t, w.View(), "base-camp")
	w.Input.Place = &sim.PlaceRequest{Building: "base-camp", Coord: at}
	w.Tick()
	vbAdvanceBy(w, sim.TotalGameSecondsOf("base-camp"))
	return at
}

// vbStep 逐帧喂画面层（TS 测试的 step：tick 世界 + setVillagers + advance 场景秒）。
func vbStep(t *testing.T, s *Scene, w *world.GameWorld, seconds float64) {
	t.Helper()
	dt := 1.0 / 60.0
	for elapsed := 0.0; elapsed < seconds; elapsed += dt {
		w.Input.RealSeconds = dt
		w.Tick()
		next := w.View()
		s.SetVillagers(next.Villagers, next.VillageSpots, next.VillagersOut, next.Sites)
		s.Advance(dt*float64(next.Speed), dt)
	}
}

// vbScene 按世界的地图建一个行为用的画面层（不开 GPU）。
func vbScene(t *testing.T, w *world.GameWorld) *Scene {
	t.Helper()
	view := w.View()
	scene, err := newScene(game.SceneOptions{Grid: view.Grid, Tiles: view.Tiles})
	if err != nil {
		t.Fatalf("newScene：%v", err)
	}
	t.Cleanup(scene.Dispose)
	scene.setVillagerAssets(loadVillagerTest(t))
	scene.SetTiles(view.Tiles)
	return scene
}

// vbWalkers 按村民 id 排的运行态（TS villagerGroups() 同序）。
func vbWalkers(s *Scene, villagers []sim.Villager) []*villagerWalker {
	crew := append([]sim.Villager(nil), villagers...)
	for i := 0; i < len(crew); i++ {
		for j := i + 1; j < len(crew); j++ {
			if crew[j].ID < crew[i].ID {
				crew[i], crew[j] = crew[j], crew[i]
			}
		}
	}
	out := make([]*villagerWalker, 0, len(crew))
	for _, villager := range crew {
		out = append(out, s.walkerByID(villager.ID))
	}
	return out
}

// vbStartedAt 动工时刻（TS startedAt! 非空断言；没动工即 fail）。
func vbStartedAt(t *testing.T, site world.SiteView) float64 {
	t.Helper()
	if site.StartedAt == nil {
		t.Fatalf("%s 还没动工", site.Building)
	}
	return *site.StartedAt
}

// vbWorldTS 建世界的公共参数（TS createGameWorld 同款：帧 + 种子 + 起始时刻）。
func vbWorld(t *testing.T, seed uint32, startSeconds float64, stock *sim.ResourceStock) *world.GameWorld {
	t.Helper()
	return world.CreateGameWorld(world.GameWorldOptions{Frame: sim.GridFrame, Seed: &seed, StartSeconds: startSeconds, Resources: stock})
}

// it«营地与居住营地各住各的：白天在自家附近，夜里都回屋»
func TestVillagersMultiHome(t *testing.T) {
	w := vbWorld(t, 77, 16*3600, nil)
	freeAround := func(coord sim.TileCoord) int {
		view := w.View()
		count := 0
		for _, next := range sim.Neighbors(coord.Col, coord.Row) {
			tile, ok := view.Tiles.Get(next)
			blocked := false
			for _, site := range view.Sites {
				if site.Coord == next {
					blocked = true
				}
			}
			if ok && sim.IsWalkable(tile) && !blocked {
				count++
			}
		}
		return count
	}
	camp := vbPlaceCamp(t, w)

	// 居住营地：挑能落、周围空位最多的那一格（TS buildBlock 判定 + sort freeAround）
	view := w.View()
	home := sim.TileCoord{}
	best := -1
	for _, cell := range view.Grid.Cells {
		if sim.BuildBlock("residence", cell, view.Tiles, vbSiteStates(view)) == "" {
			if n := freeAround(cell); n > best {
				best, home = n, cell
			}
		}
	}
	w.Input.Place = &sim.PlaceRequest{Building: "residence", Coord: home}
	w.Tick()
	vbAdvanceBy(w, sim.TotalGameSecondsOf("residence"))

	s := vbScene(t, w)
	vbStep(t, s, w, 4)

	view = w.View()
	if len(view.Villagers) != 8 {
		t.Fatalf("村民 %d 人，期望 8", len(view.Villagers))
	}
	groups := vbWalkers(s, view.Villagers)
	if len(groups) != 8 {
		t.Fatalf("挂人 %d，期望 8", len(groups))
	}
	for _, walker := range groups {
		if !walker.visible {
			t.Fatal("白天有人没露面")
		}
		home2 := sim.TileCenter(walker.villager.Home.Col, walker.villager.Home.Row)
		if dist := math.Hypot(walker.x-home2.X, walker.z-home2.Z); dist >= 2.5 {
			t.Fatalf("村民 #%d 离家 %.2f，期望 <2.5", walker.villager.ID, dist)
		}
	}

	// 到 19:00：所有人都回屋，一个也不剩
	now := w.View().Seconds
	target := math.Floor(now/86400)*86400 + 19*3600
	vbAdvanceBy(w, target-now)
	if w.View().VillagersOut {
		t.Fatal("19:00 还在外面")
	}
	vbStep(t, s, w, 10)
	for _, walker := range groups {
		if walker.visible {
			t.Fatalf("村民 #%d 夜里还露着", walker.villager.ID)
		}
	}
	_ = camp
}

// —— wanderRun（TS 闲逛节奏用例的记录器，字段与语义逐项对）——

type wanderRunResult struct {
	exits       []float64   // 每次从屋里露面的时刻（场景秒）
	starts      []float64   // 每次起步的时刻
	hops        [][]float64 // 每人每一跳的时长，按村民 id 排
	pausedDrift float64     // 暂停 1 秒后位置的最大偏移
}

// wanderRun 跑一局「营地建成后的闲逛」，按帧记录村民的走停时刻（TS 同名 helper 镜像）。
func wanderRun(t *testing.T, mapSeed uint32, seconds float64) wanderRunResult {
	w := vbWorld(t, mapSeed, 8*3600, nil)
	vbPlaceCamp(t, w)
	s := vbScene(t, w)

	var out wanderRunResult
	seen := map[int]bool{}
	moving := map[int]bool{}
	last := map[int][2]float64{}
	hopStart := map[int]float64{}
	dt := 1.0 / 60.0
	clock := 0.0
	for frame := 0; float64(frame) < seconds/dt; frame++ {
		w.Input.RealSeconds = dt
		w.Tick()
		view := w.View()
		s.SetVillagers(view.Villagers, view.VillageSpots, view.VillagersOut, view.Sites)
		s.Advance(dt*float64(view.Speed), dt)
		clock += dt * float64(view.Speed)
		for id, walker := range vbWalkers(s, view.Villagers) {
			if walker == nil {
				continue
			}
			if !walker.visible {
				seen[id] = false
				moving[id] = false
				delete(last, id)
				continue
			}
			if !seen[id] {
				seen[id] = true
				out.exits = append(out.exits, clock)
			}
			at := [2]float64{walker.x, walker.z}
			if from, ok := last[id]; ok {
				now := math.Hypot(at[0]-from[0], at[1]-from[1]) > 0.005
				if now != moving[id] {
					if now {
						out.starts = append(out.starts, clock)
						hopStart[id] = clock
					} else {
						out.hops = growHops(out.hops, id)
						out.hops[id] = append(out.hops[id], clock-hopStart[id])
					}
					moving[id] = now
				}
			}
			last[id] = at
		}
	}
	// 暂停一秒（advance(0)）后位置的最大偏移
	frozen := make([][2]float64, 0, len(s.walkers))
	for _, walker := range vbWalkers(s, w.View().Villagers) {
		frozen = append(frozen, [2]float64{walker.x, walker.z})
	}
	for frame := 0; frame < 60; frame++ {
		s.Advance(0, 0)
	}
	for i, walker := range vbWalkers(s, w.View().Villagers) {
		drift := math.Hypot(walker.x-frozen[i][0], walker.z-frozen[i][1])
		if drift > out.pausedDrift {
			out.pausedDrift = drift
		}
	}
	return out
}

func growHops(hops [][]float64, id int) [][]float64 {
	for len(hops) <= id {
		hops = append(hops, nil)
	}
	return hops
}

// vbBatches 把一串时刻按「间隔 <3 秒算一批」聚类（TS batches 镜像）。
func vbBatches(times []float64) [][]float64 {
	var groups [][]float64
	sorted := append([]float64(nil), times...)
	for i := 1; i < len(sorted); i++ {
		for j := i; j > 0 && sorted[j] < sorted[j-1]; j-- {
			sorted[j], sorted[j-1] = sorted[j-1], sorted[j]
		}
	}
	for _, time := range sorted {
		if len(groups) > 0 {
			last := groups[len(groups)-1]
			if time-last[len(last)-1] < 3 {
				groups[len(groups)-1] = append(last, time)
				continue
			}
		}
		groups = append(groups, []float64{time})
	}
	return groups
}

// it«出门不齐步涌出、走停按人错开：开局与天亮每批四人先后露面，白天没有三人同拍起步»
// it«暂停时村民冻住：场景秒不走，位姿一帧都不动»
func TestVillagersWanderRhythm(t *testing.T) {
	for _, mapSeed := range []uint32{12345, 999} {
		run := wanderRun(t, mapSeed, 150)
		outings := vbBatches(run.exits)
		if len(outings) < 2 {
			t.Fatalf("seed=%d 出门批次 %d，期望 ≥2", mapSeed, len(outings))
		}
		for _, outing := range outings {
			if len(outing) != 4 {
				t.Fatalf("seed=%d 一批 %d 人，期望 4", mapSeed, len(outing))
			}
			spread := outing[3] - outing[0]
			if spread < 0.3 || spread > 2.5 {
				t.Fatalf("seed=%d 出门错峰跨度 %.2f，期望 0.3~2.5", mapSeed, spread)
			}
		}
	}
	for _, mapSeed := range []uint32{12345, 999} {
		run := wanderRun(t, mapSeed, 55)
		// 没有三人同拍起步（两个挨着没关系）
		for i := 2; i < len(run.starts); i++ {
			if run.starts[i]-run.starts[i-2] <= 0.2 {
				t.Fatalf("seed=%d 第 %d 次起步与两次前只差 %.3f，期望 >0.2", mapSeed, i, run.starts[i]-run.starts[i-2])
			}
		}
		// 每跳长短按人不同：跳的平均时长（不数出门那一跳）两两拉开
		worst, best := math.Inf(-1), math.Inf(1)
		for _, list := range run.hops {
			if len(list) < 2 {
				continue
			}
			sum := 0.0
			for _, hop := range list[1:] {
				sum += hop
			}
			mean := sum / float64(len(list)-1)
			worst, best = math.Max(worst, mean), math.Min(best, mean)
		}
		if worst-best < 0.12 {
			t.Fatalf("seed=%d 跳时长均值差 %.3f，期望 ≥0.12", mapSeed, worst-best)
		}
	}
	// 暂停时村民冻住
	if drift := wanderRun(t, 12345, 20).pausedDrift; drift != 0 {
		t.Fatalf("暂停漂移 %g，期望 0", drift)
	}
}

// it«暂停后工人沿路走回自家，白天在家门口附近闲逛»
func TestVillagersDemotedGoHome(t *testing.T) {
	w := vbWorld(t, 77, 8*3600, nil)
	camp := vbPlaceCamp(t, w)

	// 伐木场挑离营地最近的一格：回家的路短，测试跑得快
	view := w.View()
	lumber := sim.TileCoord{}
	best := math.MaxFloat64
	for _, cell := range view.Grid.Cells {
		if sim.BuildBlock("lumber-camp", cell, view.Tiles, vbSiteStates(view)) == "" {
			d := math.Abs(float64(cell.Col-camp.Col)) + math.Abs(float64(cell.Row-camp.Row))
			if d < best {
				best, lumber = d, cell
			}
		}
	}
	w.Input.Place = &sim.PlaceRequest{Building: "lumber-camp", Coord: lumber}
	w.Tick()
	siteOf := func() world.SiteView {
		for _, site := range w.View().Sites {
			if site.Building == "lumber-camp" {
				return site
			}
		}
		t.Fatal("没有伐木场")
		return world.SiteView{}
	}
	site := siteOf()
	vbAdvanceBy(w, vbStartedAt(t, site)+sim.TotalGameSecondsOf("lumber-camp")-w.View().Seconds)

	s := vbScene(t, w)
	vbStep(t, s, w, 3) // 先让工人走到岗上
	view = w.View()
	crew := append([]sim.Villager(nil), view.Villagers...)
	workerIDs := []int{}
	for _, worker := range siteOf().Workers {
		workerIDs = append(workerIDs, worker.ID)
	}
	if len(workerIDs) != 2 {
		t.Fatalf("工人 %d，期望 2", len(workerIDs))
	}

	w.Input.SitePause = &world.SitePauseRequest{Coord: lumber, Paused: true}
	w.Tick()
	if n := len(siteOf().Workers); n != 0 {
		t.Fatalf("暂停后还有 %d 个工人", n)
	}

	// 暂停后只推进画面：工人沿路往自家走
	vbStep(t, s, w, 40)

	groups := vbWalkers(s, crew)
	home := sim.TileCenter(camp.Col, camp.Row)
	for _, id := range workerIDs {
		index := -1
		for i, villager := range crew {
			if villager.ID == id {
				index = i
			}
		}
		walker := groups[index]
		if walker == nil {
			t.Fatalf("工人 id=%d 没挂", id)
		}
		if !walker.visible {
			t.Fatalf("工人 id=%d 回家路上不见了", id)
		}
		if dist := math.Hypot(walker.x-home.X, walker.z-home.Z); dist >= 2.5 {
			t.Fatalf("工人 id=%d 离家 %.2f，期望 <2.5", id, dist)
		}
	}
}

// it«载入后工人直接站到工位，不从家重走通勤»
func TestVillagersLoadAtWork(t *testing.T) {
	w := vbWorld(t, 1, 8*3600, nil)
	camp := vbPlaceCamp(t, w)

	view := w.View()
	lumber := vbFreeSpot(t, view, "lumber-camp")
	w.Input.Place = &sim.PlaceRequest{Building: "lumber-camp", Coord: lumber}
	w.Tick()
	siteOf := func() world.SiteView {
		for _, site := range w.View().Sites {
			if site.Building == "lumber-camp" {
				return site
			}
		}
		t.Fatal("没有伐木场")
		return world.SiteView{}
	}
	site := siteOf()
	vbAdvanceBy(w, vbStartedAt(t, site)+sim.TotalGameSecondsOf("lumber-camp")-w.View().Seconds)

	// 载入：画面层全新建，世界里的人早已到岗
	loaded := w.View()
	s := vbScene(t, w)
	s.SetVillagers(loaded.Villagers, loaded.VillageSpots, loaded.VillagersOut, loaded.Sites)

	stand := sim.AccessTileOf(lumber, "lumber-camp", loaded.Tiles)
	spots := [][2]float64{}
	for slot := 0; slot < 2; slot++ {
		pos, _ := sim.WorkerSpot(slot, stand, "lumber-camp")
		spots = append(spots, [2]float64{pos.X, pos.Z})
	}
	crew := append([]sim.Villager(nil), loaded.Villagers...)
	workers := vbWalkers(s, crew)
	placed := 0
	for _, walker := range workers {
		if walker.villager.Workplace == nil {
			continue
		}
		placed++
		atWork := false
		for _, spot := range spots {
			if math.Hypot(walker.x-spot[0], walker.z-spot[1]) < 0.01 {
				atWork = true
			}
		}
		if !atWork {
			t.Fatalf("工人 #%d 没站到工位：(%.2f,%.2f) workSlot=%d 期望点=%v stand=%+v",
				walker.villager.ID, walker.x, walker.z, walker.workSlot, spots, stand)
		}
	}
	if placed != 2 {
		t.Fatalf("工人 %d，期望 2", placed)
	}

	// 层同步过一帧之后才出现的人（出生当帧就派工）仍从家门口出门，不瞬移到工地
	fresh := w.View()
	s2 := vbScene(t, w)
	s2.SetVillagers(nil, fresh.VillageSpots, fresh.VillagersOut, fresh.Sites)
	extra := fresh.Villagers[0]
	extra.ID = 999
	extra.Workplace = &lumber
	s2.SetVillagers(append(append([]sim.Villager(nil), fresh.Villagers...), extra),
		fresh.VillageSpots, fresh.VillagersOut, fresh.Sites)
	newcomer := s2.walkers[len(s2.walkers)-1]
	home := sim.TileCenter(camp.Col, camp.Row)
	if dist := math.Hypot(newcomer.x-home.X, newcomer.z-home.Z); dist >= 1.2 {
		t.Fatalf("新人出生在离家 %.2f 处，期望 <1.2（门口）", dist)
	}
}

// it«工人进出看自己那座场的 workNow，不看全村作息»
func TestVillagersWorkNow(t *testing.T) {
	stock := sim.ResourceStock{Coin: 100, Wood: 100, Stone: 20, Food: 100} // TS {...EMPTY_RESOURCES, wood: 100, stone: 20, food: 100}
	w := vbWorld(t, 1, 8*3600, &stock)
	vbPlaceCamp(t, w)

	view := w.View()
	warehouseSpot := vbFreeSpot(t, view, "warehouse")
	w.Input.Place = &sim.PlaceRequest{Building: "warehouse", Coord: warehouseSpot}
	w.Tick()
	warehouseOf := func() world.SiteView {
		for _, site := range w.View().Sites {
			if site.Building == "warehouse" {
				return site
			}
		}
		t.Fatal("没有仓库")
		return world.SiteView{}
	}
	site := warehouseOf()
	vbAdvanceBy(w, vbStartedAt(t, site)+sim.TotalGameSecondsOf("warehouse")-w.View().Seconds)

	view = w.View()
	if !view.VillagersOut {
		t.Fatal("白天人应该在外面")
	}
	s := vbScene(t, w)
	crew := append([]sim.Villager(nil), view.Villagers...)
	workerIndex := -1
	for i, villager := range crew {
		if villager.Workplace != nil && *villager.Workplace == warehouseSpot {
			workerIndex = i
		}
	}
	if workerIndex < 0 {
		t.Fatal("仓库没派工")
	}
	sitesWith := func(workNow bool) []world.SiteView {
		out := append([]world.SiteView(nil), view.Sites...)
		for i := range out {
			if out[i].Building == "warehouse" {
				out[i].WorkNow = workNow
			}
		}
		return out
	}

	// 白天、但这座场不在工作时段：收工进屋
	s.SetVillagers(view.Villagers, view.VillageSpots, true, sitesWith(false))
	s.Advance(5, 5)
	if vbWalkers(s, crew)[workerIndex].visible {
		t.Fatal("workNow=false 工人还在外面")
	}

	// 夜里、但这座场还在工作时段：照样在外面待机
	s.SetVillagers(view.Villagers, view.VillageSpots, false, sitesWith(true))
	if !vbWalkers(s, crew)[workerIndex].visible {
		t.Fatal("workNow=true 工人没露面")
	}
}

// it«湖冻住时渔场工人收竿，春天解冻再上栈桥»
func TestVillagersFisheryWinterHalt(t *testing.T) {
	season := float64(sim.DaysPerSeason * sim.DayGameSeconds)
	winter := 3 * season
	spring := 4 * season
	w := vbWorld(t, 0, winter-4*3600, nil)
	vbPlaceCamp(t, w)

	view := w.View()
	lake := vbFreeSpot(t, view, "fishery")
	w.Input.Place = &sim.PlaceRequest{Building: "fishery", Coord: lake}
	w.Tick()
	siteOf := func() world.SiteView {
		for _, site := range w.View().Sites {
			if site.Building == "fishery" {
				return site
			}
		}
		t.Fatal("没有渔场")
		return world.SiteView{}
	}
	site := siteOf()
	vbAdvanceBy(w, vbStartedAt(t, site)+sim.TotalGameSecondsOf("fishery")-w.View().Seconds)
	vbAdvanceBy(w, winter+8*3600-w.View().Seconds)

	frozen := w.View()
	if fishery := siteOf(); fishery.Harvest == nil || fishery.Harvest.Target != nil {
		t.Fatalf("冬天渔场目标 %#v，期望 nil", fishery.Harvest)
	}
	s := vbScene(t, w)
	crew := append([]sim.Villager(nil), frozen.Villagers...)
	s.SetVillagers(frozen.Villagers, frozen.VillageSpots, frozen.VillagersOut, frozen.Sites)
	var workerIDs []int
	for _, villager := range crew {
		if villager.Workplace != nil && *villager.Workplace == lake {
			workerIDs = append(workerIDs, villager.ID)
		}
	}
	if len(workerIDs) != 2 {
		t.Fatalf("渔场工人 %d，期望 2", len(workerIDs))
	}
	for _, id := range workerIDs {
		if w := s.walkerByID(id); w == nil || w.visible {
			t.Fatalf("工人 #%d 冬天还露着", id)
		}
	}

	vbAdvanceBy(w, spring+8*3600-w.View().Seconds)
	thawed := w.View()
	if fishery := siteOf(); fishery.Harvest == nil || fishery.Harvest.Target == nil {
		t.Fatal("春天渔场没目标")
	}
	s.SetVillagers(thawed.Villagers, thawed.VillageSpots, thawed.VillagersOut, thawed.Sites)
	// 捞鱼的人回到栈桥；推车的人仍等下一车
	if w := s.walkerByID(workerIDs[0]); w == nil || !w.visible {
		t.Fatal("春天捞鱼的人没露面")
	}
}

// it«采摘工白天出门，站在田边用摘果动作»
func TestVillagersPlantationPicking(t *testing.T) {
	stock := sim.ResourceStock{Coin: 0, Wood: 100, Stone: 20, Food: 0} // TS {...EMPTY_RESOURCES, wood: 100, stone: 20}
	w := vbWorld(t, 77, 8*3600, &stock)
	vbPlaceCamp(t, w)

	// 种植园挑周围空位最多的那一格（TS sort freeAround 取首）
	view := w.View()
	plantation := sim.TileCoord{}
	best := -1
	for _, cell := range view.Grid.Cells {
		if sim.BuildBlock("plantation", cell, view.Tiles, vbSiteStates(view)) == "" {
			n := 0
			for _, next := range sim.Neighbors(cell.Col, cell.Row) {
				tile, ok := view.Tiles.Get(next)
				blocked := false
				for _, site := range view.Sites {
					if site.Coord == next {
						blocked = true
					}
				}
				if ok && sim.IsWalkable(tile) && !blocked {
					n++
				}
			}
			if n > best {
				best, plantation = n, cell
			}
		}
	}
	w.Input.Place = &sim.PlaceRequest{Building: "plantation", Coord: plantation}
	w.Tick()
	siteOf := func() world.SiteView {
		for _, site := range w.View().Sites {
			if site.Building == "plantation" {
				return site
			}
		}
		t.Fatal("没有种植园")
		return world.SiteView{}
	}
	site := siteOf()
	vbAdvanceBy(w, vbStartedAt(t, site)+sim.TotalGameSecondsOf("plantation")-w.View().Seconds)

	ready := false
	for hour := 0; hour < 72 && !ready; hour++ {
		vbAdvanceBy(w, 3600)
		site = siteOf()
		ready = site.Farm != nil && site.Farm.Target != nil && w.View().VillagersOut
	}
	if !ready {
		t.Fatal("72 小时里田没开摘")
	}

	view = w.View()
	s := vbScene(t, w)
	crew := append([]sim.Villager(nil), view.Villagers...)
	s.SetVillagers(view.Villagers, view.VillageSpots, view.VillagersOut, view.Sites)
	var workers []int
	for _, villager := range crew {
		if villager.Workplace != nil && *villager.Workplace == plantation {
			workers = append(workers, villager.ID)
		}
	}
	if len(workers) != 2 {
		t.Fatalf("园子工人 %d，期望 2", len(workers))
	}
	visible := 0
	for _, id := range workers {
		if walker := s.walkerByID(id); walker != nil && walker.visible {
			visible++
		}
	}
	if visible != 2 {
		t.Fatalf("露面工人 %d，期望 2", visible)
	}

	// 走一小段后，采摘工到田边
	for i := 0; i < 240; i++ {
		w.Input.RealSeconds = 1.0 / 60.0
		w.Tick()
		next := w.View()
		s.SetVillagers(next.Villagers, next.VillageSpots, next.VillagersOut, next.Sites)
		s.Advance(1.0/60.0*float64(next.Speed), 1.0/60.0)
	}
	target := siteOf().Farm.Target
	if target == nil {
		t.Fatal("田没在采")
	}
	field := sim.TileCenter(target.Col, target.Row)
	near := false
	for _, id := range workers {
		walker := s.walkerByID(id)
		if walker == nil {
			continue
		}
		if math.Hypot(walker.x-field.X, walker.z-field.Z) < 1.2 {
			near = true
		}
	}
	if !near {
		t.Fatal("没人站到田边")
	}
}
