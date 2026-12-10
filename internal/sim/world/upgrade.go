package world

// upgrade（TS game/world/systems/build/upgrade.ts 的 upgradeGreatCamp 1:1）：
// 大营建镇成 3 格大帐——复核条件 → 保住已有的第一附格、摇第三格落哪边 → 扣费 →
// 经验清零进 AGE III、记 foundedAt、主格换 great-camp、进 3 格工地、+4 闲人。
//
// ⚠ 暂不进 index.go 调度（行为换代归 ⑩）；功能测试走迷你运行时直跑。
// 另：grand-camp 的 housing 4→8 是 v0.4.0 行为换代（⑩ 开关），此处不带。

import (
	sim "tiny-town-go/internal/sim"
	"tiny-town-go/internal/sim/ecs"
)

// UpgradeGreatCamp 是建镇系统（TS Game/UpgradeGreatCamp）。
var UpgradeGreatCamp = ecs.NewSystem("Game/UpgradeGreatCamp",
	ecs.Spec{
		Resources: map[string]ecs.ResourceAccess{
			"sites":       ecs.WriteResource(Sites),
			"storage":     ecs.WriteResource(Storage),
			"experience":  ecs.WriteResource(Experience),
			"chronicle":   ecs.WriteResource(Chronicle),
			"villagers":   ecs.WriteResource(Villagers),
			"plantations": ecs.ReadResource(Plantations),
			"caravanPost": ecs.ReadResource(CaravanPost),
			"tiles":       ecs.ReadResource(Tiles),
			"grid":        ecs.ReadResource(Grid),
			"time":        ecs.ReadResource(Time),
		},
		Services: map[string]ecs.ServiceAccess{"input": ecs.Use[*HostInputState](HostInput)},
	},
	func(ctx *ecs.SystemContext) error {
		input := ecs.ServiceAs[*HostInputState](ctx.Services, "input")
		request := input.UpgradeGreatCamp
		input.UpgradeGreatCamp = nil
		if request == nil || !*request {
			return nil
		}
		sitesCell := ecs.ResW[*[]sim.BuildSite](ctx.Resources, "sites")
		sites := *sitesCell.Get()
		campIndex := -1
		for i := range sites {
			if sites[i].Building == "grand-camp" {
				campIndex = i
				break
			}
		}
		if campIndex < 0 {
			return nil
		}
		camp := sites[campIndex]
		tiles := ecs.ResR[*sim.TileMap](ctx.Resources, "tiles").Get()
		fields := []sim.TileCoord{}
		for _, farm := range *ecs.ResR[*[]sim.PlantationFarm](ctx.Resources, "plantations").Get() {
			fields = append(fields, farm.Order...)
		}
		store := ecs.ResW[*sim.StoreState](ctx.Resources, "storage").Get()
		stock := store.Camp
		for _, warehouse := range store.Warehouses {
			stock = sim.AddStock(stock, warehouse.Stock)
		}
		experience := ecs.ResW[*sim.ExperienceRuntime](ctx.Resources, "experience")
		now := ecs.ResR[*sim.WorldTime](ctx.Resources, "time").Get().Seconds
		post := (*sim.TileCoord)(nil)
		if spot := ecs.ResR[*sim.CaravanPostSpot](ctx.Resources, "caravanPost").Get(); spot != nil {
			post = &spot.Coord
		}
		if block := sim.GreatCampUpgradeBlock(tiles, sites, fields, stock, experience.Get().State.Value, now, post); block != "" {
			return nil
		}
		if camp.FirstAnnex() == nil {
			return nil
		}
		candidates := sim.GreatCampAnnexCandidates(camp.Coord, *camp.FirstAnnex(), tiles, sites, fields, post)
		if len(candidates) == 0 {
			return nil
		}
		seed := ecs.ResR[*sim.MapShape](ctx.Resources, "grid").Get().Seed
		roll := sim.Mulberry32(sim.MixSeed(seed, uint32(int64(now)), sim.GreatCampUpgradeSeedSalt))
		pick := candidates[int(roll()*float64(len(candidates)))]
		// 账按「先营地后仓库」逐仓扣
		stocks := make([]sim.ResourceStock, 0, len(store.Warehouses)+1)
		stocks = append(stocks, store.Camp)
		for _, warehouse := range store.Warehouses {
			stocks = append(stocks, warehouse.Stock)
		}
		charged, canPay := sim.SpendResources(stocks, sim.GreatCampUpgradeCostOf())
		if !canPay {
			return nil
		}
		warehouses := make([]sim.WarehouseStore, len(store.Warehouses))
		for i, warehouse := range store.Warehouses {
			warehouses[i] = warehouse
			warehouses[i].Stock = charged[i+1]
		}
		ecs.ResW[*sim.StoreState](ctx.Resources, "storage").Set(&sim.StoreState{
			Camp: charged[0], Warehouses: warehouses,
			Past: store.Past, SampledAt: store.SampledAt, Trends: store.Trends,
		})
		// 经验清零进 AGE III（TS upgradeExperience）
		upgraded := sim.UpgradeExperience(experience.Get().State)
		experience.Set(&sim.ExperienceRuntime{State: upgraded, Notices: experience.Get().Notices})
		// 记 foundedAt
		chronicleCell := ecs.ResW[*ChronicleState](ctx.Resources, "chronicle")
		chronicle := *chronicleCell.Get()
		chronicle.FoundedAt = &now
		chronicleCell.Set(&chronicle)
		// 主格换 great-camp、进 3 格工地
		annexes := []sim.TileCoord{pick[0], pick[1]}
		sites[campIndex] = sim.BuildSite{
			Building:  "great-camp",
			Coord:     camp.Coord,
			Annexes:   annexes,
			StartedAt: &now,
			Workers:   camp.Workers,
			Paused:    camp.Paused,
		}
		// 附格表记进工地（Go 现行模型 Annex 单格：第二格随 ⑩ annexes 数组换代进档）
		_ = annexes
		sitesCell.Set(&sites)
		// +4 闲人
		villagersCell := ecs.ResW[*[]sim.Villager](ctx.Resources, "villagers")
		villagers := *villagersCell.Get()
		grown := sim.VillagersAt(camp.Coord, seed, sim.NextVillagerID(villagers), sim.CampUpgradePop)
		for i := range grown {
			grown[i].Mood = sim.MoodBase
		}
		merged := append(append([]sim.Villager(nil), villagers...), grown...)
		villagersCell.Set(&merged)
		return nil
	})
