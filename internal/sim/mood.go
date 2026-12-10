package sim

// mood.go（TS core/mood 1:1）：心情——基准线、每小时步进与档位的纯规则。
//
// 基准线随特质与对口现算：吃饱穿暖的小时向它走，缺额的小时往下掉。
// 「想走」是谷底档名的描述，没有离乡行为；档位与头顶提示同走 ≤ MoodLow 这条线。
// 只产数据，不依赖 three / DOM。

import "math"

// MoodBand 是心情四档：开心 ≥ 75 / 平稳 40 ≤ mood < 75 / 低落 20 < mood < 40 / 想走 ≤ 20。
type MoodBand = string

// 四档的档名（TS MoodBand 联合类型）。
const (
	MoodCheerful MoodBand = "cheerful"
	MoodSteady   MoodBand = "steady"
	MoodDownBand MoodBand = "low"
	MoodLeaving  MoodBand = "leaving"
)

// moodJitterSalt 是心情抖动摇取的盐：与特质 / 吃饭的随机域分开。
const moodJitterSalt = 7331

// MoodBandOf 四档分界：75 / 40 / 20，小数不留缝（TS moodBandOf）。
func MoodBandOf(mood float64) MoodBand {
	if mood >= 75 {
		return MoodCheerful
	}
	if mood >= 40 {
		return MoodSteady
	}
	if mood > MoodLow {
		return MoodDownBand
	}
	return MoodLeaving
}

// MoodBaseOf 基准线：特质的 MoodBase + 对当前工作对口 +10，封顶 0/100；
// building 是工作地那座，闲人传 nil（TS moodBaseOf）。
func MoodBaseOf(v Villager, building *PlaceableBuilding) float64 {
	trait := TraitOf(v.Seed)
	base := MoodBase
	for _, spec := range TraitSpecs {
		if spec.ID == trait {
			base = spec.MoodBase
			break
		}
	}
	if building != nil && TraitMatches(trait, *building) {
		base += MoodMatchBonus
	}
	return math.Min(math.Max(base, 0), 100)
}

// MoodHourOf 一小时的心情步进：缺额按比例扣（没吃到与没烧到两项叠加），
// 不缺的小时向基准线走（低于 +2、高于 −1），步进后叠 jitter，封顶 0 / 100（TS moodHourOf）。
func MoodHourOf(mood, base, unfedRatio, coldRatio, jitter float64) float64 {
	step := 0.0
	if unfedRatio > 0 || coldRatio > 0 {
		step = -MoodDrop * (unfedRatio + coldRatio)
	} else if mood < base {
		step = MoodRecoverUp
	} else if mood > base {
		step = -MoodRecoverDown
	}
	return math.Min(math.Max(mood+step+jitter, 0), 100)
}

// MoodJitterAt 这一拍这个人的抖动：同拍同人同结果，幅度 ±MoodJitterAmp（TS moodJitter）。
func MoodJitterAt(mapSeed uint32, at, villagerID int) float64 {
	return (HashUnit(MixSeed(mapSeed, u32(int64(at)), u32(int64(villagerID))), moodJitterSalt) - 0.5) * 2 * MoodJitterAmp
}
