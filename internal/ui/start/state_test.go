package start

import (
	"strings"
	"testing"

	"tiny-town-go/internal/sim"
)

// TestState：startState.ts 1:1 的行为基准（随机种子换成注入种子，其余逐项）。
func TestState(t *testing.T) {
	base := NewGameState{Seed: 42, Name: "Willowbrook", Terrain: "lake"}

	// refreshSeed：只动 seed
	got := RefreshSeed(base, 7)
	if got.Seed != 7 || got.Name != "Willowbrook" || got.Terrain != "lake" {
		t.Errorf("RefreshSeed 动多了：%+v", got)
	}

	// rename：截到 MapNameMax 个字符
	long := strings.Repeat("a", MapNameMax+5)
	got = Rename(base, long)
	if len([]rune(got.Name)) != MapNameMax {
		t.Errorf("Rename 没截断：%q", got.Name)
	}

	// hasName：trim 后非空才算
	if HasName(NewGameState{Name: "   "}) {
		t.Error("全空白不该算有名字")
	}
	if !HasName(NewGameState{Name: " x "}) {
		t.Error("带空白的名字该算有名字")
	}
}

// TestRandomSeed：32 位范围内、两掷大概率不同（对拍用固定种子，这条只是分布冒烟）。
func TestRandomSeed(t *testing.T) {
	a, b := RandomSeed(), RandomSeed()
	if a == b {
		t.Logf("两掷同值（概率 1/2^32，暂不判失败）：%d", a)
	}
}

// TestMinimapDeterminism：同种子同图、换种子换图；数据面非空。
func TestMinimapDeterminism(t *testing.T) {
	a := MinimapSVG(42, sim.DefaultTerrain, 388)
	b := MinimapSVG(42, sim.DefaultTerrain, 388)
	if a != b {
		t.Error("同种子两张图：MinimapSVG 不是纯函数")
	}
	c := MinimapSVG(43, sim.DefaultTerrain, 388)
	if a == c {
		t.Error("不同种子同一张图")
	}
	// 地形档换图
	d := MinimapSVG(42, "lake", 388)
	if a == d {
		t.Error("换地形档图没变")
	}
	// 认不出的地形档回标准（与 MinimapSVG 内部归一一致）
	e := MinimapSVG(42, "no-such-terrain", 388)
	if e != a {
		t.Error("坏地形档没回标准")
	}
	// 结构冒烟
	for _, want := range []string{"<svg", "<polygon", "<path", `stroke-width="0.12"`} {
		if !strings.Contains(a, want) {
			t.Errorf("minimap 缺 %q", want)
		}
	}
	if strings.Count(a, "<polygon") < 10 {
		t.Errorf("格子太少：%d", strings.Count(a, "<polygon"))
	}
	if strings.Count(a, "M") < 6 {
		t.Error("外沿边界线没画")
	}
}

// TestViewBoxOf：取景把整帧装下（TS viewBoxOf 口径）。
func TestViewBoxOf(t *testing.T) {
	x, y, w, h := viewBoxOf(sim.GridFrame)
	if x >= 0 || y != -1 {
		t.Errorf("取景原点不对：%v, %v", x, y)
	}
	if w <= float64(sim.GridFrame.Cols) || h <= float64(sim.GridFrame.Rows) {
		t.Errorf("取景装不下整帧：%v×%v", w, h)
	}
}
