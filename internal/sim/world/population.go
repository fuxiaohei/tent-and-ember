// population.go（TS game/world/systems/population.ts 1:1）：人口与派工：住址建成后长人，再按岗位空缺把人分到工地。
package world

import (
	sim "tiny-town-go/internal/sim"
	"tiny-town-go/internal/sim/ecs"
)

// GrowPopulation 是人口：住处落成那一拍，按「地图种子 + 住址格」长出这一批人。
// 只在刚落成那拍长一次（v0.4.0）——被离乡走空的住处不补满，补人归迁入节拍；
// 营地升大营那拍已经在原址加过人（住址有人就跳过）；工作地以后由岗位系统改。
var GrowPopulation = ecs.NewSystem("Game/GrowPopulation",
	ecs.Spec{
		Resources: map[string]ecs.ResourceAccess{
			"sites":     ecs.ReadResource(Sites),
			"time":      ecs.ReadResource(Time),
			"grid":      ecs.ReadResource(Grid),
			"villagers": ecs.WriteResource(Villagers),
		},
	},
	func(ctx *ecs.SystemContext) error {
		sites := ecs.ResR[*[]sim.BuildSite](ctx.Resources, "sites")
		time := ecs.ResR[*sim.WorldTime](ctx.Resources, "time")
		grid := ecs.ResR[*sim.MapShape](ctx.Resources, "grid")
		villagers := ecs.ResW[*[]sim.Villager](ctx.Resources, "villagers")

		people := *villagers.Get()
		now := time.Get().Seconds
		lastAt := time.Get().LastAt
		var grown []sim.Villager
		nextID := sim.NextVillagerID(people)
		for _, site := range *sites.Get() {
			housing := sim.HousingOf(site.Building)
			if housing == 0 || sim.StageAt(site, now) != "finished" {
				continue
			}
			if sim.StageAt(site, lastAt) == "finished" {
				continue
			}
			lived := false
			for _, person := range people {
				if sim.SameCoord(&person.Home, &site.Coord) {
					lived = true
					break
				}
			}
			if lived {
				continue
			}
			grown = append(grown, sim.VillagersAt(site.Coord, grid.Get().Seed, nextID, housing)...)
			nextID += housing
		}
		if len(grown) > 0 {
			next := make([]sim.Villager, 0, len(people)+len(grown))
			next = append(next, people...)
			next = append(next, grown...)
			villagers.Set(&next)
		}
		return nil
	})

// AssignJobs 是派工：先让暂停的场放人，再给有岗位的工地按空缺补人。
//
// 暂停的场在在途车回来之前先留着工人；车一没就清空 `Workers`，村民回到闲人。
// 到岗时间按路网算：营地 → 沿路 → 工地，每格 `VillagerTileGameSeconds`，
// 上班赶路按 `VillagerWorkWalkMultiplier` 加速。
// `StartedAt` 只在还没有时写，已建成的场补人不回退阶段。
var AssignJobs = ecs.NewSystem("Game/AssignJobs",
	ecs.Spec{
		Resources: map[string]ecs.ResourceAccess{
			"sites":     ecs.WriteResource(Sites),
			"villagers": ecs.WriteResource(Villagers),
			"harvests":  ecs.WriteResource(Harvests),
			"carts":     ecs.ReadResource(Carts),
			"roads":     ecs.ReadResource(Roads),
			"tiles":     ecs.ReadResource(Tiles),
			"tech":      ecs.ReadResource(Tech),
			"time":      ecs.ReadResource(Time),
		},
	},
	func(ctx *ecs.SystemContext) error {
		sites := ecs.ResW[*[]sim.BuildSite](ctx.Resources, "sites")
		villagers := ecs.ResW[*[]sim.Villager](ctx.Resources, "villagers")
		harvests := ecs.ResW[*[]sim.SiteHarvest](ctx.Resources, "harvests")
		carts := ecs.ResR[*[]sim.CartTrip](ctx.Resources, "carts")
		roads := ecs.ResR[*[]sim.RoadLink](ctx.Resources, "roads")
		tiles := ecs.ResR[*sim.TileMap](ctx.Resources, "tiles")
		tech := ecs.ResR[*sim.TechState](ctx.Resources, "tech")
		time := ecs.ResR[*sim.WorldTime](ctx.Resources, "time")

		people := *villagers.Get()
		siteList := *sites.Get()
		if len(people) == 0 || len(siteList) == 0 {
			return nil
		}
		roadList := *roads.Get()
		tileMap := tiles.Get()
		trips := *carts.Get()
		stoneRoads := sim.StoneRoadsOf(techOwnedOf(tech.Get()))
		now := time.Get().Seconds

		// 暂停的场：在途车都回来了就把工人退回闲人
		released := map[int]bool{}
		nextSites := make([]sim.BuildSite, len(siteList))
		copy(nextSites, siteList)
		for i := range nextSites {
			site := &nextSites[i]
			if !site.Paused || len(site.Workers) == 0 {
				continue
			}
			inTransit := false
			for _, trip := range trips {
				if sim.SameCoord(&trip.Camp, &site.Coord) {
					inTransit = true
					break
				}
			}
			if inTransit {
				continue
			}
			for _, worker := range site.Workers {
				released[worker.ID] = true
			}
			site.Workers = []sim.BuildWorker{}
		}
		nextPeople := people
		if len(released) > 0 {
			nextPeople = make([]sim.Villager, len(people))
			copy(nextPeople, people)
			for i := range nextPeople {
				if released[nextPeople[i].ID] {
					nextPeople[i].Workplace = nil
				}
			}
		}

		taken := map[int]bool{}
		type assignment struct {
			id       int
			site     int
			arriveAt float64
		}
		var assigned []assignment
		for index := 0; index < len(nextSites); index++ {
			site := nextSites[index]
			if site.Paused {
				continue
			}
			slots := sim.JobSlotsOf(site.Building)
			if slots == 0 || len(site.Workers) >= slots {
				continue
			}
			var idle []sim.Villager
			for _, person := range nextPeople {
				if !taken[person.ID] {
					idle = append(idle, person)
				}
			}
			edgesOf := map[int]int{}
			travelOf := map[int]float64{}
			perEdge := float64(sim.VillagerTileGameSeconds) / float64(sim.VillagerWorkWalkMultiplier)
			for _, person := range idle {
				route := sim.RouteBetween(person.Home, site.Coord, roadList, tileMap, false)
				edgesOf[person.ID] = sim.RouteEdges(route, person.Home, site.Coord)
				travelOf[person.ID] = sim.RouteTravelSeconds(
					route, person.Home, site.Coord, roadList, perEdge, stoneRoads,
				)
			}
			farthest := 1
			for _, edges := range edgesOf {
				if edges > farthest {
					farthest = edges
				}
			}
			picked := sim.IdleVillagers(idle, slots-len(site.Workers),
				func(v sim.Villager) float64 {
					return sim.JobPickScore(
						float64(edgesOf[v.ID]),
						float64(farthest),
						sim.TraitMatches(sim.TraitOf(v.Seed), sim.PlaceableBuilding(site.Building)),
					)
				})
			if len(picked) == 0 {
				continue
			}
			for _, person := range picked {
				// 再给「工位 → 住址」那一段算一格；路面上按石板路倍率，额外这一格保持原速
				arriveAt := now + travelOf[person.ID] + perEdge
				taken[person.ID] = true
				assigned = append(assigned, assignment{id: person.ID, site: index, arriveAt: arriveAt})
			}
		}
		if len(assigned) == 0 {
			if len(released) > 0 {
				villagers.Set(&nextPeople)
				sites.Set(&nextSites)
			}
			return nil
		}

		workplace := map[int]sim.TileCoord{}
		for _, entry := range assigned {
			workplace[entry.id] = nextSites[entry.site].Coord
		}
		mapped := make([]sim.Villager, len(nextPeople))
		copy(mapped, nextPeople)
		for i := range mapped {
			coord, ok := workplace[mapped[i].ID]
			if !ok {
				continue
			}
			at := coord
			mapped[i].Workplace = &at
		}
		nextPeople = mapped
		// 这一帧补到人的场：采集状态从这一刻重新算，没人的那段时间不算产量
		staffed := map[int]bool{}
		for _, entry := range assigned {
			staffed[entry.site] = true
		}
		for index := range nextSites {
			var crew []assignment
			for _, entry := range assigned {
				if entry.site == index {
					crew = append(crew, entry)
				}
			}
			if len(crew) == 0 {
				continue
			}
			site := &nextSites[index]
			workers := make([]sim.BuildWorker, 0, len(site.Workers)+len(crew))
			workers = append(workers, site.Workers...)
			for _, entry := range crew {
				workers = append(workers, sim.BuildWorker{ID: entry.id, ArriveAt: entry.arriveAt})
			}
			site.Workers = workers
			full := len(workers) >= sim.JobSlotsOf(site.Building)
			if site.StartedAt == nil {
				if full {
					arriveAt := workers[0].ArriveAt
					for _, worker := range workers[1:] {
						if worker.ArriveAt > arriveAt {
							arriveAt = worker.ArriveAt
						}
					}
					site.StartedAt = &arriveAt
				} else {
					site.StartedAt = nil
				}
			}
		}

		harvestList := *harvests.Get()
		changed := false
		bumped := make([]sim.SiteHarvest, len(harvestList))
		copy(bumped, harvestList)
		for i := range bumped {
			index := -1
			for j := range nextSites {
				if sim.SameCoord(&nextSites[j].Coord, &bumped[i].Camp) {
					index = j
					break
				}
			}
			if index < 0 || !staffed[index] {
				continue
			}
			changed = true
			bumped[i].LastAt = now
		}

		villagers.Set(&nextPeople)
		sites.Set(&nextSites)
		if changed {
			harvests.Set(&bumped)
		}
		return nil
	})
