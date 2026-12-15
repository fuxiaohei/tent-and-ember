package world

// upgrade_great_test.go（TS test/world/experience.test.ts 的建镇段语义翻译）：
// 大营建镇——条件复核、摇第三格、扣费、经验清零进 AGE III、记 foundedAt、+4 闲人。
// 系统暂不进调度——迷你运行时直跑。

import (
	"testing"

	sim "tiny-town-go/internal/sim"
	"tiny-town-go/internal/sim/ecs"
)

// newUpgradeHarness 大营建完 + 附格在手 + 经验到顶 + 有建材的世界。
func newUpgradeHarness(t *testing.T, now float64, value float64, stock sim.ResourceStock) *migHarnessLike {
	t.Helper()
	frame := sim.TileFrame{Cols: 16, Rows: 16}
	shape := sim.ShapeMap(frame, 7)
	terrain := sim.BuildTerrain(frame, shape.Inside, 7, sim.TerrainProfiles[sim.DefaultTerrain])
	covers := sim.BuildCovers(terrain, 7)
	tiles := sim.BuildTileMap(frame, terrain, covers)

	// 扫一圈全平地的格子落营：第三格候选要 isFlatFree，生成地形不保证 (8,8) 周边空
	flat := func(coord sim.TileCoord) bool {
		tile, ok := tiles.Get(coord)
		return ok && tile.Inside && !sim.IsWaterTerrain(tile.Terrain) &&
			!sim.IsForestElement(tile.Element) && !sim.IsStoneElement(tile.Element)
	}
	main, annex := sim.TileCoord{}, sim.TileCoord{}
	found := false
	for row := 2; row < 14 && !found; row++ {
		for col := 2; col < 14; col++ {
			candidate := sim.TileCoord{Col: col, Row: row}
			if !flat(candidate) {
				continue
			}
			ring := sim.Neighbors(col, row)
			ok := true
			for _, next := range ring {
				if !flat(next) {
					ok = false
					break
				}
			}
			if ok {
				main, annex, found = candidate, ring[0], true
				break
			}
		}
	}
	if !found {
		t.Fatal("没扫到一圈平地的落营点")
	}
	built := now - 100000
	sites := []sim.BuildSite{{
		Building: "grand-camp", Coord: main, Annexes: []sim.TileCoord{annex}, StartedAt: &built,
	}}
	villagers := sim.VillagersAt(main, 7, 0, 8)
	for i := range villagers {
		villagers[i].Mood = sim.MoodBase
	}
	h := &migHarnessLike{
		time:      &sim.WorldTime{Seconds: now, LastAt: now},
		sites:     &sites,
		villagers: &villagers,
		storage:   &sim.StoreState{Camp: stock},
		experience: &sim.ExperienceRuntime{
			State: sim.ExperienceState{Value: value, Age: 2},
		},
		chronicle:   &ChronicleState{Milestones: []MilestoneEntry{}, Events: []ChronicleEvent{}},
		plantations: &[]sim.PlantationFarm{},
		input:       &HostInputState{},
	}
	post := (*sim.CaravanPostSpot)(nil)
	grid := shape
	h.rt = mustRuntime(t, []ecs.Entry{
		ecs.EntryOf(Time, h.time),
		ecs.EntryOf(Grid, &grid),
		ecs.EntryOf(Tiles, tiles),
		ecs.EntryOf(Sites, h.sites),
		ecs.EntryOf(Villagers, h.villagers),
		ecs.EntryOf(Storage, h.storage),
		ecs.EntryOf(Experience, h.experience),
		ecs.EntryOf(Chronicle, h.chronicle),
		ecs.EntryOf(Plantations, h.plantations),
		ecs.EntryOf(CaravanPost, post),
	}, []ecs.Entry{ecs.EntryOf(HostInput, h.input)})
	return h
}

// migHarnessLike 复用字段形（独立命名避免与 W3 harness 耦合）。
type migHarnessLike struct {
	rt          *ecs.Runtime
	time        *sim.WorldTime
	sites       *[]sim.BuildSite
	villagers   *[]sim.Villager
	storage     *sim.StoreState
	experience  *sim.ExperienceRuntime
	chronicle   *ChronicleState
	plantations *[]sim.PlantationFarm
	input       *HostInputState
}

func (h *migHarnessLike) sitesNow() []sim.BuildSite {
	value, _ := ecs.ResValue[*[]sim.BuildSite](h.rt, Sites)
	return *value
}

func (h *migHarnessLike) villagersNow() []sim.Villager {
	value, _ := ecs.ResValue[*[]sim.Villager](h.rt, Villagers)
	return *value
}

func (h *migHarnessLike) storageNow() sim.StoreState {
	value, _ := ecs.ResValue[*sim.StoreState](h.rt, Storage)
	return *value
}

func (h *migHarnessLike) experienceNow() sim.ExperienceRuntime {
	value, _ := ecs.ResValue[*sim.ExperienceRuntime](h.rt, Experience)
	return *value
}

func (h *migHarnessLike) chronicleNow() *ChronicleState {
	value, _ := ecs.ResValue[*ChronicleState](h.rt, Chronicle)
	return value
}

// TestUpgradeGreatCamp 建镇：条件够 → 大帐三格、经验清零进 AGE III、记 foundedAt、扣费、+4 闲人。
func TestUpgradeGreatCamp(t *testing.T) {
	stock := sim.ResourceStock{Wood: 500, Stone: 500, Food: 500, Plank: 500}
	h := newUpgradeHarness(t, 100000, sim.ExperienceMax, stock)
	yes := true
	h.input.UpgradeGreatCamp = &yes
	h.rt.Tick(ecs.NewSchedule(UpgradeGreatCamp))

	site := h.sitesNow()[0]
	if site.Building != "great-camp" {
		t.Fatalf("主格该换 great-camp：%s", site.Building)
	}
	if site.FirstAnnex() == nil {
		t.Fatal("附格该保住")
	}
	if site.StartedAt == nil || *site.StartedAt != 100000 {
		t.Errorf("该进 3 格工地：%+v", site.StartedAt)
	}
	if c := h.chronicleNow(); c.FoundedAt == nil || *c.FoundedAt != 100000 {
		t.Errorf("镇志 foundedAt 没记：%+v", c.FoundedAt)
	}
	if exp := h.experienceNow(); exp.State.Age != 3 || exp.State.Value != 0 {
		t.Errorf("该清零进 AGE III：%+v", exp.State)
	}
	got := h.storageNow().Camp
	if got.Wood != 500-300 || got.Stone != 500-80 || got.Food != 500-400 || got.Plank != 500-80 {
		t.Errorf("扣费不对：%+v", got)
	}
	if n := len(h.villagersNow()); n != 8+sim.CampUpgradePop {
		t.Errorf("人数 %d ≠ %d", n, 8+sim.CampUpgradePop)
	}
}

// TestUpgradeGreatCampBlocked 条件不满足都当没点：经验不满 / 资源不够。
func TestUpgradeGreatCampBlocked(t *testing.T) {
	yes := true
	// 经验不满
	short := newUpgradeHarness(t, 100000, sim.ExperienceMax-1, sim.ResourceStock{Wood: 500, Stone: 500, Food: 500})
	short.input.UpgradeGreatCamp = &yes
	short.rt.Tick(ecs.NewSchedule(UpgradeGreatCamp))
	if short.sitesNow()[0].Building != "grand-camp" {
		t.Error("经验不满不该建镇")
	}
	// 资源不够
	poor := newUpgradeHarness(t, 100000, sim.ExperienceMax, sim.ResourceStock{Wood: 500, Stone: 500, Food: 100})
	poor.input.UpgradeGreatCamp = &yes
	poor.rt.Tick(ecs.NewSchedule(UpgradeGreatCamp))
	if poor.sitesNow()[0].Building != "grand-camp" {
		t.Error("资源不够不该建镇")
	}
	if c := poor.chronicleNow(); c.FoundedAt != nil {
		t.Error("不该记 foundedAt")
	}
}
