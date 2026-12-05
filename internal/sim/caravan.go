package sim

import (
	"math"
	"slices"
)

// caravan.go（TS core/caravan 1:1）：商队的年度行程——春天 D2 10:00 从商队出现点
// 进岛、走到市场边歇脚，出场当天 18:00 扎营，秋天 D4 16:00 收摊走回出现点消失。
// 市场是春 / 夏落成的，落成次日 10:00 补一场（次日入秋不补）；秋 / 冬落成今年不来。
// 行程只存「年 + 出场时刻 + 落脚格 + 路线」，走到哪一步一律按游戏时刻现算——
// 读档不跳格，停暂停走都跟世界时钟一致。落脚格按「地图种子 + 年份」抽，
// 同一年定死，年年可以不同。只产出数据，不依赖 three / DOM。

// CaravanTrip 是一次来访的行程：出场时刻与路线定死，走到哪一步按时刻现算。
type CaravanTrip struct {
	Year int `json:"year"`
	// StartAt 是出场时刻（游戏秒）：常规春 D2 10:00，补场是落成次日 10:00。
	StartAt float64 `json:"startAt"`
	// Target 是落脚格：市场边那一格。
	Target TileCoord `json:"target"`
	// Route 是路线：出现点 → 落脚格的格子串（含两端）。
	Route []TileCoord `json:"route"`
}

// CaravanStage 是商队在场的四段：走去程 / 歇脚 / 扎营 / 走回程。
type CaravanStage = string

// caravanSeasonIndexOf 是季名在 SeasonOrder 里的序号；没登记交回 -1（同 TS indexOf）。
func caravanSeasonIndexOf(season SeasonKind) int {
	for index, item := range SeasonOrder {
		if item == season {
			return index
		}
	}
	return -1
}

// GameSecondsOf 是某年某季某日某点的游戏总秒数。
func GameSecondsOf(year int, season SeasonKind, day int, hour float64) float64 {
	dayIndex := float64(year-1)*float64(len(SeasonOrder))*float64(DaysPerSeason) +
		float64(caravanSeasonIndexOf(season))*float64(DaysPerSeason) +
		float64(day-1)
	return dayIndex*float64(DayGameSeconds) + hour*3600
}

// CaravanStartAt 是这一年商队的出场时刻；false = 今年不来。
// 春 D2 10:00 前落成的走常规场；春 / 夏落成但晚于出场的，落成次日 10:00 补一场
// （次日入秋就不补）；秋 / 冬落成今年不来。
func CaravanStartAt(year int, placedAt float64) (float64, bool) {
	regular := GameSecondsOf(year, CaravanArrive.Season, CaravanArrive.Day, float64(CaravanArrive.Hour))
	placed := CalendarAt(placedAt)
	if placed.Year > year {
		return 0, false
	}
	if placed.Year < year || placedAt <= regular {
		return regular, true
	}
	if placed.Season == "autumn" || placed.Season == "winter" {
		return 0, false
	}
	makeup := math.Floor(placedAt/float64(DayGameSeconds))*float64(DayGameSeconds) +
		float64(DayGameSeconds) +
		float64(CaravanArrive.Hour)*3600
	// 商队只在春 / 夏进场：夏天最后一天落成的，次日已入秋，今年不补
	season := CalendarAt(makeup).Season
	if season == "spring" || season == "summer" {
		return makeup, true
	}
	return 0, false
}

// walkSecondsOf 是一次行程走一趟能要多少游戏秒：按格数算，来回一样长。
func walkSecondsOf(trip CaravanTrip) float64 {
	return math.Max(float64(len(trip.Route)-1), 0) * CaravanTileGameSeconds
}

// caravanCampAt 是扎营时刻：出场当天 18:00。
func caravanCampAt(trip CaravanTrip) float64 {
	return math.Floor(trip.StartAt/float64(DayGameSeconds))*float64(DayGameSeconds) +
		float64(CaravanCampHour)*3600
}

// CaravanDepartAt 是收摊时刻：秋 D4 16:00。
func CaravanDepartAt(trip CaravanTrip) float64 {
	return GameSecondsOf(trip.Year, CaravanDepart.Season, CaravanDepart.Day, float64(CaravanDepart.Hour))
}

// CaravanEndAt 是回到出现点、整队消失的时刻。
func CaravanEndAt(trip CaravanTrip) float64 {
	return CaravanDepartAt(trip) + walkSecondsOf(trip)
}

// CaravanVisitAt 是这一刻商队走到哪一段：出场后走去程 → 歇脚 → 扎营 → 收摊回程；
// 两头都是空窗（ok = false）。18:00 还在路上就走到再扎营；进度去程涨、回程落，0~1。
func CaravanVisitAt(seconds float64, trip CaravanTrip) (stage CaravanStage, progress float64, ok bool) {
	walk := walkSecondsOf(trip)
	arriveAt := trip.StartAt + walk
	departAt := CaravanDepartAt(trip)
	if seconds < trip.StartAt {
		return "", 0, false
	}
	if seconds < arriveAt {
		if walk > 0 {
			return "walking", (seconds - trip.StartAt) / walk, true
		}
		return "walking", 1, true
	}
	if seconds < caravanCampAt(trip) {
		return "resting", 1, true
	}
	if seconds < departAt {
		return "camped", 1, true
	}
	if seconds < departAt+walk {
		divisor := walk
		if divisor == 0 {
			divisor = 1
		}
		return "returning", 1 - (seconds-departAt)/divisor, true
	}
	return "", 0, false
}

// CaravanRestTileOf 是落脚格：市场六邻里走得过、没被占的一格，按「地图种子 +
// 年份」抽——同一年永远同一格，年年可以不同。六邻都站不下就退二环；二环也没有
// 就交回 false（今年在市场边上没处落脚）。taken 是站着东西的格（田 / 旗标），
// sites 是工地（含附属格）：六邻本来不许盖建筑，田却可能长过来，退二环时工地
// 也会进候选。
func CaravanRestTileOf(market TileCoord, tiles *TileMap, seed uint32, year int, taken []TileCoord, sites []BuildSite) (TileCoord, bool) {
	// 距离恰为 distance 的一圈格子（BFS 第 N 层），按行 / 列序排
	ring := func(distance int) []TileCoord {
		seen := map[string]struct{}{TileKey(market): {}}
		frontier := []TileCoord{market}
		for step := 0; step < distance; step++ {
			next := []TileCoord{}
			for _, cell := range frontier {
				for _, around := range Neighbors(cell.Col, cell.Row) {
					key := TileKey(around)
					if _, ok := seen[key]; ok {
						continue
					}
					seen[key] = struct{}{}
					next = append(next, around)
				}
			}
			frontier = next
		}
		slices.SortStableFunc(frontier, func(a, b TileCoord) int {
			if a.Row != b.Row {
				return a.Row - b.Row
			}
			return a.Col - b.Col
		})
		return frontier
	}
	eligible := func(distance int) []TileCoord {
		var out []TileCoord
		for _, coord := range ring(distance) {
			tile, _ := tiles.Get(coord)
			if !IsWalkable(tile) {
				continue
			}
			if SiteCovers(sites, coord) {
				continue
			}
			takenHere := false
			for _, field := range taken {
				if SameCoord(&field, &coord) {
					takenHere = true
					break
				}
			}
			if takenHere {
				continue
			}
			out = append(out, coord)
		}
		return out
	}
	near := eligible(1)
	candidates := near
	if len(near) == 0 {
		candidates = eligible(2)
	}
	if len(candidates) == 0 {
		return TileCoord{}, false
	}
	unit := HashUnit(MixSeed(seed, u32(int64(year))), Fnv1a("caravan-rest"))
	index := int(math.Floor(unit*float64(len(candidates)))) % len(candidates)
	return candidates[index], true
}

// CaravanSpotOf 是路线上的位置与朝向：progress 0~1 沿格心连线走，回程反着走。
// 朝向按当地一段的走向给，转角不抹圆——队形整体跟着转。
func CaravanSpotOf(route []TileCoord, progress float64, returning bool) (pos HexPoint, yaw float64) {
	points := make([]HexPoint, 0, len(route))
	for _, coord := range route {
		points = append(points, TileCenter(coord.Col, coord.Row))
	}
	first := HexPoint{}
	if len(points) > 0 {
		first = points[0]
	}
	if len(points) < 2 {
		return first, 0
	}
	t := math.Min(math.Max(progress, 0), 1) * float64(len(points)-1)
	index := int(math.Floor(t))
	if index > len(points)-2 {
		index = len(points) - 2
	}
	frac := t - float64(index)
	a := points[index]
	b := points[index+1]
	dx := b.X - a.X
	dz := b.Z - a.Z
	if returning {
		dx = a.X - b.X
		dz = a.Z - b.Z
	}
	return HexPoint{
		X: a.X + (b.X-a.X)*frac,
		Z: a.Z + (b.Z-a.Z)*frac,
	}, math.Atan2(dx, dz)
}
