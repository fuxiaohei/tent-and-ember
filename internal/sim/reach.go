package sim

// 可达性（TS core/hex/reach 1:1）：这一格从另一格走不走得到。
//
// 走的是**当前**的空地 —— 水面、树林、石滩都过不去；建筑不挡路。
// 树砍了、石头采了，这一格换成没有元素的表（`TileMap.WithoutElement`），这里自然就通了。
// 六边形六邻连通，走不到就是被地形围住了。
//
// 只产出数据，不依赖 three / DOM。

// IsWalkable 这一格走不走得过去：地块内的空地。
// TS 传 `TileInfo | undefined`；Go 零值 TileInfo（Inside=false）= 不存在。
func IsWalkable(tile TileInfo) bool {
	if !tile.Inside {
		return false
	}
	if IsWaterTerrain(tile.Terrain) {
		return false
	}
	if IsForestElement(tile.Element) {
		return false
	}
	if IsStoneElement(tile.Element) {
		return false
	}
	if IsDepositElement(tile.Element) {
		return false
	}
	return true
}

// HasPath 从 from 走到 to 有没有路：终点按空地算。
// 终点是水面 / 林子 / 石滩时直接算走不到（渔场只从岸上看可达性）。
func HasPath(from, to TileCoord, tiles *TileMap) bool {
	if SameCoord(&from, &to) {
		return true
	}
	toTile, _ := tiles.Get(to)
	if !IsWalkable(toTile) {
		return false
	}
	return len(ShortestWalk(from, []TileCoord{to}, tiles)) > 0
}

// WalkableRegion 从 from 出发走得到的全部格（含起点）：空地六邻连通，水 / 林 / 石 / 矿点都不过。
// 起点本身不要求是空地 —— 要问的是「落点往外走能到哪些格」（TS walkableRegion，v0.4.16）。
func WalkableRegion(from TileCoord, tiles *TileMap) []TileCoord {
	seen := map[string]struct{}{TileKey(from): {}}
	region := []TileCoord{from}
	queue := []TileCoord{from}
	for head := 0; head < len(queue); head++ {
		current := queue[head]
		for _, next := range Neighbors(current.Col, current.Row) {
			key := TileKey(next)
			if _, ok := seen[key]; ok {
				continue
			}
			nextTile, _ := tiles.Get(next)
			if !IsWalkable(nextTile) {
				continue
			}
			seen[key] = struct{}{}
			region = append(region, next)
			queue = append(queue, next)
		}
	}
	return region
}

// ShortestWalk 从 origin 走到 targets 里最近的一格：多目标 BFS，交回整条路线（含起点）。
// 起点就在目标里交回 [origin]；一格都走不到交回空。
//
// 目标格本身不要求是空地（铺路要把路接到水上的渔场 / 建筑格上），但中途只走空地。
func ShortestWalk(origin TileCoord, targets []TileCoord, tiles *TileMap) []TileCoord {
	targetKeys := map[string]struct{}{}
	for _, target := range targets {
		targetKeys[TileKey(target)] = struct{}{}
	}
	if _, ok := targetKeys[TileKey(origin)]; ok {
		return []TileCoord{origin}
	}
	// 每格是从哪一格走过来的；起点没有来路
	parents := map[string]*TileCoord{TileKey(origin): nil}
	queue := []TileCoord{origin}
	for head := 0; head < len(queue); head++ {
		current := queue[head]
		for _, next := range Neighbors(current.Col, current.Row) {
			key := TileKey(next)
			if _, ok := parents[key]; ok {
				continue
			}
			if _, ok := targetKeys[key]; ok {
				from := current
				parents[key] = &from
				return TracePath(parents, next)
			}
			nextTile, _ := tiles.Get(next)
			if !IsWalkable(nextTile) {
				continue
			}
			from := current
			parents[key] = &from
			queue = append(queue, next)
		}
	}
	return nil
}

// TracePath 从 BFS 的来路表退回到起点，再翻成正序。
func TracePath(parents map[string]*TileCoord, last TileCoord) []TileCoord {
	path := []TileCoord{last}
	current := parents[TileKey(last)]
	for current != nil {
		path = append(path, *current)
		current = parents[TileKey(*current)]
	}
	// JS path.reverse() 就地翻转
	for i, j := 0, len(path)-1; i < j; i, j = i+1, j-1 {
		path[i], path[j] = path[j], path[i]
	}
	return path
}
