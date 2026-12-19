package sim

import (
	"strconv"
	"strings"
	"testing"
)

// 镜像 TS test/core/construction.test.ts（rev 5b450ca）。
//
// 测试夹具说明：TS 的 tilesOf 是以 0 为中心开窗（|col|、|row| < size）的测试替身；
// 真 *TileMap 的帧内坐标非负，故测试坐标统一平移 +8（偶数行平移保住奇偶行邻接
// 与六边距离），dtc 平移、duc 反平移（断言里照抄 TS 坐标公式时用）。
// cells 的键沿用 TS 测试空间的 tileKey（如 "2,1"），与 TS 字面量一致。
// 窗口严格镜像 TS tilesOf：|col|/|row| ≥ size 的格是图外（零值 TileInfo，不入图）。

// dtc 是 TS 测试坐标 → 包内坐标（+8 平移）。
func dtc(col, row int) TileCoord { return TileCoord{Col: col + 8, Row: row + 8} }

// duc 是包内坐标 → TS 测试坐标（反平移）。
func duc(c TileCoord) TileCoord { return TileCoord{Col: c.Col - 8, Row: c.Row - 8} }

// dtKey 是 TS 测试空间的 tileKey（`col,row`）；入参是包内坐标。
func dtKey(c TileCoord) string {
	u := duc(c)
	return itoa2(u.Col) + "," + itoa2(u.Row)
}

// dtKeyAt 是 TS 测试空间的 tileKey；入参是 TS 坐标字面量。
func dtKeyAt(col, row int) string { return itoa2(col) + "," + itoa2(row) }

// 测试格子（TS FLAT / FOREST / LAKE / STONE）。
var (
	dtFlat   = TileInfo{Inside: true, Terrain: TerrainFlat}
	dtForest = TileInfo{Inside: true, Terrain: TerrainForest, Element: GroundDenseForest}
	dtLake   = TileInfo{Inside: true, Terrain: TerrainLake}
	dtStone  = TileInfo{Inside: true, Terrain: TerrainFlat, Element: GroundManyStones}
)

// dtTilesOf 镜像 TS 测试的 tilesOf：窗口内未登记的格 = 空地（FLAT），
// 窗外（|col|/|row| ≥ size）= 图外（零值，TS get 返回 undefined 的口径）。
// cells 的键是 TS 测试空间的 tileKey。
func dtTilesOf(cells map[string]TileInfo, size int) *TileMap {
	frame := TileFrame{Cols: 2 * size, Rows: 2 * size}
	tiles := make([]TileInfo, frame.Cols*frame.Rows)
	for row := 0; row < frame.Rows; row++ {
		for col := 0; col < frame.Cols; col++ {
			tsCol, tsRow := duc(TileCoord{Col: col, Row: row}).Col, duc(TileCoord{Col: col, Row: row}).Row
			if tsCol <= -size || tsCol >= size || tsRow <= -size || tsRow >= size {
				continue // 图外留零值（Inside=false）
			}
			tiles[LocalKey(frame, col, row)] = dtFlat
		}
	}
	for key, info := range cells {
		parts := strings.Split(key, ",")
		col, _ := strconv.Atoi(parts[0])
		row, _ := strconv.Atoi(parts[1])
		shifted := dtc(col, row)
		tiles[LocalKey(frame, shifted.Col, shifted.Row)] = info
	}
	return &TileMap{frame: frame, cells: tiles}
}

// consSite 镜像 TS 测试的 site()：一座工地（无工人、未暂停）。
func consSite(building string, startedAt *float64, coord TileCoord) BuildSite {
	return BuildSite{
		Building:  building,
		Coord:     coord,
		StartedAt: startedAt,
		Workers:   []BuildWorker{},
		Paused:    false,
	}
}

// consSiteAnnex 是带附属格的工地（TS `{ ...site(...), annex }`）。
func consSiteAnnex(site BuildSite, annex TileCoord) BuildSite {
	site.Annexes = []TileCoord{annex}
	return site
}

// dtSameCoords 是坐标切片逐项比较（TS toEqual 数组结构比较）。
func dtSameCoords(got, want []TileCoord) bool {
	if len(got) != len(want) {
		return false
	}
	for i := range got {
		if got[i] != want[i] {
			return false
		}
	}
	return true
}

// dtSameReasons 是原因切片逐项比较（TS toEqual 数组结构比较）。
func dtSameReasons(got, want []string) bool {
	if len(got) != len(want) {
		return false
	}
	for i := range got {
		if got[i] != want[i] {
			return false
		}
	}
	return true
}

// —— 建造规则 ——

// TestPlaceBlockChecksTerrainBeforeCost 镜像「落位先看地形，再看库存：费用不够是
// resources，营地免费、居住营地要 40 木」。
func TestPlaceBlockChecksTerrainBeforeCost(t *testing.T) {
	tiles := dtTilesOf(map[string]TileInfo{dtKeyAt(2, 1): dtForest, dtKeyAt(3, 1): dtLake, dtKeyAt(4, 3): dtStone}, 8)
	empty := EmptyResources

	// 地形原因优先于费用
	water := dtc(3, 1)
	if got := PlaceBlock("lumber-camp", water, tiles, nil, ResourceStock{Wood: 1000}, nil, nil); got != "water" {
		t.Errorf("placeBlock water = %q, want water", got)
	}

	// 伐木场 20 木
	flat := dtc(1, 1)
	if got := PlaceBlock("lumber-camp", flat, tiles, nil, ResourceStock{Wood: 19}, nil, nil); got != "resources" {
		t.Errorf("placeBlock lumber 19 wood = %q, want resources", got)
	}
	if got := PlaceBlock("lumber-camp", flat, tiles, nil, ResourceStock{Wood: 20}, nil, nil); got != "" {
		t.Errorf("placeBlock lumber 20 wood = %q, want null", got)
	}

	// 仓库要木 50 + 石 10，缺一种都不行
	free := dtc(1, 3)
	if got := PlaceBlock("warehouse", free, tiles, nil, ResourceStock{Wood: 50}, nil, nil); got != "resources" {
		t.Errorf("placeBlock warehouse 50 wood = %q, want resources", got)
	}
	if got := PlaceBlock("warehouse", free, tiles, nil, ResourceStock{Wood: 50, Stone: 10}, nil, nil); got != "" {
		t.Errorf("placeBlock warehouse full = %q, want null", got)
	}

	// 熏鱼坊 60 木 + 10 石，缺一种都不行
	if got := PlaceBlock("smokehouse", free, tiles, nil, ResourceStock{Wood: 60}, nil, nil); got != "resources" {
		t.Errorf("placeBlock smokehouse 60 wood = %q, want resources", got)
	}
	if got := PlaceBlock("smokehouse", free, tiles, nil, ResourceStock{Wood: 60, Stone: 10}, nil, nil); got != "" {
		t.Errorf("placeBlock smokehouse full = %q, want null", got)
	}

	// 营地免费；居住营地 40 木
	if got := PlaceBlock("base-camp", flat, tiles, nil, empty, nil, nil); got != "" {
		t.Errorf("placeBlock base-camp = %q, want null", got)
	}
	if got := PlaceBlock("residence", free, tiles, nil, ResourceStock{Wood: 39}, nil, nil); got != "resources" {
		t.Errorf("placeBlock residence 39 wood = %q, want resources", got)
	}
	if got := PlaceBlock("residence", free, tiles, nil, ResourceStock{Wood: 40}, nil, nil); got != "" {
		t.Errorf("placeBlock residence 40 wood = %q, want null", got)
	}
}

// TestBuildingsKeepOneTileGap 镜像「建筑之间要隔一格：六邻贴着建筑不落，隔一格
// 就行；田不算建筑」。
func TestBuildingsKeepOneTileGap(t *testing.T) {
	tiles := dtTilesOf(map[string]TileInfo{}, 8)
	stock := ResourceStock{Wood: 100}
	camp := consSite("base-camp", fp(0), dtc(1, 1))

	// 贴着建筑的六格都不落，营地也算
	for _, next := range Neighbors(camp.Coord.Col, camp.Coord.Row) {
		if got := PlaceBlock("residence", next, tiles, []BuildSite{camp}, stock, nil, nil); got != "adjacent" {
			t.Errorf("placeBlock beside camp %v = %q, want adjacent", duc(next), got)
		}
	}
	// 隔一格就能落
	if got := PlaceBlock("residence", dtc(3, 1), tiles, []BuildSite{camp}, stock, nil, nil); got != "" {
		t.Errorf("placeBlock two tiles away = %q, want null", got)
	}

	// 田不算建筑：挨着田能落；踩在田上仍拦「田格不能建」
	farm := consSite("plantation", fp(0), dtc(1, 1))
	field := Neighbors(farm.Coord.Col, farm.Coord.Row)[0]
	var besideField TileCoord
	for _, next := range Neighbors(field.Col, field.Row) {
		if HexDistance(next, farm.Coord) > 1 {
			besideField = next
			break
		}
	}
	if got := PlaceBlock("residence", besideField, tiles, []BuildSite{farm}, stock, []TileCoord{field}, nil); got != "" {
		t.Errorf("placeBlock beside field = %q, want null", got)
	}
	if got := PlaceBlock("residence", field, tiles, []BuildSite{farm}, stock, []TileCoord{field}, nil); got != "field" {
		t.Errorf("placeBlock on field = %q, want field", got)
	}
}

// TestCaravanPostTileCountsAsOccupied 镜像「商队出现点那格同「占用」拦 occupied，
// 旁边一格照常能盖」。
func TestCaravanPostTileCountsAsOccupied(t *testing.T) {
	tiles := dtTilesOf(map[string]TileInfo{}, 8)
	stock := ResourceStock{Wood: 50, Stone: 10}
	post := dtc(2, 2)
	atPost := PlaceBlock("warehouse", post, tiles, nil, stock, nil, &post)
	nextDoor := PlaceBlock("warehouse", dtc(4, 2), tiles, nil, stock, nil, &post)
	// TS 以 toEqual({atPost, nextDoor}) 结构比较 → 值比较
	if atPost != "occupied" || nextDoor != "" {
		t.Errorf("post tile = %q / next door = %q, want occupied / null", atPost, nextDoor)
	}
}

// TestFieldTileAndPlantationNeighbors 镜像「田格不能建；种植园周围没有可种邻格
// 时不落」。
func TestFieldTileAndPlantationNeighbors(t *testing.T) {
	stock := ResourceStock{Wood: 100, Stone: 20}
	flat := dtc(1, 1)
	if got := PlaceBlock("residence", flat, dtTilesOf(map[string]TileInfo{}, 8), nil, stock, []TileCoord{flat}, nil); got != "field" {
		t.Errorf("placeBlock residence on field = %q, want field", got)
	}

	blocked := map[string]TileInfo{}
	for _, next := range Neighbors(flat.Col, flat.Row) {
		blocked[dtKey(next)] = dtForest
	}
	if got := PlaceBlock("plantation", flat, dtTilesOf(blocked, 8), nil, stock, nil, nil); got != "no-fields" {
		t.Errorf("placeBlock plantation no fields = %q, want no-fields", got)
	}
	if got := PlaceBlock("plantation", flat, dtTilesOf(blocked, 8), nil, stock, []TileCoord{}, nil); got != "no-fields" {
		t.Errorf("placeBlock plantation no fields (explicit) = %q, want no-fields", got)
	}

	// 唯一的空地是商队出现点：旗标占着，不算可种邻格
	only := Neighbors(flat.Col, flat.Row)[0]
	oneOpen := map[string]TileInfo{}
	for _, next := range Neighbors(flat.Col, flat.Row) {
		if SameCoord(&next, &only) {
			oneOpen[dtKey(next)] = dtFlat
		} else {
			oneOpen[dtKey(next)] = dtForest
		}
	}
	if got := PlaceBlock("plantation", flat, dtTilesOf(oneOpen, 8), nil, stock, nil, nil); got != "" {
		t.Errorf("placeBlock plantation one open = %q, want null", got)
	}
	if got := PlaceBlock("plantation", flat, dtTilesOf(oneOpen, 8), nil, stock, nil, &only); got != "no-fields" {
		t.Errorf("placeBlock plantation open is post = %q, want no-fields", got)
	}
}

// TestSawmillMustTouchLumberCamp 镜像「锯木场要贴着伐木场（含在建）：与伐木场
// 互贴不拦，贴别的建筑照拦」。
func TestSawmillMustTouchLumberCamp(t *testing.T) {
	tiles := dtTilesOf(map[string]TileInfo{}, 8)
	lumber := consSite("lumber-camp", fp(0), dtc(1, 1))
	spot := Neighbors(lumber.Coord.Col, lumber.Coord.Row)[0]

	// 隔着一格不贴：拦 no-lumber-camp
	if got := BuildBlock("sawmill", dtc(3, 1), tiles, []BuildSite{lumber}); got != "no-lumber-camp" {
		t.Errorf("sawmill far away = %q, want no-lumber-camp", got)
	}
	// 贴着伐木场：豁免「贴太近」，费用够就能落（60 木 + 20 石）
	if got := PlaceBlock("sawmill", spot, tiles, []BuildSite{lumber}, ResourceStock{Wood: 60}, nil, nil); got != "resources" {
		t.Errorf("sawmill beside lumber no stone = %q, want resources", got)
	}
	if got := PlaceBlock("sawmill", spot, tiles, []BuildSite{lumber}, ResourceStock{Wood: 60, Stone: 20}, nil, nil); got != "" {
		t.Errorf("sawmill beside lumber = %q, want null", got)
	}
	// 在建的伐木场也算邻格
	if got := BuildBlock("sawmill", spot, tiles, []BuildSite{consSite("lumber-camp", nil, dtc(1, 1))}); got != "" {
		t.Errorf("sawmill beside unbuilt lumber = %q, want null", got)
	}
	// 反向豁免：伐木场贴着已有锯木场也能落（自身树林条件仍要满足）
	saw := consSite("sawmill", fp(0), dtc(1, 1))
	var treeSpot TileCoord
	for _, next := range Neighbors(spot.Col, spot.Row) {
		if !SameCoord(&next, &saw.Coord) {
			treeSpot = next
			break
		}
	}
	treeTiles := dtTilesOf(map[string]TileInfo{dtKey(treeSpot): dtForest}, 8)
	if got := BuildBlock("lumber-camp", spot, treeTiles, []BuildSite{saw}); got != "" {
		t.Errorf("lumber beside sawmill = %q, want null", got)
	}
	// 豁免只给伐木场这一对：贴着别的建筑照拦
	if got := BuildBlock("sawmill", spot, tiles, []BuildSite{consSite("residence", fp(0), dtc(1, 1))}); got != "adjacent" {
		t.Errorf("sawmill beside residence = %q, want adjacent", got)
	}
}

// TestMarketOnlyOne 镜像「市场全场只许一座：在建的也占名额，第二座 market-only
// （名额先于地形）」。
func TestMarketOnlyOne(t *testing.T) {
	tiles := dtTilesOf(map[string]TileInfo{dtKeyAt(3, 1): dtLake}, 8)
	stock := ResourceStock{Wood: 80, Stone: 20}
	open := dtc(1, 1)
	// 费用 80 木 + 20 石
	if got := PlaceBlock("market", open, tiles, nil, ResourceStock{Wood: 80}, nil, nil); got != "resources" {
		t.Errorf("market 80 wood = %q, want resources", got)
	}
	if got := PlaceBlock("market", open, tiles, nil, stock, nil, nil); got != "" {
		t.Errorf("market full price = %q, want null", got)
	}
	// 建成的占名额；在建工地也占名额
	if got := PlaceBlock("market", open, tiles, []BuildSite{consSite("market", fp(0), dtc(4, 4))}, stock, nil, nil); got != "market-only" {
		t.Errorf("second market = %q, want market-only", got)
	}
	if got := PlaceBlock("market", open, tiles, []BuildSite{consSite("market", nil, dtc(4, 4))}, stock, nil, nil); got != "market-only" {
		t.Errorf("second market unbuilt = %q, want market-only", got)
	}
	// 名额先于地形：连水面格都直接报 market-only
	if got := BuildBlock("market", dtc(3, 1), tiles, []BuildSite{consSite("market", fp(0), dtc(4, 4))}); got != "market-only" {
		t.Errorf("market quota before terrain = %q, want market-only", got)
	}
}

// TestBuildBlockTerrainReasons 镜像「空地上能落；水面、树林、石滩、图外与已占的
// 格子各有原因」。
func TestBuildBlockTerrainReasons(t *testing.T) {
	tiles := dtTilesOf(map[string]TileInfo{
		dtKeyAt(1, 1): dtFlat,
		dtKeyAt(2, 1): dtLake,
		dtKeyAt(3, 1): dtForest,
		dtKeyAt(4, 1): TileInfo{Inside: true, Terrain: TerrainRocky, Element: GroundManyStones},
	}, 8)
	got := []string{
		BuildBlock("base-camp", dtc(1, 1), tiles, nil),
		BuildBlock("base-camp", dtc(2, 1), tiles, nil),
		BuildBlock("base-camp", dtc(3, 1), tiles, nil),
		BuildBlock("base-camp", dtc(4, 1), tiles, nil),
		BuildBlock("base-camp", dtc(9, 9), tiles, nil),
		BuildBlock("base-camp", dtc(1, 1), tiles, []BuildSite{consSite("lumber-camp", fp(0), dtc(1, 1))}),
	}
	// TS 以 toEqual 数组比较（null ⇔ 空串）→ 逐项比较
	want := []string{"", "water", "trees", "stones", "outside", "occupied"}
	if !dtSameReasons(got, want) {
		t.Errorf("terrain reasons = %v, want %v", got, want)
	}
}

// TestCampUniqueLumberMany 镜像「营地只许一座，伐木场可以并排摆」。
func TestCampUniqueLumberMany(t *testing.T) {
	tiles := dtTilesOf(map[string]TileInfo{
		dtKeyAt(1, 1): dtFlat,
		dtKeyAt(1, 3): dtFlat,
		dtKeyAt(1, 5): dtFlat,
		dtKeyAt(2, 1): dtForest,
		dtKeyAt(2, 3): dtForest,
		dtKeyAt(2, 5): dtForest,
	}, 8)
	camp := consSite("base-camp", fp(0), dtc(1, 1))
	if got := BuildBlock("base-camp", dtc(1, 3), tiles, []BuildSite{camp}); got != "occupied" {
		t.Errorf("second camp = %q, want occupied", got)
	}
	if got := BuildBlock("lumber-camp", dtc(1, 3), tiles, []BuildSite{camp}); got != "" {
		t.Errorf("lumber beside camp = %q, want null", got)
	}

	lumber := consSite("lumber-camp", fp(0), dtc(1, 3))
	built := []BuildSite{camp, lumber}
	if got := BuildBlock("lumber-camp", dtc(1, 5), tiles, built); got != "" {
		t.Errorf("second lumber = %q, want null", got)
	}
	if got := BuildBlock("lumber-camp", dtc(1, 3), tiles, built); got != "occupied" {
		t.Errorf("lumber on occupied = %q, want occupied", got)
	}
}

// TestUnreachableCornerOpensWhenTreeChopped 镜像「被一圈林子围死的角落落不下去；
// 砍掉一棵树、那一格变空地就通了」。
func TestUnreachableCornerOpensWhenTreeChopped(t *testing.T) {
	// 六邻全是林子，(5,5) 自己还是空地
	west := dtc(4, 5)
	ring := []TileCoord{dtc(6, 5), dtc(6, 6), dtc(5, 6), west, dtc(5, 4), dtc(6, 4)}
	forest := func(cells []TileCoord) *TileMap {
		m := map[string]TileInfo{}
		for _, cell := range cells {
			m[dtKey(cell)] = dtForest
		}
		return dtTilesOf(m, 8)
	}
	camp := consSite("base-camp", fp(0), dtc(0, 0))

	if got := BuildBlock("lumber-camp", dtc(5, 5), forest(ring), []BuildSite{camp}); got != "unreachable" {
		t.Errorf("walled-in corner = %q, want unreachable", got)
	}
	// 营地还没盖的时候没有路可走，这一条不拦
	if got := BuildBlock("lumber-camp", dtc(5, 5), forest(ring), nil); got != "" {
		t.Errorf("walled-in corner without camp = %q, want null", got)
	}
	// 把西边那一格的树砍掉：这一格成了空地，路通了
	chopped := forest(ring).WithoutElement(west)
	if got := BuildBlock("lumber-camp", dtc(5, 5), chopped, []BuildSite{camp}); got != "" {
		t.Errorf("chopped west tile = %q, want null", got)
	}
}

// TestQuarryAndLumberNeedAdjacentElement 镜像「采石场与伐木场都要紧挨着目标地形，
// 隔一格不算」。
func TestQuarryAndLumberNeedAdjacentElement(t *testing.T) {
	rocky := TileInfo{Inside: true, Terrain: TerrainRocky, Element: GroundManyStones}
	if got := BuildBlock("quarry", dtc(1, 1), dtTilesOf(map[string]TileInfo{}, 8), nil); got != "no-stones" {
		t.Errorf("quarry no stones = %q, want no-stones", got)
	}
	if got := BuildBlock("quarry", dtc(1, 1), dtTilesOf(map[string]TileInfo{dtKeyAt(2, 1): rocky}, 8), nil); got != "" {
		t.Errorf("quarry beside stones = %q, want null", got)
	}
	// 隔一格有石头不算边上
	if got := BuildBlock("quarry", dtc(1, 1), dtTilesOf(map[string]TileInfo{dtKeyAt(3, 1): rocky}, 8), nil); got != "no-stones" {
		t.Errorf("quarry stones one tile away = %q, want no-stones", got)
	}
	// 有石头的那一格自己不能盖
	if got := BuildBlock("quarry", dtc(2, 1), dtTilesOf(map[string]TileInfo{dtKeyAt(2, 1): rocky}, 8), nil); got != "stones" {
		t.Errorf("quarry on stones = %q, want stones", got)
	}

	// 伐木场：六邻里得有一格林子，离得太远落不下去
	far := dtTilesOf(map[string]TileInfo{dtKeyAt(1, 1): dtFlat}, 8)
	if got := BuildBlock("lumber-camp", dtc(1, 1), far, nil); got != "no-trees" {
		t.Errorf("lumber no trees = %q, want no-trees", got)
	}
	// 隔一格有树不算边上
	near := dtTilesOf(map[string]TileInfo{dtKeyAt(1, 1): dtFlat, dtKeyAt(3, 1): dtForest}, 8)
	if got := BuildBlock("lumber-camp", dtc(1, 1), near, nil); got != "no-trees" {
		t.Errorf("lumber trees one tile away = %q, want no-trees", got)
	}
	beside := dtTilesOf(map[string]TileInfo{dtKeyAt(1, 1): dtFlat, dtKeyAt(2, 1): dtForest}, 8)
	if got := BuildBlock("lumber-camp", dtc(1, 1), beside, nil); got != "" {
		t.Errorf("lumber beside forest = %q, want null", got)
	}
}

// TestFisheryNeedsShoreAndReach 镜像「渔场落在靠岸的湖面，岸边还得走得到」。
func TestFisheryNeedsShoreAndReach(t *testing.T) {
	shore := dtTilesOf(map[string]TileInfo{dtKeyAt(1, 1): dtFlat, dtKeyAt(2, 1): dtLake}, 8)
	if got := BuildBlock("fishery", dtc(1, 1), shore, nil); got != "not-lake" {
		t.Errorf("fishery on land = %q, want not-lake", got)
	}
	if got := BuildBlock("fishery", dtc(2, 1), shore, nil); got != "" {
		t.Errorf("fishery on lake with shore = %q, want null", got)
	}

	// 六邻全是水：离岸太远
	middle := dtc(0, 0)
	pondCells := map[string]TileInfo{dtKey(middle): dtLake}
	for _, cell := range Neighbors(middle.Col, middle.Row) {
		pondCells[dtKey(cell)] = dtLake
	}
	if got := BuildBlock("fishery", middle, dtTilesOf(pondCells, 8), nil); got != "no-shore" {
		t.Errorf("fishery in open water = %q, want no-shore", got)
	}

	taken := consSite("fishery", fp(0), dtc(2, 1))
	if got := BuildBlock("fishery", dtc(2, 1), shore, []BuildSite{taken}); got != "occupied" {
		t.Errorf("fishery occupied = %q, want occupied", got)
	}

	// 岸边通不通：岸格走不到就落不下，那一格砍成空地就通
	lake := dtc(4, 4)
	ring := Neighbors(lake.Col, lake.Row)
	forestShore := ring[0]
	cells := map[string]TileInfo{dtKey(lake): dtLake}
	for index, cell := range ring {
		if index == 0 {
			cells[dtKey(cell)] = dtForest
		} else {
			cells[dtKey(cell)] = dtLake
		}
	}
	camp := consSite("base-camp", fp(0), dtc(0, 0))
	tiles := dtTilesOf(cells, 8)
	if got := BuildBlock("fishery", lake, tiles, []BuildSite{camp}); got != "unreachable" {
		t.Errorf("fishery shore unreachable = %q, want unreachable", got)
	}
	if got := BuildBlock("fishery", lake, tiles.WithoutElement(forestShore), []BuildSite{camp}); got != "" {
		t.Errorf("fishery shore chopped open = %q, want null", got)
	}
}

// TestWarehouseResidenceOnlyNeedFlatGround 镜像「仓库与居住营地落在空地就行：
// 树、石、水、图外与占格各有原因，能并排摆多座」。
func TestWarehouseResidenceOnlyNeedFlatGround(t *testing.T) {
	tiles := dtTilesOf(map[string]TileInfo{
		dtKeyAt(1, 1): dtFlat,
		dtKeyAt(2, 1): dtLake,
		dtKeyAt(3, 1): dtForest,
		dtKeyAt(4, 1): TileInfo{Inside: true, Terrain: TerrainRocky, Element: GroundManyStones},
		dtKeyAt(1, 3): dtFlat,
		dtKeyAt(1, 5): dtFlat,
	}, 8)
	taken := []BuildSite{consSite("warehouse", fp(0), dtc(1, 1))}
	for _, building := range []string{"warehouse", "residence"} {
		got := []string{
			BuildBlock(building, dtc(1, 1), tiles, nil),
			BuildBlock(building, dtc(2, 1), tiles, nil),
			BuildBlock(building, dtc(3, 1), tiles, nil),
			BuildBlock(building, dtc(4, 1), tiles, nil),
			BuildBlock(building, dtc(9, 9), tiles, nil),
			BuildBlock(building, dtc(1, 1), tiles, taken),
			// 边上没有树没有石头也照落；不同座可以并排摆
			BuildBlock(building, dtc(1, 5), tiles,
				append(append([]BuildSite{}, taken...), consSite("residence", fp(0), dtc(1, 3)))),
		}
		// TS 以 toEqual 数组比较（null ⇔ 空串）→ 逐项比较
		want := []string{"", "water", "trees", "stones", "outside", "occupied", ""}
		if !dtSameReasons(got, want) {
			t.Errorf("%s reasons = %v, want %v", building, got, want)
		}
	}
}

// —— 建造时长与阶段 ——

// TestBuildDurationAndStages 镜像「建造时长与阶段：营地一段比其它建筑短；各自两段
// 后建成；没来齐工人停在地基；进度两段合一」。
func TestBuildDurationAndStages(t *testing.T) {
	camp := consSite("base-camp", fp(100), dtc(1, 2))
	campStage := StageGameSecondsOf("base-camp")
	if got := StageAt(camp, 100+campStage-1); got != "foundation" {
		t.Errorf("camp stage -1 = %q, want foundation", got)
	}
	if got := StageAt(camp, 100+campStage); got != "construction" {
		t.Errorf("camp stage = %q, want construction", got)
	}
	if got := StageAt(camp, 100+TotalGameSecondsOf("base-camp")); got != "finished" {
		t.Errorf("camp stage done = %q, want finished", got)
	}

	lumber := consSite("lumber-camp", fp(100), dtc(1, 2))
	lumberStage := StageGameSecondsOf("lumber-camp")
	if !(lumberStage > campStage) {
		t.Errorf("lumberStage %v should be > campStage %v", lumberStage, campStage)
	}
	if got := StageAt(lumber, 100+lumberStage-1); got != "foundation" {
		t.Errorf("lumber stage -1 = %q, want foundation", got)
	}
	if got := StageAt(lumber, 100+lumberStage); got != "construction" {
		t.Errorf("lumber stage = %q, want construction", got)
	}
	if got := StageAt(lumber, 100+TotalGameSecondsOf("lumber-camp")); got != "finished" {
		t.Errorf("lumber stage done = %q, want finished", got)
	}

	started := consSite("base-camp", fp(100), dtc(1, 2))
	total := TotalGameSecondsOf("base-camp")
	at := *started.StartedAt
	seen := []SiteStage{
		StageAt(started, at),
		StageAt(started, at+total/2),
		StageAt(started, at+total),
	}
	// TS expect(seen).toEqual([...SITE_STAGES]) → 逐项比较
	for i, want := range SiteStages {
		if seen[i] != want {
			t.Errorf("stage[%d] = %q, want %q", i, seen[i], want)
		}
	}

	// 有岗位的工地在人来齐之前不动工：startedAt 为 null 时永远停在地基
	waiting := consSite("lumber-camp", nil, dtc(1, 2))
	if got := StageAt(waiting, 0); got != "foundation" {
		t.Errorf("waiting stage = %q, want foundation", got)
	}
	if got := StageAt(waiting, 10*24*3600); got != "foundation" {
		t.Errorf("waiting stage late = %q, want foundation", got)
	}
	if got := ProgressAt(waiting, 10*24*3600); got != 0 {
		t.Errorf("waiting progress = %v, want 0", got)
	}

	// 进度按两段合起来算：一半一档，建成钉在 1，时钟回跳归零
	progressSite := consSite("lumber-camp", fp(100), dtc(1, 2))
	progressTotal := TotalGameSecondsOf("lumber-camp")
	if got := ProgressAt(progressSite, 100); got != 0 {
		t.Errorf("progress at start = %v, want 0", got)
	}
	// TS toBeCloseTo(0.5)（默认 2 位）；纯除法结果恰为 0.5
	if got := ProgressAt(progressSite, 100+progressTotal/2); !closeTo(got, 0.5, 2) {
		t.Errorf("progress half = %v, want ~0.5", got)
	}
	if got := ProgressAt(progressSite, 100+progressTotal); got != 1 {
		t.Errorf("progress done = %v, want 1", got)
	}
	if got := ProgressAt(progressSite, 100+progressTotal*5); got != 1 {
		t.Errorf("progress overdone = %v, want 1", got)
	}
	if got := ProgressAt(progressSite, 50); got != 0 {
		t.Errorf("progress clock back = %v, want 0", got)
	}
}

// TestFacingDeterministic 镜像「朝向只由格子与建筑决定：同一格永远同一档，落在
// 六档内」。
func TestFacingDeterministic(t *testing.T) {
	first := FacingAt(dtc(3, 4), "base-camp")
	if got := FacingAt(dtc(3, 4), "base-camp"); got != first {
		t.Errorf("facingAt again = %v, want %v", got, first)
	}
	if first < 0 || first >= 6 {
		t.Errorf("facing %v out of 0..6", first)
	}
}

// —— 营地升级条件 ——

// TestCampUpgradeCostAndExperienceOrder 镜像「营地要先建完，再逐项看经验 / 木头 /
// 石头 / 食物：差一点就拦，恰好放行」。
func TestCampUpgradeCostAndExperienceOrder(t *testing.T) {
	tiles := dtTilesOf(map[string]TileInfo{}, 8)
	FULL := ResourceStock{Wood: 100, Stone: 20, Food: 200}
	home := dtc(1, 1)
	camp := consSite("base-camp", fp(0), home)
	// 营地已建成（工期 2 × 10 分钟）
	BUILT := float64(60 * 60)

	if got := CampUpgradeBlock(tiles, []BuildSite{camp}, nil, FULL, 100, 0, nil); got != "not-finished" {
		t.Errorf("upgrade at 0 = %q, want not-finished", got)
	}
	if got := CampUpgradeBlock(tiles, []BuildSite{consSite("base-camp", nil, home)}, nil, FULL, 100, 9999, nil); got != "not-finished" {
		t.Errorf("upgrade unbuilt = %q, want not-finished", got)
	}
	if got := CampUpgradeBlock(tiles, []BuildSite{camp}, nil, FULL, 100, BUILT, nil); got != "" {
		t.Errorf("upgrade ready = %q, want null", got)
	}

	if got := CampUpgradeBlock(tiles, []BuildSite{camp}, nil, FULL, 99, BUILT, nil); got != "experience" {
		t.Errorf("upgrade experience 99 = %q, want experience", got)
	}
	if got := CampUpgradeBlock(tiles, []BuildSite{camp}, nil, ResourceStock{Wood: 99, Stone: 20, Food: 200}, 100, BUILT, nil); got != "wood" {
		t.Errorf("upgrade wood 99 = %q, want wood", got)
	}
	if got := CampUpgradeBlock(tiles, []BuildSite{camp}, nil, ResourceStock{Wood: 100, Stone: 19, Food: 200}, 100, BUILT, nil); got != "stone" {
		t.Errorf("upgrade stone 19 = %q, want stone", got)
	}
	if got := CampUpgradeBlock(tiles, []BuildSite{camp}, nil, ResourceStock{Wood: 100, Stone: 20, Food: 199}, 100, BUILT, nil); got != "food" {
		t.Errorf("upgrade food 199 = %q, want food", got)
	}
}

// TestAnnexCandidatesOnlyEmptyGround 镜像「附属格候选只认空地：水 / 树 / 石 /
// 建筑工地（含别人的附属格）/ 田都不算，全占就拦」。
func TestAnnexCandidatesOnlyEmptyGround(t *testing.T) {
	FULL := ResourceStock{Wood: 100, Stone: 20, Food: 200}
	home := dtc(1, 1)
	camp := consSite("base-camp", fp(0), home)
	BUILT := float64(60 * 60)
	around := Neighbors(home.Col, home.Row)
	a, b, c, d, e, f := around[0], around[1], around[2], around[3], around[4], around[5]
	tiles := dtTilesOf(map[string]TileInfo{
		dtKey(a): dtLake,
		dtKey(b): dtForest,
		dtKey(c): dtStone,
	}, 8)
	sites := []BuildSite{
		camp,
		consSite("residence", fp(0), d),
		consSiteAnnex(consSite("grand-camp", fp(0), dtc(5, 5)), e),
	}
	if got := AnnexCandidates(home, tiles, sites, []TileCoord{f}, nil); len(got) != 0 {
		t.Errorf("annex candidates = %v, want []", got)
	}
	if got := CampUpgradeBlock(tiles, sites, []TileCoord{f}, FULL, 100, BUILT, nil); got != "no-annex" {
		t.Errorf("upgrade no annex = %q, want no-annex", got)
	}
	// 只有水格被堵：候选就是其余五个，按邻居顺序
	got := AnnexCandidates(home, dtTilesOf(map[string]TileInfo{dtKey(a): dtLake}, 8), nil, nil, nil)
	want := []TileCoord{b, c, d, e, f}
	if !dtSameCoords(got, want) {
		t.Errorf("annex candidates = %v, want %v", got, want)
	}
}

// TestGrandCampAnnexCountsAsBuilding 镜像「大营的附属格也算建筑：贴着附属格要隔
// 一格，grand camp 不能直接落位」。
func TestGrandCampAnnexCountsAsBuilding(t *testing.T) {
	tiles := dtTilesOf(map[string]TileInfo{}, 8)
	FULL := ResourceStock{Wood: 100, Stone: 20, Food: 200}
	home := dtc(1, 1)
	annex := Neighbors(home.Col, home.Row)[0]
	grand := consSiteAnnex(consSite("grand-camp", fp(0), home), annex)
	var besideAnnex TileCoord
	for _, next := range Neighbors(annex.Col, annex.Row) {
		if HexDistance(next, home) > 1 {
			besideAnnex = next
			break
		}
	}
	if got := BuildBlock("residence", besideAnnex, tiles, []BuildSite{grand}); got != "adjacent" {
		t.Errorf("beside grand annex = %q, want adjacent", got)
	}
	// 没营地也不能凭空落一座大营
	if got := PlaceBlock("grand-camp", dtc(2, 2), tiles, nil, FULL, nil, nil); got != "upgrade-only" {
		t.Errorf("grand camp direct = %q, want upgrade-only", got)
	}
}

// —— 伐木场升级条件 ——

// TestLumberUpgradeNeedsFinishedAndFreeAnnex 镜像「伐木场要先建完，再要求边上有一
// 个空格做附属格」。
func TestLumberUpgradeNeedsFinishedAndFreeAnnex(t *testing.T) {
	home := dtc(2, 2)
	built := float64(60 * 60)
	lumber := consSite("lumber-camp", fp(0), home)
	tiles := dtTilesOf(map[string]TileInfo{}, 8)

	if got := LumberUpgradeBlock(lumber, tiles, []BuildSite{lumber}, nil, nil, 0); got != "not-finished" {
		t.Errorf("lumber upgrade at 0 = %q, want not-finished", got)
	}
	if got := LumberUpgradeBlock(lumber, tiles, []BuildSite{lumber}, nil, nil, built); got != "" {
		t.Errorf("lumber upgrade ready = %q, want null", got)
	}

	around := Neighbors(home.Col, home.Row)
	full := []BuildSite{lumber}
	for _, coord := range around[:5] {
		full = append(full, consSite("residence", fp(0), coord))
	}
	full = append(full, consSiteAnnex(consSite("warehouse", fp(0), dtc(6, 6)), around[5]))
	if got := LumberAnnexCandidates(home, tiles, full, nil, nil); len(got) != 0 {
		t.Errorf("lumber annex candidates = %v, want []", got)
	}
	if got := LumberUpgradeBlock(lumber, tiles, full, nil, nil, built); got != "no-annex" {
		t.Errorf("lumber upgrade no annex = %q, want no-annex", got)
	}
}

// TestLumberAnnexCanSitInForest 镜像「伐木场的附属格可以落在林子里（营地不行），
// 锯木场与旗标占的格子仍然排除」。
func TestLumberAnnexCanSitInForest(t *testing.T) {
	home := dtc(2, 2)
	built := float64(60 * 60)
	lumber := consSite("lumber-camp", fp(0), home)
	around := Neighbors(home.Col, home.Row)
	tiles := dtTilesOf(map[string]TileInfo{dtKey(around[2]): dtForest}, 8)

	if got := LumberAnnexCandidates(home, tiles, []BuildSite{lumber}, nil, nil); !dtSameCoords(got, around[:]) {
		t.Errorf("lumber annex = %v, want all around", got)
	}
	var want []TileCoord
	for _, coord := range around {
		if !SameCoord(&coord, &around[2]) {
			want = append(want, coord)
		}
	}
	if got := AnnexCandidates(home, tiles, []BuildSite{lumber}, nil, nil); !dtSameCoords(got, want) {
		t.Errorf("camp annex = %v, want %v", got, want)
	}

	sites := []BuildSite{lumber, consSite("sawmill", fp(0), around[0])}
	if got := LumberAnnexCandidates(home, dtTilesOf(map[string]TileInfo{}, 8), sites, nil, cp(around[1])); !dtSameCoords(got, around[2:]) {
		t.Errorf("lumber annex with sawmill/post = %v, want around[2:]", got)
	}
	if got := LumberUpgradeBlock(lumber, dtTilesOf(map[string]TileInfo{}, 8), sites, nil, cp(around[1]), built); got != "" {
		t.Errorf("lumber upgrade with sawmill/post = %q, want null", got)
	}
}

// TestSawmillAcceptsTimberCamp 镜像「锯木场把 timber camp 当伐木场：贴着能落，
// 远处还是 no-lumber-camp」。
func TestSawmillAcceptsTimberCamp(t *testing.T) {
	tiles := dtTilesOf(map[string]TileInfo{}, 8)
	timber := consSite("timber-camp", fp(0), dtc(1, 2))
	// TS 以 .not.toBe('no-lumber-camp') 断言 → Go 反向比较
	if got := BuildBlock("sawmill", dtc(2, 2), tiles, []BuildSite{timber}); got == "no-lumber-camp" {
		t.Errorf("sawmill beside timber camp = %q, must not be no-lumber-camp", got)
	}
	if got := BuildBlock("sawmill", dtc(5, 5), tiles, []BuildSite{timber}); got != "no-lumber-camp" {
		t.Errorf("sawmill far from timber camp = %q, want no-lumber-camp", got)
	}
	if got := PlaceBlock("timber-camp", dtc(1, 1), tiles, nil, EmptyResources, nil, nil); got != "upgrade-only" {
		t.Errorf("timber camp direct = %q, want upgrade-only", got)
	}
}

// TestStartResourceGap 镜像 TS「起手营地三条活路」（v0.4.16）：缺哪样报哪样
// （渔场 / 伐木场 / 采石场同款提示），走不到不算。
func TestStartResourceGap(t *testing.T) {
	spot := dtc(1, 1)
	// 三样全缺按 水 → 树 → 石 报第一条
	if got := BuildBlock("base-camp", spot, dtTilesOf(map[string]TileInfo{}, 8), nil); got != "no-shore" {
		t.Errorf("空图 = %q, want no-shore", got)
	}
	// 三样齐（水岸 / 林缘 / 石缘都走得到）才落得下
	ok := dtTilesOf(map[string]TileInfo{dtKeyAt(3, 1): dtLake, dtKeyAt(5, 1): dtForest, dtKeyAt(7, 1): dtStone}, 8)
	if got := BuildBlock("base-camp", spot, ok, nil); got != "" {
		t.Errorf("三样齐 = %q, want 空", got)
	}
	noShore := dtTilesOf(map[string]TileInfo{dtKeyAt(5, 1): dtForest, dtKeyAt(7, 1): dtStone}, 8)
	if got := BuildBlock("base-camp", spot, noShore, nil); got != "no-shore" {
		t.Errorf("缺水岸 = %q, want no-shore", got)
	}
	noTrees := dtTilesOf(map[string]TileInfo{dtKeyAt(3, 1): dtLake, dtKeyAt(7, 1): dtStone}, 8)
	if got := BuildBlock("base-camp", spot, noTrees, nil); got != "no-trees" {
		t.Errorf("缺林缘 = %q, want no-trees", got)
	}
	noStones := dtTilesOf(map[string]TileInfo{dtKeyAt(3, 1): dtLake, dtKeyAt(5, 1): dtForest}, 8)
	if got := BuildBlock("base-camp", spot, noStones, nil); got != "no-stones" {
		t.Errorf("缺石缘 = %q, want no-stones", got)
	}
	// 树在水墙外：地图上有树但走不到，照样报缺树
	wall := map[string]TileInfo{}
	for index := 0; index < 15; index++ {
		wall[dtKeyAt(4, index-7)] = dtLake
	}
	wall[dtKeyAt(2, 1)] = dtStone
	wall[dtKeyAt(6, 1)] = dtForest
	if got := BuildBlock("base-camp", spot, dtTilesOf(wall, 8), nil); got != "no-trees" {
		t.Errorf("树在水墙外 = %q, want no-trees", got)
	}
}
