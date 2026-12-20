package render

// blademodel_test.go（P9.3）：草叶 / 花头单件几何与实例打包对拍（scripts/blademodel-probe.mjs 出的 TS 真值）。

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
)

type bladeUnitGolden struct {
	Positions []float32 `json:"positions"`
	Colors    []float32 `json:"colors"`
	Mix       []float32 `json:"mix"`
}

type bladeBatchGolden struct {
	Count     int       `json:"count"`
	Matrices  []float32 `json:"matrices"`
	Motion    []float32 `json:"motion"`
	ColorsNow []float32 `json:"colorsNow"`
}

type bladeModelGolden struct {
	BladeUnit bladeUnitGolden  `json:"bladeUnit"`
	HeadUnit  bladeUnitGolden  `json:"headUnit"`
	Blades    bladeBatchGolden `json:"blades"`
	Heads     bladeBatchGolden `json:"heads"`
}

func compareFloats(t *testing.T, tag string, got, want []float32) {
	t.Helper()
	if len(got) != len(want) {
		t.Fatalf("%s 长度 %d 想 %d", tag, len(got), len(want))
	}
	for i := range got {
		if absFloat(float64(got[i]-want[i])) > 1e-6 {
			t.Fatalf("%s[%d] = %v 想 %v", tag, i, got[i], want[i])
		}
	}
}

func TestBladeModelMatchesGolden(t *testing.T) {
	raw, err := os.ReadFile(filepath.Join("..", "..", "testdata", "golden", "models", "blade-model.json"))
	if err != nil {
		t.Fatalf("读 golden：%v", err)
	}
	var golden bladeModelGolden
	if err := json.Unmarshal(raw, &golden); err != nil {
		t.Fatalf("解析 golden：%v", err)
	}
	// 单件几何
	blade := BuildBladeGeometry()
	compareFloats(t, "bladeUnit.positions", blade.Positions, golden.BladeUnit.Positions)
	compareFloats(t, "bladeUnit.colors", blade.Colors, golden.BladeUnit.Colors)
	compareFloats(t, "bladeUnit.mix", blade.Mix, golden.BladeUnit.Mix)
	head := BuildFlowerHeadGeometry()
	compareFloats(t, "headUnit.positions", head.Positions, golden.HeadUnit.Positions)
	compareFloats(t, "headUnit.colors", head.Colors, golden.HeadUnit.Colors)
	compareFloats(t, "headUnit.mix", head.Mix, golden.HeadUnit.Mix)
	// 实例打包（与 probe 同款固定实例批）
	blades := PackBlades([]BladeInstance{
		{X: 1.5, Y: 0.02, Z: -2.25, Yaw: 0.7, Width: 0.35, Height: 0.22, Lean: 0.01, Phase: 1.25, Amp: 0.6, Rate: 1.5,
			Root: [3]float64{0.158960835050774, 0.4232676699760063, 0.059511238155621766},
			Tip:  [3]float64{0.5902883217524494, 0.764708393290761, 0.1498712387974183}},
		{X: -0.5, Y: 0.02, Z: 3.5, Yaw: 2.4, Width: 0.28, Height: 0.31, Lean: 0.02, Phase: 0, Amp: 0.3, Rate: 0.8,
			Root: [3]float64{0.1, 0.2, 0.05}, Tip: [3]float64{0.9, 0.8, 0.3}},
	})
	if blades.Count != golden.Blades.Count {
		t.Fatalf("blades.count = %d 想 %d", blades.Count, golden.Blades.Count)
	}
	compareFloats(t, "blades.matrices", blades.Matrices, golden.Blades.Matrices)
	compareFloats(t, "blades.motion", blades.Motion, golden.Blades.Motion)
	compareFloats(t, "blades.colorsNow", blades.ColorsNow, golden.Blades.ColorsNow)
	compareFloats(t, "blades.colorsNext（换季前同色）", blades.ColorsNext, golden.Blades.ColorsNow)
	heads := PackHeads([]HeadInstance{
		{X: 2, Y: 0.25, Z: 1, Yaw: 1.1, Size: 0.9, Phase: 0.5, Amp: 0.4, Rate: 1.2,
			Petal: [3]float64{1, 0.9, 0.8}, Core: [3]float64{0.8, 0.5, 0.1}},
	})
	compareFloats(t, "heads.matrices", heads.Matrices, golden.Heads.Matrices)
	compareFloats(t, "heads.colorsNow", heads.ColorsNow, golden.Heads.ColorsNow)
}
