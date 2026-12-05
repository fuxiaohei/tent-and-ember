package sim

// 服务范围（TS core/hex/coverage 1:1）：一座建筑够得着的地块格。
//
// 范围是以建筑为心的六边形圆盘，止于地块边缘 —— 图外的不算，水面照算
// （渔场就立在水上，捞的是水格）。
//
// 只产出数据，不依赖 three / DOM。

// CoverageCells 半径 radius 格以内的地块格（含中心那一格）。
// 按外接方框扫，再按六边形距离筛；范围外的水域与图外自然被丢掉。
func CoverageCells(center TileCoord, radius int, tiles *TileMap) []TileCoord {
	var cells []TileCoord
	for row := center.Row - radius; row <= center.Row+radius; row++ {
		for col := center.Col - radius; col <= center.Col+radius; col++ {
			cell := TileCoord{Col: col, Row: row}
			if HexDistance(center, cell) > radius {
				continue
			}
			info, ok := tiles.Get(cell)
			if !ok || !info.Inside {
				continue
			}
			cells = append(cells, cell)
		}
	}
	return cells
}

// AccessTileOf 这一座建筑的人和车够得着的落脚格：渔场立在水面上，用旁边的一格陆地；别的建筑就是自己。
// 六邻里先挑能站人的空地（林子 / 石滩站不进去），都站不住才退到任意陆地；
// 并列时按 row、再按 col，保证同一张图每次算到同一格。
func AccessTileOf(coord TileCoord, building string, tiles *TileMap) TileCoord {
	if building != "fishery" {
		return coord
	}
	var picked *TileCoord
	pickedOpen := false
	for _, next := range Neighbors(coord.Col, coord.Row) {
		tile, ok := tiles.Get(next)
		if !ok || !tile.Inside || IsWaterTerrain(tile.Terrain) {
			continue
		}
		open := IsWalkable(tile)
		var better bool
		switch {
		case picked == nil:
			better = true
		case open && !pickedOpen:
			better = true
		case open == pickedOpen && (next.Row < picked.Row || (next.Row == picked.Row && next.Col < picked.Col)):
			better = true
		}
		if !better {
			continue
		}
		choice := next
		picked = &choice
		pickedOpen = open
	}
	if picked == nil {
		return coord
	}
	return *picked
}
