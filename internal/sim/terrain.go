package sim

// 地表地形（TS core/hex/terrain 1:1）：每格一个地形，由疏到密的绿阶 + 石滩 + 湖。

// Terrain 是地形：前四档绿阶，后两档石滩，最后两档湖。
type Terrain string

const (
	TerrainFlat     Terrain = "flat"
	TerrainMeadow   Terrain = "meadow"
	TerrainGrass    Terrain = "grass"
	TerrainForest   Terrain = "forest"
	TerrainRocky    Terrain = "rocky"
	TerrainGravel   Terrain = "gravel"
	TerrainLake     Terrain = "lake"
	TerrainDeepLake Terrain = "deeplake"
)

// TerrainOrder 是由疏到密的唯一顺序（石头、水不参与绿阶比较）。
var TerrainOrder = []Terrain{
	TerrainFlat, TerrainMeadow, TerrainGrass, TerrainForest,
	TerrainRocky, TerrainGravel, TerrainLake, TerrainDeepLake,
}

// IsWaterTerrain 报告是不是水（浅湖与深湖一视同仁）。
func IsWaterTerrain(t Terrain) bool {
	return t == TerrainLake || t == TerrainDeepLake
}

// TerrainTile 是地块内的一个地形格。
type TerrainTile struct {
	TileCoord
	Terrain Terrain
}

// TerrainMap 是地形分布：格子（坐标升序）+ 按坐标查询。
type TerrainMap struct {
	Tiles []TerrainTile
	land  *ordSet // 地块内格子（帧内局部键）
	frame TileFrame
	terr  *ordMap[Terrain]
}

// TerrainAt 返回地形；地块外与帧外返回 false。
func (m *TerrainMap) TerrainAt(col, row int) (Terrain, bool) {
	if !InFrame(m.frame, col, row) {
		return "", false
	}
	key := LocalKey(m.frame, col, row)
	if !m.land.has2(key) {
		return "", false
	}
	t, ok := m.terr.get(key)
	if !ok {
		return TerrainFlat, true
	}
	return t, true
}

// LandNeighborCount 返回一格有几个陆地邻居。
func LandNeighborCount(frame TileFrame, land *ordSet, tile TileCoord) int {
	count := 0
	for _, n := range Neighbors(tile.Col, tile.Row) {
		if InFrame(frame, n.Col, n.Row) && land.has2(LocalKey(frame, n.Col, n.Row)) {
			count++
		}
	}
	return count
}
