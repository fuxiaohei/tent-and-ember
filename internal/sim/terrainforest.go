package sim

import (
	"math"
	"slices"
)

// 林地与光晕（TS core/hex/terrainForest 1:1）：林片中心挑选、小径连接、光晕铺色。

// 林地调参区（密度与构成数量在 balance）。
const (
	CenterDistanceSteps0 = 7 // 林片中心最小间距，凑不满依次放宽
	CenterDistanceSteps1 = 6
	CenterDistanceSteps2 = 5

	LinksPerPatch   = 2  // 每片最多连出几条小径
	MaxLinkDistance = 10 // 超过这个距离不再连线
	MaxLinkPath     = 16 // 小径最长绕行格数

	ForestDenseRadius  = 1.0 // 密林半径基础
	ForestDenseNoise   = 1.3
	ForestSparseRadius = 2.15 // 疏林半径（含小径环）
	ForestSparseNoise  = 1.45

	HaloMeadowThreshold = 2.8 // 光晕评分阈值：低于算 meadow
)

// 林地各域盐值（换任一个等于换一张图）。
const (
	ForestCenterSalt = 0x1f123bb5
	ForestEdgeSalt   = 0x3c6ef372
	ForestPathSalt   = 0x6a09e667
	HaloBlobASalt    = 0x9e3779b9
	HaloBlobBSalt    = 0x51ed270b
	HaloSpeckleSalt  = 0x85ebca6b
)

// CenterDistanceSteps 是林片中心间距的放宽梯度。
var CenterDistanceSteps = []int{CenterDistanceSteps0, CenterDistanceSteps1, CenterDistanceSteps2}

// PlaceCenters 在陆地上选林片中心：优先内部格，随机打散后按最小间距贪心挑。
func PlaceCenters(frame TileFrame, tiles []TileCoord, land *ordSet, seed uint32, profile TerrainProfile) []TileCoord {
	target := max(profile.ForestPatchMin, min(profile.ForestPatchMax, int(jsRound(float64(len(tiles))/profile.ForestPerPatch))))
	interior := filterTiles(tiles, func(t TileCoord) bool {
		return LandNeighborCount(frame, land, t) >= 4
	})
	pool := interior
	if len(interior) < target {
		pool = tiles
	}
	ordered := Shuffle(pool, Mulberry32(MixSeed(seed, ForestCenterSalt)))

	var centers []TileCoord
	for _, minDistance := range CenterDistanceSteps {
		for _, tile := range ordered {
			if len(centers) >= target {
				return centers
			}
			tooClose := false
			for _, center := range centers {
				if HexDistance(center, tile) < minDistance {
					tooClose = true
					break
				}
			}
			if tooClose {
				continue
			}
			centers = append(centers, tile)
		}
	}
	return centers
}

func filterTiles(tiles []TileCoord, keep func(TileCoord) bool) []TileCoord {
	var out []TileCoord
	for _, t := range tiles {
		if keep(t) {
			out = append(out, t)
		}
	}
	return out
}

// findLandPath 是陆地上的最短路径（同长度按格子哈希轮转邻居方向）。
func findLandPath(frame TileFrame, from, to TileCoord, land *ordSet, seed uint32) []TileCoord {
	start := LocalKey(frame, from.Col, from.Row)
	goal := LocalKey(frame, to.Col, to.Row)
	if !land.has2(start) || !land.has2(goal) {
		return nil
	}

	parent := map[int32]int32{}
	queue := []int32{start}
	parent[start] = -1

	for head := 0; head < len(queue); head++ {
		key := queue[head]
		if key == goal {
			break
		}
		coord := DecodeLocalKey(frame, key)
		rotation := int(math.Floor(Hash2(uint32(coord.Col), uint32(coord.Row), (seed^ForestPathSalt)) * 6))
		for i := 0; i < 6; i++ {
			n := NeighborCoord(coord.Col, coord.Row, (rotation+i)%6)
			if !InFrame(frame, n.Col, n.Row) {
				continue
			}
			nKey := LocalKey(frame, n.Col, n.Row)
			if !land.has2(nKey) {
				continue
			}
			if _, seen := parent[nKey]; seen {
				continue
			}
			parent[nKey] = key
			queue = append(queue, nKey)
		}
	}

	if _, ok := parent[goal]; !ok {
		return nil
	}
	var path []TileCoord
	for key := goal; key != -1; {
		path = append(path, DecodeLocalKey(frame, key))
		key = parent[key]
	}
	slices.Reverse(path)
	return path
}

// LinkCenters 用一格宽的中绿小径连接相邻林片。
func LinkCenters(frame TileFrame, centers []TileCoord, land *ordSet, terrain *ordMap[Terrain], seed uint32) {
	edges := map[string]bool{}
	for i := 0; i < len(centers); i++ {
		type near struct {
			index    int
			distance int
		}
		var nearest []near
		for index, center := range centers {
			if index == i {
				continue
			}
			distance := HexDistance(centers[i], center)
			if distance <= MaxLinkDistance {
				nearest = append(nearest, near{index, distance})
			}
		}
		slices.SortStableFunc(nearest, func(a, b near) int {
			if a.distance != b.distance {
				return a.distance - b.distance
			}
			return a.index - b.index
		})
		if len(nearest) > LinksPerPatch {
			nearest = nearest[:LinksPerPatch]
		}

		for _, entry := range nearest {
			a, b := min(i, entry.index), max(i, entry.index)
			edgeKey := itoa2(a) + ":" + itoa2(b)
			if edges[edgeKey] {
				continue
			}
			edges[edgeKey] = true

			path := findLandPath(frame, centers[a], centers[b], land, MixSeed(seed, uint32(a), uint32(b)))
			if len(path) == 0 || len(path) > MaxLinkPath+1 {
				continue
			}
			// 小径是中间那档；穿过密林核心时保持深绿
			for _, tile := range path {
				key := LocalKey(frame, tile.Col, tile.Row)
				if v, _ := terrain.get(key); v != TerrainForest {
					terrain.set(key, TerrainGrass)
				}
			}
		}
	}
}

// ApplyHalo 是林地外圈光晕：距离定基准，低频噪声 + 逐格抖动打散同心圈。
// 白底超上限按评分补绿，不足下限把最外缘 meadow 还回 flat。
func ApplyHalo(frame TileFrame, land *ordSet, terrain *ordMap[Terrain], seed uint32) {
	// 石滩与湖面不作为光晕种子，也不让光晕穿过
	isBlocked := func(key int32) bool {
		value, _ := terrain.get(key)
		return value == TerrainRocky || value == TerrainGravel || IsWaterTerrain(value)
	}

	distance := newOrdMap[int]()
	var queue []int32
	for _, key := range terrain.iterKeys() {
		value, _ := terrain.get(key)
		if value != TerrainForest && value != TerrainGrass {
			continue
		}
		distance.set(key, 0)
		queue = append(queue, key)
	}

	// BFS 不限圈数：白底补绿时要按距离排序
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
			if !land.has2(nKey) || distance.has(nKey) || isBlocked(nKey) {
				continue
			}
			distance.set(nKey, next)
			queue = append(queue, nKey)
		}
	}

	type scoreEntry struct {
		key   int32
		score float64
	}
	var scores []scoreEntry
	for _, key := range distance.iterKeys() {
		d, _ := distance.get(key)
		if d == 0 {
			continue
		}
		coord := DecodeLocalKey(frame, key)
		col, row := float64(coord.Col), float64(coord.Row)
		blob :=
			ValueNoise(col*0.26+3.1, row*0.26+5.7, (seed^HaloBlobASalt))*0.72 +
				ValueNoise(col*0.61+1.9, row*0.61+8.3, (seed^HaloBlobBSalt))*0.28
		speckle := Hash2(uint32(coord.Col), uint32(coord.Row), (seed ^ HaloSpeckleSalt))
		score := float64(d) + (blob-0.5)*1.5 + (speckle-0.5)*0.6
		scores = append(scores, scoreEntry{key, score})
		if score < HaloMeadowThreshold {
			terrain.set(key, TerrainMeadow)
		}
	}

	flat := 0
	for _, key := range land.iter() {
		if v, _ := terrain.get(key); v == TerrainFlat {
			flat++
		}
	}
	limit := int(math.Floor(float64(land.len()) * FlatShareMax))
	// 离林地最近、噪声最偏绿的白底先补
	slices.SortStableFunc(scores, func(a, b scoreEntry) int {
		switch {
		case a.score < b.score:
			return -1
		case a.score > b.score:
			return 1
		}
		return 0
	})
	if flat > limit {
		for _, entry := range scores {
			if flat <= limit {
				break
			}
			if v, _ := terrain.get(entry.key); v != TerrainFlat {
				continue
			}
			terrain.set(entry.key, TerrainMeadow)
			flat--
		}
	}

	// 白地不足下限时把最外缘（评分最高）的 meadow 还回 flat
	floorCount := int(math.Ceil(float64(land.len()) * FlatShareMin))
	for index := len(scores) - 1; index >= 0 && flat < floorCount; index-- {
		key := scores[index].key
		if v, _ := terrain.get(key); v != TerrainMeadow {
			continue
		}
		terrain.set(key, TerrainFlat)
		flat++
	}
}

func max(a, b int) int {
	if a > b {
		return a
	}
	return b
}
