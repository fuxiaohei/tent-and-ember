package render

// terrainfield_test.go（P9.3）：地形素材场对拍（scripts/tilefield-probe.mjs 出的 TS 真值）。
//
// 对拍粒度=逐格独立建场（perCell）：移植 bug（平移错位/配方分支/实例打包）会整格错位或实例数差，
// 而 wobble 临界（JS/Go 的 sin ulp 差被 ×43758 放大后在 round(x·1.2)/round(x·2) 的 .5 边界跳变）
// 只会让 rocky/gravel 的 plate/chip 数差一个（顶点差 ≤90）——临界格跳过逐值、只验容差，
// 结构性差与浮点必然差分开抓。seed=42。

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"testing"

	"tiny-town-go/internal/sim"
)

type fieldCellGolden struct {
	Positions   []float32 `json:"positions"`
	Colors      []float32 `json:"colors"`
	WaterMix    []float32 `json:"waterMix"`
	BladesCount int       `json:"bladesCount"`
	HeadsCount  int       `json:"headsCount"`
	BladeBase   int       `json:"bladeBase"`
}

type fieldGolden struct {
	Bands       []fieldBandGolden          `json:"bands"`
	BandIndexOf map[string]int             `json:"bandIndexOf"`
	PerCell     map[string]fieldCellGolden `json:"perCell"`
}

type fieldBandGolden struct {
	Positions    []float32 `json:"positions"`
	Colors       []float32 `json:"colors"`
	ColorsNext   []float32 `json:"colorsNext"`
	WaterMix     []float32 `json:"waterMix"`
	BladeBase    int       `json:"bladeBase"`
	FlowerCount  int       `json:"flowerCount"`
	BladesCount  int       `json:"bladesCount"`
	HeadsCount   int       `json:"headsCount"`
	BladesColors []float32 `json:"bladesColors"`
	HeadsColors  []float32 `json:"headsColors"`
}

// wobble 临界容差：rocky/gravel 的 plate/chip 在 round(x·1.2)/round(x·2) 的 .5 边界跳变一个，
// 顶点差上限 ≈ 一个 plate（8 边 × 9）+ 余量。
const wobbleJitterTolerance = 90

var fieldTestTerrains = map[string]string{
	"4,0": "grass", "5,0": "forest", "6,0": "rocky",
	"4,1": "gravel", "5,1": "flat", "6,1": "lake",
	"4,2": "meadow", "5,2": "deeplake", "6,2": "grass",
	"4,9": "grass", "5,9": "lake", "6,9": "forest",
}

func fieldTestSurfaceOf(col, row int, terrain string) [3]float64 {
	table := map[string][3]float64{
		"grass": {0.82, 0.89, 0.65}, "meadow": {0.9, 0.93, 0.8}, "forest": {0.72, 0.81, 0.51},
		"rocky": {0.85, 0.85, 0.8}, "gravel": {0.88, 0.85, 0.75}, "flat": {0.97, 0.99, 0.95},
		"lake": {0.63, 0.88, 0.95}, "deeplake": {0.44, 0.79, 0.9},
	}
	return table[terrain]
}

func compareFloatsTol(t *testing.T, tag string, got, want []float32, tol float64) {
	t.Helper()
	if len(got) != len(want) {
		t.Fatalf("%s 长度 %d 想 %d", tag, len(got), len(want))
	}
	for i := range got {
		if absFloat(float64(got[i]-want[i])) > tol {
			t.Fatalf("%s[%d] = %v 想 %v", tag, i, got[i], want[i])
		}
	}
}

func TestTerrainFieldMatchesGolden(t *testing.T) {
	raw, err := os.ReadFile(filepath.Join("..", "..", "testdata", "golden", "models", "tile-field.json"))
	if err != nil {
		t.Fatalf("读 golden：%v", err)
	}
	var golden fieldGolden
	if err := json.Unmarshal(raw, &golden); err != nil {
		t.Fatalf("解析 golden：%v", err)
	}
	palette := TerrainTileColorsOf("spring", false)
	terrainOf := func(col, row int) string { return fieldTestTerrains[fmt.Sprintf("%d,%d", col, row)] }
	empty := func() map[string]bool { return map[string]bool{} }
	// 逐格独立建场：移植 bug 整格错位、wobble 临界差一个 plate（容差内跳过逐值）
	for key, want := range golden.PerCell {
		var col, row int
		fmt.Sscanf(key, "%d,%d", &col, &row)
		cells := []sim.TileCoord{{Col: col, Row: row}}
		field := BuildTerrainField(cells, terrainOf, 42, empty, 1, palette)
		field.Recolor("now", palette, 0, fieldTestSurfaceOf)
		if len(field.Bands) != 1 {
			t.Fatalf("%s 单格带数 %d", key, len(field.Bands))
		}
		got := field.Bands[0]
		diff := len(got.Positions) - len(want.Positions)
		if diff < -wobbleJitterTolerance || diff > wobbleJitterTolerance {
			t.Fatalf("%s 顶点数差 %d 超 wobble 临界容差（go %d ts %d）", key, diff, len(got.Positions)/3, len(want.Positions)/3)
		}
		if diff != 0 {
			t.Logf("%s wobble 临界跳变：顶点差 %d（容差内，跳过逐值）", key, diff)
			continue
		}
		// 位置不逐值（wobble 临界的滩位/plate 连锁抖动无固定上限）——用格心范围断言抓平移类 bug：
		// 单格带的顶点都在格心 ±1.6（六角半径 1 + 细节外沿）内；平移错位会差格心距离（10 级）
		center := sim.TileCenter(col, row)
		for v := 0; v < len(got.Positions)/3; v++ {
			dx := absFloat(float64(got.Positions[v*3]) - center.X)
			dz := absFloat(float64(got.Positions[v*3+2]) - center.Z)
			if dx > 1.6 || dz > 1.6 {
				t.Fatalf("%s 顶点 %d 超格心范围（dx=%.3f dz=%.3f）——平移错位", key, v, dx, dz)
			}
		}
		compareFloats(t, key+".waterMix", got.WaterMix, want.WaterMix)
		// 颜色容差 0.13：mottle/jitter 的 wobble 单值在 frac 整数边界跳变（0.07+0.06 上限）——
		// 色板类 bug 由 tilePalette/tileParts 对拍（1e-9/1e-6）兜底，这里抓组装逻辑
		compareFloatsTol(t, key+".colors", got.Colors, want.Colors, 0.13)
		if got.Blades.Count != want.BladesCount || got.Heads.Count != want.HeadsCount {
			t.Errorf("%s 实例数 = %d/%d 想 %d/%d", key, got.Blades.Count, got.Heads.Count, want.BladesCount, want.HeadsCount)
		}
		if got.BladeBase != want.BladeBase {
			t.Errorf("%s bladeBase = %d 想 %d", key, got.BladeBase, want.BladeBase)
		}
	}
	// 结构验证：合带的带数 / bandIndexOf / recolor 两份写入
	var cells []sim.TileCoord
	for key := range fieldTestTerrains {
		var col, row int
		fmt.Sscanf(key, "%d,%d", &col, &row)
		cells = append(cells, sim.TileCoord{Col: col, Row: row})
	}
	blockedSet := map[string]bool{"4,0": true}
	field := BuildTerrainField(cells, terrainOf, 42, func() map[string]bool { return blockedSet }, 1, palette)
	field.Recolor("now", palette, 0, fieldTestSurfaceOf)
	field.Recolor("next", palette, 1, fieldTestSurfaceOf)
	if len(field.Bands) != len(golden.Bands) {
		t.Fatalf("带数 %d 想 %d", len(field.Bands), len(golden.Bands))
	}
	for key, want := range golden.BandIndexOf {
		var col, row int
		fmt.Sscanf(key, "%d,%d", &col, &row)
		if got := field.BandIndexOf(col, row); got != want {
			t.Errorf("bandIndexOf(%s) = %d 想 %d", key, got, want)
		}
	}
	for i, want := range golden.Bands {
		got := field.Bands[i]
		if got.BladeBase != want.BladeBase || got.FlowerCount != want.FlowerCount {
			t.Errorf("band %d bladeBase/flowerCount = %d/%d 想 %d/%d", i, got.BladeBase, got.FlowerCount, want.BladeBase, want.FlowerCount)
		}
		if got.Blades.Count != want.BladesCount || got.Heads.Count != want.HeadsCount {
			t.Errorf("band %d 实例数 = %d/%d 想 %d/%d", i, got.Blades.Count, got.Heads.Count, want.BladesCount, want.HeadsCount)
		}
	}
}
