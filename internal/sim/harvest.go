package sim

import (
	"math"
	"slices"
)

// 采集（TS core/hex/harvest 1:1）：生产建筑在服务范围里挑一格目标，按钟点速率往里加产量，采完一格就换下一格。
//
// 伐木场 / 采石场 / 渔场共用一个循环，差别只在 GatherSpecs 里那份规格：
// 采什么资源、挑哪一格（近的 / 最多的）、这一格有多少点、工作 / 空闲速率、采完怎么改世界。
//
// 全是纯函数：世界系统每帧把新的「场子状态 / 格子表 / 树石 / 鱼」一起交进来，
// 再把变了的那几份写回去。时间按游戏时钟分档，跨档时分段累加。

// SiteHarvest 是一座生产建筑的采集状态：目标格、这一格已采多少、场里存了多少。
type SiteHarvest struct {
	Camp TileCoord `json:"camp"`
	// Target 是目标格；null = 没在采。
	Target *TileCoord `json:"target"`
	// TargetAmount 是目标格的总量，挑中时算一次。
	TargetAmount float64 `json:"targetAmount"`
	// Taken 是目标格已采多少点。
	Taken float64 `json:"taken"`
	// Stored 是场里存了多少点（不交给资源栏）。
	Stored float64 `json:"stored"`
	// SendAt 是下一次发车的门槛（一车..一车+2 里挑）；旧档没有这个字段，按一车量读。
	SendAt *float64 `json:"sendAt,omitempty"`
	// LastAt 是上次结算的游戏秒：满仓时也往前推，不把停采的时间补成产量。
	LastAt float64 `json:"lastAt"`
}

// GatherWorld 是采集能碰到的那份世界：格子、树石、鱼。采完一格只改其中一份。
// （纯内部流转，不进存档。）
type GatherWorld struct {
	Tiles *TileMap
	Props *MapProps
	Fish  *ordMap[FishStock]
	// Frame 是 Go 侧补字段：fish 表用帧内局部键（见 fish.go），TS 用 tileKey 字符串——记录偏差即可。
	Frame TileFrame
	// Frozen 是湖面冻住了：勾了 pausesWhenFrozen 的场子这一帧不采。
	Frozen bool
}

// GatherSpec 是一种生产建筑的采集规格。
type GatherSpec struct {
	// Resource 是采出来的是哪种资源。
	Resource string
	// WorkHours 是工作时段：这一段按 WorkSeconds 速度采，其余按 IdleSeconds。
	WorkHours WorkHours
	// WorkSeconds / IdleSeconds 是工作时段 / 非工作时段各多少游戏秒 1 点。
	WorkSeconds float64
	IdleSeconds float64
	// Order 是挑哪一格："nearest" 由近到远（木 / 石）、"fullest" 剩得最多（鱼）。
	Order string
	// PausesWhenFrozen 是冬天湖面冻住时停产：只有渔场写 true。
	PausesWhenFrozen bool
	// Exhaustible 是这一格采完不会再长：范围里挑不到目标就是这一带采空了；鱼会回补，不写。
	Exhaustible bool
	// IsTarget 是这一格还能不能采：树石看元素，鱼看存量 > 0。
	IsTarget func(world GatherWorld, coord TileCoord) bool
	// AmountOf 是这一格有多少点。
	AmountOf func(world GatherWorld, coord TileCoord) float64
	// WithoutTarget 是采完一格：树石抹掉元素与活物，鱼把存量写 0、恢复从这一刻起算。
	WithoutTarget func(world GatherWorld, coord TileCoord, now float64) GatherWorld
}

// ProcessTiming 是计时三件套：采集与锯木厂加工共用一份「多少秒一点」的口径。
type ProcessTiming struct {
	WorkHours        WorkHours
	WorkSeconds      float64
	IdleSeconds      float64
	PausesWhenFrozen bool
}

// FishOf 是这一格的鱼：没这一格就是 0。
func FishOf(world GatherWorld, coord TileCoord) float64 {
	stock, ok := world.Fish.get(LocalKey(world.Frame, coord.Col, coord.Row))
	if !ok {
		return 0
	}
	return float64(stock.Current)
}

// LumberGather 是伐木场与它升级后的 timber camp 共用的采集规格。
var LumberGather = GatherSpec{
	Resource:    "wood",
	WorkHours:   WorkHoursOf("lumber-camp"),
	WorkSeconds: LumberGatherGameSecondsWork,
	IdleSeconds: LumberGatherGameSecondsIdle,
	Order:       "nearest",
	Exhaustible: true,
	IsTarget: func(world GatherWorld, coord TileCoord) bool {
		tile, _ := world.Tiles.Get(coord)
		return IsForestElement(tile.Element)
	},
	AmountOf: func(world GatherWorld, coord TileCoord) float64 { return float64(TileWoodOf(world.Props, coord)) },
	WithoutTarget: func(world GatherWorld, coord TileCoord, now float64) GatherWorld {
		world.Tiles = world.Tiles.WithoutElement(coord)
		world.Props = WithoutTrees(world.Props, coord)
		return world
	},
}

// QuarryGather 是采石场与它升级后的石料场共用的采集规格。
var QuarryGather = GatherSpec{
	Resource:    "stone",
	WorkHours:   WorkHoursOf("quarry"),
	WorkSeconds: QuarryGatherGameSecondsWork,
	IdleSeconds: QuarryGatherGameSecondsIdle,
	Order:       "nearest",
	Exhaustible: true,
	IsTarget: func(world GatherWorld, coord TileCoord) bool {
		tile, _ := world.Tiles.Get(coord)
		return IsStoneElement(tile.Element)
	},
	AmountOf: func(world GatherWorld, coord TileCoord) float64 { return float64(TileStoneOf(world.Props, coord)) },
	WithoutTarget: func(world GatherWorld, coord TileCoord, now float64) GatherWorld {
		world.Tiles = world.Tiles.WithoutElement(coord)
		world.Props = WithoutRocks(world.Props, coord)
		return world
	},
}

// GatherSpecs 是按建筑查规格：营地、仓库、居住营地不采集。
var GatherSpecs = map[string]GatherSpec{
	"lumber-camp": LumberGather,
	"timber-camp": LumberGather,
	"quarry":      QuarryGather,
	"stone-yard":  QuarryGather,
	"iron-mine": {
		Resource:    "metal",
		WorkHours:   WorkHoursOf("iron-mine"),
		WorkSeconds: QuarryGatherGameSecondsWork,
		IdleSeconds: QuarryGatherGameSecondsIdle,
		Order:       "nearest",
		Exhaustible: true,
		IsTarget: func(world GatherWorld, coord TileCoord) bool {
			tile, _ := world.Tiles.Get(coord)
			return IsIronOreElement(tile.Element)
		},
		AmountOf: func(world GatherWorld, coord TileCoord) float64 {
			if deposit := TileDepositOf(world.Props, coord); deposit != nil {
				return float64(deposit.Amount)
			}
			return 0
		},
		WithoutTarget: func(world GatherWorld, coord TileCoord, now float64) GatherWorld {
			world.Tiles = world.Tiles.WithoutElement(coord)
			world.Props = WithoutDeposits(world.Props, coord)
			return world
		},
	},
	"clay-pit": {
		Resource:    "clay",
		WorkHours:   WorkHoursOf("clay-pit"),
		WorkSeconds: LumberGatherGameSecondsWork,
		IdleSeconds: LumberGatherGameSecondsIdle,
		Order:       "nearest",
		Exhaustible: true,
		IsTarget: func(world GatherWorld, coord TileCoord) bool {
			tile, _ := world.Tiles.Get(coord)
			return IsClayElement(tile.Element)
		},
		AmountOf: func(world GatherWorld, coord TileCoord) float64 {
			if deposit := TileDepositOf(world.Props, coord); deposit != nil {
				return float64(deposit.Amount)
			}
			return 0
		},
		WithoutTarget: func(world GatherWorld, coord TileCoord, now float64) GatherWorld {
			world.Tiles = world.Tiles.WithoutElement(coord)
			world.Props = WithoutDeposits(world.Props, coord)
			return world
		},
	},
	"fishery": {
		Resource:         "fish",
		WorkHours:        WorkHoursOf("fishery"),
		WorkSeconds:      FisheryGatherGameSecondsWork,
		IdleSeconds:      FisheryGatherGameSecondsIdle,
		Order:            "fullest",
		PausesWhenFrozen: true,
		// 湖本身一直都在，捞空的只是鱼少到 0，恢复后又进候选；冻住时挑不到目标
		IsTarget: func(world GatherWorld, coord TileCoord) bool {
			if world.Frozen {
				return false
			}
			tile, _ := world.Tiles.Get(coord)
			return IsWaterTerrain(tile.Terrain) && FishOf(world, coord) > 0
		},
		AmountOf: FishOf,
		WithoutTarget: func(world GatherWorld, coord TileCoord, now float64) GatherWorld {
			world.Fish = EmptiedFish(world.Fish, world.Frame, coord, now)
			return world
		},
	},
}

// HarvestStep 是结算一帧的结果：状态与世界哪份没变就原样交回。
type HarvestStep struct {
	Harvest SiteHarvest
	World   GatherWorld
}

// gatherTimingOf 抽出采集规格里的计时三件套（TS 靠结构化子类型直接传 spec）。
func gatherTimingOf(spec GatherSpec) ProcessTiming {
	return GatherTimingOf(spec)
}

// GatherTimingOf 是 GatherSpec 计时三件套的导出入口（world 的趋势事实用）。
func GatherTimingOf(spec GatherSpec) ProcessTiming {
	return ProcessTiming{
		WorkHours:        spec.WorkHours,
		WorkSeconds:      spec.WorkSeconds,
		IdleSeconds:      spec.IdleSeconds,
		PausesWhenFrozen: spec.PausesWhenFrozen,
	}
}

// GatherRateAt 是这个钟点下每游戏秒采多少点：工作时段按工作速度、其余按空闲速度。
func GatherRateAt(spec ProcessTiming, hours int) float64 {
	if IsWorkHour(hours, spec.WorkHours) {
		return 1 / spec.WorkSeconds
	}
	return 1 / spec.IdleSeconds
}

// harvestNextSeasonSwitch 是下一次换季的绝对游戏秒。
// 撞名表：TS nextSeasonSwitch → harvestNextSeasonSwitch。
func harvestNextSeasonSwitch(seconds float64) float64 {
	season := float64(DaysPerSeason * DayGameSeconds)
	return (math.Floor(seconds/season) + 1) * season
}

// GatherPointsBetween 从 from 到 to 采到多少点：工作 / 非工作时段按各自速率累加；
// 会停产的场子跨换季时把冬天那几段跳过。
func GatherPointsBetween(spec ProcessTiming, from, to, rate float64) float64 {
	if !(to > from) {
		return 0
	}
	cursor := from
	points := 0.0
	for cursor < to {
		end := math.Min(to, harvestNextSeasonSwitch(cursor))
		frozen := spec.PausesWhenFrozen && IsFrozenSeason(CalendarAt(cursor).Season)
		if !frozen {
			work := WorkSecondsBetween(cursor, end, spec.WorkHours)
			points += work/spec.WorkSeconds + (end-cursor-work)/spec.IdleSeconds
		}
		cursor = end
	}
	return points * rate
}

// StonePitTiming 是采石坑的挖石节奏：一格石头地形按一般采石的 1/15 挖，跟采石场同一批工作时段。
var StonePitTiming = ProcessTiming{
	WorkHours:   WorkHoursOf("quarry"),
	WorkSeconds: QuarryGatherGameSecondsWork * STONE_PIT_FRACTION,
	IdleSeconds: QuarryGatherGameSecondsIdle * STONE_PIT_FRACTION,
}

// StonePitTiles 是覆盖里的石头地形格数：rocky / gravel 都算。
func StonePitTiles(tiles *TileMap, camp TileCoord, radius int) int {
	count := 0
	for _, coord := range CoverageCells(camp, radius, tiles) {
		tile, _ := tiles.Get(coord)
		if IsStoneTerrain(tile.Terrain) {
			count++
		}
	}
	return count
}

// StonePitPerHour 是采石坑每游戏小时挖多少石头（工作时段的速率）。
func StonePitPerHour(tiles *TileMap, camp TileCoord, radius int) float64 {
	return float64(StonePitTiles(tiles, camp, radius)) * 3600 / StonePitTiming.WorkSeconds
}

// StonePitGain 是采石坑从 from 到 to 凭空挖出来的石头：按地形格数 × 每格 1/15，满仓封顶。
func StonePitGain(tiles *TileMap, camp TileCoord, radius int, from, to, stored, rate float64) float64 {
	return math.Min(
		GatherPointsBetween(StonePitTiming, from, to, float64(StonePitTiles(tiles, camp, radius))*rate),
		GatherCapacity-stored,
	)
}

// NoClaims 是没有别座场子占格时的空集合。
var NoClaims = map[string]struct{}{}

// NextGatherTile 是范围里该采的那一格：nearest 由近到远（同距按 row、再按 col），
// fullest 剩得最多（并列再按距离、row、col）。
// 采完的树石格在格子表里已经没有目标元素，捞空的湖鱼是 0，都自然进不了候选；
// 别座场子这一帧占着的格子（claimed）也不进候选 —— 一格只归一座场子采。
func NextGatherTile(camp TileCoord, spec GatherSpec, world GatherWorld, radius int, claimed map[string]struct{}) (TileCoord, bool) {
	var cells []TileCoord
	for _, cell := range CoverageCells(camp, radius, world.Tiles) {
		if !spec.IsTarget(world, cell) {
			continue
		}
		if _, ok := claimed[TileKey(cell)]; ok {
			continue
		}
		cells = append(cells, cell)
	}
	if len(cells) == 0 {
		return TileCoord{}, false
	}
	type scoredTile struct {
		cell     TileCoord
		amount   float64
		distance int
	}
	scored := make([]scoredTile, 0, len(cells))
	for _, cell := range cells {
		amount := 0.0
		if spec.Order == "fullest" {
			amount = spec.AmountOf(world, cell)
		}
		scored = append(scored, scoredTile{cell: cell, amount: amount, distance: HexDistance(camp, cell)})
	}
	slices.SortStableFunc(scored, func(a, b scoredTile) int {
		if a.amount != b.amount {
			if a.amount > b.amount {
				return -1
			}
			return 1
		}
		if a.distance != b.distance {
			return a.distance - b.distance
		}
		if a.cell.Row != b.cell.Row {
			return a.cell.Row - b.cell.Row
		}
		return a.cell.Col - b.cell.Col
	})
	return scored[0].cell, true
}

// GatherResource 是结算一帧：目标没了就重挑，按当时钟点加产量，采满一格就改世界并换下一格。
//
// claimed 是这一帧已经归别座场子的格子：自己的目标被占了也当没了，丢掉进度重挑。
// taken / stored 保留小数，界面按整数显示；满仓时目标与 taken 原样留着，
// 等有搬运时再接着采。这一刻什么都没变（同一时刻的重复结算）就原样交回同一份状态。
func GatherResource(harvest SiteHarvest, spec GatherSpec, world GatherWorld, now float64, radius int, claimed map[string]struct{}, rate float64) HarvestStep {
	current := world
	target := harvest.Target
	targetAmount := harvest.TargetAmount
	taken := harvest.Taken
	stored := harvest.Stored

	// 目标被另一座场子先采掉 / 占着了：丢掉进度重挑
	if target != nil {
		if _, ok := claimed[TileKey(*target)]; ok || !spec.IsTarget(current, *target) {
			target = nil
		}
	}
	if target == nil {
		if next, ok := NextGatherTile(harvest.Camp, spec, current, radius, claimed); ok {
			picked := next
			target = &picked
			targetAmount = spec.AmountOf(current, next)
		} else {
			target = nil
			targetAmount = 0
		}
		taken = 0
	}

	if target != nil && stored < GatherCapacity {
		gain := math.Min(
			math.Min(GatherPointsBetween(gatherTimingOf(spec), harvest.LastAt, now, rate), targetAmount-taken),
			GatherCapacity-stored,
		)
		taken += gain
		stored += gain
	}

	if target != nil && targetAmount > 0 && taken >= targetAmount-1e-9 {
		current = spec.WithoutTarget(current, *target, now)
		// 立刻挑下一格：这一帧交回的世界已经是采完之后的样子
		if next, ok := NextGatherTile(harvest.Camp, spec, current, radius, claimed); ok {
			picked := next
			target = &picked
			targetAmount = spec.AmountOf(current, next)
		} else {
			target = nil
			targetAmount = 0
		}
		taken = 0
	}

	// TS target === harvest.target 是引用恒等；Go 值语义下用坐标相等（重挑必换格，见上）
	unchanged := now == harvest.LastAt &&
		SameCoord(target, harvest.Target) &&
		targetAmount == harvest.TargetAmount &&
		taken == harvest.Taken &&
		stored == harvest.Stored
	// TS { ...harvest, target, targetAmount, taken, stored, lastAt: now }
	next := harvest
	if !unchanged {
		next = SiteHarvest{
			Camp:         harvest.Camp,
			Target:       target,
			TargetAmount: targetAmount,
			Taken:        taken,
			Stored:       stored,
			SendAt:       harvest.SendAt,
			LastAt:       now,
		}
	}
	return HarvestStep{Harvest: next, World: current}
}

// IsHarvestFull 是满仓了没有：界面据此挂常驻气泡。
func IsHarvestFull(harvest SiteHarvest) bool {
	return harvest.Stored >= GatherCapacity
}

// IsHarvestExhausted 是这一带已经采空了没有：只有不会再生的场子挑不到目标才算；鱼会回补。
func IsHarvestExhausted(spec GatherSpec, harvest SiteHarvest) bool {
	return spec.Exhaustible && harvest.Target == nil
}
