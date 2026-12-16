package world

// petition（TS game/world/systems/petition.ts 1:1）：请愿——到点提下一条（摇人摇题），
// 愿望了结——实现有奖、落空罚心情。一条且只有一条；festival 愿望在那场节没办成时
// 当场落空，不等 dueAt。
//
// 已进 index.go / GameSchedule 调度（SettlePetitions）；功能测试走迷你运行时直跑。

import (
	sim "tiny-town-go/internal/sim"
	"tiny-town-go/internal/sim/ecs"
)

// shiftMood 心情涨跌（clamp 0/100）：ids 只动哪几个人，nil = 全镇（TS shiftMood）。
func shiftMood(villagers []sim.Villager, ids map[int]bool, delta float64) []sim.Villager {
	shifted := make([]sim.Villager, len(villagers))
	for index, villager := range villagers {
		if ids == nil || ids[villager.ID] {
			villager.Mood = clampMood(villager.Mood + delta)
		}
		shifted[index] = villager
	}
	return shifted
}

// SettlePetitions 是愿望的提出与了结（TS Game/SettlePetitions）。
var SettlePetitions = ecs.NewSystem("Game/SettlePetitions",
	ecs.Spec{Resources: map[string]ecs.ResourceAccess{
		"time":        ecs.ReadResource(Time),
		"grid":        ecs.ReadResource(Grid),
		"sites":       ecs.ReadResource(Sites),
		"storage":     ecs.ReadResource(Storage),
		"mealPlan":    ecs.ReadResource(MealPlan),
		"plantations": ecs.ReadResource(Plantations),
		"tech":        ecs.ReadResource(Tech),
		"festival":    ecs.ReadResource(Festival),
		"villagers":   ecs.WriteResource(Villagers),
		"experience":  ecs.WriteResource(Experience),
		"chronicle":   ecs.WriteResource(Chronicle),
		"petitions":   ecs.WriteResource(Petitions),
	}},
	func(ctx *ecs.SystemContext) error {
		now := ecs.ResR[*sim.WorldTime](ctx.Resources, "time").Get().Seconds
		seed := ecs.ResR[*sim.MapShape](ctx.Resources, "grid").Get().Seed
		sites := *ecs.ResR[*[]sim.BuildSite](ctx.Resources, "sites").Get()
		petitionsCell := ecs.ResW[*PetitionState](ctx.Resources, "petitions")
		state := petitionsCell.Get()

		// 节点还没定：营地建成次日的提出钟点定第一条（老档过期就顺到下一个节点）；定完同拍接着走
		if state.NextAt == nil {
			campFound := false
			var builtAt float64
			for _, site := range sites {
				if sim.IsCampBuilding(site.Building) && sim.StageAt(site, now) == "finished" && site.StartedAt != nil {
					campFound = true
					builtAt = *site.StartedAt + sim.TotalGameSecondsOf(site.Building)
					break
				}
			}
			if !campFound {
				return nil
			}
			day := float64(int64(builtAt)/int64(sim.DayGameSeconds)) * float64(sim.DayGameSeconds)
			first := day + sim.PetitionFirstGameSeconds + sim.PetitionHour*3600
			nextAt := first
			if raised := sim.PetitionNodeAfter(now); raised > nextAt {
				nextAt = raised
			}
			next := *state
			next.NextAt = &nextAt
			petitionsCell.Set(&next)
			state = petitionsCell.Get()
		}

		if state.Current != nil {
			current := *state.Current
			festival := ecs.ResR[*FestivalState](ctx.Resources, "festival").Get()
			built := []sim.PlaceableBuilding{}
			for _, site := range sites {
				if sim.StageAt(site, now) == "finished" {
					built = append(built, site.Building)
				}
			}
			crops := []sim.CropId{}
			for _, farm := range *ecs.ResR[*[]sim.PlantationFarm](ctx.Resources, "plantations").Get() {
				crops = append(crops, farm.Crop)
			}
			world := sim.PetitionWorld{
				Built:       built,
				MealChoices: ecs.ResR[*sim.MealPlanState](ctx.Resources, "mealPlan").Get().Choices,
				Crops:       crops,
				Festival: sim.PetitionFestivalRecord{
					LastFestivalAt: festival.LastFestivalAt,
					LastResult:     festival.LastResult,
				},
				Seed: seed,
			}
			// 实现先于落空：同一个时刻两头都够，按实现了结
			done := sim.PetitionFulfilled(current, world)
			fallAt := sim.PetitionFallAt(current, seed, festival.ConfirmedFor)
			if !done && now < fallAt {
				return nil
			}
			// 了结时刻：实现看这一拍、落空看到点那一刻
			settledAt := fallAt
			if done {
				settledAt = now
				experienceCell := ecs.ResW[*sim.ExperienceRuntime](ctx.Resources, "experience")
				granted := sim.GrantExperience(*experienceCell.Get(), sites,
					ecs.ResR[*sim.TechState](ctx.Resources, "tech").Get(),
					sim.ExperienceGrant{Reason: "petition", Amount: sim.PetitionXP})
				experienceCell.Set(&granted)
				chronicleCell := ecs.ResW[*ChronicleState](ctx.Resources, "chronicle")
				chronicle := *chronicleCell.Get()
				chronicle.Petitions++
				chronicleCell.Set(&chronicle)
				villagersCell := ecs.ResW[*[]sim.Villager](ctx.Resources, "villagers")
				shifted := shiftMood(*villagersCell.Get(), nil, sim.PetitionMood)
				villagersCell.Set(&shifted)
			} else {
				// 落空只罚提的那个人；人不在了就跳过
				id := current.VillagerID
				villagersCell := ecs.ResW[*[]sim.Villager](ctx.Resources, "villagers")
				villagers := *villagersCell.Get()
				found := false
				for _, villager := range villagers {
					if villager.ID == id {
						found = true
						break
					}
				}
				if found {
					shifted := shiftMood(villagers, map[int]bool{id: true}, sim.PetitionFailMood)
					villagersCell.Set(&shifted)
				}
			}
			nextAt := sim.PetitionNodeAfter(settledAt + sim.PetitionGapGameSeconds)
			petitionsCell.Set(&PetitionState{
				Current: nil,
				NextAt:  &nextAt,
				Last:    &PetitionLast{Petition: current, Result: map[bool]string{true: "done", false: "fall"}[done]},
			})
			return nil
		}

		// 没愿望：到点提下一条
		raiseAt := state.NextAt
		if raiseAt == nil || now < *raiseAt {
			return nil
		}
		store := ecs.ResR[*sim.StoreState](ctx.Resources, "storage").Get()
		smokedFish := store.Camp.SmokedFish
		for _, warehouse := range store.Warehouses {
			smokedFish += warehouse.Stock.SmokedFish
		}
		festival := ecs.ResR[*FestivalState](ctx.Resources, "festival").Get()
		festivalAtNext := sim.NextFestivalAt(now, seed)
		age := ecs.ResR[*sim.ExperienceRuntime](ctx.Resources, "experience").Get().State.Age
		present := []sim.PlaceableBuilding{}
		for _, site := range sites {
			present = append(present, site.Building)
		}
		berryFarms := 0
		for _, farm := range *ecs.ResR[*[]sim.PlantationFarm](ctx.Resources, "plantations").Get() {
			if farm.Crop == "berry" {
				berryFarms++
			}
		}
		pool := sim.PetitionPoolOf(sim.PetitionPoolState{
			Age:         age,
			Techs:       techOwnedOf(ecs.ResR[*sim.TechState](ctx.Resources, "tech").Get()),
			Present:     present,
			MealChoices: ecs.ResR[*sim.MealPlanState](ctx.Resources, "mealPlan").Get().Choices,
			SmokedFish:  smokedFish,
			Festival: sim.PetitionFestivalSlot{
				Until:     festivalAtNext - now,
				Confirmed: festival.ConfirmedFor != nil && *festival.ConfirmedFor == festivalAtNext,
				Open:      now < sim.FestivalDeadlineAt(sim.CalendarAt(festivalAtNext).Year, seed),
			},
			CornOwned:  techOwns(ecs.ResR[*sim.TechState](ctx.Resources, "tech").Get(), "corn"),
			BerryFarms: berryFarms,
		})
		ids := []int{}
		for _, villager := range *ecs.ResR[*[]sim.Villager](ctx.Resources, "villagers").Get() {
			ids = append(ids, villager.ID)
		}
		petition := sim.PetitionOf(seed, *raiseAt, pool, ids)
		next := *state
		next.Current = petition
		// 池子空：这一期空着，到下一个节点再试
		if petition == nil {
			gap := sim.PetitionNodeAfter(*raiseAt + sim.PetitionGapGameSeconds)
			next.NextAt = &gap
		} else {
			next.NextAt = raiseAt
		}
		petitionsCell.Set(&next)
		return nil
	})

// techOwns 买了这门科技没有（nil = 什么都没买）。
func techOwns(tech *sim.TechState, id string) bool {
	if tech == nil {
		return false
	}
	for _, owned := range tech.Owned {
		if owned == id {
			return true
		}
	}
	return false
}
