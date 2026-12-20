package render

// 昼夜色调基准（P4.6）：dayTint.ts 两个函数的角点 / 中点逐项对拍。
// 数值直接取 TS 公式（smoothstep 两端 0/1、色板常量），行为等价即同值。

import (
	"math"
	"testing"
)

func TestDayTintAt(t *testing.T) {
	cases := []struct {
		name     string
		phase    string
		progress float64
		want     [3]float64
	}{
		{"day", "day", 0.7, dayTintDay},
		{"night", "night", 0.2, dayTintNight},
		{"dawn 起点=夜", "dawn", 0, dayTintNight},
		{"dawn 中段=暖粉", "dawn", 0.5, dayTintDawn},
		{"dawn 终点=昼", "dawn", 1, dayTintDay},
		{"dusk 起点=昼", "dusk", 0, dayTintDay},
		{"dusk 中段=暖橙", "dusk", 0.5, dayTintDusk},
		{"dusk 终点=夜", "dusk", 1, dayTintNight},
		{"dawn 1/4=夜→粉 smoothstep(0.5)", "dawn", 0.25, lerp3(dayTintNight, dayTintDawn, 0.5)},
		{"dusk 3/4=橙→夜 smoothstep(0.5)", "dusk", 0.75, lerp3(dayTintDusk, dayTintNight, 0.5)},
	}
	for _, one := range cases {
		got := dayTintAt(one.phase, one.progress)
		for i := range got {
			if math.Abs(got[i]-one.want[i]) > 1e-12 {
				t.Fatalf("%s[%d] = %g，期望 %g", one.name, i, got[i], one.want[i])
			}
		}
	}
}

func TestNightnessAt(t *testing.T) {
	cases := []struct {
		phase    string
		progress float64
		want     float64
	}{
		{"day", 0.5, 0},
		{"night", 0, 1},
		{"dawn", 0, 1},
		{"dawn", 1, 0},
		{"dawn", 0.5, 0.5}, // 1 - smoothstep(0.5) = 0.5
		{"dusk", 0, 0},
		{"dusk", 1, 1},
		{"dusk", 0.25, 0.15625}, // smoothstep(0.25) = 0.0625×2.5
	}
	for _, one := range cases {
		if got := nightnessAt(one.phase, one.progress); math.Abs(got-one.want) > 1e-12 {
			t.Fatalf("%s %g = %g，期望 %g", one.phase, one.progress, got, one.want)
		}
	}
}

func TestLinearTint(t *testing.T) {
	// 白色是恒等；#7080aa 的线性值 = sRGB 逆变换（three 工作空间同式）
	got := linearTint(dayTintNight)
	want := [3]float64{0.162029, 0.215861, 0.401978} // 112/128/170 逐通道 sRGB→linear（6 位）
	for i := range got {
		if math.Abs(got[i]-want[i]) > 5e-4 {
			t.Fatalf("通道 %d = %g，期望 %g", i, got[i], want[i])
		}
	}
	if white := linearTint([3]float64{1, 1, 1}); white != [3]float64{1, 1, 1} {
		t.Fatalf("纯白应恒等：%v", white)
	}
}
