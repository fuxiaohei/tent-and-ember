package sim

// 地形基础色（TS core/hex/terrainColors 1:1）：地形 → 显示色的唯一一处映射。

// TerrainColors 是地形显示色表（3D 顶点色与 minimap 共用）。
var TerrainColors = map[Terrain]string{
	TerrainFlat:     "#f8fdf2",
	TerrainMeadow:   "#e5eecb",
	TerrainGravel:   "#d0d4d6",
	TerrainGrass:    "#d1e3a7",
	TerrainForest:   "#b8d083",
	TerrainRocky:    "#b7bdc0",
	TerrainLake:     "#c4eff9",
	TerrainDeepLake: "#68bddb",
}
