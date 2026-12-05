package sim

// 格子数据层（TS core/hex/tiles 1:1）：坐标 → 这一格的信息。
// 改元素不就地写，交回一张新表（世界快照按表引用判断变没变）。

// GroundElement 是地面元素：地面上立着的东西。
type GroundElement string

const (
	GroundDenseForest  GroundElement = "dense-forest"
	GroundSparseForest GroundElement = "sparse-forest"
	GroundManyStones   GroundElement = "many-stones"
	GroundFewStones    GroundElement = "few-stones"
)

// TileInfo 是一格的静态数据。
type TileInfo struct {
	Inside  bool
	Terrain Terrain
	Element GroundElement // 空值 = 空地 / 白地 / 湖面
}

// IsForestElement 报告树林元素。
func IsForestElement(e GroundElement) bool {
	return e == GroundDenseForest || e == GroundSparseForest
}

// IsStoneElement 报告石滩元素。
func IsStoneElement(e GroundElement) bool {
	return e == GroundManyStones || e == GroundFewStones
}

// TileMap 是帧内的格子数据表。
type TileMap struct {
	frame TileFrame
	cells []TileInfo
}

// Get 按坐标取这一格的数据（帧外返回 false）。
func (m *TileMap) Get(coord TileCoord) (TileInfo, bool) {
	if !InFrame(m.frame, coord.Col, coord.Row) {
		return TileInfo{}, false
	}
	return m.cells[LocalKey(m.frame, coord.Col, coord.Row)], true
}

// WithoutElement 去掉这一格的地面元素（交回新表；没元素时交回同一份）。
func (m *TileMap) WithoutElement(coord TileCoord) *TileMap {
	tile, ok := m.Get(coord)
	if !ok || tile.Element == "" {
		return m
	}
	next := append([]TileInfo(nil), m.cells...)
	next[LocalKey(m.frame, coord.Col, coord.Row)] = TileInfo{Inside: tile.Inside, Terrain: tile.Terrain}
	return &TileMap{frame: m.frame, cells: next}
}

// WithElement 给这一格补上地面元素（补种长成的林子；交回新表）。
func (m *TileMap) WithElement(coord TileCoord, element GroundElement) *TileMap {
	tile, ok := m.Get(coord)
	if !ok || tile.Element == element {
		return m
	}
	next := append([]TileInfo(nil), m.cells...)
	next[LocalKey(m.frame, coord.Col, coord.Row)] = TileInfo{Inside: tile.Inside, Terrain: tile.Terrain, Element: element}
	return &TileMap{frame: m.frame, cells: next}
}

// stoneElementOf 是岩床 / 砾石边 → 石头档。
func stoneElementOf(terrain Terrain) GroundElement {
	switch terrain {
	case TerrainRocky:
		return GroundManyStones
	case TerrainGravel:
		return GroundFewStones
	}
	return ""
}

// forestElementOf 是树木覆盖 → 地面元素。
func forestElementOf(cover TreeCover) GroundElement {
	switch cover {
	case TreeDense:
		return GroundDenseForest
	case TreeSparse:
		return GroundSparseForest
	}
	return ""
}

// BuildTileMap 建一张帧内的格子数据表。
func BuildTileMap(frame TileFrame, terrain *TerrainMap, covers *ordMap[TreeCover]) *TileMap {
	tiles := make([]TileInfo, frame.Cols*frame.Rows)
	for i := range tiles {
		tiles[i] = TileInfo{Inside: false, Terrain: TerrainFlat}
	}

	for _, tile := range terrain.Tiles {
		key := LocalKey(frame, tile.Col, tile.Row)
		element := stoneElementOf(tile.Terrain)
		if element == "" {
			cover, _ := covers.get(key)
			element = forestElementOf(cover)
		}
		tiles[key] = TileInfo{Inside: true, Terrain: tile.Terrain, Element: element}
	}

	return &TileMap{frame: frame, cells: tiles}
}

// NextSelectedTile 是点击选中逻辑：点同一格收起，点别的格换过去，点空白保持。
func NextSelectedTile(current *TileCoord, clicked *TileCoord) *TileCoord {
	if clicked == nil {
		return current
	}
	if SameCoord(current, clicked) {
		return nil
	}
	c := *clicked
	return &c
}
