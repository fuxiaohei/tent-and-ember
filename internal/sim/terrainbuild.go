package sim

import "slices"

// 地形分布总装（TS core/hex/terrainBuild 1:1）：林片 → 小径 → 湖 → 石滩 → 光晕。

// BuildTerrain 构建地形分布：地块格集合（帧内局部键）→ 每格一个地形。
// 输入顺序不影响结果：内部按局部键排序。
func BuildTerrain(frame TileFrame, land *ordSet, seed uint32, profile TerrainProfile) *TerrainMap {
	keys := land.iter()
	slices.SortStableFunc(keys, func(a, b int32) int { return int(a - b) })
	tiles := make([]TileCoord, 0, len(keys))
	for _, key := range keys {
		tiles = append(tiles, DecodeLocalKey(frame, key))
	}
	if len(tiles) == 0 {
		return &TerrainMap{Tiles: nil, land: land, frame: frame, terr: newOrdMap[Terrain]()}
	}

	landSet := newOrdSet()
	for _, tile := range tiles {
		landSet.add(LocalKey(frame, tile.Col, tile.Row))
	}
	centers := PlaceCenters(frame, tiles, landSet, seed, profile)
	terrain := newOrdMap[Terrain]()

	for _, tile := range tiles {
		nearest := int(^uint(0) >> 1)
		for _, center := range centers {
			nearest = min(nearest, HexDistance(center, tile))
		}

		edgeNoise := ValueNoise(float64(tile.Col)*0.42+3.7, float64(tile.Row)*0.42+8.2, (seed ^ ForestEdgeSalt))
		denseRadius := ForestDenseRadius + ForestDenseNoise*edgeNoise
		sparseRadius := ForestSparseRadius + ForestSparseNoise*edgeNoise
		key := LocalKey(frame, tile.Col, tile.Row)
		switch {
		case float64(nearest) <= denseRadius:
			terrain.set(key, TerrainForest)
		case float64(nearest) <= sparseRadius:
			terrain.set(key, TerrainGrass)
		default:
			terrain.set(key, TerrainFlat)
		}
	}

	LinkCenters(frame, centers, landSet, terrain, seed)
	// 内湖盖过绿地：石滩与光晕都要绕开水格
	CarveLakes(frame, landSet, terrain, seed, profile)
	// 石滩盖过绿地：光晕和白地补绿都要绕开它
	CarveStones(frame, tiles, landSet, terrain, seed, profile)
	ApplyHalo(frame, landSet, terrain, seed)

	output := make([]TerrainTile, 0, len(tiles))
	for _, tile := range tiles {
		value, _ := terrain.get(LocalKey(frame, tile.Col, tile.Row))
		if value == "" {
			value = TerrainFlat
		}
		output = append(output, TerrainTile{TileCoord: tile, Terrain: value})
	}

	return &TerrainMap{Tiles: output, land: landSet, frame: frame, terr: terrain}
}
