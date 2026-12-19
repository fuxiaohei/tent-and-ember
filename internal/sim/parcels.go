package sim

import (
	"math"
	"slices"
	"sort"
	"strconv"
)

// 2×2 分块土地：四块 base 与相邻边补丁的预计算，买地只开开关、不重算。
// 纯数据计算（形状 / 走廊 / 显形序 / 土地合成），不依赖 three / DOM。

// GlobalFrame 是总图 2×2 的帧（左上 / 右上 / 右下 / 左下）。
var GlobalFrame = TileFrame{Cols: GridCols * 2, Rows: GridRows * 2}

var parcelOrigins = [4]TileCoord{
	{Col: 0, Row: 0},
	{Col: GridCols, Row: 0},
	{Col: GridCols, Row: GridRows},
	{Col: 0, Row: GridRows},
}

// ExpansionDirection 是解锁方向（cw / ccw）。
type ExpansionDirection string

const (
	ExpansionCW  ExpansionDirection = "cw"
	ExpansionCCW ExpansionDirection = "ccw"
)

// ExpansionOrder 是解锁环：cw 0→1→2→3，ccw 0→3→2→1。
func ExpansionOrder(direction ExpansionDirection) []int {
	if direction == ExpansionCW {
		return []int{0, 1, 2, 3}
	}
	return []int{0, 3, 2, 1}
}

// ExpansionOf 方向由 seed 摇定：顺 / 逆各一半；同 seed 永远同向。
func ExpansionOf(seed uint32) ExpansionDirection {
	if Mulberry32(MixSeed(seed, ExpansionSalt))() < 0.5 {
		return ExpansionCW
	}
	return ExpansionCCW
}

const (
	ParcelPatchSpan = 5
	ParcelCloseSpan = 7
)

func parcelKeyOf(coord TileCoord) int32 {
	return LocalKey(GlobalFrame, coord.Col, coord.Row)
}

func parcelCoordOf(key int32) TileCoord {
	return DecodeLocalKey(GlobalFrame, key)
}

// ParcelConnect 计算连接两块地的补丁：只填缝隙，闭运算只在走廊内补贴岸凹口。
func parcelConnect(a, b, land *ordSet) *ordSet {
	// 从一块地的岸线向空地 BFS：到这块地的测地距离（步数）
	distanceFrom := func(base *ordSet) *ordMap[int] {
		dist := newOrdMap[int]()
		queue := []int32{}
		for _, key := range base.iter() {
			coord := parcelCoordOf(key)
			for edge := 0; edge < 6; edge++ {
				near := NeighborCoord(coord.Col, coord.Row, edge)
				if !InFrame(GlobalFrame, near.Col, near.Row) {
					continue
				}
				nearKey := parcelKeyOf(near)
				if land.has2(nearKey) || dist.has(nearKey) {
					continue
				}
				dist.set(nearKey, 1)
				queue = append(queue, nearKey)
			}
		}
		for head := 0; head < len(queue); head++ {
			key := queue[head]
			step, _ := dist.get(key)
			coord := parcelCoordOf(key)
			for edge := 0; edge < 6; edge++ {
				near := NeighborCoord(coord.Col, coord.Row, edge)
				if !InFrame(GlobalFrame, near.Col, near.Row) {
					continue
				}
				nearKey := parcelKeyOf(near)
				if land.has2(nearKey) || dist.has(nearKey) {
					continue
				}
				dist.set(nearKey, step+1)
				queue = append(queue, nearKey)
			}
		}
		return dist
	}
	distA := distanceFrom(a)
	distB := distanceFrom(b)
	best := math.MaxInt
	for _, key := range distA.iterKeys() {
		da, _ := distA.get(key)
		if db, ok := distB.get(key); ok {
			if total := da + db; total < best {
				best = total
			}
		}
	}
	patch := newOrdSet()
	if best == math.MaxInt {
		return patch
	}
	sum := newOrdMap[int]()
	for _, key := range distA.iterKeys() {
		da, _ := distA.get(key)
		db, ok := distB.get(key)
		if !ok {
			continue
		}
		total := da + db
		sum.set(key, total)
		if total <= best+ParcelPatchSpan {
			patch.add(key)
		}
	}
	// 只留与最优通道连通的部分：海峡对岸、沙洲背后的散点不要
	core := []int32{}
	for _, key := range patch.iter() {
		total, _ := sum.get(key)
		if total == best {
			core = append(core, key)
		}
	}
	keep := newOrdSet()
	for _, key := range core {
		keep.add(key)
	}
	queue := append([]int32(nil), core...)
	for len(queue) > 0 {
		key := queue[len(queue)-1]
		queue = queue[:len(queue)-1]
		coord := parcelCoordOf(key)
		for edge := 0; edge < 6; edge++ {
			near := NeighborCoord(coord.Col, coord.Row, edge)
			if !InFrame(GlobalFrame, near.Col, near.Row) {
				continue
			}
			nearKey := parcelKeyOf(near)
			if !patch.has2(nearKey) || keep.has2(nearKey) {
				continue
			}
			keep.add(nearKey)
			queue = append(queue, nearKey)
		}
	}
	for _, key := range patch.iter() {
		if !keep.has2(key) {
			patch.delete(key)
		}
	}
	// 闭运算：只在走廊内补贴岸 / 贴补丁的凹口，缝隙才连得干净；走廊外一格不动
	for round := 0; round < 2; round++ {
		filler := []int32{}
		for _, key := range sum.iterKeys() {
			total, _ := sum.get(key)
			if patch.has2(key) || total > best+ParcelCloseSpan {
				continue
			}
			coord := parcelCoordOf(key)
			near := 0
			for edge := 0; edge < 6; edge++ {
				around := NeighborCoord(coord.Col, coord.Row, edge)
				if !InFrame(GlobalFrame, around.Col, around.Row) {
					continue
				}
				aroundKey := parcelKeyOf(around)
				if patch.has2(aroundKey) || land.has2(aroundKey) {
					near++
				}
			}
			if near >= 4 {
				filler = append(filler, key)
			}
		}
		if len(filler) == 0 {
			break
		}
		for _, key := range filler {
			patch.add(key)
		}
	}
	return patch
}

// ParcelGeometry 是一次预计算的结果：四块 base 与解锁环上每一步的补丁。
type ParcelGeometry struct {
	Seed       uint32
	Direction  ExpansionDirection
	Order      []int
	Bases      []*ordSet
	PatchSteps []*ordSet
}

var parcelGeometryCache = map[string]*ParcelGeometry{}

const parcelGeometryCacheMax = 8

// buildBases 是四块 base（全局键）（TS buildBases，v0.4.16 拆出）。
func buildBases(seed uint32) []*ordSet {
	bases := make([]*ordSet, len(parcelOrigins))
	for index, origin := range parcelOrigins {
		shape := ShapeMap(GridFrame, seed+uint32(index))
		set := newOrdSet()
		for _, cell := range shape.Cells {
			set.add(parcelKeyOf(TileCoord{Col: cell.Col + origin.Col, Row: cell.Row + origin.Row}))
		}
		bases[index] = set
	}
	return bases
}

// buildPatchSteps 是链式补丁：逐块接链上家，末块再补一条封环接回块 0（TS buildPatchSteps，v0.4.16 拆出）。
func buildPatchSteps(order []int, bases []*ordSet) []*ordSet {
	allBase := newOrdSet()
	for _, base := range bases {
		for _, key := range base.iter() {
			allBase.add(key)
		}
	}
	patchSteps := []*ordSet{}
	forbidden := allBase.clone()
	for step := 1; step < len(order); step++ {
		prev := bases[order[step-1]].clone()
		if step >= 2 {
			for _, key := range patchSteps[step-2].iter() {
				prev.add(key)
			}
		}
		patch := newOrdSet()
		for _, key := range parcelConnect(prev, bases[order[step]], forbidden).iter() {
			patch.add(key)
		}
		if step == len(order)-1 {
			// 封环那条避开第一条：把第一条临时算进「已有陆地」再量
			skip := forbidden.clone()
			for _, key := range patch.iter() {
				skip.add(key)
			}
			for _, key := range parcelConnect(bases[order[0]], bases[order[step]], skip).iter() {
				patch.add(key)
			}
		}
		patchSteps = append(patchSteps, patch)
		for _, key := range patch.iter() {
			forbidden.add(key)
		}
	}
	return patchSteps
}

// parcelCenterCol/Row 是四块中心（TS CENTER_COL/ROW = GLOBAL_FRAME / 2 - 0.5）。
var (
	parcelCenterCol = float64(GlobalFrame.Cols)/2 - 0.5
	parcelCenterRow = float64(GlobalFrame.Rows)/2 - 0.5
)

// parcelOuterRadius 离四块中心的距离平方：越大越靠地图外沿（TS outerRadius）。
func parcelOuterRadius(key int32) float64 {
	coord := parcelCoordOf(key)
	dc := float64(coord.Col) - parcelCenterCol
	dr := float64(coord.Row) - parcelCenterRow
	return dc*dc + dr*dr
}

// parcelConnected 这一集合六邻连不连通（TS connected）。
func parcelConnected(cells *ordSet) bool {
	if cells.len() <= 1 {
		return true
	}
	start := cells.iter()[0]
	seen := newOrdSet()
	seen.add(start)
	queue := []int32{start}
	for head := 0; head < len(queue); head++ {
		coord := parcelCoordOf(queue[head])
		for edge := 0; edge < 6; edge++ {
			near := NeighborCoord(coord.Col, coord.Row, edge)
			if !InFrame(GlobalFrame, near.Col, near.Row) {
				continue
			}
			nearKey := parcelKeyOf(near)
			if !cells.has2(nearKey) || seen.has2(nearKey) {
				continue
			}
			seen.add(nearKey)
			queue = append(queue, nearKey)
		}
	}
	return seen.len() == cells.len()
}

// shrinkBase 从外沿收掉 base 到不超过 maxSize：保留贴补丁的格与连通性（TS shrinkBase）。
func shrinkBase(base, patchKeys *ordSet, maxSize int) *ordSet {
	if base.len() <= maxSize {
		return base.clone()
	}
	keep := newOrdSet()
	for _, patchKey := range patchKeys.iter() {
		coord := parcelCoordOf(patchKey)
		for edge := 0; edge < 6; edge++ {
			near := NeighborCoord(coord.Col, coord.Row, edge)
			if !InFrame(GlobalFrame, near.Col, near.Row) {
				continue
			}
			key := parcelKeyOf(near)
			if base.has2(key) {
				keep.add(key)
			}
		}
	}
	candidates := []int32{}
	for _, key := range base.iter() {
		if !keep.has2(key) {
			candidates = append(candidates, key)
		}
	}
	// TS: sort((a, b) => outerRadius(b) - outerRadius(a) || b - a)——外沿先收，同半径键大者先
	sort.Slice(candidates, func(i, j int) bool {
		ri, rj := parcelOuterRadius(candidates[i]), parcelOuterRadius(candidates[j])
		if ri != rj {
			return ri > rj
		}
		return candidates[i] > candidates[j]
	})
	current := base.clone()
	tryRemove := func(maxNeighbors int) {
		index := 0
		for current.len() > maxSize && index < len(candidates) {
			batch := []int32{}
			for index < len(candidates) && len(batch) < 16 && current.len()-len(batch) > maxSize {
				key := candidates[index]
				index++
				if !current.has2(key) {
					continue
				}
				coord := parcelCoordOf(key)
				nearby := 0
				for edge := 0; edge < 6; edge++ {
					near := NeighborCoord(coord.Col, coord.Row, edge)
					if InFrame(GlobalFrame, near.Col, near.Row) && current.has2(parcelKeyOf(near)) {
						nearby++
					}
				}
				if nearby > maxNeighbors {
					continue
				}
				batch = append(batch, key)
			}
			if len(batch) == 0 {
				break
			}
			for _, key := range batch {
				current.delete(key)
			}
			if parcelConnected(current) {
				continue
			}
			for _, key := range batch {
				current.add(key)
			}
			for _, key := range batch {
				if current.len() <= maxSize {
					break
				}
				current.delete(key)
				if !parcelConnected(current) {
					current.add(key)
				}
			}
		}
	}
	tryRemove(4)
	if current.len() > maxSize {
		tryRemove(6)
	}
	return current
}

// growBase 从内沿补几格到 minSize：只补空地，优先离四块中心近的格（TS growBase）。
func growBase(base, blocked *ordSet, minSize int) *ordSet {
	if base.len() >= minSize {
		return base.clone()
	}
	current := base.clone()
	for current.len() < minSize {
		best := int32(-1)
		bestRadius := math.Inf(1)
		for _, key := range current.iter() {
			coord := parcelCoordOf(key)
			for edge := 0; edge < 6; edge++ {
				near := NeighborCoord(coord.Col, coord.Row, edge)
				if !InFrame(GlobalFrame, near.Col, near.Row) {
					continue
				}
				nearKey := parcelKeyOf(near)
				if current.has2(nearKey) || blocked.has2(nearKey) {
					continue
				}
				radius := parcelOuterRadius(nearKey)
				if radius < bestRadius || (radius == bestRadius && (best < 0 || nearKey < best)) {
					best = nearKey
					bestRadius = radius
				}
			}
		}
		if best < 0 {
			break
		}
		current.add(best)
	}
	return current
}

// ParcelGeometryOf 分块几何：四块 base + 链式补丁预计算一遍后缓存，买地只开开关。
// 补丁逐块接链上家，末块再补一条封环接回块 0，四块接成一圈。
// 补丁按原始四块算；后三块 base 收到「块 0 面积 − 自己补丁」，使四块总面积差控制在 5% 内（TS v0.4.16）。
func ParcelGeometryOf(seed uint32, direction ExpansionDirection) *ParcelGeometry {
	cacheKey := strconv.FormatUint(uint64(seed), 10) + ":" + string(direction)
	if hit, ok := parcelGeometryCache[cacheKey]; ok {
		return hit
	}
	order := ExpansionOrder(direction)
	bases := buildBases(seed)
	patchSteps := buildPatchSteps(order, bases)
	targetTotal := bases[0].len()
	allPatches := newOrdSet()
	for _, patch := range patchSteps {
		for _, key := range patch.iter() {
			allPatches.add(key)
		}
	}
	for step := 1; step < len(order); step++ {
		id := order[step]
		base := bases[id]
		targetBase := targetTotal - patchSteps[step-1].len()
		if base.len() > targetBase {
			bases[id] = shrinkBase(base, allPatches, targetBase)
		} else if base.len() < targetBase {
			blocked := allPatches.clone()
			for other := 0; other < len(parcelOrigins); other++ {
				if other == id {
					continue
				}
				for _, key := range bases[other].iter() {
					blocked.add(key)
				}
			}
			bases[id] = growBase(base, blocked, targetBase)
		}
	}
	geometry := &ParcelGeometry{
		Seed:       seed,
		Direction:  direction,
		Order:      order,
		Bases:      bases,
		PatchSteps: patchSteps,
	}
	if len(parcelGeometryCache) >= parcelGeometryCacheMax {
		parcelGeometryCache = map[string]*ParcelGeometry{}
	}
	parcelGeometryCache[cacheKey] = geometry
	return geometry
}

// UnlockCells 解锁环第 n 块（下标从 0 算，0 = 主岛）：base + 它收下的补丁。
func UnlockCells(geometry *ParcelGeometry, step int) *ordSet {
	index := geometry.Order[step]
	keys := geometry.Bases[index].clone()
	if step >= 1 && step-1 < len(geometry.PatchSteps) {
		for _, key := range geometry.PatchSteps[step-1].iter() {
			keys.add(key)
		}
	}
	return keys
}

// landBefore 第 n 步之前的陆地：块 0 + 先前各块与它们的补丁。
func parcelLandBefore(geometry *ParcelGeometry, step int) *ordSet {
	land := geometry.Bases[geometry.Order[0]].clone()
	for i := 1; i < step; i++ {
		for _, key := range geometry.Bases[geometry.Order[i]].iter() {
			land.add(key)
		}
		if i-1 < len(geometry.PatchSteps) {
			for _, key := range geometry.PatchSteps[i-1].iter() {
				land.add(key)
			}
		}
	}
	return land
}

// PatchCorridor 补丁走廊：从块 0 走到新块的最短路（只清路径上的补丁格）。
// 地形压平走通，湖不断桥；返回该压平的补丁格集合。
func PatchCorridor(geometry *ParcelGeometry, owned []int) *ordSet {
	order := geometry.Order
	steps := len(owned) - 1
	if steps < 0 {
		steps = 0
	}
	patchKeys := newOrdSet()
	for i := 0; i < steps && i < len(geometry.PatchSteps); i++ {
		for _, key := range geometry.PatchSteps[i].iter() {
			patchKeys.add(key)
		}
	}
	if len(owned) < 2 {
		return newOrdSet()
	}
	inside := geometry.Bases[order[0]].clone()
	for _, id := range owned {
		if id >= 0 && id < len(geometry.Bases) {
			for _, key := range geometry.Bases[id].iter() {
				inside.add(key)
			}
		}
	}
	for _, key := range patchKeys.iter() {
		inside.add(key)
	}
	starts := geometry.Bases[order[0]]
	goals := newOrdSet()
	for _, id := range owned[1:] {
		if id >= 0 && id < len(geometry.Bases) {
			for _, key := range geometry.Bases[id].iter() {
				goals.add(key)
			}
		}
	}

	parents := map[int32]int32{}
	visited := map[int32]bool{}
	queue := []int32{}
	for _, key := range starts.iter() {
		if !inside.has2(key) {
			continue
		}
		parents[key] = -1
		visited[key] = true
		queue = append(queue, key)
	}
	hit := int32(-1)
	for head := 0; head < len(queue) && hit == -1; head++ {
		key := queue[head]
		coord := parcelCoordOf(key)
		for edge := 0; edge < 6; edge++ {
			near := NeighborCoord(coord.Col, coord.Row, edge)
			if !InFrame(GlobalFrame, near.Col, near.Row) {
				continue
			}
			nearKey := parcelKeyOf(near)
			if !inside.has2(nearKey) || visited[nearKey] {
				continue
			}
			parents[nearKey] = key
			visited[nearKey] = true
			if goals.has2(nearKey) {
				hit = nearKey
				break
			}
			queue = append(queue, nearKey)
		}
	}
	if hit == -1 {
		return patchKeys.clone()
	}
	clear := newOrdSet()
	current := hit
	for current != -1 {
		if patchKeys.has2(current) {
			clear.add(current)
		}
		parent, ok := parents[current]
		if !ok {
			break
		}
		current = parent
	}
	return clear
}

// ParcelCells 已解锁块的全部格（帧内键）：块 0 的 base + 各步收下的 base 与补丁。
func ParcelCells(geometry *ParcelGeometry, parcels []int) *ordSet {
	cells := newOrdSet()
	for step, id := range geometry.Order {
		if !slices.Contains(parcels, id) {
			continue
		}
		for _, key := range UnlockCells(geometry, step).iter() {
			cells.add(key)
		}
	}
	return cells
}

// ParcelShape 已解锁格 → 世界的地图形状。
func ParcelShape(seed uint32, owned *ordSet) MapShape {
	keys := owned.iter()
	slices.Sort(keys)
	inside := newOrdSet()
	cells := make([]TileCoord, 0, len(keys))
	for _, key := range keys {
		inside.add(key)
		cells = append(cells, DecodeLocalKey(GlobalFrame, key))
	}
	return MapShape{Seed: seed, Frame: GlobalFrame, Inside: inside, Cells: cells}
}

// UnlockReveal 是解锁动画的数据：焦点块心（飞镜目标）与逐格显形序。
type UnlockReveal struct {
	Center   TileCoord
	NewCells []TileCoord
	RevealOf func(x, z float64) float64
}

// UnlockRevealOf 解锁环第 n 块（下标从 0 算）的显形序：新格从接缝往里长，镜头飞 center。
func UnlockRevealOf(geometry *ParcelGeometry, step int) UnlockReveal {
	focusKeys := UnlockCells(geometry, step)
	before := parcelLandBefore(geometry, step)
	seam := []int32{}
	for _, key := range focusKeys.iter() {
		coord := parcelCoordOf(key)
		for edge := 0; edge < 6; edge++ {
			near := NeighborCoord(coord.Col, coord.Row, edge)
			nearKey := int32(-1)
			if InFrame(GlobalFrame, near.Col, near.Row) {
				nearKey = parcelKeyOf(near)
			}
			if before.has2(nearKey) {
				seam = append(seam, key)
				break
			}
		}
	}
	seen := newOrdSet()
	for _, key := range seam {
		seen.add(key)
	}
	grow := append([]int32(nil), seam...)
	newCells := []TileCoord{}
	for len(grow) > 0 {
		key := grow[0]
		grow = grow[1:]
		newCells = append(newCells, parcelCoordOf(key))
		coord := parcelCoordOf(key)
		for edge := 0; edge < 6; edge++ {
			near := NeighborCoord(coord.Col, coord.Row, edge)
			if !InFrame(GlobalFrame, near.Col, near.Row) {
				continue
			}
			nearKey := parcelKeyOf(near)
			if !focusKeys.has2(nearKey) || seen.has2(nearKey) {
				continue
			}
			seen.add(nearKey)
			grow = append(grow, nearKey)
		}
	}
	if len(newCells) == 0 {
		for _, key := range focusKeys.iter() {
			newCells = append(newCells, parcelCoordOf(key))
		}
	}
	orderOfKey := map[int32]float64{}
	for index, cell := range newCells {
		orderOfKey[parcelKeyOf(cell)] = float64(index+1) / float64(len(newCells))
	}
	known := focusKeys.clone()
	for _, key := range before.iter() {
		known.add(key)
	}
	revealOf := func(x, z float64) float64 {
		coord := TileAt(x, z)
		key := int32(-1)
		if InFrame(GlobalFrame, coord.Col, coord.Row) {
			key = parcelKeyOf(coord)
		}
		if order, ok := orderOfKey[key]; ok {
			return order
		}
		if key >= 0 && known.has2(key) {
			return -1
		}
		best := math.Inf(1)
		for edge := 0; edge < 6; edge++ {
			near := NeighborCoord(coord.Col, coord.Row, edge)
			if !InFrame(GlobalFrame, near.Col, near.Row) {
				continue
			}
			nearKey := parcelKeyOf(near)
			if nearOrder, ok := orderOfKey[nearKey]; ok {
				if nearOrder < best {
					best = nearOrder
				}
			} else if known.has2(nearKey) {
				return -1
			}
		}
		if !math.IsInf(best, 1) {
			return best
		}
		return -1
	}
	index := geometry.Order[step]
	origin := parcelOrigins[index]
	return UnlockReveal{
		Center: TileCoord{
			Col: origin.Col + GridCols/2,
			Row: origin.Row + GridRows/2,
		},
		NewCells: newCells,
		RevealOf: revealOf,
	}
}

// ParcelLandOptions 是 assemble land 的输入。
type ParcelLandOptions struct {
	Seed      uint32
	Direction ExpansionDirection
	// Owned 是已解锁块号（必含 0；按解锁环前缀走）。
	Owned   []int
	Terrain TerrainKind
	// Patch 解锁时带连接补丁（展示页可关掉看原样）。
	Patch *bool
	// ClearPath 补丁清出可走走廊（展示页可关掉看原样）。
	ClearPath *bool
}

// ParcelLand 是组装好的已解锁块土地。
type ParcelLand struct {
	Grid    MapShape
	Terrain *TerrainMap
	Tiles   *TileMap
	Props   MapProps
	Fish    *FishMap
}

// BuildParcelLand 组装已解锁块的土地：owned 块的 base + 生效补丁 → 全局 shape / terrain / tiles / props。
func BuildParcelLand(options ParcelLandOptions) ParcelLand {
	geometry := ParcelGeometryOf(options.Seed, options.Direction)
	order := geometry.Order
	owned := append([]int(nil), options.Owned...)
	if len(owned) == 0 {
		owned = []int{order[0]}
	}
	patchOn := options.Patch == nil || *options.Patch
	clearOn := options.ClearPath == nil || *options.ClearPath
	steps := len(owned) - 1
	if steps < 0 {
		steps = 0
	}
	patchByOwner := map[int]*ordSet{}
	patchKeys := newOrdSet()
	for i := 0; i < steps && i < len(geometry.PatchSteps); i++ {
		owner := order[i+1]
		set, ok := patchByOwner[owner]
		if !ok {
			set = newOrdSet()
			patchByOwner[owner] = set
		}
		for _, key := range geometry.PatchSteps[i].iter() {
			set.add(key)
			patchKeys.add(key)
		}
	}
	clearKeys := newOrdSet()
	if clearOn && patchOn {
		clearKeys = PatchCorridor(geometry, owned)
	}

	type parcelRegion struct {
		tiles  []TerrainTile
		seed   uint32
		parcel int
	}
	profile := TerrainProfiles[options.Terrain]
	regions := []parcelRegion{}
	for _, id := range owned {
		parcel := slices.Index(order, id) + 1
		if id == order[0] {
			local := ShapeMap(GridFrame, options.Seed+uint32(id))
			localTerrain := BuildTerrain(GridFrame, local.Inside, options.Seed+uint32(id), profile)
			origin := parcelOrigins[id]
			region := make([]TerrainTile, 0, len(localTerrain.Tiles))
			for _, tile := range localTerrain.Tiles {
				region = append(region, TerrainTile{
					TileCoord: TileCoord{Col: tile.Col + origin.Col, Row: tile.Row + origin.Row},
					Terrain:   tile.Terrain,
				})
			}
			regions = append(regions, parcelRegion{tiles: region, seed: options.Seed + uint32(id), parcel: parcel})
			continue
		}
		compose := geometry.Bases[id].clone()
		if patchOn {
			if set, ok := patchByOwner[id]; ok {
				for _, key := range set.iter() {
					compose.add(key)
				}
			}
		}
		composed := BuildTerrain(GlobalFrame, compose, options.Seed+uint32(id), profile)
		tiles := append([]TerrainTile(nil), composed.Tiles...)
		regions = append(regions, parcelRegion{tiles: tiles, seed: options.Seed + uint32(id), parcel: parcel})
	}

	tilesByKey := map[int32]TerrainTile{}
	for _, region := range regions {
		for _, tile := range region.tiles {
			key := parcelKeyOf(tile.TileCoord)
			if clearKeys.has2(key) {
				tile.Terrain = TerrainMeadow
			}
			tilesByKey[key] = tile
		}
	}
	keys := make([]int32, 0, len(tilesByKey))
	for key := range tilesByKey {
		keys = append(keys, key)
	}
	slices.Sort(keys)
	merged := make([]TerrainTile, 0, len(keys))
	terrainLand := newOrdSet()
	terr := newOrdMap[Terrain]()
	for _, key := range keys {
		tile := tilesByKey[key]
		merged = append(merged, tile)
		terrainLand.add(key)
		terr.set(key, tile.Terrain)
	}
	terrain := &TerrainMap{Tiles: merged, land: terrainLand, frame: GlobalFrame, terr: terr}
	inside := terrainLand.clone()
	grid := ParcelShape(options.Seed, inside)

	covers := newOrdMap[TreeCover]()
	type regionCoverSet struct {
		region *parcelRegion
		covers *ordMap[TreeCover]
	}
	regionCoverSets := []regionCoverSet{}
	for index := range regions {
		region := &regions[index]
		regionTerrain := &TerrainMap{Tiles: region.tiles, frame: GlobalFrame}
		regionCovers := BuildCovers(regionTerrain, region.seed)
		for _, key := range clearKeys.iter() {
			regionCovers.delete(key)
		}
		for _, key := range regionCovers.iterKeys() {
			cover, _ := regionCovers.get(key)
			covers.set(key, cover)
		}
		regionCoverSets = append(regionCoverSets, regionCoverSet{region: region, covers: regionCovers})
	}
	// 矿点只铺在第二块及以后的新地：主岛连生成入口都不进；补丁走廊留空
	depositForbidden := patchKeys.clone()
	for _, key := range clearKeys.iter() {
		depositForbidden.add(key)
	}
	deposits := []DepositPlacement{}
	for index := range regions {
		if index == 0 {
			continue
		}
		region := &regions[index]
		landSet := newOrdSet()
		for _, tile := range region.tiles {
			landSet.add(parcelKeyOf(tile.TileCoord))
		}
		found := BuildDeposits(DepositBuildOptions{
			Frame:     GlobalFrame,
			Terrain:   terrain,
			Covers:    covers,
			Land:      landSet,
			Forbidden: depositForbidden,
			Seed:      region.seed,
		})
		deposits = append(deposits, found...)
	}
	depositKeys := map[string]bool{}
	for _, deposit := range deposits {
		key := TileKey(deposit.TileCoord)
		depositKeys[key] = true
		coverKey := parcelKeyOf(deposit.TileCoord)
		covers.delete(coverKey)
		for index := range regionCoverSets {
			regionCoverSets[index].covers.delete(coverKey)
		}
	}

	trees := []TreePlacement{}
	for _, set := range regionCoverSets {
		regionTerrain := &TerrainMap{Tiles: set.region.tiles, frame: GlobalFrame}
		trees = append(trees, BuildTrees(regionTerrain, set.region.seed, set.covers)...)
	}
	depositElements := map[int32]GroundElement{}
	for _, deposit := range deposits {
		depositElements[parcelKeyOf(deposit.TileCoord)] = GroundElement(deposit.Kind)
	}
	parcelOf := map[int32]int{}
	for _, region := range regions {
		for _, tile := range region.tiles {
			parcelOf[parcelKeyOf(tile.TileCoord)] = region.parcel
		}
	}
	tiles := BuildTileMapWith(GlobalFrame, terrain, covers, depositElements, parcelOf)
	rocks := []RockPlacement{}
	for _, rock := range BuildRocks(terrain, options.Seed) {
		if depositKeys[TileKey(rock.TileCoord)] {
			continue
		}
		rocks = append(rocks, rock)
	}
	return ParcelLand{
		Grid:    grid,
		Terrain: terrain,
		Tiles:   tiles,
		Props: MapProps{
			Trees:    trees,
			Rocks:    rocks,
			Deposits: deposits,
		},
		Fish: BuildFish(terrain, options.Seed),
	}
}
