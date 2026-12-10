package sim

import "math"

// 商队出现点（TS core/hex/caravanPost 1:1）：市场落下时挑「地图边缘的一格」，旗标就立在那儿。
//
// 候选 = 地图边缘的格（地块内、六邻里至少一格在地块外）、非水面、没被工地占、
// 没被田占、也不贴着任何工地（与「建筑隔一格」同规则）；候选排序先比能不能一路空地走到市场，
// 再比无树无石，再比格心直线离市场最近，同距取 cells 行序在前的。
// 挑定就写进存档，砍树 / 采石都不再挪它；读档发现它走不到市场才重挑。
//
// 只产出数据，不依赖 three / DOM。

// touchesSite 是这一格六邻里有没有工地的格（含附属格）：出现点跟建筑一样要隔一格。
func touchesSite(sites []BuildSite, coord TileCoord) bool {
	for i := range sites {
		site := &sites[i]
		if HexDistance(coord, site.Coord) == 1 {
			return true
		}
		if site.FirstAnnex() != nil && HexDistance(coord, *site.FirstAnnex()) == 1 {
			return true
		}
	}
	return false
}

// CaravanPostOf 是商队出现点那一格：挑不出候选（边缘格全是水 / 被占）时 ok=false，就不立旗标。
// cells 是地块格子（行优先）——同距时的先后就按它的顺序。
func CaravanPostOf(cells []TileCoord, tiles *TileMap, sites []BuildSite, market TileCoord, fields []TileCoord) (TileCoord, bool) {
	target := TileCenter(market.Col, market.Row)
	var best *TileCoord
	bestReachable := false
	bestClear := false
	bestDistance := math.Inf(1)
	for index := range cells {
		cell := cells[index]
		tile, ok := tiles.Get(cell)
		if !ok || !tile.Inside || IsWaterTerrain(tile.Terrain) {
			continue
		}
		edge := false
		for _, next := range Neighbors(cell.Col, cell.Row) {
			nextTile, ok := tiles.Get(next)
			if !ok || !nextTile.Inside {
				edge = true
				break
			}
		}
		if !edge {
			continue
		}
		if SiteCovers(sites, cell) || touchesSite(sites, cell) {
			continue
		}
		field := false
		for i := range fields {
			if SameCoord(&fields[i], &cell) {
				field = true
				break
			}
		}
		if field {
			continue
		}
		center := TileCenter(cell.Col, cell.Row)
		dx := center.X - target.X
		dz := center.Z - target.Z
		distance := dx*dx + dz*dz
		clear := !IsForestElement(tile.Element) && !IsStoneElement(tile.Element)
		// 走不到市场的格再近再空也白搭，商队路线到不了这儿
		reachable := len(ShortestWalk(cell, []TileCoord{market}, tiles)) > 0
		var better bool
		switch {
		case best == nil:
			better = true
		case reachable && !bestReachable:
			better = true
		case reachable == bestReachable && clear && !bestClear:
			better = true
		case reachable == bestReachable && clear == bestClear && distance < bestDistance:
			better = true
		}
		if !better {
			continue
		}
		picked := cell
		best = &picked
		bestReachable = reachable
		bestClear = clear
		bestDistance = distance
	}
	if best == nil {
		return TileCoord{}, false
	}
	return *best, true
}
