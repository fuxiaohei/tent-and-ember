package world

// expansion.go（TS game/world/systems/expansion.ts 1:1）：拓土——`land1` 买下后把下一块地
// 从「锁着」翻成「已解锁」。四块地的数据开局全量算好，解锁只换 Tiles 的放行范围、长出 Grid 的形状。

import (
	sim "tiny-town-go/internal/sim"
	"tiny-town-go/internal/sim/ecs"
)

// 本版只开第二块（右上 / 左下按方向），第三、四块留给后续。
const unlockStep = 1

// UnlockLand 是拓土系统：方向与补丁照 seed 预计算，不重算。
var UnlockLand = ecs.NewSystem("Game/UnlockLand",
	ecs.Spec{Resources: map[string]ecs.ResourceAccess{
		"grid":        ecs.WriteResource(Grid),
		"tiles":       ecs.WriteResource(Tiles),
		"tech":        ecs.ReadResource(Tech),
		"expansion":   ecs.WriteResource(Expansion),
		"sites":       ecs.ReadResource(Sites),
		"post":        ecs.WriteResource(CaravanPost),
		"roads":       ecs.WriteResource(Roads),
		"plantations": ecs.ReadResource(Plantations),
	}},
	func(ctx *ecs.SystemContext) error {
		tech := ecs.ResR[*sim.TechState](ctx.Resources, "tech").Get()
		if tech == nil || !containsString(tech.Owned, "land1") {
			return nil
		}
		expansion := ecs.ResW[*ExpansionState](ctx.Resources, "expansion")
		state := expansion.Get()
		nextID := sim.ExpansionOrder(state.Direction)[unlockStep]
		if containsInt(state.Parcels, nextID) {
			return nil
		}
		parcels := append(append([]int(nil), state.Parcels...), nextID)
		seed := ecs.ResR[*sim.MapShape](ctx.Resources, "grid").Get().Seed
		owned := sim.ParcelCells(sim.ParcelGeometryOf(seed, state.Direction), parcels)
		// 世界的格子表一定是「已解锁才认」的壳：换一批放行格
		tiles := ecs.ResW[*sim.TileMap](ctx.Resources, "tiles")
		tiles.Set(tiles.Get().Rescope(owned))
		grid := sim.ParcelShape(seed, owned)
		ecs.ResW[*sim.MapShape](ctx.Resources, "grid").Set(&grid)
		nextState := &ExpansionState{Direction: state.Direction, Parcels: parcels}
		expansion.Set(nextState)

		// 驿站跟着地图边缘走：新图挑一格立旗，从那儿补一条直通市场的路（老路段照旧不动）
		sites := *ecs.ResR[*[]sim.BuildSite](ctx.Resources, "sites").Get()
		postCell := ecs.ResW[*sim.CaravanPostSpot](ctx.Resources, "post")
		post := postCell.Get()
		if post == nil {
			return nil
		}
		var market *sim.BuildSite
		for i := range sites {
			if sites[i].Building == "market" {
				market = &sites[i]
				break
			}
		}
		if market == nil {
			return nil
		}
		fields := []sim.TileCoord{}
		for _, farm := range *ecs.ResR[*[]sim.PlantationFarm](ctx.Resources, "plantations").Get() {
			fields = append(fields, farm.Order...)
		}
		spot, ok := sim.CaravanPostOf(grid.Cells, tiles.Get(), sites, market.Coord, fields)
		if !ok || sim.SameCoord(&spot, &post.Coord) {
			return nil
		}
		postCell.Set(&sim.CaravanPostSpot{Coord: spot, PlacedAt: post.PlacedAt})
		path := sim.RoadTo(spot, sim.RoadNetwork{
			Roads: []sim.RoadLink{},
			Sites: []sim.TileCoord{market.Coord},
		}, tiles.Get())
		roadsCell := ecs.ResW[*[]sim.RoadLink](ctx.Resources, "roads")
		roadList := *roadsCell.Get()
		nextRoads := sim.WithLinks(roadList, path)
		if len(nextRoads) != len(roadList) {
			roadsCell.Set(&nextRoads)
		}
		return nil
	})

func containsString(items []string, target string) bool {
	for _, item := range items {
		if item == target {
			return true
		}
	}
	return false
}

func containsInt(items []int, target int) bool {
	for _, item := range items {
		if item == target {
			return true
		}
	}
	return false
}
