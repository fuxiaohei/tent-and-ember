package sim

import (
	"math"
	"slices"
)

// 内湖（TS core/hex/terrainLake 1:1）：在陆地内部挖 2~3 片湖，按离岸环数分深浅。

// 湖泊调参区。
const (
	LakePatchMin      = 8  // 单片最小格数
	LakeTilesPerPiece = 14 // 每片目标格数（算片数用）
	LakePatchMinCount = 2
	LakePatchMax      = 3

	LakeCenterDistance = 6   // 湖心最小间距
	LakeCompactMin     = 2.5 // 形状闸：每格平均水邻居数

	LakeDeepStep0 = 0.5 // 环 1 深水概率
	LakeDeepStep1 = 0.8 // 环 2
)

// LakeCenterAttempts 是湖心尝试次数（第一片 / 后续片）。
var LakeCenterAttempts = [2]int{24, 16}

// 湖泊各域盐值。
const (
	LakeCountSalt        = 0x452821e6
	LakeCenterSalt       = 0xb5470917
	LakeSplitSalt        = 0x1f83d9ab
	LakeSecondCenterSalt = 0x5be0cd19

	LakeAngleSalt   = 0xc19bf174
	LakeSpeckleSalt = 0x9b05688c
	LakeDeepSalt    = 0x8b0e9e75
)

// shoreDistances 是离「本集合边界」的距离：岸边 0，往里逐圈 +1。
func shoreDistances(frame TileFrame, cells *ordSet) *ordMap[int] {
	distance := newOrdMap[int]()
	var queue []int32

	for _, key := range cells.iter() {
		coord := DecodeLocalKey(frame, key)
		shore := false
		for _, n := range Neighbors(coord.Col, coord.Row) {
			if !InFrame(frame, n.Col, n.Row) || !cells.has2(LocalKey(frame, n.Col, n.Row)) {
				shore = true
				break
			}
		}
		if shore {
			distance.set(key, 0)
			queue = append(queue, key)
		}
	}

	for head := 0; head < len(queue); head++ {
		key := queue[head]
		next, _ := distance.get(key)
		next++
		coord := DecodeLocalKey(frame, key)
		for _, n := range Neighbors(coord.Col, coord.Row) {
			if !InFrame(frame, n.Col, n.Row) {
				continue
			}
			nKey := LocalKey(frame, n.Col, n.Row)
			if !cells.has2(nKey) || distance.has(nKey) {
				continue
			}
			distance.set(nKey, next)
			queue = append(queue, nKey)
		}
	}
	return distance
}

// growLake 从湖心长出一块湖（距离 + 角向噪声 − 紧凑项 + 抖动）。
func growLake(frame TileFrame, available *ordSet, center TileCoord, target int, seed uint32) *ordSet {
	selected := newOrdSet()
	frontier := newOrdSet()
	var add func(tile TileCoord)
	add = func(tile TileCoord) {
		key := LocalKey(frame, tile.Col, tile.Row)
		if !available.has2(key) || selected.has2(key) {
			return
		}
		selected.add(key)
		for _, n := range Neighbors(tile.Col, tile.Row) {
			if !InFrame(frame, n.Col, n.Row) {
				continue
			}
			nKey := LocalKey(frame, n.Col, n.Row)
			if !available.has2(nKey) || selected.has2(nKey) {
				continue
			}
			frontier.add(nKey)
		}
	}
	add(center)

	for selected.len() < target && frontier.len() > 0 {
		bestKey := int32(-1)
		bestScore := math.Inf(1)
		for _, key := range frontier.iter() {
			tile := DecodeLocalKey(frame, key)
			distance := float64(HexDistance(center, tile))
			angle := math.Atan2(float64(tile.Row-center.Row), float64(tile.Col-center.Col))
			angular := ValueNoise(
				math.Cos(angle)*2.2+13.7,
				math.Sin(angle)*2.2+7.1,
				(seed ^ LakeAngleSalt),
			)
			speckle := Hash2(uint32(tile.Col), uint32(tile.Row), (seed ^ LakeSpeckleSalt))
			inside := 0
			for _, n := range Neighbors(tile.Col, tile.Row) {
				if selected.has2(LocalKey(frame, n.Col, n.Row)) {
					inside++
				}
			}
			score := distance + (angular-0.5)*1.5 - float64(inside)*0.9 + (speckle-0.5)*0.2
			if score < bestScore {
				bestScore = score
				bestKey = key
			}
		}
		if bestKey < 0 {
			break
		}
		frontier.delete(bestKey)
		add(DecodeLocalKey(frame, bestKey))
	}
	return selected
}

// isCompactLake 判定湖够不够「胖」（圆团 vs 蛇形）。
func isCompactLake(frame TileFrame, lake *ordSet) bool {
	links := 0
	for _, key := range lake.iter() {
		coord := DecodeLocalKey(frame, key)
		for _, n := range Neighbors(coord.Col, coord.Row) {
			if lake.has2(LocalKey(frame, n.Col, n.Row)) {
				links++
			}
		}
	}
	return float64(links) >= float64(lake.len())*LakeCompactMin
}

// blockedLakeCells 是湖外一圈（第二片湖不能贴着第一片）。
func blockedLakeCells(frame TileFrame, lakes []*ordSet) *ordSet {
	blocked := newOrdSet()
	for _, lake := range lakes {
		for _, key := range lake.iter() {
			blocked.add(key)
			coord := DecodeLocalKey(frame, key)
			for _, n := range Neighbors(coord.Col, coord.Row) {
				if InFrame(frame, n.Col, n.Row) {
					blocked.add(LocalKey(frame, n.Col, n.Row))
				}
			}
		}
	}
	return blocked
}

// keepsLandWhole 校验挖掉几片湖后陆地仍是一整块。
func keepsLandWhole(frame TileFrame, land *ordSet, lakes []*ordSet) bool {
	remaining := land.clone()
	for _, lake := range lakes {
		for _, key := range lake.iter() {
			remaining.delete(key)
		}
	}
	return LargestComponent(remaining, frame).len() == remaining.len()
}

// lakeSplitTargets 把总量按 0.4~0.6 的随机份额切给各片。
func lakeSplitTargets(count, total int, seed uint32) []int {
	var targets []int
	remaining := total
	for index := 0; index < count; index++ {
		left := count - index
		if left == 1 {
			targets = append(targets, remaining)
			break
		}
		fraction := 0.4 + HashUnit(seed^imul(uint32(index), 0x9e3779b9), LakeSplitSalt)*0.2
		target := max(
			LakePatchMin,
			min(
				remaining-LakePatchMin*(left-1),
				int(jsRound(float64(remaining)*fraction)),
			),
		)
		targets = append(targets, target)
		remaining -= target
	}
	return targets
}

// deepChance 是环号 → 深水概率。
func deepChance(ring int) float64 {
	switch ring {
	case 0:
		return 0
	case 1:
		return LakeDeepStep0
	case 2:
		return LakeDeepStep1
	}
	return 1
}

// CarveLakes 在陆地上挖 2~3 片内湖，把深浅写进地形。
func CarveLakes(frame TileFrame, land *ordSet, terrain *ordMap[Terrain], seed uint32, profile TerrainProfile) {
	minTiles, maxTiles := profile.LakeTiles[0], profile.LakeTiles[1]
	total := minTiles + int(math.Floor(HashUnit(seed, LakeCountSalt)*float64(maxTiles-minTiles+1)))

	distances := shoreDistances(frame, land)
	var interior []int32
	for _, key := range land.iter() {
		if d, ok := distances.get(key); ok && d >= 2 {
			interior = append(interior, key)
		}
	}
	slices.SortStableFunc(interior, func(a, b int32) int { return int(a - b) })
	if len(interior) < LakePatchMin {
		return
	}
	interiorSet := newOrdSet()
	for _, key := range interior {
		interiorSet.add(key)
	}

	sumCol, sumRow := 0, 0
	for _, key := range land.iter() {
		coord := DecodeLocalKey(frame, key)
		sumCol += coord.Col
		sumRow += coord.Row
	}
	// TS 的重心是浮点格坐标，且直接进 hexDistance（row&1 对小数 ToInt32 截断）。
	centroidCol := float64(sumCol) / float64(land.len())
	centroidRow := float64(sumRow) / float64(land.len())

	type centerCandidate struct {
		key   int32
		tile  TileCoord
		score float64
	}
	var candidates []centerCandidate
	for _, key := range interior {
		tile := DecodeLocalKey(frame, key)
		d, _ := distances.get(key)
		score := float64(d)*1.4 -
			hexDistanceF(float64(tile.Col), float64(tile.Row), centroidCol, centroidRow)*0.35 +
			(Hash2(uint32(tile.Col), uint32(tile.Row), (seed^LakeCenterSalt))-0.5)*2.2
		candidates = append(candidates, centerCandidate{key, tile, score})
	}
	slices.SortStableFunc(candidates, func(a, b centerCandidate) int {
		switch {
		case a.score > b.score: // 降序
			return -1
		case a.score < b.score:
			return 1
		}
		return 0
	})
	firstCandidates := candidates[:min(LakeCenterAttempts[0], len(candidates))]

	count := max(
		LakePatchMinCount,
		min(LakePatchMax, min(
			int(jsRound(float64(total)/LakeTilesPerPiece)),
			total/LakePatchMin,
		)),
	)

	// tryLayout：n 片布局；第一片换湖心重试
	tryLayout := func(pieces int) ([]*ordSet, bool) {
		targets := lakeSplitTargets(pieces, total, seed)
		for _, first := range firstCandidates {
			var placed []*ordSet
			ok := true

			for index := 0; index < pieces && ok; index++ {
				target := targets[index]
				if index == 0 {
					lake := growLake(frame, interiorSet, first.tile, target, seed)
					if lake.len() != target || !isCompactLake(frame, lake) || !keepsLandWhole(frame, land, []*ordSet{lake}) {
						ok = false
						break
					}
					placed = append(placed, lake)
					continue
				}

				blocked := blockedLakeCells(frame, placed)
				available := newOrdSet()
				for _, key := range interior {
					if !blocked.has2(key) {
						available.add(key)
					}
				}
				type secondCandidate struct {
					tile  TileCoord
					gap   int
					score float64
				}
				var ordered []secondCandidate
				for _, key := range interior {
					if blocked.has2(key) {
						continue
					}
					tile := DecodeLocalKey(frame, key)
					gap := int(^uint(0) >> 1) // +Inf
					for _, lake := range placed {
						for _, placedKey := range lake.iter() {
							gap = min(gap, HexDistance(tile, DecodeLocalKey(frame, placedKey)))
						}
					}
					d, _ := distances.get(key)
					score := float64(gap)*0.8 +
						float64(d)*0.4 +
						(Hash2(uint32(tile.Col), uint32(tile.Row), (seed^LakeSecondCenterSalt))-0.5)*2
					ordered = append(ordered, secondCandidate{tile, gap, score})
				}
				ordered = filterSecond(ordered, func(c secondCandidate) bool { return c.gap >= LakeCenterDistance })
				slices.SortStableFunc(ordered, func(a, b secondCandidate) int {
					switch {
					case a.score > b.score:
						return -1
					case a.score < b.score:
						return 1
					}
					return 0
				})

				var done *ordSet
				for _, candidate := range ordered[:min(LakeCenterAttempts[1], len(ordered))] {
					lake := growLake(frame, available, candidate.tile, target, seed)
					if lake.len() != target || !isCompactLake(frame, lake) || !keepsLandWhole(frame, land, append(append([]*ordSet{}, placed...), lake)) {
						continue
					}
					done = lake
					break
				}
				if done == nil {
					ok = false
				} else {
					placed = append(placed, done)
				}
			}

			if ok && len(placed) == pieces {
				return placed, true
			}
		}
		return nil, false
	}

	// 片数凑不齐逐级退片
	for pieces := count; pieces >= 1; pieces-- {
		lakes, ok := tryLayout(pieces)
		if !ok {
			continue
		}
		for _, lake := range lakes {
			rings := shoreDistances(frame, lake)
			deepestKey := int32(-1)
			deepestRing := 0
			deepCount := 0
			for _, key := range lake.iter() {
				ring, _ := rings.get(key)
				chance := deepChance(ring)
				coord := DecodeLocalKey(frame, key)
				deep := chance > 0 && Hash2(uint32(coord.Col), uint32(coord.Row), (seed^LakeDeepSalt)) < chance
				if deep {
					terrain.set(key, TerrainDeepLake)
					deepCount++
				} else {
					terrain.set(key, TerrainLake)
				}
				if deepestKey < 0 || ring > deepestRing {
					deepestKey, deepestRing = key, ring
				}
			}
			// 整片没抽到深水时把最里面那格压成深水
			if deepCount == 0 && deepestKey >= 0 && deepestRing > 0 {
				terrain.set(deepestKey, TerrainDeepLake)
			}
		}
		return
	}
}

func filterSecond[T any](items []T, keep func(T) bool) []T {
	var out []T
	for _, item := range items {
		if keep(item) {
			out = append(out, item)
		}
	}
	return out
}
