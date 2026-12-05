package sim

import (
	"math"
	"reflect"
	"slices"
	"testing"
)

// 镜像 TS test/core/hex/specimens.test.ts（rev acb1c08）。

// specimenByID 是 TS (specimens, id) => specimens.find((specimen) => specimen.id === id)!。
func specimenByID(specimens []GroundSpecimen, id GroundSpecimenId) GroundSpecimen {
	for _, specimen := range specimens {
		if specimen.ID == id {
			return specimen
		}
	}
	panic("specimen: missing " + string(id))
}

// TS it：四张样张：树林 / 石滩数量与位置，每次生成一致
func TestSpecimensGroundSheet(t *testing.T) {
	specimens := BuildGroundSpecimens()
	ids := make([]string, 0, len(specimens))
	for _, specimen := range specimens {
		ids = append(ids, string(specimen.ID))
	}
	if !slices.Equal(ids, []string{"dense-forest", "sparse-forest", "many-stones", "few-stones"}) {
		t.Fatalf("样张顺序不对：%v", ids)
	}

	dense := specimenByID(specimens, "dense-forest")
	if dense.Terrain != TerrainForest {
		t.Fatalf("密林样张应落在 forest，实得 %s", dense.Terrain)
	}
	if len(dense.Trees) < TreesPerTile["dense"][0] || len(dense.Trees) > TreesPerTile["dense"][1] {
		t.Fatalf("密林样张树数 %d 超区间 %v", len(dense.Trees), TreesPerTile["dense"])
	}
	if len(dense.Rocks) != 0 {
		t.Fatal("树林样张不该有石头")
	}

	sparse := specimenByID(specimens, "sparse-forest")
	if sparse.Terrain != TerrainGrass {
		t.Fatalf("疏林样张应落在 grass，实得 %s", sparse.Terrain)
	}
	if len(sparse.Trees) < TreesPerTile["sparse"][0] || len(sparse.Trees) > TreesPerTile["sparse"][1] {
		t.Fatalf("疏林样张树数 %d 超区间 %v", len(sparse.Trees), TreesPerTile["sparse"])
	}
	if len(sparse.Rocks) != 0 {
		t.Fatal("树林样张不该有石头")
	}

	many := specimenByID(specimens, "many-stones")
	if many.Terrain != TerrainRocky {
		t.Fatalf("多石样张应落在 rocky，实得 %s", many.Terrain)
	}
	if len(many.Trees) != 0 {
		t.Fatal("石滩样张不该有树")
	}
	if len(many.Rocks) != RocksPerTile[TerrainRocky][1] {
		t.Fatalf("多石样张应 %d 块石头，实得 %d", RocksPerTile[TerrainRocky][1], len(many.Rocks))
	}

	few := specimenByID(specimens, "few-stones")
	if few.Terrain != TerrainGravel {
		t.Fatalf("少石样张应落在 gravel，实得 %s", few.Terrain)
	}
	if len(few.Trees) != 0 {
		t.Fatal("石滩样张不该有树")
	}
	if len(few.Rocks) != RocksPerTile[TerrainGravel][1] {
		t.Fatalf("少石样张应 %d 块石头，实得 %d", RocksPerTile[TerrainGravel][1], len(few.Rocks))
	}

	// 样张的坐标已经平移到格心：所有树 / 石头都在中心附近
	for _, specimen := range specimens {
		for _, tree := range specimen.Trees {
			if math.Hypot(tree.X, tree.Z) >= 1 {
				t.Fatalf("树 %v 离格心过远", tree)
			}
		}
		for _, rock := range specimen.Rocks {
			if math.Hypot(rock.X, rock.Z) >= 1 {
				t.Fatalf("石头 %v 离格心过远", rock)
			}
		}
	}

	// 同一份样张每次生成完全一致
	if !reflect.DeepEqual(BuildGroundSpecimens(), specimens) {
		t.Fatal("同一份样张每次生成应完全一致")
	}
}
