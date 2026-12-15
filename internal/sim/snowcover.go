package sim

// snowcover.go（TS core/snowCover 1:1）：积雪覆盖——下雪天逐件给树、石、铁矿盖雪。
// 雪量是「盖雪件数占总数的比例」，每游戏整点按天气步进；盖哪件由 seed+年+种类+世界位置哈希决定，
// 生长中的幼林不参与、黏土不参与。

// SnowCoverKind 是参与盖雪的件种类：树 / 石 / 铁矿（黏土不参与）。
type SnowCoverKind = string

// SnowCoverItem 是一件盖雪判定点：世界位置与豁免标。
type SnowCoverItem struct {
	X     float64 `json:"x"`
	Z     float64 `json:"z"`
	Young bool    `json:"young,omitempty"`
}

// SnowCoverStamp 是盖雪上下文：地图种子、当前年份与雪量。
type SnowCoverStamp struct {
	Seed  uint32  `json:"seed"`
	Year  int     `json:"year"`
	Level float64 `json:"level"`
}

// SnowCoverState 是积雪状态：盖雪件数占比与上一次结算整点（入档）。
type SnowCoverState struct {
	Level  float64 `json:"level"`
	HourAt float64 `json:"hourAt"`
}

const snowCoverSalt uint32 = 17491

var snowKindIndex = map[SnowCoverKind]uint32{"tree": 0, "rock": 1, "iron": 2}

// StepSnowLevel 是一个游戏整点的雪量步进：下雪积、其余天气化；封顶与归零都不越界。
func StepSnowLevel(level float64, snowing bool) float64 {
	if snowing {
		return minFloat(SnowMax, level+SnowAccumPerHour)
	}
	return maxFloat(0, level-SnowMeltPerHour)
}

// SnowCoveredAt 是一件盖不盖雪：幼林不参与，其余按哈希序 < 雪量判（hash == level 不盖）。
func SnowCoveredAt(stamp SnowCoverStamp, kind SnowCoverKind, item SnowCoverItem) bool {
	if item.Young || stamp.Level <= 0 {
		return false
	}
	idx, ok := snowKindIndex[kind]
	if !ok {
		return false
	}
	roll := HashUnit(
		MixSeed(
			stamp.Seed,
			snowCoverSalt,
			uint32(stamp.Year),
			idx,
			u32(int64(jsRound(item.X*256))),
			u32(int64(jsRound(item.Z*256))),
		),
		snowCoverSalt,
	)
	return roll < stamp.Level
}

func minFloat(a, b float64) float64 {
	if a < b {
		return a
	}
	return b
}

func maxFloat(a, b float64) float64 {
	if a > b {
		return a
	}
	return b
}
