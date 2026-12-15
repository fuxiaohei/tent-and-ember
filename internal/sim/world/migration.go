package world

// migration（TS game/world/systems/migration.ts 1:1）：离乡与迁入。
//
// 离乡：挂进想走档满 VillagerDepartureGameSeconds 的人，在之后的第一个 08:00 走人。
// 每天至多走一个——挂得最久的先走（平手 id 小），到点没轮到的计时起点顺延一天。
// 住营地 / 大营的不走、也不挡队列。
// 迁入：春 D2 / 秋 D4 的 08:00，商队旗标在档、有空位就来一波人，到场等答复。
//
// ⚠ 三系统暂不进 index.go 调度（行为换代，⑩ 语料换代时一并注册）：
// 注册会改 save.villagers，打穿 c77e189 对拍。功能测试走迷你运行时直跑系统。

import (
	"math"

	sim "tiny-town-go/internal/sim"
	"tiny-town-go/internal/sim/ecs"
)

// departureHour 走人的钟点。
const departureHour = 8

// DepartureGateAt 从 at 起第一个 08:00（正点撞上算它）：离乡拍点（TS departureGateAt）。
func DepartureGateAt(at float64) float64 {
	dayStart := math.Floor(at/float64(sim.DayGameSeconds)) * float64(sim.DayGameSeconds)
	gate := dayStart + departureHour*3600
	if gate >= at {
		return gate
	}
	return gate + float64(sim.DayGameSeconds)
}

// departureCandidate 是排队等走的人：挂了多久 + 本体。
type departureCandidate struct {
	villager sim.Villager
	since    float64
}

// departureCandidatesOf 只走居住营地的：住营地 / 大营的不走、也不挡队列（TS candidates 段）。
func departureCandidatesOf(villagers []sim.Villager, sites []sim.BuildSite) []departureCandidate {
	candidates := []departureCandidate{}
	for _, villager := range villagers {
		since := villager.LeavingSince
		if since == nil {
			continue
		}
		home := ""
		for _, site := range sites {
			if sim.SameCoord(&site.Coord, &villager.Home) {
				home = site.Building
				break
			}
		}
		if home == "residence" {
			candidates = append(candidates, departureCandidate{villager: villager, since: *since})
		}
	}
	return candidates
}

// DepartVillagers 是离乡结算（TS Game/DepartVillagers）。
var DepartVillagers = ecs.NewSystem("Game/DepartVillagers",
	ecs.Spec{Resources: map[string]ecs.ResourceAccess{
		"villagers": ecs.WriteResource(Villagers),
		"sites":     ecs.WriteResource(Sites),
		"chronicle": ecs.WriteResource(Chronicle),
		"time":      ecs.ReadResource(Time),
	}},
	func(ctx *ecs.SystemContext) error {
		now := ecs.ResR[*sim.WorldTime](ctx.Resources, "time").Get().Seconds
		sitesCell := ecs.ResW[*[]sim.BuildSite](ctx.Resources, "sites")
		sites := *sitesCell.Get()
		villagersCell := ecs.ResW[*[]sim.Villager](ctx.Resources, "villagers")
		candidates := departureCandidatesOf(*villagersCell.Get(), sites)
		if len(candidates) == 0 {
			return nil
		}
		// 挂得最久的先走（平手 id 小）：他走了轮到下一个，同日到点也一天一个
		first := candidates[0]
		for _, each := range candidates[1:] {
			if each.since < first.since ||
				(each.since == first.since && each.villager.ID < first.villager.ID) {
				first = each
			}
		}
		if now < DepartureGateAt(first.since+float64(sim.VillagerDepartureGameSeconds)) {
			return nil
		}
		// 到点没轮到的：计时起点顺延一天，拍点退到明天 08:00
		delayed := map[int]bool{}
		for _, each := range candidates {
			if each.villager.ID == first.villager.ID {
				continue
			}
			if DepartureGateAt(each.since+float64(sim.VillagerDepartureGameSeconds)) <= now {
				delayed[each.villager.ID] = true
			}
		}
		kept := make([]sim.Villager, 0, len(*villagersCell.Get()))
		for _, villager := range *villagersCell.Get() {
			if villager.ID == first.villager.ID {
				continue
			}
			if delayed[villager.ID] {
				bumped := *villager.LeavingSince + float64(sim.DayGameSeconds)
				villager.LeavingSince = &bumped
			}
			kept = append(kept, villager)
		}
		villagersCell.Set(&kept)
		// 岗位上的名字一并摘掉：空岗交给 Game/AssignJobs 下拍补
		for index, site := range sites {
			for _, worker := range site.Workers {
				if worker.ID != first.villager.ID {
					continue
				}
				crew := make([]sim.BuildWorker, 0, len(site.Workers))
				for _, one := range site.Workers {
					if one.ID != first.villager.ID {
						crew = append(crew, one)
					}
				}
				sites[index].Workers = crew
				break
			}
		}
		sitesCell.Set(&sites)
		chronicleCell := ecs.ResW[*ChronicleState](ctx.Resources, "chronicle")
		chronicle := *chronicleCell.Get()
		chronicle.Departures++
		chronicle.Events = append(chronicle.Events,
			ChronicleEvent{Type: "departure", At: now, Name: first.villager.Name})
		chronicleCell.Set(&chronicle)
		return nil
	})

// ArrivalWavesOf 春 D2 / 秋 D4 的 08:00：外来人口的两个波次时刻（TS arrivalWavesOf）。
func ArrivalWavesOf(year int) [2]float64 {
	return [2]float64{
		sim.GameSecondsOf(year, "spring", 2, 8),
		sim.GameSecondsOf(year, "autumn", 4, 8),
	}
}

// VacancyRow 是一处住处的空位（TS vacancyRowsOf 条目）。
type VacancyRow struct {
	Coord sim.TileCoord
	Left  int
}

// VacancyRowsOf 各住处的空位：只数建完的住处（capacity − 现住；TS vacancyRowsOf）。
func VacancyRowsOf(sites []sim.BuildSite, villagers []sim.Villager, now float64) []VacancyRow {
	rows := []VacancyRow{}
	for _, site := range sites {
		capacity := sim.HousingOf(site.Building)
		if capacity == 0 || sim.StageAt(site, now) != "finished" {
			continue
		}
		residents := 0
		for _, villager := range villagers {
			if sim.SameCoord(&villager.Home, &site.Coord) {
				residents++
			}
		}
		if residents < capacity {
			rows = append(rows, VacancyRow{Coord: site.Coord, Left: capacity - residents})
		}
	}
	return rows
}

// ArriveVillagers 是迁入（TS Game/ArriveVillagers）：
// 春 D2 / 秋 D4 的 08:00，商队旗标在档、有空位就来一波人——从入口点沿路走到中心，
// 人数按缺人摇（ArrivalCountOf，封顶空位），到场等答复。
var ArriveVillagers = ecs.NewSystem("Game/ArriveVillagers",
	ecs.Spec{Resources: map[string]ecs.ResourceAccess{
		"time":      ecs.ReadResource(Time),
		"sites":     ecs.ReadResource(Sites),
		"villagers": ecs.ReadResource(Villagers),
		"roads":     ecs.ReadResource(Roads),
		"tiles":     ecs.ReadResource(Tiles),
		"grid":      ecs.ReadResource(Grid),
		"post":      ecs.ReadResource(CaravanPost),
		"tech":      ecs.ReadResource(Tech),
		"arrivals":  ecs.WriteResource(Arrivals),
	}},
	func(ctx *ecs.SystemContext) error {
		time := ecs.ResR[*sim.WorldTime](ctx.Resources, "time").Get()
		now, lastAt := time.Seconds, time.LastAt
		arrivalsCell := ecs.ResW[*ArrivalsState](ctx.Resources, "arrivals")
		if arrivalsCell.Get() != nil {
			return nil
		}
		post := ecs.ResR[*sim.CaravanPostSpot](ctx.Resources, "post").Get()
		if post == nil {
			return nil
		}
		sites := *ecs.ResR[*[]sim.BuildSite](ctx.Resources, "sites").Get()
		campCoord := (*sim.TileCoord)(nil)
		for _, site := range sites {
			if sim.IsCampBuilding(site.Building) {
				campCoord = &site.Coord
				break
			}
		}
		if campCoord == nil {
			return nil
		}
		villagers := *ecs.ResR[*[]sim.Villager](ctx.Resources, "villagers").Get()
		free := 0
		for _, row := range VacancyRowsOf(sites, villagers, now) {
			free += row.Left
		}
		if free <= 0 {
			return nil
		}
		// 这一拍跨过波次时刻才出人；跨了两个也只走一波（取早的那个）
		wave := 0.0
		found := false
		waveIndex := 0
		for year := sim.CalendarAt(lastAt).Year; year <= sim.CalendarAt(now).Year; year++ {
			for index, at := range ArrivalWavesOf(year) {
				if !found && at > lastAt && at <= now {
					wave, waveIndex, found = at, index, true
				}
			}
		}
		if !found {
			return nil
		}
		seed := ecs.ResR[*sim.MapShape](ctx.Resources, "grid").Get().Seed
		count := sim.ArrivalCountOf(free, sim.MixSeed(seed, uint32(sim.CalendarAt(wave).Year), uint32(waveIndex)))
		if count > free {
			count = free
		}
		if count <= 0 {
			return nil
		}
		roads := *ecs.ResR[*[]sim.RoadLink](ctx.Resources, "roads").Get()
		tiles := ecs.ResR[*sim.TileMap](ctx.Resources, "tiles").Get()
		stoneRoads := sim.StoneRoadsOf(techOwnedOf(ecs.ResR[*sim.TechState](ctx.Resources, "tech").Get()))
		route := sim.RouteBetween(post.Coord, *campCoord, roads, tiles, true)
		perEdge := float64(sim.VillagerTileGameSeconds) / float64(sim.VillagerWorkWalkMultiplier)
		walk := sim.RouteTravelSeconds(route, post.Coord, *campCoord, roads, perEdge, stoneRoads) + perEdge
		nextID := sim.NextVillagerID(villagers)
		guests := sim.GuestOf(post.Coord, seed, nextID, count)
		people := make([]ArrivalPerson, 0, len(guests))
		for _, guest := range guests {
			people = append(people, ArrivalPerson{Name: guest.Name, Seed: guest.Seed})
		}
		arrivalsCell.Set(&ArrivalsState{
			DepartAt: wave,
			ArriveAt: wave + walk,
			Route:    route,
			People:   people,
		})
		return nil
	})

// SettleGuests 是答复门外的客人（TS Game/SettleGuests）：都收下（按「空位多的先」填进住处）
// 或者都请回；到场起 GuestWaitGameSeconds 没答复就当请回。路上（还没到场）不接答复。
var SettleGuests = ecs.NewSystem("Game/SettleGuests",
	ecs.Spec{
		Resources: map[string]ecs.ResourceAccess{
			"time":      ecs.ReadResource(Time),
			"sites":     ecs.WriteResource(Sites),
			"villagers": ecs.WriteResource(Villagers),
			"arrivals":  ecs.WriteResource(Arrivals),
			"chronicle": ecs.WriteResource(Chronicle),
		},
		Services: map[string]ecs.ServiceAccess{"input": ecs.Use[*HostInputState](HostInput)},
	},
	func(ctx *ecs.SystemContext) error {
		input := ecs.ServiceAs[*HostInputState](ctx.Services, "input")
		decision := input.Guests
		input.Guests = nil
		arrivalsCell := ecs.ResW[*ArrivalsState](ctx.Resources, "arrivals")
		arrivals := arrivalsCell.Get()
		if arrivals == nil {
			return nil
		}
		now := ecs.ResR[*sim.WorldTime](ctx.Resources, "time").Get().Seconds
		// 答复优先：到点的答复永远有效；路上的点当没点
		if decision != nil && now >= arrivals.ArriveAt {
			arrivalsCell.Set(nil)
			if *decision == "reject" {
				return nil
			}
			// 都收下：空位多的住处先填（同分按 (col, row)），id 从现存最大 +1 起
			sitesCell := ecs.ResW[*[]sim.BuildSite](ctx.Resources, "sites")
			villagersCell := ecs.ResW[*[]sim.Villager](ctx.Resources, "villagers")
			villagers := *villagersCell.Get()
			homes := VacancyRowsOf(*sitesCell.Get(), villagers, now)
			for i := 0; i < len(homes); i++ {
				for j := i + 1; j < len(homes); j++ {
					a, b := homes[i], homes[j]
					if b.Left > a.Left || (b.Left == a.Left &&
						(a.Coord.Col > b.Coord.Col || (a.Coord.Col == b.Coord.Col && a.Coord.Row > b.Coord.Row))) {
						homes[i], homes[j] = homes[j], homes[i]
					}
				}
			}
			nextID := sim.NextVillagerID(villagers)
			grown := []sim.Villager{}
			person := 0
			for _, home := range homes {
				for filled := 0; filled < home.Left && person < len(arrivals.People); filled++ {
					guest := arrivals.People[person]
					person++
					grown = append(grown, sim.Villager{
						ID:   nextID,
						Name: guest.Name,
						Seed: guest.Seed,
						Home: home.Coord,
						Mood: sim.MoodBase,
					})
					nextID++
				}
				if person >= len(arrivals.People) {
					break
				}
			}
			merged := append(append([]sim.Villager(nil), villagers...), grown...)
			villagersCell.Set(&merged)
			chronicleCell := ecs.ResW[*ChronicleState](ctx.Resources, "chronicle")
			chronicle := *chronicleCell.Get()
			for _, guest := range arrivals.People {
				chronicle.Events = append(chronicle.Events,
					ChronicleEvent{Type: "arrival", At: now, Name: guest.Name})
			}
			chronicleCell.Set(&chronicle)
			return nil
		}
		// 没答复等到超时：按请回走人
		if now >= arrivals.ArriveAt+float64(sim.GuestWaitGameSeconds) {
			arrivalsCell.Set(nil)
		}
		return nil
	})
