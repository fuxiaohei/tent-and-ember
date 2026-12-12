package i18n

import (
	"fmt"
	"math"
)

// 与语种无关的读数格式（TS strings/format.ts）：数字、单位符号与补零规则不随语言变。
// 5.2 先迁启动页用得到的 clockValue；其余（signedDelta/zoomValue/triangleValue…）
// 随各自消费者在 5.3+ 落。

// ClockValue 是时钟读数，如 "11:10"；时与分都补零到两位（TS format.clockValue）。
func ClockValue(hours, minutes int) string {
	return fmt.Sprintf("%02d:%02d", hours, minutes)
}

// SpeedValue 是倍率读数，如 "2×"（TS format.speedValue）。
func SpeedValue(value int) string { return fmt.Sprintf("%d×", value) }

// ZoomValue 是缩放读数，如 "1.0×"（TS format.zoomValue）。
// 对齐 toFixed(1)：.5 远离零（Go %.1f 是 half-to-even，1.25 会读成 1.2）。
func ZoomValue(value float64) string {
	return fmt.Sprintf("%.1f×", math.Floor(value*10+0.5)/10)
}

// FpsValue 是 FPS 读数，如 "60"（TS format.fpsValue）。
func FpsValue(value float64) string {
	if value != value || value < 0 { // NaN/未就绪
		return "--"
	}
	return fmt.Sprintf("%.0f", value)
}

// TriangleValue 是三角形读数：K / M / B 保留一位小数，如 "98.1K"（TS format.triangleValue）。
func TriangleValue(value int) string {
	if value < 0 {
		return "--"
	}
	units := []struct {
		size   float64
		suffix string
	}{{1e3, "K"}, {1e6, "M"}, {1e9, "B"}}
	if float64(value) < units[0].size {
		return fmt.Sprintf("%d", value)
	}
	// 读得出的最大单位
	index := len(units) - 1
	for units[index].size > float64(value) {
		index--
	}
	scaled := func(size float64) float64 {
		return float64(int(float64(value)/size*10+0.5)) / 10 // Number((v/size).toFixed(1))
	}
	// 999_999 舍入后会读成 "1000.0K"，进位到更大单位
	if index+1 < len(units) && scaled(units[index].size) >= 1000 {
		index++
	}
	return fmt.Sprintf("%.1f%s", scaled(units[index].size), units[index].suffix)
}

// CountValue 是计数读数，如 "1,234"（TS format.countValue 的 en-US 千分位）。
func CountValue(value int) string {
	if value < 0 {
		return "--"
	}
	s := fmt.Sprintf("%d", value)
	out := make([]byte, 0, len(s)+len(s)/3)
	for i, c := range []byte(s) {
		if i > 0 && (len(s)-i)%3 == 0 {
			out = append(out, ',')
		}
		out = append(out, c)
	}
	return string(out)
}

// BuildingValue 是建筑名带编号，如 "Residence #2"；唯一建筑不带编号，原样交回
// （TS format.buildingValue）。
func BuildingValue(name string, serial *int) string {
	if serial == nil {
		return name
	}
	return fmt.Sprintf("%s #%d", name, *serial)
}
