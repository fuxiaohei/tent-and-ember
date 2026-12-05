package sim

import "math"

// 数学工具（TS core/math 1:1）：表现层的进度 / 淡入淡出共用。

// Clamp01 夹到 0~1。
func Clamp01(value float64) float64 {
	return math.Min(1, math.Max(0, value))
}
