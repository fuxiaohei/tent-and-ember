package i18n

import (
	"fmt"
)

// Strings 是一本字典（TS Strings 的 5.2 子集：启动页五段；5.7 补全整表）。
type Strings struct {
	Start    StartStrings
	Save     SaveStrings
	Timeline TimelineStrings
	Season   SeasonStrings
	Lang     LangStrings
}

// StartStrings 是启动页文案（TS strings.start）。
type StartStrings struct {
	LogoAria        string   // logo 的读屏名
	Tagline         string   // logo 下面的一句标语
	NewGame         string   // 左栏卡：新游戏
	LoadGame        string   // 左栏卡：载入游戏
	Guide           string   // 右栏未选面板时的引导句
	Seed            string   // 种子标签
	Refresh         string   // 换种子按钮：只换地图，名字不动
	RefreshHint     string   // 换种子按钮的 tooltip
	MapName         string   // 地图名标签
	NameError       string   // 名字为空、点开始时的红字提示
	TerrainLabel    string   // 地形四选一的读屏名
	TerrainStandard string   // 地形：标准
	TerrainForest   string   // 地形：多林
	TerrainLake     string   // 地形：多湖
	TerrainStone    string   // 地形：多石
	Start           string   // 开始按钮
	Loading         string   // loading 文案
	Tips            []string // loading 页的随机游戏提示
	MinimapAria     string   // minimap 的读屏名
	Copyright       string   // 左栏底部版权
	Github          string   // 仓库链接文案
	GithubURL       string   // 仓库地址
	GithubAria      string   // 仓库链接的读屏名
}

// SaveStrings 是存档相关文案（TS strings.save）。
type SaveStrings struct {
	Save        string
	Load        string
	ModalTitle  string
	SlotManual  string
	SlotAuto    string
	Empty       string
	LoadAction  string
	Export      string
	LoadLocal   string
	BadFile     string
	ConfirmHint string
	Confirm     string
	Cancel      string
	Saved       string
	SaveFailed  string
	AutoSaved   string
}

// TimelineStrings 是时间栏文案（TS strings.timeline 的 5.2 子集）。
type TimelineStrings struct {
	// CalendarFmt 是日历读数模板，如 "冬 第2/5天 · 第20年"（TS calendarValue）。
	CalendarFmt string
}

// CalendarValue 是日历读数（TS strings.timeline.calendarValue）。
func (s Strings) CalendarValue(seasonName string, day, daysPerSeason, year int) string {
	return fmt.Sprintf(s.Timeline.CalendarFmt, seasonName, day, daysPerSeason, year)
}

// SeasonStrings 是季节文案（TS strings.season）。
type SeasonStrings struct {
	Label string            // 整条的读屏名
	Name  map[string]string // 四季名，键 = sim.SeasonKind
}

// LangStrings 是语种条文案（TS strings.lang）。
type LangStrings struct {
	Label string // 整条的读屏名
}

// T 是当前语种的字典（TS strings）：订阅语言信号 —— 在 core.Dynamic 里读过
// T() 的子树，切语言时自动重建。
func T() Strings {
	langMu.RLock()
	sig := langSig
	langMu.RUnlock()
	if sig != nil {
		_ = sig.Get() // 订阅：切语言触发重建
	}
	return dictOf(Current())
}

// dictOf 按语种取字典；认不得回英文（TS DICTIONARIES 缺省面）。
func dictOf(lang Lang) Strings {
	if lang == LangZhCN {
		return zhCN
	}
	return en
}
