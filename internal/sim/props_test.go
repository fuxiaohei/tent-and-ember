package sim

import "testing"

// 镜像 TS test/core/hex/props.test.ts（rev 5b450ca）。

func propsOf(seed uint32) (*TerrainMap, *ordMap[TreeCover], MapProps) {
	shape := ShapeMap(GridFrame, seed)
	terrain := BuildTerrain(GridFrame, shape.Inside, seed, TerrainProfiles[DefaultTerrain])
	covers := BuildCovers(terrain, seed)
	return terrain, covers, BuildMapProps(terrain, seed, covers)
}

func TestPropsPlacementDiscipline(t *testing.T) {
	terrain, covers, props := propsOf(7)

	// 树只长在有覆盖的格子上（每格都要摆出来，不能漏格）
	treeCells := map[TileCoord]bool{}
	for _, tree := range props.Trees {
		treeCells[tree.TileCoord] = true
		if cover, _ := covers.get(LocalKey(GridFrame, tree.Col, tree.Row)); cover != tree.Cover {
			t.Fatalf("树覆盖不符: %+v", tree)
		}
	}
	for _, key := range covers.iterKeys() {
		coord := DecodeLocalKey(GridFrame, key)
		if !treeCells[coord] {
			t.Fatalf("(%d,%d) 有覆盖却没树", coord.Col, coord.Row)
		}
	}

	// 石头只落在岩床 / 砾石边，且这些格每格都有
	rockCells := map[TileCoord]bool{}
	for _, rock := range props.Rocks {
		rockCells[rock.TileCoord] = true
		kind, _ := terrain.TerrainAt(rock.Col, rock.Row)
		if kind != TerrainRocky && kind != TerrainGravel {
			t.Fatalf("石头落在 %s 上", kind)
		}
	}
	for _, tile := range terrain.Tiles {
		want := tile.Terrain == TerrainRocky || tile.Terrain == TerrainGravel
		if rockCells[tile.TileCoord] != want {
			t.Fatalf("(%d,%d) 石头有无与地形不符", tile.Col, tile.Row)
		}
	}

	if len(props.Trees) == 0 || len(props.Rocks) == 0 {
		t.Fatal("树石都应非空")
	}
}

func TestPropsResourceRanges(t *testing.T) {
	_, _, props := propsOf(7)
	for _, tree := range props.Trees {
		if tree.Wood < WoodPerTree[0] || tree.Wood > WoodPerTree[1] {
			t.Fatalf("wood %d 超区间", tree.Wood)
		}
	}
	for _, rock := range props.Rocks {
		if rock.Stone < StonePerRock[0] || rock.Stone > StonePerRock[1] {
			t.Fatalf("stone %d 超区间", rock.Stone)
		}
	}
}

func TestPropsTileResources(t *testing.T) {
	_, _, props := propsOf(7)
	noFish := newOrdMap[FishStock]()

	wood := 0
	for _, tree := range props.Trees {
		if tree.Col == 19 && tree.Row == 1 {
			wood += tree.Wood
		}
	}
	if wood <= 0 {
		t.Fatal("前提：(19,1) 应有树")
	}
	res := TileResourcesOf(&props, noFish, GridFrame, TileCoord{19, 1})
	if res.Wood != wood || res.Stone != 0 || res.Fish != (struct{ Current, Cap int }{}) {
		t.Fatalf("(19,1) 合计 = %+v", res)
	}

	stone := 0
	for _, rock := range props.Rocks {
		if rock.Col == 13 && rock.Row == 6 {
			stone += rock.Stone
		}
	}
	if stone <= 0 {
		t.Fatal("前提：(13,6) 应有石头")
	}
	res = TileResourcesOf(&props, noFish, GridFrame, TileCoord{13, 6})
	if res.Stone != stone || res.Wood != 0 {
		t.Fatalf("(13,6) 合计 = %+v", res)
	}
}

func TestPropsWithoutTreesRocks(t *testing.T) {
	_, _, props := propsOf(7)
	tree := props.Trees[0]
	count := 0
	for _, item := range props.Trees {
		if item.Col == tree.Col && item.Row == tree.Row {
			count++
		}
	}

	next := WithoutTrees(&props, tree.TileCoord)
	if next == &props {
		t.Fatal("去掉树应换新份")
	}
	if len(next.Trees) != len(props.Trees)-count {
		t.Fatalf("树数 = %d, want %d", len(next.Trees), len(props.Trees)-count)
	}
	for _, item := range next.Trees {
		if item.Col == tree.Col && item.Row == tree.Row {
			t.Fatal("这一格的树应清空")
		}
	}
	if TileWoodOf(next, tree.TileCoord) != 0 {
		t.Fatal("这一格木头应为 0")
	}
	// 别的格的木头一点没少
	for _, other := range props.Trees {
		if other.Col == tree.Col && other.Row == tree.Row {
			continue
		}
		if TileWoodOf(next, other.TileCoord) != TileWoodOf(&props, other.TileCoord) {
			t.Fatal("别的格木头被动了")
		}
		break
	}
	if got := WithoutTrees(&props, TileCoord{-1, -1}); got != &props {
		t.Fatal("没树的格应原样交回")
	}

	// 石头按块相加；去掉一格石头不动别的格与树
	stoneProps := &MapProps{
		Trees: []TreePlacement{{TileCoord: TileCoord{1, 0}, Wood: 60}},
		Rocks: []RockPlacement{
			{TileCoord: TileCoord{0, 0}, Stone: 200},
			{TileCoord: TileCoord{0, 0}, Stone: 40},
			{TileCoord: TileCoord{1, 0}, Stone: 240},
		},
	}
	if got := TileStoneOf(stoneProps, TileCoord{0, 0}); got != 240 {
		t.Fatalf("石头合计 = %d, want 240", got)
	}
	if got := TileStoneOf(stoneProps, TileCoord{2, 0}); got != 0 {
		t.Fatalf("空格石头 = %d", got)
	}
	trimmed := WithoutRocks(stoneProps, TileCoord{0, 0})
	if len(trimmed.Rocks) != 1 || trimmed.Rocks[0].Col != 1 {
		t.Fatalf("裁剪后 = %+v", trimmed.Rocks)
	}
	if len(trimmed.Trees) != 1 {
		t.Fatal("树不该动")
	}
	if got := WithoutRocks(trimmed, TileCoord{0, 0}); got != trimmed {
		t.Fatal("没石头应原样交回")
	}
}
