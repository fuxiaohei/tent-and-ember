package render

// bladeformula_test.go（P9.3 ⑥）：材质 shader 公式的数学版对拍（TS bladeMaterial/terrainSurfaceMaterial）——
// WGSL 里的 bend/sway/glint 公式与这里同式，JS 侧真值由 node 手算点给出。

import (
	"math"
	"testing"
)

func TestBladeFormula(t *testing.T) {
	time, phase, amp, rate, flex := 2.5, 1.25, 0.6, 1.5, 0.55
	leanX, leanZ := 0.01, 0.02
	wave := time*rate + phase
	bend := [3]float64{leanX * flex * flex, 0, leanZ * flex * flex}
	swayX := math.Sin(wave) * amp * flex
	swayZ := math.Sin(wave*0.73+1.7) * (amp * 0.55) * flex
	if math.Abs(wave-5.0) > 1e-12 {
		t.Errorf("wave = %.17g 想 5", wave)
	}
	if math.Abs(bend[0]-0.0030250000000000003) > 1e-15 || math.Abs(bend[2]-0.006050000000000001) > 1e-15 {
		t.Errorf("bend = %v", bend)
	}
	if math.Abs(swayX-(-0.31644501063883568)) > 1e-12 {
		t.Errorf("swayX = %.17g", swayX)
	}
	if math.Abs(swayZ-(-0.14583890828716631)) > 1e-12 {
		t.Errorf("swayZ = %.17g", swayZ)
	}
}

func TestSurfaceGlintFormula(t *testing.T) {
	// glint = sstep(0.48,0.68,coarse)×sstep(0.52,0.78,detail)×0.28×(1−frozen)×waterMix
	coarse, detail, waterMix, frozen := 0.55, 0.6, 1.0, 0.3
	sstep := func(a, b, x float64) float64 {
		tt := math.Min(1, math.Max(0, (x-a)/(b-a)))
		return tt * tt * (3 - 2*tt)
	}
	glint := sstep(0.48, 0.68, coarse) * sstep(0.52, 0.78, detail) * 0.28 * (1 - frozen) * waterMix
	if math.Abs(glint-0.012467277196176607) > 1e-15 {
		t.Errorf("glint = %.17g 想 0.012467277196176607", glint)
	}
}
