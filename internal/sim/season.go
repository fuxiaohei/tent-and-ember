package sim

// 四季（TS core/season 1:1）：季节下拉里按这个顺序排。
// 这一层只管「有哪几季」；颜色是表现层的事，所以顺序放在 core，render 反过来依赖它。

// SeasonOrder 是季节顺序。
var SeasonOrder = []string{"spring", "summer", "autumn", "winter"}

// SeasonKind 是季节名。
type SeasonKind = string

// DefaultSeason 是开局季节：季节跟着日历换（5 天一季），调试栏下拉可临时预览别的季节。
const DefaultSeason SeasonKind = "spring"

// SeasonFadeSeconds 是换季过渡时长（现实秒，和天气淡入淡出一样）：暂停时也把过渡走完。
const SeasonFadeSeconds = 1

// IsFrozenSeason 是这一季水冻上：湖面整格换成冰色，波光与深浅翻色也停。
func IsFrozenSeason(season SeasonKind) bool {
	return season == "winter"
}

// IsFrozenTile 是这一格在这一季是不是冻住的水面：地块信息卡的 Frozen 与冰面共用这一条。
func IsFrozenTile(terrain Terrain, season SeasonKind) bool {
	return IsFrozenSeason(season) && IsWaterTerrain(terrain)
}
