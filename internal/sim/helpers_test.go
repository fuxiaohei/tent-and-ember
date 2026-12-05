package sim

import "math"

// 测试共享辅助（P2.3 起）：四个移植组的镜像测试共用，别在各自 *_test.go 里重复定义。
// 已有辅助（勿重复定义）：u()、round4()、abs()、jsNumberString()、loadGoldenFixture() 等，
// 分布在 golden_map_test.go / fish_test.go / terrain_test.go。

// fp 把字面量转成 *float64（TS `number | null` 字段的测试构造）。
func fp(v float64) *float64 { return &v }

// cp 把格子坐标转成 *TileCoord（TS `TileCoord | null` 字段的测试构造）。
func cp(c TileCoord) *TileCoord { return &c }

// approxAbs 绝对误差比较（TS toEqual 于浮点结果、或 toBeCloseTo 的宽松档）。
func approxAbs(a, b, tol float64) bool { return math.Abs(a-b) <= tol }

// closeTo 模拟 TS toBeCloseTo(b, digits)：误差 < 0.5×10^-digits。
func closeTo(a, b float64, digits int) bool {
	tol := 0.5 * math.Pow(10, -float64(digits))
	return math.Abs(a-b) < tol
}

// sameFloatPtr 比较两个 *float64（含 nil 语义）。
func sameFloatPtr(a, b *float64) bool {
	if a == nil || b == nil {
		return a == nil && b == nil
	}
	return *a == *b
}
