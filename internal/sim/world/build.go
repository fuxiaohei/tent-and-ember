// build.go（TS game/world/systems/build.ts 1:1）：时间推进、落建筑、暂停与营地升级：都是在输入那一 tick 就地结算的系统。
package world

import (
	"math"
	"slices"

	sim "tiny-town-go/internal/sim"
	"tiny-town-go/internal/sim/ecs"
)

// 选附属格的随机盐：和吃饭 / 发车分开，换一档不会撞域（TS 模块内常量，未导出）。
const (
	campUpgradeSeedSalt      uint32 = 6199
	timberUpgradeSeedSalt    uint32 = 6263
	quarryUpgradeSeedSalt    uint32 = 6421
	residenceUpgradeSeedSalt uint32 = 6481
)

// u32 是 JS ToUint32 的位模式转换（sim jscompat 的同款助手未导出）：
// 进 MixSeed / HashUnit 的一切数值（含负数 / float64）都过它（合同 §1）。
func u32(v int64) uint32 { return uint32(int32(v)) }

// AdvanceTime 是时间往前推一帧：现实 1 秒 = 游戏 10 分钟 × 倍率。
// `RealSeconds` / `Speed` 读完清零 —— 漏清会让同一段现实时间或同一次换档重复生效。
var AdvanceTime = ecs.NewSystem("Game/AdvanceTime",
	ecs.Spec{
		Resources: map[string]ecs.ResourceAccess{"time": ecs.WriteResource(Time)},
		Services:  map[string]ecs.ServiceAccess{"input": ecs.Use(HostInput)},
	},
	func(ctx *ecs.SystemContext) error {
		input := ecs.ServiceAs[*HostInputState](ctx.Services, "input")
		time := ecs.ResW[*sim.WorldTime](ctx.Resources, "time")

		requestedSpeed := input.Speed
		input.Speed = nil
		realSeconds := input.RealSeconds
		input.RealSeconds = 0

		current := time.Get()
		speed := current.Speed
		if requestedSpeed != nil {
			speed = *requestedSpeed
		}
		seconds := sim.AdvanceGameSeconds(current.Seconds, realSeconds, speed)
		if seconds != current.Seconds || speed != current.Speed {
			time.Set(&sim.WorldTime{Seconds: seconds, Speed: speed, LastAt: current.Seconds})
		}
		return nil
	})

// PlaceBuilding 是落一座建筑：读完 `Place` 就地清空；不能造就当没点。
//
// 规则在 core/construction（`PlaceBlock`）：地、树石、占地、可达，最后看仓储够不够费用。
// 阶段与进度不存，读模型按动工时刻现算。落地时从仓储扣掉这一座的费用。
//
// 顺带铺路：从这一格往外接到最近的一格路或建筑上（第一座建筑没得接，不铺）。
var PlaceBuilding = ecs.NewSystem("Game/PlaceBuilding",
	ecs.Spec{
		Resources: map[string]ecs.ResourceAccess{
			"tiles":       ecs.ReadResource(Tiles),
			"grid":        ecs.ReadResource(Grid),
			"sites":       ecs.WriteResource(Sites),
			"caravanPost": ecs.WriteResource(CaravanPost),
			"roads":       ecs.WriteResource(Roads),
			"storage":     ecs.WriteResource(Storage),
			"plantations": ecs.ReadResource(Plantations),
			"experience":  ecs.WriteResource(Experience),
			"tech":        ecs.ReadResource(Tech),
			"time":        ecs.ReadResource(Time),
		},
		Services: map[string]ecs.ServiceAccess{"input": ecs.Use(HostInput)},
	},
	func(ctx *ecs.SystemContext) error {
		input := ecs.ServiceAs[*HostInputState](ctx.Services, "input")
		tiles := ecs.ResR[*sim.TileMap](ctx.Resources, "tiles")
		grid := ecs.ResR[*sim.MapShape](ctx.Resources, "grid")
		sites := ecs.ResW[*[]sim.BuildSite](ctx.Resources, "sites")
		caravanPost := ecs.ResW[*sim.CaravanPostSpot](ctx.Resources, "caravanPost")
		roads := ecs.ResW[*[]sim.RoadLink](ctx.Resources, "roads")
		storage := ecs.ResW[*sim.StoreState](ctx.Resources, "storage")
		plantations := ecs.ResR[*[]sim.PlantationFarm](ctx.Resources, "plantations")
		experience := ecs.ResW[*sim.ExperienceRuntime](ctx.Resources, "experience")
		tech := ecs.ResR[*sim.TechState](ctx.Resources, "tech")
		time := ecs.ResR[*sim.WorldTime](ctx.Resources, "time")

		request := input.Place
		if request == nil {
			return nil
		}
		input.Place = nil
		techOwned := []string{}
		if current := tech.Get(); current != nil {
			techOwned = current.Owned
		}
		// 科技没解锁的建筑当没点
		if sim.IsBuildingLocked(request.Building, techOwned) {
			return nil
		}
		siteList := *sites.Get()
		store := storage.Get()
		var fields []sim.TileCoord
		for _, farm := range *plantations.Get() {
			fields = append(fields, farm.Order...)
		}
		stock := store.Camp
		for _, warehouse := range store.Warehouses {
			stock = sim.AddStock(stock, warehouse.Stock)
		}
		var post *sim.TileCoord
		if spot := caravanPost.Get(); spot != nil {
			post = &spot.Coord
		}
		if sim.PlaceBlockAt(request.Building, request.Coord, tiles.Get(), siteList, stock, fields, post,
			*roads.Get(), time.Get().Seconds) != "" {
			return nil
		}
		cost := sim.BuildCostOf(request.Building)
		if len(cost) > 0 {
			stocks := make([]sim.ResourceStock, 0, len(store.Warehouses)+1)
			stocks = append(stocks, store.Camp)
			for _, warehouse := range store.Warehouses {
				stocks = append(stocks, warehouse.Stock)
			}
			paid, ok := sim.SpendResources(stocks, cost)
			if !ok {
				return nil
			}
			next := *store
			next.Camp = paid[0]
			warehouses := make([]sim.WarehouseStore, len(store.Warehouses))
			copy(warehouses, store.Warehouses)
			for i := range warehouses {
				warehouses[i].Stock = paid[i+1]
			}
			next.Warehouses = warehouses
			storage.Set(&next)
		}
		var startedAt *float64
		// 有岗位的建筑等人到齐才动工，其它建筑落位即开工
		if sim.JobSlotsOf(request.Building) <= 0 {
			at := time.Get().Seconds
			startedAt = &at
		}
		nextSites := make([]sim.BuildSite, 0, len(siteList)+1)
		nextSites = append(nextSites, siteList...)
		nextSites = append(nextSites, sim.BuildSite{
			Building:  request.Building,
			Coord:     request.Coord,
			StartedAt: startedAt,
			Workers:   []sim.BuildWorker{},
			Paused:    false,
		})
		sites.Set(&nextSites)
		// 市场落下的同趟定商队出现点：地图边缘挑走得到市场的一格，挑定写档不再挪；顺手记下落成时刻（判补场）
		if request.Building == "market" {
			placed := *sites.Get()
			spot, ok := sim.CaravanPostOf(grid.Get().Cells, tiles.Get(), placed, request.Coord, fields)
			at := time.Get().Seconds
			if ok {
				caravanPost.Set(&sim.CaravanPostSpot{Coord: spot, PlacedAt: at})
			} else {
				caravanPost.Set(nil)
			}
		}
		// 放下营地 / 市场送经验，变动排进队列给 toast 报；市场同时是 AGE II 的解锁项，落位之后才算上限
		camp := request.Building == "base-camp"
		if camp || request.Building == "market" {
			grant := sim.ExperienceGrant{Reason: "market", Amount: sim.ExperienceUnlockGain}
			if camp {
				grant = sim.ExperienceGrant{Reason: "camp", Amount: sim.ExperienceCampGain}
			}
			next := sim.GrantExperience(*experience.Get(), *sites.Get(), tech.Get(), grant)
			experience.Set(&next)
		}
		// 新建筑自己还没记账：先按已有的路网找最近的一格接上（渔场铺到岸边）
		roadList := *roads.Get()
		tileMap := tiles.Get()
		access := sim.AccessTileOf(request.Coord, request.Building, tileMap)
		siteCoords := make([]sim.TileCoord, 0, len(siteList))
		for _, site := range siteList {
			siteCoords = append(siteCoords, site.Coord)
		}
		network := sim.RoadNetwork{Roads: roadList, Sites: siteCoords}
		connection := sim.RoadTo(access, network, tileMap)
		laid := sim.WithLinks(roadList, connection)
		// 顺带踩近道：跟每座已有建筑比一条，绕得太远的拉一段直走进图。
		// 但近道不比接驳段铺得远：不超过它的 2 倍、也不超过 10 段
		shortcutMax := int(math.Min(
			float64(sim.ROAD_SHORTCUT_MAX_LENGTH),
			float64(max(len(connection)-1, 0))*sim.ROAD_SHORTCUT_SPUR_RATIO,
		))
		for _, site := range siteList {
			path := sim.ShortcutOf(
				access,
				sim.AccessTileOf(site.Coord, site.Building, tileMap),
				laid,
				tileMap,
				shortcutMax,
			)
			if len(path) > 1 {
				laid = sim.WithLinks(laid, path)
			}
		}
		// 市场这一趟再从商队出现点铺一条直通市场的路：商队进岛跑的就是这条道
		nextRoads := laid
		if request.Building == "market" {
			if spot := caravanPost.Get(); spot != nil {
				nextRoads = sim.WithLinks(laid, sim.RoadTo(spot.Coord,
					sim.RoadNetwork{Roads: []sim.RoadLink{}, Sites: []sim.TileCoord{request.Coord}}, tileMap))
			}
		}
		// TS 恒调用 roads.set(...)，但 withLinks 没多出路段时交回同一份数组；
		// Go 侧只在真换了新路段时 Set（资源指针恒等 ⇔ TS 对象恒等，合同 §2）。
		if len(nextRoads) != len(roadList) {
			roads.Set(&nextRoads)
		}
		return nil
	})

// SetSitePause 是暂停 / 恢复一座建成的生产建筑：只翻开关，工人由 `AssignJobs` 统一清 / 补。
// 在途车没回来之前 `AssignJobs` 先不动人。
var SetSitePause = ecs.NewSystem("Game/SetSitePause",
	ecs.Spec{
		Resources: map[string]ecs.ResourceAccess{
			"sites": ecs.WriteResource(Sites),
			"time":  ecs.ReadResource(Time),
		},
		Services: map[string]ecs.ServiceAccess{"input": ecs.Use(HostInput)},
	},
	func(ctx *ecs.SystemContext) error {
		input := ecs.ServiceAs[*HostInputState](ctx.Services, "input")
		sites := ecs.ResW[*[]sim.BuildSite](ctx.Resources, "sites")
		time := ecs.ResR[*sim.WorldTime](ctx.Resources, "time")

		request := input.SitePause
		input.SitePause = nil
		if request == nil {
			return nil
		}
		siteList := *sites.Get()
		index := -1
		for i := range siteList {
			if sim.SameCoord(&siteList[i].Coord, &request.Coord) {
				index = i
				break
			}
		}
		if index < 0 {
			return nil
		}
		site := siteList[index]
		if !sim.IsPausable(site.Building) || sim.StageAt(site, time.Get().Seconds) != "finished" {
			return nil
		}
		if site.Paused == request.Paused {
			return nil
		}
		nextSites := make([]sim.BuildSite, len(siteList))
		copy(nextSites, siteList)
		nextSites[index].Paused = request.Paused
		sites.Set(&nextSites)
		return nil
	})

// UpgradeCamp 是营地升级成 grand camp：条件齐了才动 —— 随机挑一个附属格、扣费用、
// 经验清零进 AGE II、+4 闲人；主格工地换 grand camp、记下附属格、立即动工。
// 建造期间数值照旧（grand camp 与 basecamp 同一份规格）。
var UpgradeCamp = ecs.NewSystem("Game/UpgradeCamp",
	ecs.Spec{
		Resources: map[string]ecs.ResourceAccess{
			"sites":       ecs.WriteResource(Sites),
			"storage":     ecs.WriteResource(Storage),
			"experience":  ecs.WriteResource(Experience),
			"villagers":   ecs.WriteResource(Villagers),
			"plantations": ecs.ReadResource(Plantations),
			"caravanPost": ecs.ReadResource(CaravanPost),
			"tiles":       ecs.ReadResource(Tiles),
			"grid":        ecs.ReadResource(Grid),
			"time":        ecs.ReadResource(Time),
		},
		Services: map[string]ecs.ServiceAccess{"input": ecs.Use(HostInput)},
	},
	func(ctx *ecs.SystemContext) error {
		input := ecs.ServiceAs[*HostInputState](ctx.Services, "input")
		sites := ecs.ResW[*[]sim.BuildSite](ctx.Resources, "sites")
		storage := ecs.ResW[*sim.StoreState](ctx.Resources, "storage")
		experience := ecs.ResW[*sim.ExperienceRuntime](ctx.Resources, "experience")
		villagers := ecs.ResW[*[]sim.Villager](ctx.Resources, "villagers")
		plantations := ecs.ResR[*[]sim.PlantationFarm](ctx.Resources, "plantations")
		caravanPost := ecs.ResR[*sim.CaravanPostSpot](ctx.Resources, "caravanPost")
		tiles := ecs.ResR[*sim.TileMap](ctx.Resources, "tiles")
		grid := ecs.ResR[*sim.MapShape](ctx.Resources, "grid")
		time := ecs.ResR[*sim.WorldTime](ctx.Resources, "time")

		if input.UpgradeCamp == nil || !*input.UpgradeCamp {
			return nil
		}
		input.UpgradeCamp = nil
		siteList := *sites.Get()
		campIndex := -1
		for i := range siteList {
			if siteList[i].Building == "base-camp" {
				campIndex = i
				break
			}
		}
		if campIndex < 0 {
			return nil
		}
		camp := siteList[campIndex]
		tileMap := tiles.Get()
		var fields []sim.TileCoord
		for _, farm := range *plantations.Get() {
			fields = append(fields, farm.Order...)
		}
		store := storage.Get()
		stock := store.Camp
		for _, warehouse := range store.Warehouses {
			stock = sim.AddStock(stock, warehouse.Stock)
		}
		runtime := experience.Get()
		now := time.Get().Seconds
		var post *sim.TileCoord
		if spot := caravanPost.Get(); spot != nil {
			post = &spot.Coord
		}
		if sim.CampUpgradeBlock(tileMap, siteList, fields, stock, runtime.State.Value, now, post) != "" {
			return nil
		}
		candidates := sim.AnnexCandidates(camp.Coord, tileMap, siteList, fields, post)
		roll := sim.Mulberry32(sim.MixSeed(grid.Get().Seed, u32(int64(math.Floor(now))), campUpgradeSeedSalt))()
		pick := candidates[int(math.Floor(roll*float64(len(candidates))))]
		stocks := make([]sim.ResourceStock, 0, len(store.Warehouses)+1)
		stocks = append(stocks, store.Camp)
		for _, warehouse := range store.Warehouses {
			stocks = append(stocks, warehouse.Stock)
		}
		paid, ok := sim.SpendResources(stocks, sim.CampUpgradeCostOf())
		if !ok {
			return nil
		}
		next := *store
		next.Camp = paid[0]
		warehouses := make([]sim.WarehouseStore, len(store.Warehouses))
		copy(warehouses, store.Warehouses)
		for i := range warehouses {
			warehouses[i].Stock = paid[i+1]
		}
		next.Warehouses = warehouses
		storage.Set(&next)
		expNext := *runtime
		expNext.State = sim.UpgradeExperience(runtime.State)
		experience.Set(&expNext)
		nextSites := make([]sim.BuildSite, len(siteList))
		copy(nextSites, siteList)
		nextSites[campIndex].Building = "grand-camp"
		nextSites[campIndex].Annexes = []sim.TileCoord{pick}
		nextSites[campIndex].StartedAt = &now
		sites.Set(&nextSites)
		people := *villagers.Get()
		grown := sim.VillagersAt(camp.Coord, grid.Get().Seed, len(people), sim.CampUpgradePop)
		nextPeople := make([]sim.Villager, 0, len(people)+len(grown))
		nextPeople = append(nextPeople, people...)
		nextPeople = append(nextPeople, grown...)
		villagers.Set(&nextPeople)
		return nil
	})

// UpgradeLumberCamp 是伐木场升级成 timber camp：科技解锁、建成了、边上还有空位才动 ——
// 随机挑一个附属格，主格工地换 timber camp、记下附属格、立即重走两段施工；
// 岗位与暂停状态照旧，产出等建完再恢复。
var UpgradeLumberCamp = ecs.NewSystem("Game/UpgradeLumberCamp",
	ecs.Spec{
		Resources: map[string]ecs.ResourceAccess{
			"sites":       ecs.WriteResource(Sites),
			"tech":        ecs.ReadResource(Tech),
			"plantations": ecs.ReadResource(Plantations),
			"caravanPost": ecs.ReadResource(CaravanPost),
			"tiles":       ecs.WriteResource(Tiles),
			"props":       ecs.WriteResource(Props),
			"grid":        ecs.ReadResource(Grid),
			"time":        ecs.ReadResource(Time),
		},
		Services: map[string]ecs.ServiceAccess{"input": ecs.Use(HostInput)},
	},
	func(ctx *ecs.SystemContext) error {
		input := ecs.ServiceAs[*HostInputState](ctx.Services, "input")
		sites := ecs.ResW[*[]sim.BuildSite](ctx.Resources, "sites")
		tech := ecs.ResR[*sim.TechState](ctx.Resources, "tech")
		plantations := ecs.ResR[*[]sim.PlantationFarm](ctx.Resources, "plantations")
		caravanPost := ecs.ResR[*sim.CaravanPostSpot](ctx.Resources, "caravanPost")
		tiles := ecs.ResW[*sim.TileMap](ctx.Resources, "tiles")
		props := ecs.ResW[*sim.MapProps](ctx.Resources, "props")
		grid := ecs.ResR[*sim.MapShape](ctx.Resources, "grid")
		time := ecs.ResR[*sim.WorldTime](ctx.Resources, "time")

		coord := input.UpgradeLumberCamp
		input.UpgradeLumberCamp = nil
		if coord == nil {
			return nil
		}
		state := tech.Get()
		if state == nil || !slices.Contains(state.Owned, "tree-planting") {
			return nil
		}
		siteList := *sites.Get()
		index := -1
		for i := range siteList {
			if siteList[i].Building == "lumber-camp" && sim.SameCoord(&siteList[i].Coord, coord) {
				index = i
				break
			}
		}
		if index < 0 {
			return nil
		}
		site := siteList[index]
		tileMap := tiles.Get()
		var fields []sim.TileCoord
		for _, farm := range *plantations.Get() {
			fields = append(fields, farm.Order...)
		}
		var post *sim.TileCoord
		if spot := caravanPost.Get(); spot != nil {
			post = &spot.Coord
		}
		now := time.Get().Seconds
		if sim.LumberUpgradeBlock(site, tileMap, siteList, fields, post, now) != "" {
			return nil
		}
		// 附属格优先挑不带树石的：林子格留着以后还能砍
		candidates := sim.LumberAnnexCandidates(site.Coord, tileMap, siteList, fields, post)
		var plain []sim.TileCoord
		for _, next := range candidates {
			tile, _ := tileMap.Get(next)
			if tile.Element == "" {
				plain = append(plain, next)
			}
		}
		pool := plain
		if len(pool) == 0 {
			pool = candidates
		}
		roll := sim.Mulberry32(sim.MixSeed(grid.Get().Seed, u32(int64(math.Floor(now))), timberUpgradeSeedSalt))()
		pick := pool[int(math.Floor(roll*float64(len(pool))))]
		// 选中的林子 / 石头格：树石清掉，别穿过院子
		tile, _ := tileMap.Get(pick)
		if tile.Element != "" {
			element := tile.Element
			tiles.Set(tileMap.WithoutElement(pick))
			mapProps := props.Get()
			if sim.IsForestElement(element) {
				props.Set(sim.WithoutTrees(mapProps, pick))
			} else {
				props.Set(sim.WithoutRocks(mapProps, pick))
			}
		}
		nextSites := make([]sim.BuildSite, len(siteList))
		copy(nextSites, siteList)
		nextSites[index].Building = "timber-camp"
		nextSites[index].Annexes = []sim.TileCoord{pick}
		nextSites[index].StartedAt = &now
		sites.Set(&nextSites)
		return nil
	})

// UpgradeQuarry 是采石场升级石料场：科技解锁、建成了、边上有一格采完石头的空格才动 ——
// 随机挑一个附属格，主格工地换 stone-yard、记下附属格、立即重走两段施工；岗位照旧。
var UpgradeQuarry = ecs.NewSystem("Game/UpgradeQuarry",
	ecs.Spec{
		Resources: map[string]ecs.ResourceAccess{
			"sites":       ecs.WriteResource(Sites),
			"tech":        ecs.ReadResource(Tech),
			"plantations": ecs.ReadResource(Plantations),
			"caravanPost": ecs.ReadResource(CaravanPost),
			"tiles":       ecs.ReadResource(Tiles),
			"grid":        ecs.ReadResource(Grid),
			"time":        ecs.ReadResource(Time),
		},
		Services: map[string]ecs.ServiceAccess{"input": ecs.Use(HostInput)},
	},
	func(ctx *ecs.SystemContext) error {
		input := ecs.ServiceAs[*HostInputState](ctx.Services, "input")
		coord := input.UpgradeQuarry
		input.UpgradeQuarry = nil
		if coord == nil {
			return nil
		}
		tech := ecs.ResR[*sim.TechState](ctx.Resources, "tech").Get()
		if tech == nil || !slices.Contains(tech.Owned, "dig-stone") {
			return nil
		}
		sites := ecs.ResW[*[]sim.BuildSite](ctx.Resources, "sites")
		siteList := *sites.Get()
		index := -1
		for i := range siteList {
			if siteList[i].Building == "quarry" && sim.SameCoord(&siteList[i].Coord, coord) {
				index = i
				break
			}
		}
		if index < 0 {
			return nil
		}
		site := siteList[index]
		tileMap := ecs.ResR[*sim.TileMap](ctx.Resources, "tiles").Get()
		fields := []sim.TileCoord{}
		for _, farm := range *ecs.ResR[*[]sim.PlantationFarm](ctx.Resources, "plantations").Get() {
			fields = append(fields, farm.Order...)
		}
		var post *sim.TileCoord
		if spot := ecs.ResR[*sim.CaravanPostSpot](ctx.Resources, "caravanPost").Get(); spot != nil {
			c := spot.Coord
			post = &c
		}
		now := ecs.ResR[*sim.WorldTime](ctx.Resources, "time").Get().Seconds
		if sim.QuarryUpgradeBlock(site, tileMap, siteList, fields, post, now) != "" {
			return nil
		}
		candidates := sim.QuarryAnnexCandidates(site.Coord, tileMap, siteList, fields, post)
		roll := sim.Mulberry32(sim.MixSeed(ecs.ResR[*sim.MapShape](ctx.Resources, "grid").Get().Seed,
			u32(int64(math.Floor(now))), quarryUpgradeSeedSalt))()
		pick := candidates[int(math.Floor(roll*float64(len(candidates))))]
		nextSites := make([]sim.BuildSite, len(siteList))
		copy(nextSites, siteList)
		nextSites[index].Building = "stone-yard"
		nextSites[index].Annexes = []sim.TileCoord{pick}
		nextSites[index].StartedAt = &now
		sites.Set(&nextSites)
		return nil
	})

// UpgradeResidence 是住宅升级石造住宅：科技解锁、建成了、付得起、边上还有空位才动 ——
// 随机挑一个附属格，扣 50 木 50 石，主格工地换 stone-residence 并立即重走两段施工。
var UpgradeResidence = ecs.NewSystem("Game/UpgradeResidence",
	ecs.Spec{
		Resources: map[string]ecs.ResourceAccess{
			"sites":       ecs.WriteResource(Sites),
			"storage":     ecs.WriteResource(Storage),
			"tech":        ecs.ReadResource(Tech),
			"plantations": ecs.ReadResource(Plantations),
			"caravanPost": ecs.ReadResource(CaravanPost),
			"tiles":       ecs.ReadResource(Tiles),
			"grid":        ecs.ReadResource(Grid),
			"time":        ecs.ReadResource(Time),
		},
		Services: map[string]ecs.ServiceAccess{"input": ecs.Use(HostInput)},
	},
	func(ctx *ecs.SystemContext) error {
		input := ecs.ServiceAs[*HostInputState](ctx.Services, "input")
		coord := input.UpgradeResidence
		input.UpgradeResidence = nil
		if coord == nil {
			return nil
		}
		tech := ecs.ResR[*sim.TechState](ctx.Resources, "tech").Get()
		if tech == nil || !slices.Contains(tech.Owned, "stone-residence") {
			return nil
		}
		sites := ecs.ResW[*[]sim.BuildSite](ctx.Resources, "sites")
		siteList := *sites.Get()
		index := -1
		for i := range siteList {
			if siteList[i].Building == "residence" && sim.SameCoord(&siteList[i].Coord, coord) {
				index = i
				break
			}
		}
		if index < 0 {
			return nil
		}
		site := siteList[index]
		tileMap := ecs.ResR[*sim.TileMap](ctx.Resources, "tiles").Get()
		fields := []sim.TileCoord{}
		for _, farm := range *ecs.ResR[*[]sim.PlantationFarm](ctx.Resources, "plantations").Get() {
			fields = append(fields, farm.Order...)
		}
		storageCell := ecs.ResW[*sim.StoreState](ctx.Resources, "storage")
		store := storageCell.Get()
		stock := store.Camp
		for _, warehouse := range store.Warehouses {
			stock = sim.AddStock(stock, warehouse.Stock)
		}
		now := ecs.ResR[*sim.WorldTime](ctx.Resources, "time").Get().Seconds
		var post *sim.TileCoord
		if spot := ecs.ResR[*sim.CaravanPostSpot](ctx.Resources, "caravanPost").Get(); spot != nil {
			c := spot.Coord
			post = &c
		}
		if sim.ResidenceUpgradeBlock(site, tileMap, siteList, fields, stock, post, now) != "" {
			return nil
		}
		candidates := sim.AnnexCandidates(site.Coord, tileMap, siteList, fields, post)
		roll := sim.Mulberry32(sim.MixSeed(ecs.ResR[*sim.MapShape](ctx.Resources, "grid").Get().Seed,
			u32(int64(math.Floor(now))), residenceUpgradeSeedSalt))()
		pick := candidates[int(math.Floor(roll*float64(len(candidates))))]
		stocks := make([]sim.ResourceStock, 0, len(store.Warehouses)+1)
		stocks = append(stocks, store.Camp)
		for _, warehouse := range store.Warehouses {
			stocks = append(stocks, warehouse.Stock)
		}
		paid, ok := sim.SpendResources(stocks, sim.ResidenceUpgradeCostOf())
		if !ok {
			return nil
		}
		nextStore := *store
		nextStore.Camp = paid[0]
		warehouses := make([]sim.WarehouseStore, len(store.Warehouses))
		copy(warehouses, store.Warehouses)
		for i := range warehouses {
			warehouses[i].Stock = paid[i+1]
		}
		nextStore.Warehouses = warehouses
		storageCell.Set(&nextStore)
		nextSites := make([]sim.BuildSite, len(siteList))
		copy(nextSites, siteList)
		nextSites[index].Building = "stone-residence"
		nextSites[index].Annexes = []sim.TileCoord{pick}
		nextSites[index].StartedAt = &now
		sites.Set(&nextSites)
		return nil
	})
