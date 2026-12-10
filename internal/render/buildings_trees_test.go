package render

// treeToWorld 的 -yaw 挂载约定（TS treeModel v0.4.0 修正对齐）。
// 位置/倾斜/自转三处都按反向转角算；对拍值由 TS 公式手算钉死。

import (
	"math"
	"testing"

	"tiny-town-go/internal/assets"
)

func TestTreeToWorld(t *testing.T) {
	tree := assets.TreeItem{
		X: 1, Z: 2, Scale: 1.5, Yaw: 0.3,
		BendX: 0.1, BendZ: 0.2,
	}
	got := treeToWorld(tree, 10, 20, math.Pi/2)

	// yaw=π/2：cos=0, sin=1
	// x = 10 + 1·0 + 2·1 = 12；z = 20 − 1·1 + 2·0 = 19
	if math.Abs(got.X-12) > 1e-9 || math.Abs(got.Z-19) > 1e-9 {
		t.Errorf("位置 (%v,%v) ≠ (12,19)", got.X, got.Z)
	}
	// 树自转 = 0.3 − π/2
	if math.Abs(got.Yaw-(0.3-math.Pi/2)) > 1e-9 {
		t.Errorf("自转 %v ≠ %v", got.Yaw, 0.3-math.Pi/2)
	}
	// bendX = 0.1·0 + 0.2·1 = 0.2；bendZ = −0.1·1 + 0.2·0 = −0.1
	if math.Abs(got.BendX-0.2) > 1e-9 || math.Abs(got.BendZ+0.1) > 1e-9 {
		t.Errorf("倾斜 (%v,%v) ≠ (0.2,-0.1)", got.BendX, got.BendZ)
	}
	// yaw=0 恒等
	got = treeToWorld(tree, 0, 0, 0)
	if got.X != 1 || got.Z != 2 || got.Yaw != 0.3 || got.BendX != 0.1 || got.BendZ != 0.2 {
		t.Errorf("yaw=0 不恒等：%+v", got)
	}
}
