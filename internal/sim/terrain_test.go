package sim

import (
	"testing"
)

// 镜像 TS test/core/hex/terrain.test.ts（rev 5b450ca）：行为不变量，
// golden 对拍之外锁「算法长出来的东西长什么样」。

func terrainOf(seed uint32) (MapShape, *TerrainMap) {
	shape := ShapeMap(GridFrame, seed)
	return shape, BuildTerrain(GridFrame, shape.Inside, seed, TerrainProfiles[DefaultTerrain])
}

// connectedPieces 按六边形相邻把格子分成连通块（石片、湖片都按它数「片」）。
func connectedPieces(tiles []TileCoord) [][]TileCoord {
	left := map[TileCoord]bool{}
	for _, t := range tiles {
		left[t] = true
	}
	var pieces [][]TileCoord
	for len(left) > 0 {
		var start TileCoord
		for t := range left {
			start = t
			break
		}
		delete(left, start)
		group := []TileCoord{start}
		queue := []TileCoord{start}
		for len(queue) > 0 {
			tile := queue[len(queue)-1]
			queue = queue[:len(queue)-1]
			for _, n := range Neighbors(tile.Col, tile.Row) {
				if !left[n] {
					continue
				}
				delete(left, n)
				group = append(group, n)
				queue = append(queue, n)
			}
		}
		pieces = append(pieces, group)
	}
	return pieces
}

func terrainCounts(m *TerrainMap) map[Terrain]int {
	counts := map[Terrain]int{}
	for _, tile := range m.Tiles {
		counts[tile.Terrain]++
	}
	return counts
}

// lakeRings 是湖内离岸的环号（只沿水格走）。
func lakeRings(m *TerrainMap) map[TileCoord]int {
	water := map[TileCoord]bool{}
	for _, tile := range m.Tiles {
		if IsWaterTerrain(tile.Terrain) {
			water[tile.TileCoord] = true
		}
	}
	rings := map[TileCoord]int{}
	var queue []TileCoord
	for key := range water {
		shore := false
		for _, n := range Neighbors(key.Col, key.Row) {
			if !water[n] {
				shore = true
				break
			}
		}
		if shore {
			rings[key] = 0
			queue = append(queue, key)
		}
	}
	for head := 0; head < len(queue); head++ {
		key := queue[head]
		for _, n := range Neighbors(key.Col, key.Row) {
			if !water[n] {
				continue
			}
			if _, done := rings[n]; done {
				continue
			}
			rings[n] = rings[key] + 1
			queue = append(queue, n)
		}
	}
	return rings
}

func TestTerrainDeterminismAndEdges(t *testing.T) {
	shape := ShapeMap(GridFrame, 7)
	first := BuildTerrain(GridFrame, shape.Inside, 7, TerrainProfiles[DefaultTerrain])
	second := BuildTerrain(GridFrame, shape.Inside, 7, TerrainProfiles[DefaultTerrain])
	if len(first.Tiles) != len(second.Tiles) {
		t.Fatal("同 seed 两次生成应全等")
	}
	for i := range first.Tiles {
		if first.Tiles[i] != second.Tiles[i] {
			t.Fatalf("tiles[%d] 不同", i)
		}
	}

	// 与输入顺序无关：倒序插入的集合应给同一结果
	reversed := newOrdSet()
	for i := len(first.Tiles) - 1; i >= 0; i-- {
		tile := first.Tiles[i]
		reversed.add(LocalKey(GridFrame, tile.Col, tile.Row))
	}
	rev := BuildTerrain(GridFrame, reversed, 7, TerrainProfiles[DefaultTerrain])
	for i := range first.Tiles {
		if rev.Tiles[i] != first.Tiles[i] {
			t.Fatalf("倒序输入 tiles[%d] 不同", i)
		}
	}

	// 空地块没有地形
	empty := BuildTerrain(GridFrame, newOrdSet(), 1, TerrainProfiles[DefaultTerrain])
	if len(empty.Tiles) != 0 {
		t.Fatal("空地块应无地形")
	}
	if _, ok := empty.TerrainAt(0, 0); ok {
		t.Fatal("空地块查不到地形")
	}

	// 单格地块自己就是密林
	single := BuildTerrain(GridFrame, func() *ordSet {
		s := newOrdSet()
		s.add(LocalKey(GridFrame, 10, 12))
		return s
	}(), 1, TerrainProfiles[DefaultTerrain])
	if len(single.Tiles) != 1 || single.Tiles[0].Terrain != TerrainForest {
		t.Fatalf("单格地块应是密林: %+v", single.Tiles)
	}
	if v, ok := single.TerrainAt(10, 12); !ok || v != TerrainForest {
		t.Fatal("terrainAt(10,12) 应为 forest")
	}

	// 帧内但不在块里 / 帧外都是「没有地形」
	if _, ok := single.TerrainAt(0, 0); ok {
		t.Fatal("地块外查不到")
	}
	outside := [][2]int{{GridFrame.Cols, 10}, {-1, 10}, {10, GridFrame.Rows}, {10, -1}}
	for _, c := range outside {
		if _, ok := single.TerrainAt(c[0], c[1]); ok {
			t.Fatalf("帧外 (%d,%d) 不该查到", c[0], c[1])
		}
	}
}

func TestTerrainComposition(t *testing.T) {
	// 三种绿与两档石头都长出来，白色空地落在 balance 区间
	for seed := 1; seed <= 12; seed++ {
		shape, map_ := terrainOf(uint32(seed))
		counts := terrainCounts(map_)

		for _, terrain := range TerrainOrder {
			if IsWaterTerrain(terrain) {
				continue
			}
			if counts[terrain] == 0 {
				t.Errorf("seed=%d 缺地形 %s", seed, terrain)
			}
		}

		share := func(tr Terrain) float64 {
			return float64(counts[tr]) / float64(shape.Inside.len())
		}
		if share(TerrainFlat) < FlatShareMin || share(TerrainFlat) > FlatShareMax {
			t.Errorf("seed=%d 白地占比 %.3f 超出 [%.2f,%.2f]", seed, share(TerrainFlat), FlatShareMin, FlatShareMax)
		}
		if share(TerrainForest) <= 0.03 || share(TerrainForest) >= 0.2 {
			t.Errorf("seed=%d 密林占比 %.3f 超界", seed, share(TerrainForest))
		}
		if share(TerrainGrass) <= 0.1 {
			t.Errorf("seed=%d 疏林占比 %.3f 超界", seed, share(TerrainGrass))
		}
	}

	// 绿阶相邻差不超过 2，深绿不会直接贴白色
	_, m13 := terrainOf(13)
	rank := map[Terrain]int{TerrainFlat: 0, TerrainMeadow: 1, TerrainGrass: 2, TerrainForest: 3}
	for _, tile := range m13.Tiles {
		from, ok := rank[tile.Terrain]
		if !ok {
			continue
		}
		for _, n := range Neighbors(tile.Col, tile.Row) {
			if !InFrame(GridFrame, n.Col, n.Row) {
				continue
			}
			to, ok := m13.TerrainAt(n.Col, n.Row)
			if !ok {
				continue
			}
			toRank, ok := rank[to]
			if !ok {
				continue
			}
			if absInt(from-toRank) > 2 {
				t.Errorf("(%d,%d) %s → %s 跨阶 > 2", tile.Col, tile.Row, tile.Terrain, to)
			}
		}
	}
}

func TestTerrainHalo(t *testing.T) {
	// 光晕贴着绿地，最远铺到林地外 4 格，且都在地块内
	shape, m := terrainOf(9)
	var green []TileCoord
	for _, tile := range m.Tiles {
		if tile.Terrain == TerrainForest || tile.Terrain == TerrainGrass {
			green = append(green, tile.TileCoord)
		}
	}
	if len(green) == 0 {
		t.Fatal("应有绿地")
	}
	for _, tile := range m.Tiles {
		if tile.Terrain != TerrainMeadow {
			continue
		}
		if !shape.Inside.has2(LocalKey(GridFrame, tile.Col, tile.Row)) {
			t.Errorf("(%d,%d) meadow 不在块内", tile.Col, tile.Row)
			continue
		}
		nearest := int(^uint(0) >> 1)
		for _, g := range green {
			nearest = min(nearest, HexDistance(g, tile.TileCoord))
		}
		if nearest > 4 {
			t.Errorf("(%d,%d) meadow 距林地 %d > 4", tile.Col, tile.Row, nearest)
		}
		touching := false
		for _, n := range Neighbors(tile.Col, tile.Row) {
			if v, ok := m.TerrainAt(n.Col, n.Row); ok && v != TerrainFlat {
				touching = true
				break
			}
		}
		if !touching {
			t.Errorf("(%d,%d) meadow 孤零零一格", tile.Col, tile.Row)
		}
	}
}

func TestTerrainStonePatches(t *testing.T) {
	// 石滩固定 3 片：每片 8~12 格、只有片心一格岩床
	for seed := 1; seed <= 12; seed++ {
		_, m := terrainOf(uint32(seed))
		var stone []TileCoord
		for _, tile := range m.Tiles {
			if tile.Terrain == TerrainRocky || tile.Terrain == TerrainGravel {
				stone = append(stone, tile.TileCoord)
			}
		}
		patches := connectedPieces(stone)
		if len(patches) != 3 {
			t.Errorf("seed=%d 石滩 %d 片, want 3", seed, len(patches))
			continue
		}
		if len(stone) < StoneTiles[0] || len(stone) > StoneTiles[1] {
			t.Errorf("seed=%d 石滩总量 %d 超区间", seed, len(stone))
		}
		for _, patch := range patches {
			if len(patch) < 8 || len(patch) > 12 {
				t.Errorf("seed=%d 石片 %d 格, want 8~12", seed, len(patch))
			}
			rocky := 0
			hasGravel := false
			for _, tile := range patch {
				v, _ := m.TerrainAt(tile.Col, tile.Row)
				if v == TerrainRocky {
					rocky++
				}
				if v == TerrainGravel {
					hasGravel = true
				}
			}
			if rocky != 1 {
				t.Errorf("seed=%d 石片岩床 %d 格, want 1", seed, rocky)
			}
			if !hasGravel {
				t.Errorf("seed=%d 石片没有砾石边", seed)
			}
		}
	}
}

func TestTerrainLakes(t *testing.T) {
	// 地块内 2~3 片湖、总量落在 balance 区间、离边缘 ≥2、挖完仍连通
	for seed := 1; seed <= 12; seed++ {
		shape, m := terrainOf(uint32(seed))
		var water []TileCoord
		for _, tile := range m.Tiles {
			if IsWaterTerrain(tile.Terrain) {
				water = append(water, tile.TileCoord)
			}
		}
		pieces := connectedPieces(water)
		if len(pieces) < 2 || len(pieces) > 3 {
			t.Errorf("seed=%d 湖 %d 片, want 2~3", seed, len(pieces))
		}
		if len(water) < LakeTiles[0] || len(water) > LakeTiles[1] {
			t.Errorf("seed=%d 湖总量 %d 超区间", seed, len(water))
		}
		for _, piece := range pieces {
			if len(piece) < LakePatchMin {
				t.Errorf("seed=%d 湖片 %d 格 < %d", seed, len(piece), LakePatchMin)
			}
		}
		for _, tile := range water {
			for _, n := range Neighbors(tile.Col, tile.Row) {
				if !InFrame(GridFrame, n.Col, n.Row) || !shape.Inside.has2(LocalKey(GridFrame, n.Col, n.Row)) {
					t.Errorf("seed=%d 湖格 (%d,%d) 邻居出块", seed, tile.Col, tile.Row)
				}
			}
		}
		remaining := shape.Inside.clone()
		for _, tile := range water {
			remaining.delete(LocalKey(GridFrame, tile.Col, tile.Row))
		}
		if LargestComponent(remaining, GridFrame).len() != remaining.len() {
			t.Errorf("seed=%d 挖湖后陆地不连通", seed)
		}
	}

	// 湖深：岸边全浅、环 3 以上全深，中间两环斑驳
	rings := map[int]struct{ total, deep int }{}
	for seed := 1; seed <= 12; seed++ {
		_, m := terrainOf(uint32(seed))
		depth := lakeRings(m)
		for _, tile := range m.Tiles {
			if !IsWaterTerrain(tile.Terrain) {
				continue
			}
			ring := depth[tile.TileCoord]
			e := rings[ring]
			e.total++
			if tile.Terrain == TerrainDeepLake {
				e.deep++
			}
			rings[ring] = e
		}
	}
	if rings[0].deep != 0 {
		t.Errorf("岸边不应有深水: %+v", rings[0])
	}
	r1 := rings[1]
	if frac := float64(r1.deep) / float64(r1.total); frac <= 0.35 || frac >= 0.65 {
		t.Errorf("环 1 深水率 %.2f 应在 (0.35,0.65)", frac)
	}
	r2 := rings[2]
	if frac := float64(r2.deep) / float64(r2.total); frac < 0.6 {
		t.Errorf("环 2 深水率 %.2f 应 ≥0.6", frac)
	}
	for ring, e := range rings {
		if ring >= 3 && e.deep != e.total {
			t.Errorf("环 %d 应全深: %+v", ring, e)
		}
	}
}
