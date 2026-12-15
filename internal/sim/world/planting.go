// planting.go（TS game/world/systems/planting.ts 1:1）：植树——timber camp 每 5 个生长期日
// 在覆盖里挑一格种幼林，每格按 8 / 12 个生长期日长成。两套计时互不影响：下一格只看间隔，
// 成熟只看这一格。冬天两边都停。幼林先摆成缩小版、木头记 0、不写地面元素 —— 砍不到；
// 长成那一帧换回原尺寸与真实木头，再补上 forest 元素，之后就是普通林子。
package world

import (
	"math"

	sim "tiny-town-go/internal/sim"
	"tiny-town-go/internal/sim/ecs"
)

// plantPickSalt 是选格摇点的盐：和营地升级 / 税收分开，换一档不会撞域
// （TS 模块内常量 PLANTING_PICK_SALT，未导出）。
const plantPickSalt = 6899

// GrowPlantings 是补种系统：施工中的场不记状态；暂停的场幼林照旧留着，只把 lastAt
// 推到当下；长成的格子换回原尺寸的树、补上 forest 元素；计时到点就挑一格种幼林。
var GrowPlantings = ecs.NewSystem("Game/GrowPlantings",
	ecs.Spec{Resources: map[string]ecs.ResourceAccess{
		"sites":       ecs.ReadResource(Sites),
		"tiles":       ecs.WriteResource(Tiles),
		"props":       ecs.WriteResource(Props),
		"plantings":   ecs.WriteResource(Plantings),
		"plantations": ecs.ReadResource(Plantations),
		"caravanPost": ecs.ReadResource(CaravanPost),
		"roads":       ecs.ReadResource(Roads),
		"grid":        ecs.ReadResource(Grid),
		"time":        ecs.ReadResource(Time),
	}},
	func(ctx *ecs.SystemContext) error {
		sites := ecs.ResR[*[]sim.BuildSite](ctx.Resources, "sites")
		tiles := ecs.ResW[*sim.TileMap](ctx.Resources, "tiles")
		props := ecs.ResW[*sim.MapProps](ctx.Resources, "props")
		plantings := ecs.ResW[*[]sim.PlantingWork](ctx.Resources, "plantings")
		plantations := ecs.ResR[*[]sim.PlantationFarm](ctx.Resources, "plantations")
		caravanPost := ecs.ResR[*sim.CaravanPostSpot](ctx.Resources, "caravanPost")
		roads := ecs.ResR[*[]sim.RoadLink](ctx.Resources, "roads")
		grid := ecs.ResR[*sim.MapShape](ctx.Resources, "grid")
		time := ecs.ResR[*sim.WorldTime](ctx.Resources, "time")

		now := time.Get().Seconds
		allSites := *sites.Get()
		states := *plantings.Get()
		seed := grid.Get().Seed
		fields := []sim.TileCoord{}
		for _, farm := range *plantations.Get() {
			fields = append(fields, farm.Order...)
		}
		// TS resources.caravanPost.get()?.coord ?? null
		var post *sim.TileCoord
		if spot := caravanPost.Get(); spot != nil {
			coord := spot.Coord
			post = &coord
		}
		// 土路穿过的格子不种：路面留出来
		roadCells := map[string]struct{}{}
		for _, coord := range sim.RoadTilesOf(*roads.Get()) {
			roadCells[sim.TileKey(coord)] = struct{}{}
		}
		allTiles := tiles.Get()
		allProps := props.Get()
		// 冬天不种新的：计时照样冻着，但边界上到点的也不在这时种
		frozen := sim.IsFrozenSeason(sim.CalendarAt(now).Season)

		next := []sim.PlantingWork{}
		for _, camp := range allSites {
			if camp.Building != "timber-camp" {
				continue
			}
			// 施工中的场还没有幼林，不用记状态
			if sim.StageAt(camp, now) != "finished" {
				continue
			}
			var prev *sim.PlantingWork
			for index := range states {
				if sim.SameCoord(&states[index].Camp, &camp.Coord) {
					prev = &states[index]
					break
				}
			}
			active := !camp.Paused
			// 暂停的场：幼林照旧留着，只把 lastAt 推到当下，恢复后不从暂停那段补
			seconds := 0.0
			if active && prev != nil {
				seconds = sim.GrowableSecondsBetween(prev.LastAt, now)
			}
			radius, hasRadius := sim.CoverageRadiusOf(camp.Building)
			if !hasRadius {
				radius = 0
			}

			// 长成的格子：换回原尺寸的树、补上 forest 元素
			groves := []sim.GroveWork{}
			prevGroves := []sim.GroveWork{}
			if prev != nil {
				prevGroves = prev.Groves
			}
			for _, grove := range prevGroves {
				grown := grove.Grown + seconds
				if grown < sim.PlantingMatureSeconds(grove.Cover) {
					groves = append(groves, sim.GroveWork{Coord: grove.Coord, Cover: grove.Cover, Grown: grown})
					continue
				}
				allProps = sim.WithTrees(allProps, grove.Coord, sim.PlantedTreesAt(grove.Coord, grove.Cover, seed))
				element := sim.GroundSparseForest
				if grove.Cover == sim.TreeDense {
					element = sim.GroundDenseForest
				}
				allTiles = allTiles.WithElement(grove.Coord, element)
			}

			// 下一格：计时到点就挑一格；刚建成的场先把第一格种上
			elapsedBase := float64(sim.PlantingIntervalSeconds)
			if prev != nil {
				elapsedBase = prev.Elapsed
			}
			elapsed := math.Min(elapsedBase+seconds, sim.PlantingIntervalSeconds)
			if active && !frozen && elapsed >= sim.PlantingIntervalSeconds {
				cells := []sim.TileCoord{}
				for _, coord := range sim.CoverageCells(camp.Coord, radius, allTiles) {
					tile, ok := allTiles.Get(coord)
					if !ok {
						continue
					}
					if _, ok := sim.PlantingCoverOf(coord, tile.Terrain, seed); !ok {
						continue
					}
					if sim.SiteCovers(allSites, coord) {
						continue
					}
					inFields := false
					for _, field := range fields {
						if sim.SameCoord(&field, &coord) {
							inFields = true
							break
						}
					}
					if inFields {
						continue
					}
					if post != nil && sim.SameCoord(post, &coord) {
						continue
					}
					if _, ok := roadCells[sim.TileKey(coord)]; ok {
						continue
					}
					hasTree := false
					for _, tree := range allProps.Trees {
						if sim.SameCoord(&tree.TileCoord, &coord) {
							hasTree = true
							break
						}
					}
					if hasTree {
						continue
					}
					cells = append(cells, coord)
				}
				roll := sim.Mulberry32(sim.MixSeed(
					seed,
					u32(int64(camp.Coord.Col)),
					u32(int64(camp.Coord.Row)),
					u32(int64(math.Floor(now))),
					u32(int64(plantPickSalt)),
				))()
				pick, ok := sim.PickWeighted(cells, func(coord sim.TileCoord) float64 {
					tile, _ := allTiles.Get(coord)
					return sim.PlantingWeightOf(sim.CoverChance[tile.Terrain], float64(sim.HexDistance(camp.Coord, coord)))
				}, roll)
				if ok {
					picked := pick
					tile, _ := allTiles.Get(picked)
					cover, _ := sim.PlantingCoverOf(picked, tile.Terrain, seed)
					young := []sim.TreePlacement{}
					for _, tree := range sim.PlantedTreesAt(picked, cover, seed) {
						tree.Scale = tree.Scale * sim.YoungTreeScale
						tree.Wood = 0
						tree.Young = true
						young = append(young, tree)
					}
					allProps = sim.WithTrees(allProps, picked, young)
					groves = append(groves, sim.GroveWork{Coord: picked, Cover: cover, Grown: 0})
					elapsed = 0
				}
			}

			next = append(next, sim.PlantingWork{Camp: camp.Coord, Groves: groves, Elapsed: elapsed, LastAt: now})
		}

		if allTiles != tiles.Get() {
			tiles.Set(allTiles)
		}
		if allProps != props.Get() {
			props.Set(allProps)
		}
		unchanged := len(next) == len(states)
		if unchanged {
			for index := range next {
				was := states[index]
				state := next[index]
				ok := sim.SameCoord(&was.Camp, &state.Camp) &&
					was.Elapsed == state.Elapsed &&
					was.LastAt == state.LastAt &&
					len(was.Groves) == len(state.Groves)
				if ok {
					for at := range state.Groves {
						old := was.Groves[at]
						grove := state.Groves[at]
						if grove.Grown != old.Grown || grove.Cover != old.Cover || !sim.SameCoord(&grove.Coord, &old.Coord) {
							ok = false
							break
						}
					}
				}
				if !ok {
					unchanged = false
					break
				}
			}
		}
		if !unchanged {
			result := next
			plantings.Set(&result)
		}
		return nil
	})
