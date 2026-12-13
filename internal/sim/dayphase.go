package sim

import "math"

// 昼夜四段（TS core/dayPhase 1:1）：清晨 / 白天 / 黄昏 / 夜晚。
// 清晨与黄昏各 1 小时，白天与夜晚各 11 小时；边界都在整点 ——
// 日出 06:00、日落 18:00，清晨是日出前那一小时，黄昏是日落后那一小时。
// 结果只跟游戏总秒数有关，跨天自动回绕。

// DayPhase 是时段名："dawn" | "day" | "dusk" | "night"。
type DayPhase = string

// 四个时段的起点（游戏秒）。
const (
	DawnStartSeconds  = 5 * 3600  // 清晨 05:00 起，06:00 天亮
	DayStartSeconds   = 6 * 3600  // 白天 06:00 起
	DuskStartSeconds  = 17 * 3600 // 黄昏 17:00 起，18:00 入夜
	NightStartSeconds = 18 * 3600 // 夜晚 18:00 起
)

// DayMoment 是时段读数：当前时段与时段内进度。
type DayMoment struct {
	Phase    DayPhase `json:"phase"`
	Progress float64  `json:"progress"` // 清晨 / 黄昏内的进度 0→1；白天与夜晚固定为 0
}

// DayPhaseAt 是游戏总秒数 → 当前时段与时段内进度；非法值按 0 点处理。
func DayPhaseAt(totalGameSeconds float64) DayMoment {
	seconds := 0.0
	if !math.IsNaN(totalGameSeconds) && !math.IsInf(totalGameSeconds, 0) {
		seconds = totalGameSeconds
	}
	ofDay := math.Mod(math.Mod(seconds, DayGameSeconds)+DayGameSeconds, DayGameSeconds)
	if ofDay < DawnStartSeconds {
		return DayMoment{Phase: "night", Progress: 0}
	}
	if ofDay < DayStartSeconds {
		return DayMoment{
			Phase:    "dawn",
			Progress: (ofDay - DawnStartSeconds) / (DayStartSeconds - DawnStartSeconds),
		}
	}
	if ofDay < DuskStartSeconds {
		return DayMoment{Phase: "day", Progress: 0}
	}
	if ofDay < NightStartSeconds {
		return DayMoment{
			Phase:    "dusk",
			Progress: (ofDay - DuskStartSeconds) / (NightStartSeconds - DuskStartSeconds),
		}
	}
	return DayMoment{Phase: "night", Progress: 0}
}

// 取景用的代表时刻（当天秒数，TS PHASE_CLOCK_SECONDS）：
// 清晨 05:30 / 白天 12:00 / 黄昏 17:30 / 夜晚 22:00。
var phaseClockSeconds = map[DayPhase]float64{
	"dawn":  5.5 * 3600,
	"day":   12 * 3600,
	"dusk":  17.5 * 3600,
	"night": 22 * 3600,
}

// ClockSecondsOfPhase 是时段 → 取景代表时刻（TS clockSecondsOfPhase）；未知时段按白天。
func ClockSecondsOfPhase(phase DayPhase) float64 {
	if v, ok := phaseClockSeconds[phase]; ok {
		return v
	}
	return phaseClockSeconds["day"]
}
