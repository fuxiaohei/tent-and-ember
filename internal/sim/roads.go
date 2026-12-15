package sim

import "math"

// 路（TS core/hex/roads 1:1）：建筑之间踩出来的土路。
//
// 数据是一段段的路（相邻两格之间的一段）。新建筑落地时，从它这一格往外接最近的一格路
// 或最近的建筑，哪个近接哪个 —— 一样近时先接建筑；不绕开建筑，从它旁边过去就行。
// 之后只把新铺这条链上的路段记下来，路网旁边挨着的格子不会因此凭空多出一段路。
//
// 路线沿最短空地铺：绕开水面、树林、石滩，走法与可达性检查同一套（`IsWalkable`）。
//
// 只产出数据，不依赖 three / DOM。

// RoadLink 是一段土路：相邻两格之间。
type RoadLink struct {
	From TileCoord `json:"from"`
	To   TileCoord `json:"to"`
}

// RoadNetwork 是村里的路网：已有的路段与已有建筑的格子。
type RoadNetwork struct {
	Roads []RoadLink  `json:"roads"`
	Sites []TileCoord `json:"sites"`
}

// LinkKey 是路段键：两端按坐标排序，正着反着算同一段。
func LinkKey(link RoadLink) string {
	from := TileKey(link.From)
	to := TileKey(link.To)
	if from < to {
		return from + "|" + to
	}
	return to + "|" + from
}

// RoadTilesOf 是路段经过的格子（去重）：接路时按它找最近的一格。
// 保插入序（TS Map 语义：已有的键更新值不换位）。
func RoadTilesOf(roads []RoadLink) []TileCoord {
	seen := map[string]struct{}{}
	var tiles []TileCoord
	add := func(coord TileCoord) {
		key := TileKey(coord)
		if _, ok := seen[key]; ok {
			return
		}
		seen[key] = struct{}{}
		tiles = append(tiles, coord)
	}
	for _, link := range roads {
		add(link.From)
		add(link.To)
	}
	return tiles
}

// RoadTo 从 origin 铺到路网上：交回整条路线，两端都含。
// 一格路都没有、附近也没有建筑（第一座建筑），或者被地形围住走不过去，交回空。
func RoadTo(origin TileCoord, network RoadNetwork, tiles *TileMap) []TileCoord {
	originKey := TileKey(origin)
	roadTiles := RoadTilesOf(network.Roads)
	// 起点已经在路上（盖在土路上的建筑）：不用再铺
	for _, coord := range roadTiles {
		if TileKey(coord) == originKey {
			return nil
		}
	}
	// 各自找最近的一格；一样近时先接建筑
	var toSites []TileCoord
	if len(network.Sites) > 0 {
		toSites = nearestPath(origin, network.Sites, tiles)
	}
	var toRoads []TileCoord
	if len(roadTiles) > 0 {
		toRoads = nearestPath(origin, roadTiles, tiles)
	}
	if len(toSites) > 0 && (len(toRoads) == 0 || len(toSites) <= len(toRoads)) {
		return toSites
	}
	return toRoads
}

// nearestPath 从 origin 走到最近的一格 targets 上；走不到、或者起点就在目标里交回空。
func nearestPath(origin TileCoord, targets []TileCoord, tiles *TileMap) []TileCoord {
	path := ShortestWalk(origin, targets, tiles)
	if len(path) <= 1 {
		return nil
	}
	return path
}

// RoadPath 在路网上从 from 走到 to：路段就是邻接边。
// 两端同格交回一格；不连通交回空。
func RoadPath(from, to TileCoord, roads []RoadLink) []TileCoord {
	if SameCoord(&from, &to) {
		return []TileCoord{from}
	}
	adjacency := map[string][]TileCoord{}
	link := func(a, b TileCoord) {
		key := TileKey(a)
		adjacency[key] = append(adjacency[key], b)
	}
	for _, road := range roads {
		link(road.From, road.To)
		link(road.To, road.From)
	}
	if _, ok := adjacency[TileKey(from)]; !ok {
		return nil
	}
	if _, ok := adjacency[TileKey(to)]; !ok {
		return nil
	}
	parents := map[string]*TileCoord{TileKey(from): nil}
	queue := []TileCoord{from}
	for head := 0; head < len(queue); head++ {
		current := queue[head]
		for _, next := range adjacency[TileKey(current)] {
			key := TileKey(next)
			if _, ok := parents[key]; ok {
				continue
			}
			from := current
			parents[key] = &from
			if SameCoord(&next, &to) {
				return TracePath(parents, next)
			}
			queue = append(queue, next)
		}
	}
	return nil
}

// RouteBetween 从 from 走到 to：先走已有路网；路网不通退到空地最短路；
// 再不行按 fallback 决定直连还是交回空（绕营地的那条路要自己兜底）。
func RouteBetween(from, to TileCoord, roads []RoadLink, tiles *TileMap, fallback bool) []TileCoord {
	route := RoadPath(from, to, roads)
	if len(route) > 0 {
		return route
	}
	walk := ShortestWalk(from, []TileCoord{to}, tiles)
	if len(walk) > 0 {
		return walk
	}
	if fallback {
		return []TileCoord{from, to}
	}
	return nil
}

// RouteEdges 是一条路线走了几条边；路线为空时按两端六边距兜底。
func RouteEdges(route []TileCoord, from, to TileCoord) int {
	if len(route) > 1 {
		return len(route) - 1
	}
	return HexDistance(from, to)
}

// WithLinks 把新路线并成路段：路线上相邻的两格各是一段，已有的路段不重复记。
// 一段都没多出来就原样交回同一份数组 —— 世界快照按引用判断变没变。
func WithLinks(roads []RoadLink, path []TileCoord) []RoadLink {
	if len(path) < 2 {
		return roads
	}
	known := map[string]struct{}{}
	for _, link := range roads {
		known[LinkKey(link)] = struct{}{}
	}
	var added []RoadLink
	for index := 1; index < len(path); index++ {
		link := RoadLink{From: path[index-1], To: path[index]}
		key := LinkKey(link)
		if _, ok := known[key]; ok {
			continue
		}
		known[key] = struct{}{}
		added = append(added, link)
	}
	if len(added) == 0 {
		return roads
	}
	return append(append([]RoadLink(nil), roads...), added...)
}

// ShortcutOf 从 from 到 to：路网走线比直走明显绕时，交回那条直走线；否则交回空。
//
// 阈值挡住小幅抖动：要同时省下 ROAD_SHORTCUT_MIN_SAVED 段、并且绕出一半以上
// （路网 ≥ 直走 × ROAD_SHORTCUT_RATIO）。近道本身还要短：超过 maxSegments 段就不补。
// 直走不通、路网不连通、起终点同格或相邻都交回空。交回的是要新踩的走线，并入用 WithLinks。
func ShortcutOf(from, to TileCoord, roads []RoadLink, tiles *TileMap, maxSegments int) []TileCoord {
	if SameCoord(&from, &to) || HexDistance(from, to) <= 1 {
		return nil
	}
	walk := ShortestWalk(from, []TileCoord{to}, tiles)
	if len(walk) <= 1 {
		return nil
	}
	if len(walk)-1 > maxSegments {
		return nil
	}
	routed := RoadPath(from, to, roads)
	if len(routed) <= 1 {
		return nil
	}
	saved := len(routed) - len(walk)
	if saved < ROAD_SHORTCUT_MIN_SAVED {
		return nil
	}
	if float64(len(routed)) >= float64(len(walk))*ROAD_SHORTCUT_RATIO {
		return walk
	}
	return nil
}

// StoneRoadsOf 科技 owned 里有没有石板路。
func StoneRoadsOf(owned []string) bool {
	for _, id := range owned {
		if id == "stone-roads" {
			return true
		}
	}
	return false
}

// HasRoadLink 两格之间是不是已记下的路段。
func HasRoadLink(a, b TileCoord, roads []RoadLink) bool {
	target := LinkKey(RoadLink{From: a, To: b})
	for _, link := range roads {
		if LinkKey(link) == target {
			return true
		}
	}
	return false
}

// RouteTravelSeconds 沿一条路线走的总耗时秒数。
//
// 买下石板路时，路线中已在 roads 里的边按 STONE_ROAD_SPEED 提速；
// 其余边保持原速。路线缺省（长度 ≤ 1）时按六边距兜底，全部算非路面。
func RouteTravelSeconds(route []TileCoord, from, to TileCoord, roads []RoadLink, perEdgeSeconds float64, stoneRoads bool) float64 {
	edges := RouteEdges(route, from, to)
	if !stoneRoads || edges <= 0 || len(route) <= 1 {
		return float64(edges) * perEdgeSeconds
	}
	roadKeys := make(map[string]struct{}, len(roads))
	for _, link := range roads {
		roadKeys[LinkKey(link)] = struct{}{}
	}
	roadEdges := 0
	for index := 1; index < len(route); index++ {
		link := RoadLink{From: route[index-1], To: route[index]}
		if _, ok := roadKeys[LinkKey(link)]; ok {
			roadEdges++
		}
	}
	offRoad := math.Max(0, float64(edges-roadEdges))
	return (offRoad + float64(roadEdges)/STONE_ROAD_SPEED) * perEdgeSeconds
}
