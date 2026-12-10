package sim

import (
	"math"
)

// 石滩（TS core/hex/terrainStone 1:1）：落 3 片石滩，片心岩床、其余砾石边。

// 石滩调参区。
const (
	StonePatchCount = 3 // 固定 3 处
	StonePatchMin   = 3 // 每片格数下限
)

// StoneCenterDistanceSteps 是片心间距的放宽梯度。
var StoneCenterDistanceSteps = []int{7, 6, 5, 4}

// 石滩各域盐值。
const (
	StoneCountSalt   = 0x510e527f
	StoneCenterSalt  = 0x243f6a88
	StoneGrowSalt    = 0xb7e15162
	StoneSpeckleSalt = 0xdeadbeef
)

// growStonePatch 从片心长出一片石滩（每步从 frontier 挑分数最低的格子）。
func growStonePatch(frame TileFrame, land *ordSet, terrain *ordMap[Terrain], blocked *ordSet, center TileCoord, target int, seed uint32) *ordSet {
	// 石滩只吃空地：密林与水格不选、也不作为邻居扩展
	usable := func(key int32) bool {
		value, _ := terrain.get(key)
		return land.has2(key) && !blocked.has2(key) && value != TerrainForest && !IsWaterTerrain(value)
	}
	selected := newOrdSet()
	frontier := newOrdSet()
	var add func(tile TileCoord)
	add = func(tile TileCoord) {
		key := LocalKey(frame, tile.Col, tile.Row)
		if !usable(key) || selected.has2(key) {
			return
		}
		selected.add(key)
		for _, n := range Neighbors(tile.Col, tile.Row) {
			if !InFrame(frame, n.Col, n.Row) {
				continue
			}
			nKey := LocalKey(frame, n.Col, n.Row)
			if !usable(nKey) || selected.has2(nKey) {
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
			noise := ValueNoise(float64(tile.Col)*0.52+4.1, float64(tile.Row)*0.52+7.3, (seed ^ StoneGrowSalt))
			speckle := Hash2(uint32(tile.Col), uint32(tile.Row), (seed ^ StoneSpeckleSalt))
			score := distance + (noise-0.5)*1.1 + (speckle-0.5)*0.35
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

// CarveStones 在陆地上落 3 片石滩（盖过已有绿地）；返回片心列表。
func CarveStones(frame TileFrame, tiles []TileCoord, land *ordSet, terrain *ordMap[Terrain], seed uint32, profile TerrainProfile) []TileCoord {
	if len(tiles) < profile.StoneTiles[0] {
		return nil
	}

	minTiles, maxTiles := profile.StoneTiles[0], profile.StoneTiles[1]
	total := minTiles + int(math.Floor(HashUnit(seed, StoneCountSalt)*float64(maxTiles-minTiles+1)))
	// 目标格数按片均分，余数给前列
	base := total / StonePatchCount
	extra := total % StonePatchCount
	targets := make([]int, StonePatchCount)
	for index := range targets {
		targets[index] = base
		if index < extra {
			targets[index]++
		}
	}

	// 不是密林、不是水的空地
	open := filterTiles(tiles, func(tile TileCoord) bool {
		value, _ := terrain.get(LocalKey(frame, tile.Col, tile.Row))
		return value != TerrainForest && !IsWaterTerrain(value)
	})
	// 优先内部格（≥4 个陆地邻居）
	interior := filterTiles(open, func(tile TileCoord) bool {
		return LandNeighborCount(frame, land, tile) >= 4
	})
	pool := open
	if len(interior) >= StonePatchCount {
		pool = interior
	}
	candidates := Shuffle(pool, Mulberry32(MixSeed(seed, StoneCenterSalt)))

	blocked := newOrdSet()
	var centers []TileCoord

	for _, target := range targets {
		var placed *ordSet
		var placedCenter TileCoord

		// 目标格数逐格下调到下限；间距逐级放宽；都不行就少一片
		for size := target; size >= StonePatchMin && placed == nil; size-- {
			for _, minDistance := range StoneCenterDistanceSteps {
				for _, center := range candidates {
					centerKey := LocalKey(frame, center.Col, center.Row)
					if blocked.has2(centerKey) {
						continue
					}
					tooClose := false
					for _, chosen := range centers {
						if HexDistance(chosen, center) < minDistance {
							tooClose = true
							break
						}
					}
					if tooClose {
						continue
					}
					patch := growStonePatch(frame, land, terrain, blocked, center, size, seed)
					if patch.len() < size {
						continue
					}
					placed = patch
					placedCenter = center
					break
				}
				if placed != nil {
					break
				}
			}
		}

		if placed == nil {
			continue
		}
		centers = append(centers, placedCenter)
		for _, key := range placed.iter() {
			coord := DecodeLocalKey(frame, key)
			distance := HexDistance(placedCenter, coord)
			if distance == 0 {
				terrain.set(key, TerrainRocky)
			} else {
				terrain.set(key, TerrainGravel)
			}
			blocked.add(key)
		}
		// 留一格空隙：两片石滩之间至少隔一格绿地
		for _, key := range placed.iter() {
			coord := DecodeLocalKey(frame, key)
			for _, n := range Neighbors(coord.Col, coord.Row) {
				if InFrame(frame, n.Col, n.Row) {
					blocked.add(LocalKey(frame, n.Col, n.Row))
				}
			}
		}
	}

	return centers
}
