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
	GroundClay         GroundElement = "clay"
	GroundIronOre      GroundElement = "iron-ore"
)

// TileInfo 是一格的静态数据。
type TileInfo struct {
	Inside  bool
	Terrain Terrain
	Element GroundElement // 空值 = 空地 / 白地 / 湖面
	// Parcel 是地块序号：1 = 主岛，2 起后续解锁块（缺省按 1 算）。
	Parcel int
}

// IsForestElement 报告树林元素。
func IsForestElement(e GroundElement) bool {
	return e == GroundDenseForest || e == GroundSparseForest
}

// IsStoneElement 报告石滩元素。
func IsStoneElement(e GroundElement) bool {
	return e == GroundManyStones || e == GroundFewStones
}

// IsClayElement 报告黏土矿点元素。
func IsClayElement(e GroundElement) bool { return e == GroundClay }

// IsIronOreElement 报告铁矿石矿点元素。
func IsIronOreElement(e GroundElement) bool { return e == GroundIronOre }

// IsDepositElement 报告矿点元素：和石头一样是障碍（不能盖、路要绕）。
func IsDepositElement(e GroundElement) bool {
	return IsClayElement(e) || IsIronOreElement(e)
}

// TileMap 是帧内的格子数据表。
//
// 底表（base == nil、owned == nil）存全部格子；已解锁壳（scoped）包一份底表，
// 锁着的格按帧外空地答，但地块序号照实记。与 TS ScopedTileMap 同语义。
type TileMap struct {
	frame  TileFrame
	cells  []TileInfo
	base   *TileMap // scoped 时的根底表；nil = 自己就是底表
	owned  *ordSet  // scoped 的放行格键；nil = 不设范围
	locked map[int32]TileInfo
}

// Get 按坐标取这一格的数据（帧外返回 false）。
func (m *TileMap) Get(coord TileCoord) (TileInfo, bool) {
	if !InFrame(m.frame, coord.Col, coord.Row) {
		return TileInfo{}, false
	}
	if m.owned != nil {
		key := LocalKey(m.frame, coord.Col, coord.Row)
		if !m.owned.has2(key) {
			if hit, ok := m.locked[key]; ok {
				return hit, true
			}
			root := m.root()
			rootTile, ok := root.getBase(coord)
			parcel := 1
			if ok && rootTile.Parcel != 0 {
				parcel = rootTile.Parcel
			}
			tile := TileInfo{Inside: false, Terrain: TerrainFlat, Parcel: parcel}
			if m.locked == nil {
				m.locked = map[int32]TileInfo{}
			}
			m.locked[key] = tile
			return tile, true
		}
	}
	return m.root().getBase(coord)
}

func (m *TileMap) root() *TileMap {
	if m.base != nil {
		return m.base
	}
	return m
}

// getBase 只在底表上取值（按局部键）。
func (m *TileMap) getBase(coord TileCoord) (TileInfo, bool) {
	if !InFrame(m.frame, coord.Col, coord.Row) {
		return TileInfo{}, false
	}
	key := LocalKey(m.frame, coord.Col, coord.Row)
	if int(key) < 0 || int(key) >= len(m.cells) {
		return TileInfo{}, false
	}
	return m.cells[key], true
}

// WrapScoped 把一张 scoped 壳包到新底表上（保留范围）。
func scopedOf(frame TileFrame, owned *ordSet, base *TileMap) *TileMap {
	return &TileMap{frame: frame, base: base.root(), owned: owned.clone()}
}

// ScopedTiles 是四块地的底表 + 一批解锁格键（帧内局部键）→ 只放行解锁格的表。
func ScopedTiles(frame TileFrame, owned *ordSet, base *TileMap) *TileMap {
	return scopedOf(frame, owned, base)
}

// Rescope 换一批解锁格：底表不动，只换放行范围。
func (m *TileMap) Rescope(owned *ordSet) *TileMap {
	return scopedOf(m.frame, owned, m)
}

// WithoutElement 去掉这一格的地面元素（交回新表；没元素时交回同一份）。
func (m *TileMap) WithoutElement(coord TileCoord) *TileMap {
	if !InFrame(m.frame, coord.Col, coord.Row) {
		return m
	}
	key := LocalKey(m.frame, coord.Col, coord.Row)
	if m.owned != nil && !m.owned.has2(key) {
		return m
	}
	root := m.root()
	tile, ok := root.getBase(coord)
	if !ok || tile.Element == "" {
		return m
	}
	next := append([]TileInfo(nil), root.cells...)
	next[key] = TileInfo{Inside: tile.Inside, Terrain: tile.Terrain, Parcel: tile.Parcel}
	updated := &TileMap{frame: root.frame, cells: next}
	if m.owned != nil {
		return scopedOf(m.frame, m.owned, updated)
	}
	return updated
}

// WithElement 给这一格补上地面元素（补种长成的林子；交回新表）。
func (m *TileMap) WithElement(coord TileCoord, element GroundElement) *TileMap {
	if !InFrame(m.frame, coord.Col, coord.Row) {
		return m
	}
	key := LocalKey(m.frame, coord.Col, coord.Row)
	if m.owned != nil && !m.owned.has2(key) {
		return m
	}
	root := m.root()
	tile, ok := root.getBase(coord)
	if !ok || tile.Element == element {
		return m
	}
	next := append([]TileInfo(nil), root.cells...)
	next[key] = TileInfo{Inside: tile.Inside, Terrain: tile.Terrain, Element: element, Parcel: tile.Parcel}
	updated := &TileMap{frame: root.frame, cells: next}
	if m.owned != nil {
		return scopedOf(m.frame, m.owned, updated)
	}
	return updated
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
	return BuildTileMapWith(frame, terrain, covers, nil, nil)
}

// BuildTileMapWith 建表并覆盖矿点元素与地块序号（TS buildTileMap 的可选参数）。
func BuildTileMapWith(
	frame TileFrame,
	terrain *TerrainMap,
	covers *ordMap[TreeCover],
	elements map[int32]GroundElement,
	parcels map[int32]int,
) *TileMap {
	tiles := make([]TileInfo, frame.Cols*frame.Rows)
	for i := range tiles {
		tiles[i] = TileInfo{Inside: false, Terrain: TerrainFlat, Parcel: 1}
	}

	for _, tile := range terrain.Tiles {
		key := LocalKey(frame, tile.Col, tile.Row)
		element := GroundElement("")
		if elements != nil {
			if fixed, ok := elements[key]; ok {
				element = fixed
			}
		}
		if element == "" {
			element = stoneElementOf(tile.Terrain)
		}
		if element == "" && covers != nil {
			cover, _ := covers.get(key)
			element = forestElementOf(cover)
		}
		parcel := 1
		if parcels != nil {
			if fixed, ok := parcels[key]; ok {
				parcel = fixed
			}
		}
		tiles[key] = TileInfo{Inside: true, Terrain: tile.Terrain, Element: element, Parcel: parcel}
	}

	return &TileMap{frame: frame, cells: tiles}
}
