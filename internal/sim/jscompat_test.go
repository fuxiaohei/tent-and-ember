package sim

import "testing"

// jsFixed 的 JS toFixed 语义回归（GS 组共享工具，非 TS 测试镜像）。

func TestJSFixedSanity(t *testing.T) {
	cases := []struct {
		x    float64
		d    int
		want string
	}{
		{1.125, 2, "1.13"}, {1.135, 2, "1.14"}, {1.005, 2, "1.00"},
		{999.999, 2, "1000.00"}, {0.005, 2, "0.01"}, {2.5, 0, "3"},
		{-2.5, 0, "-2"}, {-2.7, 0, "-3"}, {123.456, 1, "123.5"}, {5, 2, "5.00"},
	}
	for _, c := range cases {
		if got := jsFixed(c.x, c.d); got != c.want {
			t.Fatalf("jsFixed(%v,%d)=%s ≠ %s", c.x, c.d, got, c.want)
		}
	}
}
