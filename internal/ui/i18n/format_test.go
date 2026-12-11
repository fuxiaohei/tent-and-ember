package i18n

import "testing"

// TestFormatValues 钉 TS strings/format.ts 的读数口径（esbuild/TS 端行为照抄）。
func TestFormatValues(t *testing.T) {
	if got := SpeedValue(2); got != "2×" {
		t.Errorf("SpeedValue(2)=%q", got)
	}
	if got := ZoomValue(1); got != "1.0×" {
		t.Errorf("ZoomValue(1)=%q", got)
	}
	if got := ZoomValue(1.25); got != "1.3×" { // Go %.1f 四舍五入；TS toFixed(1) 同
		t.Errorf("ZoomValue(1.25)=%q", got)
	}
	// fpsValue：round 后整数；未就绪 "--"
	if got := FpsValue(59.7); got != "60" {
		t.Errorf("FpsValue(59.7)=%q", got)
	}
	if got := FpsValue(-1); got != "--" {
		t.Errorf("FpsValue(-1)=%q", got)
	}
	// triangleValue：<1000 原样；K/M/B 一位小数；999999 进位到 1.0M
	for _, c := range []struct {
		v    int
		want string
	}{
		{0, "0"}, {999, "999"}, {1000, "1.0K"}, {98123, "98.1K"},
		{999999, "1.0M"}, {1500000, "1.5M"}, {1e9 + 1, "1.0B"},
	} {
		if got := TriangleValue(c.v); got != c.want {
			t.Errorf("TriangleValue(%d)=%q，want %q", c.v, got, c.want)
		}
	}
	// countValue：en-US 千分位
	if got := CountValue(1234); got != "1,234" {
		t.Errorf("CountValue(1234)=%q", got)
	}
	if got := CountValue(1234567); got != "1,234,567" {
		t.Errorf("CountValue(1234567)=%q", got)
	}
	if got := CountValue(0); got != "0" {
		t.Errorf("CountValue(0)=%q", got)
	}
}
