package i18n

import (
	"fmt"
	"strconv"
)

// Strings 是一本字典（TS Strings 的 5.2–5.4 子集：启动页五段 + HUD 六段 + 建造区；5.7 补全整表）。
type Strings struct {
	Start      StartStrings
	Save       SaveStrings
	Timeline   TimelineStrings
	Season     SeasonStrings
	Lang       LangStrings
	Resources  ResourceStrings
	Population PopulationStrings
	Experience ExperienceStrings
	Toolbar    ToolbarStrings
	Debug      DebugStrings
	Weather    WeatherStrings
	Restart    RestartStrings
	Build      BuildStrings
	Assets     AssetsStrings
	Tile       TileStrings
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

// TimelineStrings 是时间栏文案（TS strings.timeline）。
type TimelineStrings struct {
	// CalendarFmt 是日历读数模板，如 "冬 第2/5天 · 第20年"（TS calendarValue）。
	CalendarFmt  string
	Label        string // 整段的读屏名（TS timeline.label）
	MapName      string // 地图名字 tooltip
	MapNameAria  string // 地图名字的读屏名模板，如 "地图名 %s"
	Clock        string // 时钟 tooltip：把时间尺度写进去
	ClockAria    string // 时钟的读屏名模板，如 "游戏时间 %s"
	Calendar     string // 日历 tooltip
	CalendarAria string // 日历的读屏名模板，如 "日历 %s"
	MusicOn      string
	MusicOff     string
	SoundOn      string
	SoundOff     string
	Pause        string // 暂停（空格）
	Resume       string // 继续（空格）
	SpeedFmt     string // 倍率按钮的读屏名/tooltip 模板，如 "速度 %d×"
}

// SpeedName 是倍率按钮文案（TS strings.timeline.speed）。
func (s Strings) SpeedName(value int) string {
	return fmt.Sprintf(s.Timeline.SpeedFmt, value)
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

// ResourceStrings 是资源栏文案（TS strings.resources）。
type ResourceStrings struct {
	Label       string            // 整段的读屏名
	Name        map[string]string // 七项名字，键 = sim 资源种类
	Trend       map[string]string // 趋势词：up/down/flat
	ItemAriaFmt string            // 每段的读屏名模板，如 "%s %s，%s"
}

// ItemAria 是资源段的读屏名（TS strings.resources.itemAria）。
func (s Strings) ItemAria(name, value, trend string) string {
	return fmt.Sprintf(s.Resources.ItemAriaFmt, name, value, trend)
}

// PopulationStrings 是人口栏文案（TS strings.population）。
type PopulationStrings struct {
	Group       string            // 整条的读屏名
	Name        map[string]string // people/jobs 两段名字
	PeopleAria  string            // 人口段的读屏名模板，如 "人口 %s"
	JobsAriaFmt string            // 岗位段的读屏名模板，如 "岗位 %s / %s"
}

// JobsAria 是岗位段的读屏名（TS strings.population.jobsAria）。
func (s Strings) JobsAria(working, jobs string) string {
	return fmt.Sprintf(s.Population.JobsAriaFmt, working, jobs)
}

// ExperienceStrings 是经验段文案（TS strings.experience）。
type ExperienceStrings struct {
	Label   string // 经验
	Age2    string // 条旁的纪元标签：AGE II
	Age3    string // AGE III
	HintFmt string // tooltip 读数模板，如 "%s / %s · 上限 %s"
	AriaFmt string // 读屏名模板，如 "经验 %s / %s，上限 %s"
}

// Hint 是经验条 tooltip（TS strings.experience.hint）。
func (s Strings) Hint(value, cap, max string) string {
	return fmt.Sprintf(s.Experience.HintFmt, value, cap, max)
}

// ExpAria 是经验条的读屏名（TS strings.experience.aria）。
func (s Strings) ExpAria(value, cap, max string) string {
	return fmt.Sprintf(s.Experience.AriaFmt, value, cap, max)
}

// ToolbarStrings 是工具栏文案（TS strings.toolbar）。
type ToolbarStrings struct {
	Label    string // 整条工具条的读屏名
	Pan      string
	Rotate   string
	Reset    string
	Zoom     string // 缩放读数的 tooltip / 读屏名前缀
	ZoomHint string // 缩放读数的 tooltip
	Photo    string // 照片模式入口
}

// DebugStrings 是调试栏文案（TS strings.debug）。
type DebugStrings struct {
	Label     string
	FPS       string
	Triangles string
	Drawcall  string
}

// WeatherStrings 是天气文案（TS strings.weather）。
type WeatherStrings struct {
	Label        string            // 整条的读屏名
	Name         map[string]string // 四种天气名，键 = sim.Weather
	Auto         string            // 自动档（默认）：天气自己滚
	CountdownFmt string            // 自动档预告模板，如 "还有 %s · %s"
	HoursFmt     string            // 小时读数，如 "%d 小时"
	MinutesFmt   string            // 分钟读数，如 "%d 分钟"
}

// WeatherCountdown 是自动档的下一换天气预告（TS strings.weather.countdown）。
func (s Strings) WeatherCountdown(left, name string) string {
	return fmt.Sprintf(s.Weather.CountdownFmt, left, name)
}

// RestartStrings 是重开菜单文案（TS strings.restart 的 5.3 子集）。
type RestartStrings struct {
	Menu string // 菜单按钮的 tooltip/读屏名
}

// BuildStrings 是建造区文案（TS strings.build 的 5.4-1 子集；
// 升级 / 落位原因等大段归 5.4-2 地块卡）。
type BuildStrings struct {
	Label      string // Build 钮（TS build.label）
	Start      string // 建造卡第二行，兼按钮 tooltip（TS build.start）
	Hint       string // 放置提示前半：点地图落位（TS build.hint）
	Cancel     string // 放置提示后半：Esc 退出（TS build.cancel）
	CancelTab  string // 放置取消钮（TS build.cancelTab）
	Building   string // 工地头顶进度环的读屏名（TS build.building）
	PeopleFmt  string // 住房读数的读屏名模板，如 "可住 %d 人"
	WorkersFmt string // 工位读数的读屏名模板，如 "%d 个工人"
	CostFmt    string // 成本项的读屏名模板，如 "%s %s"（资源名 数量）
	Menu       BuildMenuStrings
	Blocked    map[string]string // 不能落地的原因，键 = sim.PlaceBlockReason（17 键全覆盖）
}

// BuildMenuStrings 是建造选择框文案（TS strings.build.menu）。
type BuildMenuStrings struct {
	Label string            // 分页条的读屏名
	Tab   map[string]string // 分页名，键 = sim.BuildMenuTab（gathering/home/business）
	Blurb map[string]string // 每座简介，键 = 建筑 id（菜单里的九座）
}

// AssetsStrings 是资产名文案（TS strings.assets 的 5.4 子集）。
type AssetsStrings struct {
	Buildings map[string]string // 建筑名，键 = 建筑 id（十五座全，地块卡也要用）
}

// TileStrings 是地块卡文案（TS strings.tile 的 5.4-1 子集：作物选择；
// 其余读值归 5.4-2）。
type TileStrings struct {
	Crop     string            // 作物下拉的标签
	CropType map[string]string // 作物名，键 = 作物 id（berry/corn）
}

// BuildPeopleAria 住房读数的读屏名（TS build.peopleAria）。
func (s Strings) BuildPeopleAria(count int) string {
	return fmt.Sprintf(s.Build.PeopleFmt, count)
}

// BuildWorkersAria 工位读数的读屏名（TS build.workersAria）。
func (s Strings) BuildWorkersAria(count int) string {
	return fmt.Sprintf(s.Build.WorkersFmt, count)
}

// BuildCostAria 成本项的读屏名（TS build.costAria，如 "木头 20"）。
func (s Strings) BuildCostAria(name string, amount float64) string {
	return fmt.Sprintf(s.Build.CostFmt, name, strconv.FormatFloat(amount, 'f', -1, 64))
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
