package sim

import "math"

// 新土地上的矿点：黏土贴湖岸，铁矿借石滩。只在新块生成，主岛不调用。
//
// 生成顺序在湖 / 林 / 石之后：黏土挑湖岸空地（清掉滩上树），铁矿挑一片石滩的内圈；
// 两块都不盖水面、不盖密林、不占连接主岛的补丁走廊。

// DepositKind 是矿点种类。
type DepositKind string

const (
	DepositClay    DepositKind = "clay"
	DepositIronOre DepositKind = "iron-ore"
)

// DepositPlacement 是一格新矿点：坐标 + 表现参数；矿量 / 采集留给生产切片。
type DepositPlacement struct {
	Kind DepositKind `json:"kind"`
	TileCoord
	X       float64 `json:"x"`
	Z       float64 `json:"z"`
	Scale   float64 `json:"scale"`
	Yaw     float64 `json:"yaw"`
	Variant int     `json:"variant"`
	// Amount 是这一格矿点的可采数量。
	Amount int `json:"amount"`
}

// DepositBuildOptions 是生成矿点的输入。
type DepositBuildOptions struct {
	Frame     TileFrame
	Terrain   *TerrainMap
	Covers    *ordMap[TreeCover]
	Land      *ordSet
	Forbidden *ordSet
	Seed      uint32
}

// 黏土 / 铁矿石各自独立盐值：加矿点不会挪树、石、湖。
const (
	ClayPickSalt  uint32 = 0x6a09e667
	ClayPlaceSalt uint32 = 0xbb67ae85
	IronPickSalt  uint32 = 0x3c6ef372
	IronPlaceSalt uint32 = 0xa54ff53a
	AmountSalt    uint32 = 0x510e527f

	ClayShare       = 0.016
	IronShare       = 0.014
	ClayMin         = 10
	ClayMax         = 18
	IronMin         = 8
	IronMax         = 16
	ClayLocalRadius = 3
	ClayPatchMin    = 4
)

func depositTargetOf(landSize int, share float64, minV, maxV int) int {
	value := int(jsRound(float64(landSize) * share))
	if value < minV {
		return minV
	}
	if value > maxV {
		return maxV
	}
	return value
}

func depositCoordOf(frame TileFrame, key int32) TileCoord {
	return DecodeLocalKey(frame, key)
}

func depositHasCover(coord TileCoord, covers *ordMap[TreeCover], frame TileFrame) bool {
	if covers == nil {
		return false
	}
	return covers.has(LocalKey(frame, coord.Col, coord.Row))
}

func depositTerrainAt(options DepositBuildOptions, coord TileCoord) (Terrain, bool) {
	return options.Terrain.TerrainAt(coord.Col, coord.Row)
}

func depositWaterNeighbors(options DepositBuildOptions, coord TileCoord) int {
	count := 0
	for _, near := range Neighbors(coord.Col, coord.Row) {
		if t, ok := depositTerrainAt(options, near); ok && IsWaterTerrain(t) {
			count++
		}
	}
	return count
}

func depositIsSoftLand(options DepositBuildOptions, key int32) bool {
	if options.Forbidden != nil && options.Forbidden.has2(key) {
		return false
	}
	t, ok := depositTerrainAt(options, depositCoordOf(options.Frame, key))
	return ok && !IsWaterTerrain(t) && t != TerrainForest && t != TerrainRocky && t != TerrainGravel
}

func depositIsOpenLand(options DepositBuildOptions, key int32) bool {
	if !depositIsSoftLand(options, key) {
		return false
	}
	return !depositHasCover(depositCoordOf(options.Frame, key), options.Covers, options.Frame)
}

func depositIsStoneLand(options DepositBuildOptions, key int32) bool {
	if options.Forbidden != nil && options.Forbidden.has2(key) {
		return false
	}
	t, ok := depositTerrainAt(options, depositCoordOf(options.Frame, key))
	return ok && (t == TerrainRocky || t == TerrainGravel)
}

// depositFloodOrder 从起点沿允许格做 BFS：返回一片连通的格，顺序本身就是由内向外的。
func depositFloodOrder(start int32, allowed *ordSet, frame TileFrame) []int32 {
	seen := newOrdSet()
	seen.add(start)
	queue := []int32{start}
	for head := 0; head < len(queue); head++ {
		key := queue[head]
		coord := depositCoordOf(frame, key)
		for _, near := range Neighbors(coord.Col, coord.Row) {
			nearKey := LocalKey(frame, near.Col, near.Row)
			if !allowed.has2(nearKey) || seen.has2(nearKey) {
				continue
			}
			seen.add(nearKey)
			queue = append(queue, nearKey)
		}
	}
	return queue
}

type depositPick struct {
	key   int32
	score float64
}

func depositPickZone(
	options DepositBuildOptions,
	allowed *ordSet,
	target, minV int,
	scoreOf func(TileCoord) float64,
) []int32 {
	if allowed == nil || allowed.len() == 0 {
		return nil
	}
	picks := make([]depositPick, 0, allowed.len())
	for _, key := range allowed.iter() {
		coord := depositCoordOf(options.Frame, key)
		picks = append(picks, depositPick{key: key, score: scoreOf(coord)})
	}
	sortDepositPicks(picks)
	for _, pick := range picks {
		order := depositFloodOrder(pick.key, allowed, options.Frame)
		if len(order) < minV {
			continue
		}
		limit := target
		if limit > len(order) {
			limit = len(order)
		}
		return order[:limit]
	}
	return nil
}

func depositPickLocalZone(
	options DepositBuildOptions,
	allowed *ordSet,
	target, minV, radius int,
	scoreOf func(TileCoord) float64,
) []int32 {
	if allowed == nil || allowed.len() == 0 {
		return nil
	}
	picks := make([]depositPick, 0, allowed.len())
	for _, key := range allowed.iter() {
		coord := depositCoordOf(options.Frame, key)
		picks = append(picks, depositPick{key: key, score: scoreOf(coord)})
	}
	sortDepositPicks(picks)
	for _, pick := range picks {
		center := depositCoordOf(options.Frame, pick.key)
		local := newOrdSet()
		for _, key := range allowed.iter() {
			coord := depositCoordOf(options.Frame, key)
			if HexDistance(center, coord) <= radius {
				local.add(key)
			}
		}
		order := depositFloodOrder(pick.key, local, options.Frame)
		if len(order) < minV {
			continue
		}
		limit := target
		if limit > len(order) {
			limit = len(order)
		}
		return order[:limit]
	}
	return nil
}

// sortDepositPicks 对齐 TS `picks.sort((a, b) => b.score - a.score || a.key - b.key)`。
func sortDepositPicks(picks []depositPick) {
	// 稳定插入排序：并列保持候选生成序（与 JS Array.sort 稳定一致，且键已显式比较）。
	for i := 1; i < len(picks); i++ {
		cur := picks[i]
		j := i - 1
		for j >= 0 {
			prev := picks[j]
			if prev.score > cur.score || (prev.score == cur.score && prev.key <= cur.key) {
				break
			}
			picks[j+1] = prev
			j--
		}
		picks[j+1] = cur
	}
}

func depositLakeComponents(options DepositBuildOptions) [][]int32 {
	water := newOrdSet()
	for _, key := range options.Land.iter() {
		if t, ok := depositTerrainAt(options, depositCoordOf(options.Frame, key)); ok && IsWaterTerrain(t) {
			water.add(key)
		}
	}
	var lakes [][]int32
	seen := newOrdSet()
	for _, key := range water.iter() {
		if seen.has2(key) {
			continue
		}
		lake := depositFloodOrder(key, water, options.Frame)
		for _, part := range lake {
			seen.add(part)
		}
		lakes = append(lakes, lake)
	}
	return lakes
}

func depositClayShares(total, lakeCount int) []int {
	if lakeCount <= 1 {
		return []int{total}
	}
	shares := make([]int, 0, lakeCount)
	remaining := total
	for index := 0; index < lakeCount; index++ {
		left := lakeCount - index
		if left == 1 {
			shares = append(shares, remaining)
			break
		}
		var share int
		if index == 0 {
			share = int(math.Max(ClayPatchMin, float64(jsRound(float64(total)*0.6))))
		} else {
			share = int(math.Max(ClayPatchMin, math.Floor(float64(remaining)/float64(left))))
		}
		if share > remaining {
			share = remaining
		}
		shares = append(shares, share)
		remaining -= share
	}
	return shares
}

func depositClayZones(options DepositBuildOptions) [][]int32 {
	total := depositTargetOf(options.Land.len(), ClayShare, ClayMin, ClayMax)
	lakes := depositLakeComponents(options)
	type lakeEntry struct {
		lake  *ordSet
		shore int
	}
	var sorted []lakeEntry
	for _, lake := range lakes {
		lakeSet := newOrdSet()
		for _, key := range lake {
			lakeSet.add(key)
		}
		shore := 0
		for _, key := range options.Land.iter() {
			if !depositIsSoftLand(options, key) {
				continue
			}
			coord := depositCoordOf(options.Frame, key)
			for _, near := range Neighbors(coord.Col, coord.Row) {
				if lakeSet.has2(LocalKey(options.Frame, near.Col, near.Row)) {
					shore++
					break
				}
			}
		}
		if shore > 0 {
			sorted = append(sorted, lakeEntry{lake: lakeSet, shore: shore})
		}
	}
	// TS sort 稳定：按 shore 降序，平手保留湖的发现序。
	for i := 1; i < len(sorted); i++ {
		cur := sorted[i]
		j := i - 1
		for j >= 0 && sorted[j].shore < cur.shore {
			sorted[j+1] = sorted[j]
			j--
		}
		sorted[j+1] = cur
	}
	shares := depositClayShares(total, len(sorted))
	var zones [][]int32
	used := newOrdSet()
	for index, entry := range sorted {
		share := 0
		if index < len(shares) {
			share = shares[index]
		}
		if share < ClayPatchMin {
			continue
		}
		soft := newOrdSet()
		shore := newOrdSet()
		for _, key := range options.Land.iter() {
			if !depositIsSoftLand(options, key) || used.has2(key) {
				continue
			}
			soft.add(key)
			coord := depositCoordOf(options.Frame, key)
			for _, near := range Neighbors(coord.Col, coord.Row) {
				if entry.lake.has2(LocalKey(options.Frame, near.Col, near.Row)) {
					shore.add(key)
					break
				}
			}
		}
		allowed := shore.clone()
		for _, key := range shore.iter() {
			coord := depositCoordOf(options.Frame, key)
			for _, near := range Neighbors(coord.Col, coord.Row) {
				nearKey := LocalKey(options.Frame, near.Col, near.Row)
				if soft.has2(nearKey) {
					allowed.add(nearKey)
				}
			}
		}
		score := func(coord TileCoord) float64 {
			t, _ := depositTerrainAt(options, coord)
			bonus := 0.0
			if t == TerrainMeadow {
				bonus = 1.4
			} else if t == TerrainGrass {
				bonus = 0.8
			}
			return float64(depositWaterNeighbors(options, coord))*3 + bonus +
				Hash2(uint32(coord.Col), uint32(coord.Row), options.Seed^ClayPickSalt)*1.8
		}
		zone := depositPickLocalZone(options, allowed, share, ClayPatchMin, ClayLocalRadius, score)
		if zone == nil {
			continue
		}
		for _, key := range zone {
			used.add(key)
		}
		zones = append(zones, zone)
	}
	if len(zones) > 0 {
		return zones
	}
	fallback := newOrdSet()
	for _, key := range options.Land.iter() {
		if depositIsOpenLand(options, key) {
			fallback.add(key)
		}
	}
	zone := depositPickLocalZone(options, fallback, total, ClayMin, ClayLocalRadius, func(coord TileCoord) float64 {
		t, _ := depositTerrainAt(options, coord)
		bonus := 0.0
		if t == TerrainMeadow {
			bonus = 0.6
		}
		return Hash2(uint32(coord.Col), uint32(coord.Row), options.Seed^ClayPickSalt)*2 + bonus
	})
	if zone == nil {
		return nil
	}
	return [][]int32{zone}
}

func depositIronZone(options DepositBuildOptions) []int32 {
	stone := newOrdSet()
	for _, key := range options.Land.iter() {
		if depositIsStoneLand(options, key) {
			stone.add(key)
		}
	}
	type component struct {
		keys  []int32
		rocky int
		score float64
	}
	var components []component
	seen := newOrdSet()
	for _, key := range stone.iter() {
		if seen.has2(key) {
			continue
		}
		keys := depositFloodOrder(key, stone, options.Frame)
		for _, part := range keys {
			seen.add(part)
		}
		rocky := 0
		for _, part := range keys {
			if t, _ := depositTerrainAt(options, depositCoordOf(options.Frame, part)); t == TerrainRocky {
				rocky++
			}
		}
		coord := depositCoordOf(options.Frame, key)
		components = append(components, component{
			keys:  keys,
			rocky: rocky,
			score: float64(rocky*8+len(keys)) + Hash2(uint32(coord.Col), uint32(coord.Row), options.Seed^IronPickSalt)*3,
		})
	}
	for i := 1; i < len(components); i++ {
		cur := components[i]
		j := i - 1
		for j >= 0 {
			prev := components[j]
			if prev.score > cur.score || (prev.score == cur.score && len(prev.keys) >= len(cur.keys)) {
				break
			}
			components[j+1] = prev
			j--
		}
		components[j+1] = cur
	}
	target := depositTargetOf(options.Land.len(), IronShare, IronMin, IronMax)
	for _, comp := range components {
		if len(comp.keys) < 4 {
			continue
		}
		allowed := newOrdSet()
		for _, key := range comp.keys {
			allowed.add(key)
		}
		var rocky []int32
		for _, key := range comp.keys {
			if t, _ := depositTerrainAt(options, depositCoordOf(options.Frame, key)); t == TerrainRocky {
				rocky = append(rocky, key)
			}
		}
		starts := rocky
		if len(starts) == 0 {
			starts = comp.keys
		}
		starts = append([]int32(nil), starts...)
		// TS sort 只比较 hash 降序（平手保持原顺序稳定）。
		hashOf := func(key int32) float64 {
			coord := depositCoordOf(options.Frame, key)
			return Hash2(uint32(coord.Col), uint32(coord.Row), options.Seed^IronPickSalt)
		}
		for i := 1; i < len(starts); i++ {
			cur := starts[i]
			curHash := hashOf(cur)
			j := i - 1
			for j >= 0 && hashOf(starts[j]) < curHash {
				starts[j+1] = starts[j]
				j--
			}
			starts[j+1] = cur
		}
		order := depositFloodOrder(starts[0], allowed, options.Frame)
		limit := target
		if limit > len(comp.keys) {
			limit = len(comp.keys)
		}
		if limit > len(order) {
			limit = len(order)
		}
		return order[:limit]
	}
	fallback := newOrdSet()
	for _, key := range options.Land.iter() {
		if depositIsOpenLand(options, key) {
			fallback.add(key)
		}
	}
	return depositPickZone(options, fallback, target, IronMin, func(coord TileCoord) float64 {
		water := depositWaterNeighbors(options, coord)
		if water > 6 {
			water = 6
		}
		return float64(6-water)*1.2 +
			Hash2(uint32(coord.Col), uint32(coord.Row), options.Seed^IronPickSalt)*1.5
	})
}

func placeDeposits(options DepositBuildOptions, keys []int32, kind DepositKind) []DepositPlacement {
	salt := ClayPlaceSalt
	if kind == DepositIronOre {
		salt = IronPlaceSalt
	}
	sorted := append([]int32(nil), keys...)
	for i := 1; i < len(sorted); i++ {
		cur := sorted[i]
		j := i - 1
		for j >= 0 && sorted[j] > cur {
			sorted[j+1] = sorted[j]
			j--
		}
		sorted[j+1] = cur
	}
	out := make([]DepositPlacement, 0, len(sorted))
	for _, key := range sorted {
		coord := depositCoordOf(options.Frame, key)
		rng := Mulberry32(MixSeed(options.Seed, salt, uint32(coord.Col), uint32(coord.Row)))
		center := TileCenter(coord.Col, coord.Row)
		x := center.X + (rng()-0.5)*0.14
		z := center.Z + (rng()-0.5)*0.14
		var scale float64
		if kind == DepositClay {
			scale = (0.40 + rng()*0.16) * 0.8
		} else {
			scale = (0.58 + rng()*0.16) * 1.3
		}
		yaw := rng() * math.Pi * 2
		variant := int(math.Floor(rng() * 0x7fffffff))
		minV, maxV := ClayPerDeposit[0], ClayPerDeposit[1]
		if kind == DepositIronOre {
			minV, maxV = IronOrePerDeposit[0], IronOrePerDeposit[1]
		}
		roll := HashUnit(MixSeed(options.Seed, AmountSalt, uint32(coord.Col), uint32(coord.Row)), AmountSalt)
		amount := minV + int(math.Floor(roll*float64(maxV-minV+1)))
		out = append(out, DepositPlacement{
			Kind:      kind,
			TileCoord: coord,
			X:         x,
			Z:         z,
			Scale:     scale,
			Yaw:       yaw,
			Variant:   variant,
			Amount:    amount,
		})
	}
	return out
}

// BuildDeposits 生成一块新土地的矿点：黏土一片、铁矿一片；主岛不要调用。
func BuildDeposits(options DepositBuildOptions) []DepositPlacement {
	if options.Land == nil || options.Land.len() == 0 {
		return []DepositPlacement{}
	}
	if options.Forbidden == nil {
		options.Forbidden = newOrdSet()
	}
	deposits := []DepositPlacement{}
	var clay []int32
	for _, zone := range depositClayZones(options) {
		clay = append(clay, zone...)
	}
	if len(clay) > 0 {
		deposits = append(deposits, placeDeposits(options, clay, DepositClay)...)
	}
	clayKeys := newOrdSet()
	for _, key := range clay {
		clayKeys.add(key)
	}
	ironForbidden := options.Forbidden.clone()
	for _, key := range clayKeys.iter() {
		ironForbidden.add(key)
	}
	ironOptions := options
	ironOptions.Forbidden = ironForbidden
	iron := depositIronZone(ironOptions)
	if iron != nil {
		deposits = append(deposits, placeDeposits(options, iron, DepositIronOre)...)
	}
	for i := 1; i < len(deposits); i++ {
		cur := deposits[i]
		j := i - 1
		for j >= 0 && (deposits[j].Row > cur.Row || (deposits[j].Row == cur.Row && deposits[j].Col > cur.Col)) {
			deposits[j+1] = deposits[j]
			j--
		}
		deposits[j+1] = cur
	}
	return deposits
}
