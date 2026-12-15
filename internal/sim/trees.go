package sim

import (
	"math"
)

// 树木分布（TS core/hex/trees 1:1）：地形 → 这格长不长树、密林还是疏林。
// 比例不变但按片长（GROW_CHANCE 深度优先延展），不按格掷骰子。
// 键的语义与 TS 的 tileKey 字符串等价，本包统一用帧内局部键（int32）。

// TreeCover 是树木覆盖类型。
type TreeCover string

const (
	TreeDense  TreeCover = "dense"
	TreeSparse TreeCover = "sparse"
)

// CoverChance 是一种地形上长树的格子比例。
var CoverChance = map[Terrain]float64{
	TerrainForest:   1,
	TerrainGrass:    0.7,
	TerrainMeadow:   0.2,
	TerrainRocky:    0,
	TerrainGravel:   0,
	TerrainLake:     0,
	TerrainDeepLake: 0,
	TerrainFlat:     0,
}

// 树木调参区（改分布先动这里）。
const (
	ForestSparseShare = 0.1  // 森林里疏林占比
	TreeGrowChance    = 0.85 // 长片时接着旁边的格子长的概率

	TreeSpread     = 0.56 // 树心离格心最大距离
	TreeMinGap     = 0.44 // 同格两棵树心最小间距
	TreePlaceTries = 8    // 每棵树的候选位次数

	TreeScaleMin    = 0.8
	TreeScaleSpread = 0.28
	TreeBend        = 0.05 // 树干弯曲幅度的一半

	TreeSwayAmp        = 0.025 * 1.3
	TreeSwayAmpSpread  = 0.035 * 1.3
	TreeSwayRate       = 1.56 * 1.3
	TreeSwayRateSpread = 0.88 * 1.3

	TreeYoungShare = 0.35
	YoungTreeScale = 0.45
)

// TreeScaleMax 是树的最大缩放。
var TreeScaleMax = TreeScaleMin + TreeScaleSpread

// 树木各域盐值（分随机流：改任一个不动其它）。
const (
	TreeCoverSalt         = 0x27d4eb2f
	TreePlaceSalt         = 0x1b873593
	TreeSwaySalt          = 0x5eed1234
	TreeVariantSalt       = 0x9e3779b1
	TreeWoodSalt          = 0x51a7c3d2
	TreePlantingSalt      = 0x6d2b79f5
	TreePlantingCoverSalt = 0x3c6ef372
)

// treeTone 是树冠色阶：0 密林（深）→ 1 疏林（浅）。
func treeTone(cover TreeCover) int {
	if cover == TreeSparse {
		return 1
	}
	return 0
}

// TreePlacement 是一棵树：世界坐标 + 表现参数。
type TreePlacement struct {
	TileCoord
	Cover     TreeCover `json:"cover"`
	X         float64   `json:"x"`
	Z         float64   `json:"z"`
	Scale     float64   `json:"scale"`
	Yaw       float64   `json:"yaw"`
	Tone      int       `json:"tone"`
	Variant   int       `json:"variant"`
	BendX     float64   `json:"bendX"`
	BendZ     float64   `json:"bendZ"`
	SwayPhase float64   `json:"swayPhase"`
	SwayAmp   float64   `json:"swayAmp"`
	SwayRate  float64   `json:"swayRate"`
	Wood      int       `json:"wood"`
	// Young 是幼林标：种下未长成的小树（缩放版、木头 0），不参与盖雪（v0.4.8）。
	Young bool `json:"young,omitempty"`
	// Snow 是表现层逐件盖雪标（0/1，不写档）：渲染按雪量哈希后本地填。
	Snow float64 `json:"-"`
}

// woodOf 是一棵树的木头量（只看 seed 与格子/序号，闭区间）。
func woodOf(seed uint32, tile TileCoord, index int) int {
	minV, maxV := WoodPerTree[0], WoodPerTree[1]
	return minV + int(math.Floor(HashUnit(MixSeed(seed, uint32(tile.Col), uint32(tile.Row), uint32(index)), TreeWoodSalt)*float64(maxV-minV+1)))
}

// growClusters 在一种地形的格子集合里长出连片的树（目标格数 = round(格子数 × chance)）。
// 返回选中格的局部键（插入序 = 选中序，对应 TS 的 Set 顺序）。
func growClusters(frame TileFrame, tiles []TileCoord, chance float64, rng func() float64) []int32 {
	eligible := map[int32]bool{}
	for _, t := range tiles {
		eligible[LocalKey(frame, t.Col, t.Row)] = true
	}
	picked := map[int32]bool{}
	var pickedOrder []int32
	var frontier []TileCoord
	target := int(jsRound(float64(len(tiles)) * chance))

	if target == 0 {
		return nil
	}

	hasFreeNeighbor := func(tile TileCoord) bool {
		for _, n := range Neighbors(tile.Col, tile.Row) {
			key := LocalKey(frame, n.Col, n.Row)
			if eligible[key] && !picked[key] {
				return true
			}
		}
		return false
	}

	pick := func(tile TileCoord) {
		key := LocalKey(frame, tile.Col, tile.Row)
		if picked[key] {
			return
		}
		picked[key] = true
		pickedOrder = append(pickedOrder, key)
		for _, n := range Neighbors(tile.Col, tile.Row) {
			nKey := LocalKey(frame, n.Col, n.Row)
			if eligible[nKey] && !picked[nKey] {
				frontier = append(frontier, n)
			}
		}
	}

	for len(pickedOrder) < target {
		remaining := target - len(pickedOrder)
		// 只剩一格时只从边上补，绝不开新片
		if len(frontier) > 0 && (remaining == 1 || rng() < TreeGrowChance) {
			// TS 是 pop() 先弹后 pick（pick 的追加落在截断后的数组上），顺序不能反。
			last := frontier[len(frontier)-1]
			frontier = frontier[:len(frontier)-1]
			pick(last)
			continue
		}
		if remaining < 2 {
			break
		}

		var seeds []TileCoord
		for _, tile := range tiles {
			if !picked[LocalKey(frame, tile.Col, tile.Row)] && hasFreeNeighbor(tile) {
				seeds = append(seeds, tile)
			}
		}
		if len(seeds) == 0 {
			// 没有能开新片的地方了：把边界上剩的补完就收工
			if len(frontier) == 0 {
				break
			}
			last := frontier[len(frontier)-1]
			frontier = frontier[:len(frontier)-1]
			pick(last)
			continue
		}
		// 起头格挑完立刻配一棵邻居
		seed := seeds[int(math.Floor(rng()*float64(len(seeds))))]
		var partners []TileCoord
		for _, n := range Neighbors(seed.Col, seed.Row) {
			key := LocalKey(frame, n.Col, n.Row)
			if eligible[key] && !picked[key] {
				partners = append(partners, n)
			}
		}
		pick(seed)
		pick(partners[int(math.Floor(rng()*float64(len(partners))))])
	}

	return pickedOrder
}

// pickCovers 每格长不长树、密林还是疏林。
func pickCovers(terrain *TerrainMap, rng func() float64) *ordMap[TreeCover] {
	covers := newOrdMap[TreeCover]()
	var grass, meadow []TileCoord

	for _, tile := range terrain.Tiles {
		key := LocalKey(terrain.frame, tile.Col, tile.Row)
		switch tile.Terrain {
		case TerrainForest:
			if rng() < ForestSparseShare {
				covers.set(key, TreeSparse)
			} else {
				covers.set(key, TreeDense)
			}
		case TerrainGrass:
			grass = append(grass, tile.TileCoord)
		case TerrainMeadow:
			meadow = append(meadow, tile.TileCoord)
		}
	}

	for _, key := range growClusters(terrain.frame, grass, CoverChance[TerrainGrass], rng) {
		covers.set(key, TreeSparse)
	}
	for _, key := range growClusters(terrain.frame, meadow, CoverChance[TerrainMeadow], rng) {
		covers.set(key, TreeSparse)
	}
	return covers
}

// BuildCovers 返回每格的树木覆盖（地面元素的数据源）。
func BuildCovers(terrain *TerrainMap, seed uint32) *ordMap[TreeCover] {
	return pickCovers(terrain, Mulberry32(MixSeed(seed, TreeCoverSalt)))
}

// BuildTrees 按地形给每格定覆盖，再在选中的格子里摆树。
func BuildTrees(terrain *TerrainMap, seed uint32, covers *ordMap[TreeCover]) []TreePlacement {
	rng := Mulberry32(MixSeed(seed, TreePlaceSalt))
	swayRng := Mulberry32(MixSeed(seed, TreeSwaySalt))
	variantRng := Mulberry32(MixSeed(seed, TreeVariantSalt))
	var placements []TreePlacement

	for _, tile := range terrain.Tiles {
		cover, ok := covers.get(LocalKey(terrain.frame, tile.Col, tile.Row))
		if !ok {
			continue
		}
		placements = append(placements, placeTreesOnTile(tile.TileCoord, cover, seed, rng, swayRng, variantRng)...)
	}
	return placements
}

// placeTreesOnTile 在一格里摆 TREES_PER_TILE[cover] 棵树；三条随机流调用顺序固定。
func placeTreesOnTile(tile TileCoord, cover TreeCover, seed uint32, rng, swayRng, variantRng func() float64) []TreePlacement {
	countMin, countMax := TreesPerTile[cover][0], TreesPerTile[cover][1]
	count := countMin + int(math.Floor(rng()*float64(countMax-countMin+1)))
	center := TileCenter(tile.Col, tile.Row)
	var placements []TreePlacement

	type spot struct{ x, z, gap float64 }
	var placed []spot
	for index := 0; index < count; index++ {
		// 候选位：角度任意、半径按 sqrt 铺开，量出离已有树的最近距离
		candidate := func() spot {
			angle := rng() * math.Pi * 2
			distance := math.Sqrt(rng()) * TreeSpread
			x := center.X + math.Cos(angle)*distance
			z := center.Z + math.Sin(angle)*distance
			gap := math.Inf(1)
			for _, other := range placed {
				gap = math.Min(gap, math.Hypot(other.x-x, other.z-z))
			}
			return spot{x, z, gap}
		}
		best := candidate()
		for attempt := 1; attempt < TreePlaceTries && best.gap < TreeMinGap; attempt++ {
			next := candidate()
			if next.gap > best.gap {
				best = next
			}
		}
		placed = append(placed, best)
		variant := 0
		if variantRng() < TreeYoungShare {
			variant = 1
		}
		placements = append(placements, TreePlacement{
			TileCoord: tile,
			Cover:     cover,
			X:         best.x,
			Z:         best.z,
			Scale:     TreeScaleMin + rng()*TreeScaleSpread,
			Yaw:       rng() * math.Pi * 2,
			Tone:      treeTone(cover),
			Variant:   variant,
			BendX:     (rng() - 0.5) * 2 * TreeBend,
			BendZ:     (rng() - 0.5) * 2 * TreeBend,
			SwayPhase: swayRng() * math.Pi * 2,
			SwayAmp:   TreeSwayAmp + swayRng()*TreeSwayAmpSpread,
			SwayRate:  TreeSwayRate + swayRng()*TreeSwayRateSpread,
			Wood:      woodOf(seed, tile, index),
		})
	}
	return placements
}

// PlantingCoverOf 是补种长成什么覆盖。
func PlantingCoverOf(coord TileCoord, terrain Terrain, seed uint32) (TreeCover, bool) {
	if terrain == TerrainForest {
		roll := HashUnit(MixSeed(seed, uint32(coord.Col), uint32(coord.Row), TreePlantingSalt), TreePlantingCoverSalt)
		if roll < ForestSparseShare {
			return TreeSparse, true
		}
		return TreeDense, true
	}
	if terrain == TerrainGrass || terrain == TerrainMeadow {
		return TreeSparse, true
	}
	return "", false
}

// PlantedTreesAt 是补种的一格树（每格独立随机流）。
func PlantedTreesAt(coord TileCoord, cover TreeCover, seed uint32) []TreePlacement {
	cellSeed := MixSeed(seed, uint32(coord.Col), uint32(coord.Row), TreePlantingSalt)
	return placeTreesOnTile(
		coord,
		cover,
		seed,
		Mulberry32(cellSeed),
		Mulberry32(MixSeed(cellSeed, TreeSwaySalt)),
		Mulberry32(MixSeed(cellSeed, TreeVariantSalt)),
	)
}
