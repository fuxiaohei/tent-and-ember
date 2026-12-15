package i18n

import (
	"fmt"
	"math"
	"strconv"
)

// 与语种无关的读数格式（TS strings/format.ts）：数字、单位符号与补零规则不随语言变。
// 十枚已全（5.7-1 收尾：signedDelta/growthValue/inventoryValue 补齐）：
// ClockValue/SpeedValue/ZoomValue/FpsValue/TriangleValue/CountValue/BuildingValue/
// SignedDelta/GrowthValue/InventoryValue。

// ClockValue 是时钟读数，如 "11:10"；时与分都补零到两位（TS format.clockValue）。
func ClockValue(hours, minutes int) string {
	return fmt.Sprintf("%02d:%02d", hours, minutes)
}

// SignedDelta 是带符号差值（TS format.signedDelta）：正数带 +，零与负数照写。
// SignedDelta 是带符号的变动读数（TS format.signedDelta：JS `${delta}` 直印数字）。
// 小数照印（经验生效量可能被上限截出小数）：2.5 → "+2.5"，2 → "+2"。
func SignedDelta(delta float64) string {
	v := strconv.FormatFloat(delta, 'f', -1, 64)
	if delta > 0 {
		return "+" + v
	}
	return v
}

// GrowthValue 是生长读数（TS format.growthValue），如 "42%"。
func GrowthValue(percent int) string {
	return fmt.Sprintf("%d%%", percent)
}

// InventoryValue 是库存读数（TS format.inventoryValue），如 "30/120"。
func InventoryValue(stored, capacity int) string {
	return fmt.Sprintf("%d/%d", stored, capacity)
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

// RateValue 是产速读数（TS format.rateValue），如 "石头 0.17/h"：
// 两位小数、末尾 0 省掉（Math.round(perHour * 100) / 100）。
func RateValue(name string, perHour float64) string {
	v := math.Round(perHour*100) / 100
	return fmt.Sprintf("%s %s/h", name, strconv.FormatFloat(v, 'f', -1, 64))
}

// BuildingValue 是建筑名带编号，如 "Residence #2"；唯一建筑不带编号，原样交回
// （TS format.buildingValue）。
func BuildingValue(name string, serial *int) string {
	if serial == nil {
		return name
	}
	return fmt.Sprintf("%s #%d", name, *serial)
}

// ResourceValue 是资源大数读数（TS resources.formatResource），如 "1.20K"。
// ≤1000 只显示整数（向下取整）；>1000 按千进档 K/M/G/T/P、小数点前 1–3 位、
// 不足补零；四舍五入后整数部分满 1000 换下一档（999999 → "1.00M"）。
// 舍入对齐 JS toFixed（.5 远离零；ZoomValue 同款口径）。
func ResourceValue(value float64) string {
	if value <= 1000 {
		return strconv.FormatFloat(math.Floor(value), 'f', -1, 64)
	}
	units := []string{"K", "M", "G", "T", "P"}
	scaled := value / 1000
	index := 0
	for scaled >= 1000 && index < len(units)-1 {
		scaled /= 1000
		index++
	}
	toFixed := func(places int) string {
		p := math.Pow(10, float64(places))
		return strconv.FormatFloat(math.Round(scaled*p)/p, 'f', places, 64)
	}
	text := toFixed(2)
	if len(text) > 4 {
		text = toFixed(1)
	}
	if len(text) > 4 {
		text = toFixed(0)
	}
	if text == "1000" && index < len(units)-1 {
		text = "1.00"
		index++
	}
	return text + units[index]
}
