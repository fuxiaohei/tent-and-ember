package render

// tilemodel_test.go（P9.3）：地形素材格组装对拍（scripts/tilemodel-probe.mjs 出的 TS 真值）——
// 八种样张逐张比对静态件顶点色 + 实例记录 + 换季颜色集。

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
)

type tileModelGolden struct {
	Positions    []float32 `json:"positions"`
	Colors       []float32 `json:"colors"`
	WaterMix     []float32 `json:"waterMix"`
	SwayFlex     []float32 `json:"swayFlex"`
	BladeBase    int       `json:"bladeBase"`
	FlowerCount  int       `json:"flowerCount"`
	BladesCount  int       `json:"bladesCount"`
	HeadsCount   int       `json:"headsCount"`
	BladesMotion []float32 `json:"bladesMotion"`
	BladesColors []float32 `json:"bladesColors"`
	HeadsMotion  []float32 `json:"headsMotion"`
	HeadsColors  []float32 `json:"headsColors"`
	SetSurface   []float64 `json:"setsSurface"`
	SetBlades    []float64 `json:"setsBlades"`
	SetHeads     []float64 `json:"setsHeads"`
}

func TestTileModelMatchesGolden(t *testing.T) {
	raw, err := os.ReadFile(filepath.Join("..", "..", "testdata", "golden", "models", "tile-model.json"))
	if err != nil {
		t.Fatalf("读 golden：%v", err)
	}
	var golden map[string]tileModelGolden
	if err := json.Unmarshal(raw, &golden); err != nil {
		t.Fatalf("解析 golden：%v", err)
	}
	palette := TerrainTileColorsOf("spring", false)
	surface := [2][3]float64{hexLinear("#f8fdf2"), hexLinear("#e5eecb")}
	ids := []string{"grass-tile", "meadow-tile", "forest-tile", "rocky-tile", "gravel-tile", "flat-tile", "lake-tile", "deeplake-tile"}
	if len(golden) != len(ids) {
		t.Fatalf("golden 块数 %d 想 %d", len(golden), len(ids))
	}
	for _, id := range ids {
		want, ok := golden[id]
		if !ok {
			t.Fatalf("golden 缺 %s", id)
		}
		batch := BuildTerrainTile(id, 42.5, palette, surface)
		compareFloats(t, id+".positions", batch.Positions, want.Positions)
		compareFloats(t, id+".colors", batch.Colors, want.Colors)
		compareFloats(t, id+".waterMix", batch.WaterMix, want.WaterMix)
		compareFloats(t, id+".swayFlex", batch.SwayFlex, want.SwayFlex)
		if batch.BladeBase != want.BladeBase || batch.FlowerCount != want.FlowerCount {
			t.Errorf("%s bladeBase/flowerCount = %d/%d 想 %d/%d", id, batch.BladeBase, batch.FlowerCount, want.BladeBase, want.FlowerCount)
		}
		if batch.Blades.Count != want.BladesCount || batch.Heads.Count != want.HeadsCount {
			t.Errorf("%s 实例数 = %d/%d 想 %d/%d", id, batch.Blades.Count, batch.Heads.Count, want.BladesCount, want.HeadsCount)
		}
		compareFloats(t, id+".bladesMotion", batch.Blades.Motion, want.BladesMotion)
		compareFloats(t, id+".bladesColors", batch.Blades.ColorsNow, want.BladesColors)
		compareFloats(t, id+".headsMotion", batch.Heads.Motion, want.HeadsMotion)
		compareFloats(t, id+".headsColors", batch.Heads.ColorsNow, want.HeadsColors)
		// 换季颜色集（位置丢掉只留色）：与静态件顶点色同源
		sets := CollectTerrainTileColors(id, 42.5, palette, surface)
		compareFloats64Test(t, id+".setsSurface", sets.Surface, want.SetSurface)
		compareFloats64Test(t, id+".setsBlades", sets.Blades, want.SetBlades)
		compareFloats64Test(t, id+".setsHeads", sets.Heads, want.SetHeads)
	}
}

func compareFloats64Test(t *testing.T, tag string, got, want []float64) {
	t.Helper()
	if len(got) != len(want) {
		t.Fatalf("%s 长度 %d 想 %d", tag, len(got), len(want))
	}
	for i := range got {
		if absFloat(got[i]-want[i]) > 1e-6 {
			t.Fatalf("%s[%d] = %v 想 %v", tag, i, got[i], want[i])
		}
	}
}
