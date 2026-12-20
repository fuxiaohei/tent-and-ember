package render

// 昼夜色调（P4.6，dayTint.ts 1:1）：四套色板乘在地面 / 树 / 湖 / 石头等材质上。
//
// 白天与夜晚用固定色板；清晨 / 黄昏按进度在两个色板之间插值，中间经过一套暖色
// （清晨偏粉、黄昏偏橙），天色是连续变的，没有硬切。清屏色的不透明度跟天黑程度走。
// 上传前转线性（three 的 Color 在工作空间 = 线性；shader 里乘顶点色再统一编码）。

import "math"

// 昼夜四色板（sRGB 值，upload 时转线性）。
var (
	dayTintDay   = [3]float64{1, 0xfa / 255.0, 0xf0 / 255.0}            // #fffaf0 白天原色：轻微去蓝提暖，不压白墙
	dayTintNight = [3]float64{0x70 / 255.0, 0x80 / 255.0, 0xaa / 255.0} // #7080aa 夜晚冷蓝：整体压暗，绿色偏青
	dayTintDawn  = [3]float64{0xff / 255.0, 0xd5 / 255.0, 0xbd / 255.0} // #ffd5bd 清晨暖粉（05:00–06:00 中段）
	dayTintDusk  = [3]float64{0xff / 255.0, 0xbf / 255.0, 0x93 / 255.0} // #ffbf93 黄昏暖橙（17:00–18:00 中段）
)

// nightSkyColor 清屏色 #1e2a44（白天不透明度为 0，看不到）。
var nightSkyColor = [3]float64{0x1e / 255.0, 0x2a / 255.0, 0x44 / 255.0}

// dayFlameColor 火焰色白天档 #ffffff / 夜里档 #fff0d8（fireMaterial 的 DAY_FLAME / FIRE_FLAME_TINT）。
var (
	dayFlameColor = [3]float64{1, 1, 1}
	fireFlameTint = [3]float64{0xff / 255.0, 0xf0 / 255.0, 0xd8 / 255.0}
)

// smoothstep01 0→1 的平滑过渡，两端斜率为 0，换段时颜色不会折一下。
func smoothstep01(t float64) float64 {
	return t * t * (3 - 2*t)
}

// dayTintAt 当前色调（TS dayTintAt）：phase 按进度在色板之间插值。
func dayTintAt(phase string, progress float64) [3]float64 {
	switch phase {
	case "day":
		return dayTintDay
	case "night":
		return dayTintNight
	case "dawn":
		if progress < 0.5 {
			return lerp3(dayTintNight, dayTintDawn, smoothstep01(progress*2))
		}
		return lerp3(dayTintDawn, dayTintDay, smoothstep01(progress*2-1))
	default: // dusk
		if progress < 0.5 {
			return lerp3(dayTintDay, dayTintDusk, smoothstep01(progress*2))
		}
		return lerp3(dayTintDusk, dayTintNight, smoothstep01(progress*2-1))
	}
}

// nightnessAt 0 = 白天、1 = 夜晚；清晨 / 黄昏各走完整的一段（TS nightnessAt）。
func nightnessAt(phase string, progress float64) float64 {
	if phase == "night" {
		return 1
	}
	if phase == "day" {
		return 0
	}
	if phase == "dawn" {
		return 1 - smoothstep01(progress)
	}
	return smoothstep01(progress)
}

// linearTint sRGB 色板 → 线性（three 的 Color 进工作空间；shader 里乘完统一编码）。
func linearTint(rgb [3]float64) [3]float64 {
	out := [3]float64{}
	for i, v := range rgb {
		if v <= 0.04045 {
			out[i] = v / 12.92
		} else {
			out[i] = math.Pow((v+0.055)/1.055, 2.4)
		}
	}
	return out
}
