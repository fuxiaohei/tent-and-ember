package render

// terrain_test.go：地形季节色板对拍（沿用 spike/season 的判定口径）+
// 运行时色板与 golden 的同源性（禁单侧改）。

import (
	"bytes"
	"os"
	"path/filepath"
	"testing"

	"tiny-town-go/internal/assets"
	"tiny-town-go/internal/sim"
)

func loadTerrainGolden(t *testing.T) *terrainSeasons {
	t.Helper()
	raw, err := os.ReadFile(filepath.Join("..", "..", "testdata", "golden", "render", "terrain-seasons.json"))
	if err != nil {
		t.Fatalf("读 golden：%v", err)
	}
	var golden terrainSeasons
	if err := assets.DecodeJSON("terrain-seasons.json", raw, &golden); err != nil {
		t.Fatalf("解析 golden：%v", err)
	}
	return &golden
}

// TestTerrainPaletteMatchesGolden：colorOf / groundJitter / lakePairSum / 十六进制转线性 全部对拍。
func TestTerrainPaletteMatchesGolden(t *testing.T) {
	golden := loadTerrainGolden(t)
	palette := newTerrainPalette(golden)

	worst := 0.0
	for _, cell := range golden.Cells {
		for terrain, bySeason := range cell.Colors {
			for season, want := range bySeason {
				got := palette.colorOf(sim.Terrain(terrain), cell.Col, cell.Row, cell.Seed, sim.SeasonKind(season))
				if diff := maxAbsDiff3(got, want); diff > worst {
					worst = diff
				}
			}
		}
		if jitter := groundJitter(cell.Col, cell.Row, cell.Seed); absFloat(jitter-cell.Jitter) > 1e-12 {
			t.Errorf("格 (%d,%d) seed %d 的微噪 %.15f ≠ %.15f", cell.Col, cell.Row, cell.Seed, jitter, cell.Jitter)
		}
	}
	if worst > 1e-9 {
		t.Errorf("colorOf 偏差 %.3e > 1e-9", worst)
	}
	for season, want := range golden.LakePairSum {
		if diff := maxAbsDiff3(palette.lakePairSum(sim.SeasonKind(season)), want); diff > 1e-9 {
			t.Errorf("%s 季湖面两档色之和偏差 %.3e", season, diff)
		}
	}
	// 十六进制 → 线性：golden 里的 rgb 是 TS 算的，这里验移植的 sRGB 转换
	for key, hex := range palette.hex {
		want := [3]float64{}
		for name, color := range golden.Constants.TerrainColors {
			if key == "terrain:"+name {
				want = color.RGB
			}
		}
		switch key {
		case "flatEarth":
			want = golden.Constants.FlatEarth.RGB
		case "flatAutumn":
			want = golden.Constants.FlatAutumn.RGB
		case "flatEarthAutumn":
			want = golden.Constants.FlatEarthAutumn.RGB
		case "flatWinter":
			want = golden.Constants.FlatWinter.RGB
		case "flatEarthWinter":
			want = golden.Constants.FlatEarthWinter.RGB
		case "lakeDeepen":
			want = golden.Constants.LakeDeepen.RGB
		case "lakeFrozen":
			want = golden.Constants.LakeFrozen.RGB
		case "lakeFrozenDeepen":
			want = golden.Constants.LakeFrozenDeepen.RGB
		case "deepLakeFrozen":
			want = golden.Constants.DeepLakeFrozen.RGB
		}
		if diff := maxAbsDiff3(hexLinear(hex), want); diff > 1e-12 {
			t.Errorf("%s（%s）转线性偏差 %.3e", key, hex, diff)
		}
	}
	t.Logf("colorOf %d 格 × 8 地形 × 4 季：最大偏差 %.3e", len(golden.Cells), worst)
}

// TestResourcesPaletteMatchesGolden：运行时色板（resources/render/）与 golden 同一份字节。
// 两边都由 tools/export-gltf/export.mjs 烘出；漂移即烘焙流程断了。
func TestResourcesPaletteMatchesGolden(t *testing.T) {
	golden := mustRead(t, filepath.Join("..", "..", "testdata", "golden", "render", "terrain-seasons.json"))
	resources := mustRead(t, filepath.Join("..", "..", "cmd", "tiny-town", "resources", "render", "terrain-seasons.json"))
	if !bytes.Equal(golden, resources) {
		t.Error("resources/render/terrain-seasons.json 与 testdata/golden/render/ 不一致（export.mjs 应同时写两处）")
	}
	// 运行时路径的严格解码也过（未知字段报错是 assets.DecodeJSON 的契约）
	var fromResources terrainSeasons
	if err := assets.DecodeJSON("render/terrain-seasons.json", resources, &fromResources); err != nil {
		t.Errorf("resources 色板解码：%v", err)
	}
}

func mustRead(t *testing.T, path string) []byte {
	t.Helper()
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("读 %s：%v", path, err)
	}
	return raw
}

func maxAbsDiff3(got, want [3]float64) float64 {
	worst := 0.0
	for channel := range got {
		diff := absFloat(got[channel] - want[channel])
		if diff > worst {
			worst = diff
		}
	}
	return worst
}

func absFloat(v float64) float64 {
	if v < 0 {
		return -v
	}
	return v
}
