package sim

import (
	"slices"
	"testing"
)

// 镜像 TS test/core/planting.test.ts（rev 5b450ca）。

func TestPlantingGrowableSeconds(t *testing.T) {
	// 整段春天全算、整段冬天不算、跨四季只算非冬天那几段
	if got := GrowableSecondsBetween(0, 5*DayGameSeconds); got != 5*DayGameSeconds {
		t.Fatalf("春 5 天 = %v", got)
	}
	if got := GrowableSecondsBetween(15*DayGameSeconds, 20*DayGameSeconds); got != 0 {
		t.Fatalf("整冬应为 0，得到 %v", got)
	}
	if got := GrowableSecondsBetween(13*DayGameSeconds, 17*DayGameSeconds); got != 2*DayGameSeconds {
		t.Fatalf("跨冬 13→17 = %v", got)
	}
	if got := GrowableSecondsBetween(13*DayGameSeconds, 21*DayGameSeconds); got != 3*DayGameSeconds {
		t.Fatalf("跨四季 13→21 = %v", got)
	}
	if got := GrowableSecondsBetween(10*DayGameSeconds, 10*DayGameSeconds); got != 0 {
		t.Fatalf("同刻应为 0，得到 %v", got)
	}
	if got := GrowableSecondsBetween(10*DayGameSeconds, 5*DayGameSeconds); got != 0 {
		t.Fatalf("倒序应为 0，得到 %v", got)
	}
}

func TestPlantingMatureSeconds(t *testing.T) {
	// 成熟时长：疏林 8 个生长期日、密林 12 个
	got := []float64{PlantingMatureSeconds(TreeSparse), PlantingMatureSeconds(TreeDense)}
	want := []float64{PlantingSparseGameDays * DayGameSeconds, PlantingDenseGameDays * DayGameSeconds}
	if !slices.Equal(got, want) {
		t.Fatalf("plantingMatureSeconds = %v，期望 %v", got, want)
	}
}

func TestPlantingWeightOf(t *testing.T) {
	// 权重是地形概率 ÷ 距离：越近越重，距离 0 不选
	got := []float64{PlantingWeightOf(1, 1), PlantingWeightOf(1, 2), PlantingWeightOf(0.7, 1)}
	want := []float64{1, 0.5, 0.7}
	if !slices.Equal(got, want) {
		t.Fatalf("plantingWeightOf = %v，期望 %v", got, want)
	}
	got2 := []float64{PlantingWeightOf(1, 0), PlantingWeightOf(-1, 2)}
	want2 := []float64{0, 0}
	if !slices.Equal(got2, want2) {
		t.Fatalf("plantingWeightOf 边界 = %v，期望 %v", got2, want2)
	}
}

func TestPlantingPickWeighted(t *testing.T) {
	// 轮盘按权重挑：roll 落在第一格 / 最后一格 / 空表 / 全 0
	cells := []string{"a", "b"}
	weightOf := func(cell string) float64 {
		if cell == "a" {
			return 1
		}
		return 3
	}
	got := make([]string, 0, 4)
	for _, roll := range []float64{0, 0.24, 0.26, 0.99} {
		picked, ok := PickWeighted(cells, weightOf, roll)
		if !ok {
			t.Fatalf("roll=%v 应挑出一格", roll)
		}
		got = append(got, picked)
	}
	want := []string{"a", "a", "b", "b"}
	if !slices.Equal(got, want) {
		t.Fatalf("pickWeighted = %v，期望 %v", got, want)
	}
	if picked, ok := PickWeighted([]string{}, func(string) float64 { return 1 }, 0.5); ok || picked != "" {
		t.Fatalf("空表应交回 null，得到 %q,%v", picked, ok)
	}
	if picked, ok := PickWeighted(cells, func(string) float64 { return 0 }, 0.5); ok || picked != "" {
		t.Fatalf("权重全 0 应交回 null，得到 %q,%v", picked, ok)
	}
}

func TestPlantingCoverByTerrain(t *testing.T) {
	// 森林按 FOREST_SPARSE 分密 / 疏，草地草甸只出疏林，别的地形不长
	seen := map[TreeCover]bool{}
	for index := 0; index < 20; index++ {
		cover, ok := PlantingCoverOf(TileCoord{Col: index, Row: 0}, TerrainForest, 7)
		if !ok {
			t.Fatalf("森林格 %d 应出覆盖", index)
		}
		seen[cover] = true
	}
	if len(seen) != 2 || !seen[TreeDense] || !seen[TreeSparse] {
		t.Fatalf("森林覆盖应密疏都有，得到 %v", seen)
	}
	if cover, ok := PlantingCoverOf(TileCoord{}, TerrainGrass, 7); !ok || cover != TreeSparse {
		t.Fatalf("草地应出疏林，得到 %q,%v", cover, ok)
	}
	if cover, ok := PlantingCoverOf(TileCoord{}, TerrainMeadow, 7); !ok || cover != TreeSparse {
		t.Fatalf("草甸应出疏林，得到 %q,%v", cover, ok)
	}
	if cover, ok := PlantingCoverOf(TileCoord{}, TerrainRocky, 7); ok || cover != "" {
		t.Fatalf("石滩不该长，得到 %q,%v", cover, ok)
	}
	if cover, ok := PlantingCoverOf(TileCoord{}, TerrainLake, 7); ok || cover != "" {
		t.Fatalf("湖面不该长，得到 %q,%v", cover, ok)
	}
}

func TestPlantingPlantedTreesDeterministic(t *testing.T) {
	// 同一格同一覆盖永远同一片树；棵数与木头都落在既有区间
	coord := TileCoord{Col: 3, Row: 4}
	first := PlantedTreesAt(coord, TreeSparse, 11)
	if !slices.Equal(PlantedTreesAt(coord, TreeSparse, 11), first) {
		t.Fatal("同格同覆盖应同一片树")
	}
	if slices.Equal(PlantedTreesAt(TileCoord{Col: 4, Row: 4}, TreeSparse, 11), first) {
		t.Fatal("异格不该同片树")
	}
	for _, tree := range first {
		if TileKey(tree.TileCoord) != TileKey(coord) {
			t.Fatalf("树落在格 %s，期望 %s", TileKey(tree.TileCoord), TileKey(coord))
		}
		if tree.Wood < 60 || tree.Wood > 80 {
			t.Fatalf("木头量 %d 越界", tree.Wood)
		}
	}
	if len(first) < 2 || len(first) > 3 {
		t.Fatalf("疏林棵数 %d 越界 [2,3]", len(first))
	}
	dense := PlantedTreesAt(coord, TreeDense, 11)
	if len(dense) < 3 || len(dense) > 5 {
		t.Fatalf("密林棵数 %d 越界 [3,5]", len(dense))
	}
}
