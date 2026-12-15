package sim

// 镜像 TS test/core/parcels.test.ts（v0.4.8），并钉住 seed 3 的黄金几何/土地数值。

import (
	"math"
	"testing"
)

func parcelKeyOfCoord(coord TileCoord) int32 { return LocalKey(GlobalFrame, coord.Col, coord.Row) }

func TestParcelsDirectionGeometry(t *testing.T) {
	// 方向由 seed 定；补丁只填空地、把两块地接上，解锁格 = base + 自己的补丁
	first := make([]ExpansionDirection, 20)
	second := make([]ExpansionDirection, 20)
	for i := 0; i < 20; i++ {
		first[i] = ExpansionOf(uint32(i + 1))
		second[i] = ExpansionOf(uint32(i + 1))
	}
	stable := true
	seen := map[ExpansionDirection]bool{}
	for i := range first {
		if first[i] != second[i] {
			stable = false
		}
		seen[first[i]] = true
	}
	if !stable || len(seen) != 2 {
		t.Fatalf("expansionOf stable=%v both=%d", stable, len(seen))
	}

	geometry := ParcelGeometryOf(3, ExpansionCW)
	allBases := newOrdSet()
	for _, base := range geometry.Bases {
		for _, key := range base.iter() {
			allBases.add(key)
		}
	}
	patch := geometry.PatchSteps[0]
	focus := UnlockCells(geometry, 1)
	secondBase := geometry.Bases[ExpansionOrder(ExpansionCW)[1]]
	patchHitsBase := 0
	for _, key := range patch.iter() {
		if allBases.has2(key) {
			patchHitsBase++
		}
	}
	if patchHitsBase != 0 || patch.len() == 0 {
		t.Fatalf("patch hits base=%d size=%d", patchHitsBase, patch.len())
	}
	for _, key := range secondBase.iter() {
		if !focus.has2(key) {
			t.Fatalf("focus 缺第二块 base key %d", key)
		}
	}
	for _, key := range patch.iter() {
		if !focus.has2(key) {
			t.Fatalf("focus 缺 patch key %d", key)
		}
	}
	if focus.len() != secondBase.len()+patch.len() {
		t.Fatalf("focus size=%d want=%d", focus.len(), secondBase.len()+patch.len())
	}

	// 黄金值：seed 3 / cw（TS v0.4.8 输出）
	sortedHash := func(s *ordSet) uint32 {
		keys := s.Keys()
		for i := 1; i < len(keys); i++ {
			cur := keys[i]
			j := i - 1
			for j >= 0 && keys[j] > cur {
				keys[j+1] = keys[j]
				j--
			}
			keys[j+1] = cur
		}
		var h uint32
		for _, k := range keys {
			h = h*31 + uint32(k)
		}
		return h
	}
	wantBaseSizes := []int{802, 828, 809, 784}
	wantBaseHashes := []uint32{3560231975, 1755268609, 1273276143, 1150626364}
	wantPatchSizes := []int{111, 93, 230}
	wantPatchHashes := []uint32{2537465821, 3416688032, 4172927508}
	for i, base := range geometry.Bases {
		if base.len() != wantBaseSizes[i] || sortedHash(base) != wantBaseHashes[i] {
			t.Fatalf("base[%d] = size %d hash %d", i, base.len(), sortedHash(base))
		}
	}
	for i, step := range geometry.PatchSteps {
		if step.len() != wantPatchSizes[i] || sortedHash(step) != wantPatchHashes[i] {
			t.Fatalf("patch[%d] = size %d hash %d", i, step.len(), sortedHash(step))
		}
	}
	if focus.len() != 939 {
		t.Fatalf("focus size = %d want 939", focus.len())
	}
	corridor := PatchCorridor(geometry, []int{0, 1})
	if corridor.len() != 3 || sortedHash(corridor) != 601791 {
		t.Fatalf("corridor = size %d hash %d", corridor.len(), sortedHash(corridor))
	}
}

func TestParcelsRevealOrder(t *testing.T) {
	// 显形序从接缝长出去：新格全在 (0,1] 序里，旧图的格恒 -1
	geometry := ParcelGeometryOf(3, ExpansionCW)
	reveal := UnlockRevealOf(geometry, 1)
	focus := UnlockCells(geometry, 1)
	covered := newOrdSet()
	for _, cell := range reveal.NewCells {
		covered.add(parcelKeyOfCoord(cell))
	}
	probe := func(key int32) float64 {
		coord := DecodeLocalKey(GlobalFrame, key)
		center := TileCenter(coord.Col, coord.Row)
		return reveal.RevealOf(center.X, center.Z)
	}
	oldCell := geometry.Bases[0].iter()[0]
	if probe(oldCell) != -1 {
		t.Fatalf("old cell order = %v want -1", probe(oldCell))
	}
	for _, key := range focus.iter() {
		if !covered.has2(key) {
			t.Fatalf("reveal 未覆盖 key %d", key)
		}
		order := probe(key)
		if !(order > 0 && order <= 1) {
			t.Fatalf("new cell order = %v", order)
		}
	}
	if !focus.has2(parcelKeyOfCoord(reveal.Center)) {
		t.Fatalf("center 不在 focus: %+v", reveal.Center)
	}
	if len(reveal.NewCells) != 939 || reveal.Center != (TileCoord{Col: 48, Row: 20}) {
		t.Fatalf("reveal = %d center %+v", len(reveal.NewCells), reveal.Center)
	}
	var h uint32
	for _, c := range reveal.NewCells {
		h = h*31 + uint32(c.Col*1009+c.Row)
	}
	if h != 179282675 {
		t.Fatalf("reveal hash = %d want 179282675", h)
	}
}

func TestParcelsLandCompose(t *testing.T) {
	// 地块序号按解锁次序：主岛 1、第二块 2（补丁跟新块），砍 / 种不丢号，锁格也照实记
	geometry := ParcelGeometryOf(3, ExpansionCW)
	land := BuildParcelLand(ParcelLandOptions{Seed: 3, Direction: ExpansionCW, Owned: []int{0, 1}, Terrain: "standard"})
	coord := func(key int32) TileCoord { return DecodeLocalKey(GlobalFrame, key) }
	numberAt := func(key int32) int {
		tile, ok := land.Tiles.Get(coord(key))
		if !ok {
			return 0
		}
		return tile.Parcel
	}
	mainCell := geometry.Bases[0].iter()[0]
	secondCell := geometry.Bases[1].iter()[0]
	var patchCell int32 = -1
	for _, key := range geometry.PatchSteps[0].iter() {
		c := coord(key)
		if c.Col < 32 && c.Row < 40 {
			patchCell = key
			break
		}
	}
	if patchCell < 0 {
		t.Fatal("patch 应有一格伸进主岛矩形")
	}
	chopCell := int32(-1)
	bareCell := int32(-1)
	for _, key := range geometry.Bases[0].iter() {
		tile, _ := land.Tiles.Get(coord(key))
		if chopCell < 0 && tile.Element != "" {
			chopCell = key
		}
		if bareCell < 0 && tile.Element == "" {
			bareCell = key
		}
		if chopCell >= 0 && bareCell >= 0 {
			break
		}
	}
	shell := ScopedTiles(GlobalFrame, geometry.Bases[0], land.Tiles)
	locked, ok := shell.Get(coord(secondCell))
	if !ok || locked.Parcel != 2 || locked.Inside {
		t.Fatalf("locked shown = %+v/%v", locked, ok)
	}
	chopped := land.Tiles.WithoutElement(coord(chopCell))
	afterChop, _ := chopped.Get(coord(chopCell))
	planted := land.Tiles.WithElement(coord(bareCell), GroundSparseForest)
	afterPlant, _ := planted.Get(coord(bareCell))
	if numberAt(mainCell) != 1 || numberAt(secondCell) != 2 || numberAt(patchCell) != 2 ||
		afterChop.Parcel != 1 || afterPlant.Parcel != 1 {
		t.Fatalf("parcel numbers: main=%d second=%d patch=%d chop=%d plant=%d",
			numberAt(mainCell), numberAt(secondCell), numberAt(patchCell), afterChop.Parcel, afterPlant.Parcel)
	}

	// 主岛与单块图逐格一致：地形 / 元素都一样（黄金值 / 旧档不变靠它）
	expanded := BuildParcelLand(ParcelLandOptions{Seed: 3, Direction: ExpansionCW, Owned: []int{0}, Terrain: "standard"})
	grid := ShapeMap(GridFrame, 3)
	terrain := BuildTerrain(grid.Frame, grid.Inside, grid.Seed, TerrainProfiles[DefaultTerrain])
	covers := BuildCovers(terrain, grid.Seed)
	single := BuildTileMap(grid.Frame, terrain, covers)
	same := true
	for _, cell := range grid.Cells {
		a, _ := expanded.Tiles.Get(cell)
		b, _ := single.Get(cell)
		if a.Terrain != b.Terrain || a.Element != b.Element {
			same = false
			break
		}
	}
	if !same || len(expanded.Grid.Cells) != len(grid.Cells) {
		t.Fatalf("main same=%v cells=%d/%d", same, len(expanded.Grid.Cells), len(grid.Cells))
	}
}

func TestParcelsLandGoldenSeed3(t *testing.T) {
	land := BuildParcelLand(ParcelLandOptions{Seed: 3, Direction: ExpansionCW, Owned: []int{0, 1}, Terrain: "standard"})
	if len(land.Grid.Cells) != 1741 || len(land.Props.Trees) != 1440 || len(land.Props.Rocks) != 95 {
		t.Fatalf("land counts cells=%d trees=%d rocks=%d", len(land.Grid.Cells), len(land.Props.Trees), len(land.Props.Rocks))
	}
	if len(land.Props.Deposits) != 19 || land.Fish.len() != 45 {
		t.Fatalf("deposits=%d fish=%d", len(land.Props.Deposits), land.Fish.len())
	}
	counts := map[Terrain]int{}
	parcelCounts := map[int]int{}
	var th uint32
	for _, c := range land.Grid.Cells {
		tile, _ := land.Tiles.Get(c)
		counts[tile.Terrain]++
		parcel := tile.Parcel
		if parcel == 0 {
			parcel = 1
		}
		parcelCounts[parcel]++
		th = th*31 + uint32(parcel*7+len(tile.Terrain)+len(tile.Element))
	}
	wantCounts := map[Terrain]int{
		TerrainDeepLake: 5, TerrainFlat: 537, TerrainForest: 149, TerrainGrass: 300,
		TerrainGravel: 55, TerrainLake: 40, TerrainMeadow: 649, TerrainRocky: 6,
	}
	for k, v := range wantCounts {
		if counts[k] != v {
			t.Fatalf("terrain %s = %d want %d", k, counts[k], v)
		}
	}
	if parcelCounts[1] != 802 || parcelCounts[2] != 939 {
		t.Fatalf("parcel counts = %+v", parcelCounts)
	}
	if th != 479798547 {
		t.Fatalf("tiles hash = %d want 479798547", th)
	}
	// 主岛不生成矿点
	mainLand := BuildParcelLand(ParcelLandOptions{Seed: 3, Direction: ExpansionCW, Owned: []int{0}, Terrain: "standard"})
	if len(mainLand.Props.Deposits) != 0 || len(mainLand.Grid.Cells) != 802 || len(mainLand.Props.Trees) != 649 || len(mainLand.Props.Rocks) != 62 {
		t.Fatalf("main land cells=%d deposits=%d trees=%d rocks=%d", len(mainLand.Grid.Cells), len(mainLand.Props.Deposits), len(mainLand.Props.Trees), len(mainLand.Props.Rocks))
	}
	// 第二块矿点种类、数量与 TS 一致
	first := land.Props.Deposits[0]
	last := land.Props.Deposits[len(land.Props.Deposits)-1]
	if first.Kind != DepositClay || first.Col != 47 || first.Row != 12 || first.Amount != 314 || math.Abs(first.Scale-0.38687490227818494) > 1e-12 {
		t.Fatalf("first deposit = %+v", first)
	}
	if last.Kind != DepositIronOre || last.Col != 41 || last.Row != 23 || last.Amount != 685 {
		t.Fatalf("last deposit = %+v", last)
	}
}
