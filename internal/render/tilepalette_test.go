package render

// tilepalette_test.go（P9.3）：四季地形素材色板对拍（scripts/tilepalette-probe.mjs 出的 TS 线性真值）。

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
)

type tilePaletteGolden map[string]struct {
	Blade      [3]float64   `json:"blade"`
	BladeTip   [3]float64   `json:"bladeTip"`
	Petals     [][3]float64 `json:"petals"`
	FlowerCore [3]float64   `json:"flowerCore"`
	Soil       [3]float64   `json:"soil"`
	SoilDark   [3]float64   `json:"soilDark"`
	Stone      [3]float64   `json:"stone"`
	StoneDark  [3]float64   `json:"stoneDark"`
	Moss       [3]float64   `json:"moss"`
	Straw      [3]float64   `json:"straw"`
	Cap        [3]float64   `json:"cap"`
	Stem       [3]float64   `json:"stem"`
	Snow       float64      `json:"snow"`
}

func TestTilePaletteMatchesGolden(t *testing.T) {
	raw, err := os.ReadFile(filepath.Join("..", "..", "testdata", "golden", "models", "tile-palette.json"))
	if err != nil {
		t.Fatalf("读 golden：%v", err)
	}
	var golden tilePaletteGolden
	if err := json.Unmarshal(raw, &golden); err != nil {
		t.Fatalf("解析 golden：%v", err)
	}
	seasons := []string{"spring", "summer", "autumn", "winter"}
	if len(golden) != len(seasons)+1 {
		t.Fatalf("golden 块数 %d 想 %d（四季 + winterSnow）", len(golden), len(seasons)+1)
	}
	near := func(tag string, got, want [3]float64) {
		t.Helper()
		for i := range got {
			if absFloat(got[i]-want[i]) > 1e-9 {
				t.Errorf("%s[%d] = %.15f 想 %.15f", tag, i, got[i], want[i])
			}
		}
	}
	for _, season := range seasons {
		want, ok := golden[season]
		if !ok {
			t.Fatalf("golden 缺 %s", season)
		}
		got := TerrainTileColorsOf(season, false)
		near(season+".blade", got.Blade, want.Blade)
		near(season+".bladeTip", got.BladeTip, want.BladeTip)
		near(season+".flowerCore", got.FlowerCore, want.FlowerCore)
		near(season+".soil", got.Soil, want.Soil)
		near(season+".soilDark", got.SoilDark, want.SoilDark)
		near(season+".stone", got.Stone, want.Stone)
		near(season+".stoneDark", got.StoneDark, want.StoneDark)
		near(season+".moss", got.Moss, want.Moss)
		near(season+".straw", got.Straw, want.Straw)
		near(season+".cap", got.Cap, want.Cap)
		near(season+".stem", got.Stem, want.Stem)
		if got.Snow != want.Snow {
			t.Errorf("%s.snow = %v 想 %v", season, got.Snow, want.Snow)
		}
		for i := 0; i < 4; i++ {
			near(season+".petals", got.Petals[i], want.Petals[i])
		}
	}
	// snow 档：winter + snow=true → snow=1、其余色不动
	snowed := TerrainTileColorsOf("winter", true)
	if snowed.Snow != 1 {
		t.Errorf("winter snow 档 = %v 想 1", snowed.Snow)
	}
	near("winterSnow.blade", snowed.Blade, golden["winterSnow"].Blade)
}
