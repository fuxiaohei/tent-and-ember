package world

// processing.go（TS world/systems/production/brickKiln.ts + workshop.ts 1:1）：
// 砖窑 / 工坊加工与补料。两种原料各自记账，一趟只补一种（存量最低优先，平手先木），
// 暂停 / 没工人停产不进料、时间照常往前推。

import (
	"math"

	sim "tiny-town-go/internal/sim"
	"tiny-town-go/internal/sim/ecs"
)

// ProcessBrickKiln 是砖窑加工与补料（2 木 + 2 黏土 → 1 砖）。
var ProcessBrickKiln = ecs.NewSystem("Game/ProcessBrickKiln",
	ecs.Spec{Resources: map[string]ecs.ResourceAccess{
		"sites":      ecs.ReadResource(Sites),
		"brickKilns": ecs.WriteResource(BrickKilns),
		"storage":    ecs.WriteResource(Storage),
		"time":       ecs.ReadResource(Time),
		"villagers":  ecs.ReadResource(Villagers),
		"tech":       ecs.ReadResource(Tech),
		"supplies":   ecs.ReadResource(Supplies),
	}},
	func(ctx *ecs.SystemContext) error {
		now := ecs.ResR[*sim.WorldTime](ctx.Resources, "time").Get().Seconds
		allSites := *ecs.ResR[*[]sim.BuildSite](ctx.Resources, "sites").Get()
		statesCell := ecs.ResW[*[]sim.BrickKilnWork](ctx.Resources, "brickKilns")
		states := *statesCell.Get()
		techOwned := techOwnedOf(ecs.ResR[*sim.TechState](ctx.Resources, "tech").Get())
		supplies := ecs.ResR[*sim.SupplyState](ctx.Resources, "supplies").Get()
		kilns := []sim.BuildSite{}
		for _, site := range allSites {
			if site.Building == "brick-kiln" && sim.StageAt(site, now) == "finished" {
				kilns = append(kilns, site)
			}
		}
		if len(kilns) == 0 {
			if len(states) > 0 {
				empty := []sim.BrickKilnWork{}
				statesCell.Set(&empty)
			}
			return nil
		}
		var campSite *sim.BuildSite
		for i := range allSites {
			if sim.IsCampBuilding(allSites[i].Building) {
				campSite = &allSites[i]
				break
			}
		}
		storageCell := ecs.ResW[*sim.StoreState](ctx.Resources, "storage")
		store := *storageCell.Get()
		storeChanged := false
		next := []sim.BrickKilnWork{}
		villagers := *ecs.ResR[*[]sim.Villager](ctx.Resources, "villagers").Get()
		for _, site := range kilns {
			work := sim.BrickKilnWork{Coord: site.Coord, LastAt: now}
			for _, state := range states {
				if sim.SameCoord(&state.Coord, &site.Coord) {
					work = state
					break
				}
			}
			if site.Paused || len(site.Workers) == 0 {
				if work.LastAt != now {
					work.LastAt = now
				}
				next = append(next, work)
				continue
			}
			if work.Stored < sim.GatherCapacity {
				stores := prodStoresOf(store, campSite)
				woodSource, woodOK := sim.PickStockSource(site.Coord, stores, "wood", sim.SmokehouseFetchAmount)
				claySource, clayOK := sim.PickStockSource(site.Coord, stores, "clay", sim.SmokehouseFetchAmount)
				kind, hasKind := sim.PickBrickFetchKind(work, sim.BrickFetchable{Wood: woodOK, Clay: clayOK})
				if hasKind {
					source := woodSource
					if kind == "clay" {
						source = claySource
					}
					store = prodTakeFromStore(store, campSite, source, kind, sim.SmokehouseFetchAmount)
					storeChanged = true
					if kind == "wood" {
						work.RawWood = math.Min(sim.SmokehouseRawCapacity, work.RawWood+sim.SmokehouseFetchAmount)
					} else {
						work.RawClay = math.Min(sim.SmokehouseRawCapacity, work.RawClay+sim.SmokehouseFetchAmount)
					}
				}
			}
			rate := sim.SiteEfficiencyOfWithTech(techOwned, sim.PlaceableBuilding(site.Building), site.Workers, villagers, now, homeBonusOf(supplies))
			next = append(next, sim.StepBrick(work, now, rate))
		}
		sameStates := len(next) == len(states)
		if sameStates {
			for i := range next {
				if next[i] != states[i] {
					sameStates = false
					break
				}
			}
		}
		if !sameStates {
			result := next
			statesCell.Set(&result)
		}
		if storeChanged {
			result := store
			storageCell.Set(&result)
		}
		return nil
	})

// ProcessWorkshop 是工坊加工与补料（2 木 + 2 金属 → 1 件工具）。
var ProcessWorkshop = ecs.NewSystem("Game/ProcessWorkshop",
	ecs.Spec{Resources: map[string]ecs.ResourceAccess{
		"sites":     ecs.ReadResource(Sites),
		"workshops": ecs.WriteResource(Workshops),
		"storage":   ecs.WriteResource(Storage),
		"time":      ecs.ReadResource(Time),
		"villagers": ecs.ReadResource(Villagers),
		"tech":      ecs.ReadResource(Tech),
		"supplies":  ecs.ReadResource(Supplies),
	}},
	func(ctx *ecs.SystemContext) error {
		now := ecs.ResR[*sim.WorldTime](ctx.Resources, "time").Get().Seconds
		allSites := *ecs.ResR[*[]sim.BuildSite](ctx.Resources, "sites").Get()
		statesCell := ecs.ResW[*[]sim.WorkshopWork](ctx.Resources, "workshops")
		states := *statesCell.Get()
		techOwned := techOwnedOf(ecs.ResR[*sim.TechState](ctx.Resources, "tech").Get())
		supplies := ecs.ResR[*sim.SupplyState](ctx.Resources, "supplies").Get()
		forges := []sim.BuildSite{}
		for _, site := range allSites {
			if site.Building == "workshop" && sim.StageAt(site, now) == "finished" {
				forges = append(forges, site)
			}
		}
		if len(forges) == 0 {
			if len(states) > 0 {
				empty := []sim.WorkshopWork{}
				statesCell.Set(&empty)
			}
			return nil
		}
		var campSite *sim.BuildSite
		for i := range allSites {
			if sim.IsCampBuilding(allSites[i].Building) {
				campSite = &allSites[i]
				break
			}
		}
		storageCell := ecs.ResW[*sim.StoreState](ctx.Resources, "storage")
		store := *storageCell.Get()
		storeChanged := false
		next := []sim.WorkshopWork{}
		villagers := *ecs.ResR[*[]sim.Villager](ctx.Resources, "villagers").Get()
		for _, site := range forges {
			work := sim.WorkshopWork{Coord: site.Coord, LastAt: now}
			for _, state := range states {
				if sim.SameCoord(&state.Coord, &site.Coord) {
					work = state
					break
				}
			}
			if site.Paused || len(site.Workers) == 0 {
				if work.LastAt != now {
					work.LastAt = now
				}
				next = append(next, work)
				continue
			}
			if work.Stored < sim.GatherCapacity {
				stores := prodStoresOf(store, campSite)
				woodSource, woodOK := sim.PickStockSource(site.Coord, stores, "wood", sim.SmokehouseFetchAmount)
				metalSource, metalOK := sim.PickStockSource(site.Coord, stores, "metal", sim.SmokehouseFetchAmount)
				kind, hasKind := sim.PickToolFetchKind(work, sim.ToolFetchable{Wood: woodOK, Metal: metalOK})
				if hasKind {
					source := woodSource
					if kind == "metal" {
						source = metalSource
					}
					store = prodTakeFromStore(store, campSite, source, kind, sim.SmokehouseFetchAmount)
					storeChanged = true
					if kind == "wood" {
						work.RawWood = math.Min(sim.SmokehouseRawCapacity, work.RawWood+sim.SmokehouseFetchAmount)
					} else {
						work.RawMetal = math.Min(sim.SmokehouseRawCapacity, work.RawMetal+sim.SmokehouseFetchAmount)
					}
				}
			}
			rate := sim.SiteEfficiencyOfWithTech(techOwned, sim.PlaceableBuilding(site.Building), site.Workers, villagers, now, homeBonusOf(supplies))
			next = append(next, sim.StepTool(work, now, rate))
		}
		sameStates := len(next) == len(states)
		if sameStates {
			for i := range next {
				if next[i] != states[i] {
					sameStates = false
					break
				}
			}
		}
		if !sameStates {
			result := next
			statesCell.Set(&result)
		}
		if storeChanged {
			result := store
			storageCell.Set(&result)
		}
		return nil
	})
