package i18n

import (
	"fmt"
	"strconv"
)

// Strings 是一本字典（TS Strings 的 5.2–5.4 子集：启动页五段 + HUD 六段 + 建造区 +
// 地块卡 / 名片；5.7 补全整表）。
type Strings struct {
	Start       StartStrings
	Save        SaveStrings
	Timeline    TimelineStrings
	Season      SeasonStrings
	Settings    SettingsStrings
	Lang        LangStrings
	Resources   ResourceStrings
	Population  PopulationStrings
	Experience  ExperienceStrings
	Toolbar     ToolbarStrings
	Debug       DebugStrings
	Weather     WeatherStrings
	Restart     RestartStrings
	Build       BuildStrings
	Assets      AssetsStrings
	Trade       TradeStrings
	Festival    FestivalStrings
	Town        TownStrings
	Omen        OmenStrings
	Tile        TileStrings
	Villager    VillagerStrings
	Mood        MoodStrings
	Guests      GuestStrings
	Traits      TraitStrings
	Petition    PetitionStrings
	Harvest     HarvestStrings
	Cart        CartStrings
	Chronicle   ChronicleStrings
	Consumption ConsumptionStrings
	Goals       GoalsStrings
	Photo       PhotoStrings
	Render      RenderStrings
	Report      ReportStrings
	CityReport  CityReportStrings
}

// StartStrings 是启动页文案（TS strings.start）。
type StartStrings struct {
	Terrain         map[string]string // P9.5（start.terrain）
	Settings        string            // P9.5 对差补（start）
	GithubUrl       string            // P9.5 对差补（start）
	RandomNameHint  string            // P9.5 对差补（start）
	RandomName      string            // 随机地名按钮（P9.4）
	LogoAria        string            // logo 的读屏名
	Subtitle        string            // 中文副标题（品牌固定件，两语同值）
	Tagline         string            // logo 下面的一句标语
	NewGame         string            // 左栏卡：新游戏
	LoadGame        string            // 左栏卡：载入游戏
	Guide           string            // 右栏未选面板时的引导句
	Seed            string            // 种子标签
	Refresh         string            // 换种子按钮：只换地图，名字不动
	RefreshHint     string            // 换种子按钮的 tooltip
	MapName         string            // 地图名标签
	NameError       string            // 名字为空、点开始时的红字提示
	TerrainLabel    string            // 地形四选一的读屏名
	TerrainStandard string            // 地形：标准
	TerrainForest   string            // 地形：多林
	TerrainLake     string            // 地形：多湖
	TerrainStone    string            // 地形：多石
	Start           string            // 开始按钮
	Loading         string            // loading 文案
	Tips            []string          // loading 页的随机游戏提示
	MinimapAria     string            // minimap 的读屏名
	Copyright       string            // 左栏底部版权
	Github          string            // 仓库链接文案
	GithubURL       string            // 仓库地址
	GithubAria      string            // 仓库链接的读屏名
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
	SlotManual1 string // save.slotManual1
	SlotManual2 string // save.slotManual2
}

// SettingsStrings 是设置弹窗文案（TS strings.settings，P9.4）。
type SettingsStrings struct {
	Save           string // P9.5 对差补（settings）
	AutoSave       string // P9.5 对差补（settings）
	Load           string // P9.5 对差补（settings）
	Label          string
	Title          string
	ShowFps        string
	SeasonWeather  string
	Music          string
	Sfx            string
	AudioOff       string
	AudioOn        string
	AudioMax       string
	WeatherFlow    string
	DayNight       string
	TerrainSurface string
	EdgePan        string
	Saves          string
	Controls       string
	SaveGame       string
	LoadGame       string
	ExportGame     string
	ImportGame     string
	RestartGame    string
	Close          string
	RandomName     string
	VolumeFmt      string
	Sections       map[string]string // P9.5（settings.sections）
}

// TimelineStrings 是时间栏文案（TS strings.timeline）。
type TimelineStrings struct {
	CalendarValue string // timeline.calendarValue（P9.5）
	Speed         string // timeline.speed（P9.5）
	ClockValue    string // timeline.clockValue（P9.5）
	// CalendarFmt 是日历读数模板，如 "冬 第2/5天 · 第20年"（TS calendarValue）。
	CalendarFmt      string
	Label            string // 整段的读屏名（TS timeline.label）
	MapName          string // 地图名字 tooltip
	MapNameAria      string // 地图名字的读屏名模板，如 "地图名 %s"
	Clock            string // 时钟 tooltip：把时间尺度写进去
	ClockAria        string // 时钟的读屏名模板，如 "游戏时间 %s"
	Calendar         string // 日历 tooltip
	CalendarAria     string // 日历的读屏名模板，如 "日历 %s"
	MusicOn          string
	MusicOff         string
	SoundOn          string
	SoundOff         string
	Pause            string // 暂停（空格）
	Resume           string // 继续（空格）
	SpeedFmt         string // 倍率按钮的读屏名/tooltip 模板，如 "速度 %d×"
	CalendarShortFmt string // timeline.calendarShort
	Collapse         string // timeline.collapse
	DayNightOff      string // timeline.dayNightOff
	DayNightOn       string // timeline.dayNightOn
	Expand           string // timeline.expand
	WeatherFlowOff   string // timeline.weatherFlowOff
	WeatherFlowOn    string // timeline.weatherFlowOn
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
	ItemAria    string            // resources.itemAria（P9.5）
	Less        string            // P9.5（resources.less）
	More        string            // P9.5（resources.more）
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
	JobsAria    string            // population.jobsAria（P9.5）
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
	Toast            map[string]string // P9.5（experience.toast）
	Hint             string            // experience.hint（P9.5）
	Aria             string            // experience.aria（P9.5）
	Label            string            // 经验
	Age2             string            // 条旁的纪元标签：AGE II
	Age3             string            // AGE III
	HintFmt          string            // tooltip 读数模板，如 "%s / %s · 上限 %s"
	AriaFmt          string            // 读屏名模板，如 "经验 %s / %s，上限 %s"
	ToastCampFmt     string            // experience.toast.camp
	ToastDailyFmt    string            // experience.toast.daily
	ToastFestivalFmt string            // experience.toast.festival
	ToastMarketFmt   string            // experience.toast.market
	ToastPetitionFmt string            // experience.toast.petition
	ToastStarveFmt   string            // experience.toast.starve
	ToastTechFmt     string            // experience.toast.tech
	ToastUpkeepFmt   string            // experience.toast.upkeep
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
	ZoomValue string // toolbar.zoomValue（P9.5）
	Label     string // 整条工具条的读屏名
	Pan       string
	Rotate    string
	Reset     string
	Zoom      string // 缩放读数的 tooltip / 读屏名前缀
	ZoomHint  string // 缩放读数的 tooltip
	Photo     string // 照片模式入口
}

// DebugStrings 是调试栏文案（TS strings.debug）。
type DebugStrings struct {
	FPS           string // debug.fps（P9.5）
	CountValue    string // debug.countValue（P9.5）
	TriangleValue string // debug.triangleValue（P9.5）
	FpsValue      string // debug.fpsValue（P9.5）
	Label         string
	Triangles     string
	Drawcall      string
	MapPage       string // debug.mapPage
}

// WeatherStrings 是天气文案（TS strings.weather）。
type WeatherStrings struct {
	Countdown    string            // weather.countdown（P9.5）
	Hours        string            // weather.hours（P9.5）
	Minutes      string            // weather.minutes（P9.5）
	Label        string            // 整条的读屏名
	Name         map[string]string // 四种天气名，键 = sim.Weather
	Auto         string            // 自动档（默认）：天气自己滚
	CountdownFmt string            // 自动档预告模板，如 "还有 %s · %s"
	HoursFmt     string            // 小时读数，如 "%d 小时"
	MinutesFmt   string            // 分钟读数，如 "%d 分钟"
	Paused       string            // weather.paused
}

// WeatherCountdown 是自动档的下一换天气预告（TS strings.weather.countdown）。
func (s Strings) WeatherCountdown(left, name string) string {
	return fmt.Sprintf(s.Weather.CountdownFmt, left, name)
}

// RestartStrings 是重开菜单文案（TS strings.restart 的 5.3 子集）。
type RestartStrings struct {
	Menu        string // 菜单按钮的 tooltip/读屏名
	Title       string // 弹窗标题（TS restart.title）
	SaveRestart string // 保存并重开
	Restart     string // 直接重开
	Cancel      string // 放弃
}

// BuildStrings 是建造区文案（TS strings.build 的 5.4-1 子集；
// 升级 / 落位原因等大段归 5.4-2 地块卡）。
type BuildStrings struct {
	CostAria                string             // build.costAria（P9.5）
	UpgradeResidenceHint    string             // build.upgradeResidenceHint（P9.5）
	PeopleAria              string             // build.peopleAria（P9.5）
	WorkersAria             string             // build.workersAria（P9.5）
	UpgradeGreatHint        string             // build.upgradeGreatHint（P9.5）
	UpgradeHint             string             // build.upgradeHint（P9.5）
	Label                   string             // Build 钮（TS build.label）
	Start                   string             // 建造卡第二行，兼按钮 tooltip（TS build.start）
	Hint                    string             // 放置提示前半：点地图落位（TS build.hint）
	Cancel                  string             // 放置提示后半：Esc 退出（TS build.cancel）
	CancelTab               string             // 放置取消钮（TS build.cancelTab）
	Building                string             // 工地头顶进度环的读屏名（TS build.building）
	Upgrade                 string             // 升级按钮（营地升大营，TS build.upgrade）
	UpgradeHintFmt          string             // 升级条件 tooltip 模板："EXP %d · 木头 %d · 石头 %d · 食物 %d"
	UpgradeLumber           string             // 伐木场升级按钮（TS build.upgradeLumber）
	UpgradeGreat            string             // 大营建镇按钮（TS build.upgradeGreat）
	UpgradeNeed             UpgradeNeedStrings // 升级按钮下方的缺项提示
	PeopleFmt               string             // 住房读数的读屏名模板，如 "可住 %d 人"
	WorkersFmt              string             // 工位读数的读屏名模板，如 "%d 个工人"
	CostFmt                 string             // 成本项的读屏名模板，如 "%s %s"（资源名 数量）
	Menu                    BuildMenuStrings
	Blocked                 map[string]string // 不能落地的原因，键 = sim.PlaceBlockReason（17 键全覆盖）
	CostAriaFmt             string            // build.costAria
	PausedAria              string            // build.pausedAria
	PeopleAriaFmt           string            // build.peopleAria
	Stalled                 string            // build.stalled
	StalledAria             string            // build.stalledAria
	UpgradeGreatHintFmt     string            // build.upgradeGreatHint
	UpgradeResidenceHintFmt string            // build.upgradeResidenceHint
	UpgradeQuarry           string            // build.upgradeQuarry
	UpgradeResidence        string            // build.upgradeResidence
	WorkersAriaFmt          string            // build.workersAria
	MenuDev                 string            // build.menu.dev
}

// UpgradeNeedStrings 是升级缺项提示（TS strings.build.upgradeNeed）。
type UpgradeNeedStrings struct {
	NotFinished          string // "营地还没建好"
	LumberNotFinished    string // "伐木场还没建好"
	GreatNotFinished     string // "大营还没建好"
	QuarryNotFinished    string // "采石场还没建好"
	ResidenceNotFinished string // "住宅还没建好"
	ExperienceFmt        string // "需要 %d EXP"
	NoAnnex              string // "营地旁边要有一个空格"
	LumberNoAnnex        string // "伐木场旁边要有一个空格"
	GreatNoAnnex         string // "大营旁边要有一个空格"
	QuarryNoAnnex        string // "等采集完再升级"
	ResidenceNoAnnex     string // "住宅旁边要有一个空格"
	ResourceFmt          string // "需要 %d %s"（数量 资源名）
}

// BuildMenuStrings 是建造选择框文案（TS strings.build.menu）。
type BuildMenuStrings struct {
	Label string            // 分页条的读屏名
	Tab   map[string]string // 分页名，键 = sim.BuildMenuTab（gathering/home/business）
	Blurb map[string]string // 每座简介，键 = 建筑 id（菜单里的九座）
}

// AssetsStrings 是资产名文案（TS strings.assets 的 5.4 子集）。
type AssetsStrings struct {
	VillagerCrowd     string            // assets.villagerCrowd（P9.5）
	Deposits          string            // assets.deposits（P9.5）
	Stones            string            // assets.stones（P9.5）
	IconCount         string            // assets.iconCount（P9.5）
	Note              string            // assets.note（P9.5）
	Group             string            // assets.group（P9.5）
	IconSection       string            // assets.iconSection（P9.5）
	Trees             string            // assets.trees（P9.5）
	TrianglesValue    string            // assets.trianglesValue（P9.5）
	Buildings         map[string]string // 建筑名，键 = 建筑 id（十五座全，地块卡也要用）
	CropStages        map[string]string // 田的茬口名，键 = sown/growing/ripe/harvested
	Back              string            // assets.back
	CaravanCampCrew   string            // assets.caravanCampCrew
	CaravanCrew       string            // assets.caravanCrew
	DepositsFmt       string            // assets.deposits
	Gallery           string            // assets.gallery
	GroupFmt          string            // assets.group
	IconCountFmt      string            // assets.iconCount
	IconSectionFmt    string            // assets.iconSection
	Icons             string            // assets.icons
	Label             string            // assets.label
	NoteFmt           string            // assets.note
	Open              string            // assets.open
	Restore           string            // assets.restore
	SmokePlay         string            // assets.smokePlay
	SmokeStop         string            // assets.smokeStop
	StonesFmt         string            // assets.stones
	Title             string            // assets.title
	ToDay             string            // assets.toDay
	ToGrownForest     string            // assets.toGrownForest
	ToNight           string            // assets.toNight
	ToSaplings        string            // assets.toSaplings
	TreesFmt          string            // assets.trees
	Triangles         string            // assets.triangles
	TrianglesValueFmt string            // assets.trianglesValue
	Views             string            // assets.views
	VillagerCrowdFmt  string            // assets.villagerCrowd
	Zoom              string            // assets.zoom
	CropLabel         string            // assets.crop.label
	StageLabel        string            // assets.stage.label
	CropName          map[string]string // 4 键：assets
	Fields            map[string]string // 4 键：assets
	Groups            map[string]string // 4 键：assets
	IconGroups        map[string]string // 4 键：assets
	StageName         map[string]string // 3 键：assets
	Villagers         map[string]string // 12 键：assets
	Parts             map[string]string // 部件名（P9.5 对差补）
	Builds            map[string]string // 建造动画名（P9.5）
	Terrain           map[string]string // 地形名（P9.5）
	PartFamilies      map[string]string // 部件族名（P9.5）
	Stage             map[string]string // 阶段名（P9.5）
}

// TradeStrings 是贸易坞文案（TS strings.trade，5.4-3）。
type TradeStrings struct {
	Total           string            // trade.total（P9.5）
	Rate            string            // trade.rate（P9.5）
	BuyTotal        string            // trade.buyTotal（P9.5）
	Locked          map[string]string // P9.5（trade.locked）
	Aria            string            // 解锁态按钮的读屏名「商队可以交易了」
	Title           string            // 按钮与面板标题「交易」
	LockedNoMarket  string            // 锁着点了的提示「先建一座市场」
	LockedNoCaravan string            // 「等商队来」
	RateFmt         string            // 每步换多少："%v → %v"
	Add             string            // 「加一批」
	Remove          string            // 「减一批」
	TotalFmt        string            // 卖出合计："+%v 金币"
	Sell            string            // 「卖出」
	Buy             string            // 「买入」
	BuyTotalFmt     string            // 买入合计："-%v 金币"
	BuyFull         string            // 「仓库满了」
	Order           TradeOrderStrings
	Tech            TradeTechStrings
	OrderToastFmt   string // trade.order.toast
	TechDev         string // trade.tech.dev
}

// TradeOrderStrings 是订单区文案（TS strings.trade.order）。
type TradeOrderStrings struct {
	Label   string // 「订单」
	ItemFmt string // 一项胶囊：zh「%s ×%v」/ en「%v %s」（参数顺序随语种，字典自定）
	Submit  string // 「成交」
	Done    string // 「已成交」
}

// TradeTechStrings 是科技区文案（TS strings.trade.tech）。
type TradeTechStrings struct {
	Label              string            // 「科技」
	Buy                string            // 卡上的「购买」
	Aria               string            // 整区读屏名
	Name               map[string]string // tree-planting/corn/tax
	Blurb              map[string]string // 只有 tree-planting 一张走查表
	CornBlurbFmt       string            // 玉米卡："种植园可以种玉米：每块田多产 %d%% 食物"
	TaxBlurbFmt        string            // 税收卡："每 %d 人每天 %d 金币"
	MachineryBlurbFmt  string            // 机械卡：全部生产加成
	StoneRoadsBlurbFmt string            // 石板路卡：路面提速
	BuyAriaFmt         string            // 读屏名："购买 %s，花费 %s"
}

// FestivalStrings 是节庆文案（TS strings.festival 的 5.4-3/4 子集；赶集标两坞共用）。
type FestivalStrings struct {
	Cost        string            // festival.cost（P9.5）
	Next        string            // festival.next（P9.5）
	Tomorrow    string            // festival.tomorrow（P9.5）
	Short       string            // festival.short（P9.5）
	Opened      string            // festival.opened（P9.5）
	Market      string            // 「赶集」
	Name        map[string]string // lake/harvest 两个节的名字
	Title       string            // 「节庆」
	NextFmt     string            // "下一个节：%s · %s第 %d 天"
	CostFmt     string            // "盛办：%s"
	Confirm     string            // 「确认」
	Confirmed   string            // 「已确认」
	CostLabel   string            // 花费片行行首词「盛办」
	ShortLabel  string            // 缺额片行行首词「缺」
	ShortFmt    string            // "缺 %s"
	Missed      string            // festival.missed
	OpenedFmt   string            // festival.opened
	TomorrowFmt string            // festival.tomorrow
}

// TownStrings 是城镇面板文案（TS strings.town，5.4-4）。
type TownStrings struct {
	PeopleRow    string // town.peopleRow（P9.5）
	StoresRow    string // town.storesRow（P9.5）
	StoresSum    string // town.storesSum（P9.5）
	PeopleSum    string // town.peopleSum（P9.5）
	Title        string
	Food         TownFoodStrings
	Consumption  TownConsumptionStrings
	People       string // 「人口」
	PeopleRowFmt string // "%s：住户 %d / %d"
	PeopleSumFmt string // 「人口 %d」
	Stores       string // 「仓储」
	StoresRowFmt string // "%s：%s / %s"
	StoresTotal  string // 「合计」
	StoresSumFmt string // 「合计 %s / %s」
}

// TownFoodStrings 是口粮勾选块（TS strings.town.food）。
type TownFoodStrings struct {
	Label      string // 「食物」
	Hint       string // 「小镇吃什么」
	ValueFmt   string // 「1 条熏鱼按 %d 份食物算」
	AtLeastOne string // 「至少留一种食物」
}

// TownConsumptionStrings 是消耗预估表（TS strings.town.consumption）。
type TownConsumptionStrings struct {
	Label     string            // 「消耗」
	Day       string            // 「每天」
	WinterFmt string            // 「过冬 · %d 天」
	Row       map[string]string // food/wood/stone → 口粮/木头/石头
}

// OmenStrings 是年景文案（TS strings.omen 的 5.4-4 子集：Town 面板小字）。
type OmenStrings struct {
	TownLine       string            // omen.townLine（P9.5）
	Opening        string            // omen.opening（P9.5）
	Toast          string            // omen.toast（P9.5）
	NextYear       string            // omen.nextYear（P9.5）
	ThisYear       string            // omen.thisYear（P9.5）
	Name           map[string]string // 六种年景
	TownLineFmt    string            // 「今年年景：%s（%s）%s」（第三参是生效后缀或空串）
	TownLineActive string            // 「 · 生效中」
	NextYearFmt    string            // omen.nextYear
	OpeningFmt     string            // omen.opening
	ThisYearFmt    string            // omen.thisYear
	ToastFmt       string            // omen.toast
}

// TileStrings 是地块卡文案（TS strings.tile 全段；5.4-2）。
type TileStrings struct {
	SupplyBonusValue    string            // tile.supplyBonusValue（P9.5）
	PauseAria           string            // tile.pauseAria（P9.5）
	StorageAria         string            // tile.storageAria（P9.5）
	MissingWorkers      string            // tile.missingWorkers（P9.5）
	ResidentsValue      string            // tile.residentsValue（P9.5）
	StorageValue        string            // tile.storageValue（P9.5）
	RateValue           string            // tile.rateValue（P9.5）
	ResourceItem        string            // tile.resourceItem（P9.5）
	GrowthValue         string            // tile.growthValue（P9.5）
	InventoryValue      string            // tile.inventoryValue（P9.5）
	CropValue           string            // tile.cropValue（P9.5）
	Label               string            // "格"（坐标前缀，数值单独放大）
	Separator           string            // ","
	Resources           string            // "资源"
	ResourceItemFmt     string            // "%s %s"（资源名 数值，tooltip / 读屏名）
	Terrain             string            // "地形"
	TerrainName         map[string]string // 键 = 地形 id（flat/meadow/grass/forest/rocky/gravel/lake/deeplake）
	Frozen              string            // "结冰"：冬天冻住的湖面，地形值下一行淡蓝提示
	Building            string            // "建筑"
	Caravan             string            // "商队"
	CaravanValue        map[string]string // resting/camped → 来访/扎营
	Crop                string            // "作物"（作物下拉的标签）
	CropType            map[string]string // 作物名，键 = 作物 id（berry/corn）
	CropValueFmt        string            // "%s · %s"（作物 · 茬口）
	YoungTrees          string            // "幼林"
	GrowthFmt           string            // "%d%%"（长到几成）
	Workers             string            // "工人"
	NoWorkers           string            // "没有工人"
	MissingWorkersFmt   string            // "还缺 %d 人"
	InventoryFmt        string            // "%s/%s"（库存读值）
	Storage             string            // "库存"
	StorageFmt          string            // "%s/%s"（合计/上限）
	StorageAriaFmt      string            // "%s：%s"（资源名：数值）
	Status              string            // "状态"
	Gathering           string            // "采集中"
	Paused              string            // "已暂停"
	Pause               string            // "暂停"
	Resume              string            // "继续"
	PauseAriaFmt        string            // "%s%s"（动作 + 建筑名，如 "暂停伐木场"）
	ResidentsFmt        string            // "住户 %d / %d"
	Element             string            // "地表"
	ElementName         map[string]string // dense-forest/sparse-forest/many-stones/few-stones/clay/iron-ore
	Rate                string            // "产速"
	RateValueFmt        string            // "石头 0.17/h"（参数：资源名、数值）
	Supplies            string            // "工具加成"
	SupplyBonusValueFmt string            // "+%d%%"
}

// VillagerStrings 是名片行标签（TS strings.villager）。
type VillagerStrings struct {
	SupplyValue    string // villager.supplyValue（P9.5）
	LivesAt        string // "住在"
	WorksAt        string // "工作"
	Idle           string // "闲着"
	Trait          string // "特质"
	Supply         string // "工具加成"
	SupplyValueFmt string // "+%d%%"
}

// MoodStrings 是名片心情行（TS strings.mood 的 5.4-2 子集 + 5.8-4 toast）。
type MoodStrings struct {
	DepartToast     string            // mood.departToast（P9.5）
	LeavingToast    string            // mood.leavingToast（P9.5）
	Label           string            // "心情"
	Band            map[string]string // cheerful/steady/low/leaving
	LeavingNote     string            // "想离开了"
	DepartToastFmt  string            // mood.departToast
	LeavingAria     string            // mood.leavingAria
	LeavingToastFmt string            // mood.leavingToast
}

// GuestStrings 是门外客人块（TS strings.guests 的 5.4-2 子集 + 5.8-4 toast）。
type GuestStrings struct {
	Arrived    string // guests.arrived（P9.5）
	Waiting    string // guests.waiting（P9.5）
	Joined     string // guests.joined（P9.5）
	Title      string // "门外新人"
	Accept     string // "都收下"
	Reject     string // "都请回"
	WaitingFmt string // "等答复：还剩 %d 小时"
	ArrivedFmt string // guests.arrived
	BubbleAria string // guests.bubbleAria
	Gone       string // guests.gone
	JoinedFmt  string // guests.joined
}

// TraitStrings 是特质名与一句说明（TS strings.traits）。
type TraitStrings struct {
	Name  map[string]string // 键 = 特质 id（fisher/axer/mason/green-thumb/handy/optimist）
	Blurb map[string]string // 同键
}

// PetitionStrings 是愿望文案（TS strings.petition 的 5.4-2 子集：名片「想要」行）。
type PetitionStrings struct {
	Done       string            // petition.done（P9.5）
	Wish       string            // petition.wish（P9.5）
	Left       string            // petition.left（P9.5）
	Fall       string            // petition.fall（P9.5）
	Want       string            // petition.want（P9.5）
	Raised     string            // petition.raised（P9.5）
	Label      string            // "想要"
	WishKind   map[string]string // smoked-fish/festival/corn 三种短文案；building 那条直接用建筑名
	BubbleAria string            // petition.bubbleAria
	DoneFmt    string            // petition.done
	FallFmt    string            // petition.fall
	LeftFmt    string            // petition.left（复数/通用）
	LeftOneFmt string            // petition.left 单数（en 1 day；zh 同 %v 天）
	RaisedFmt  string            // petition.raised
	WantFmt    string            // petition.want
}

// HarvestStrings 是采集提示（TS strings.harvest 的 5.4-2 子集）。
type HarvestStrings struct {
	GatheredAria    string            // harvest.gatheredAria（P9.5）
	FullAria        string            // "库存已满"
	NoResource      map[string]string // wood/stone → 没有树/没有石头
	DepletedAria    string            // harvest.depletedAria
	GatheredAriaFmt string            // harvest.gatheredAria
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

// PetitionLeft 愿望剩余天数的读法（TS petition.left 的 days === 1 分支）。
func (s Strings) PetitionLeft(days int) string {
	if days == 1 && s.Petition.LeftOneFmt != "" {
		return fmt.Sprintf(s.Petition.LeftOneFmt, days)
	}
	return fmt.Sprintf(s.Petition.LeftFmt, days)
}

// PetitionWishText 愿望的短文案：building 那条直接用建筑名，其余查表
// （TS strings.petition.wish）。
func (s Strings) PetitionWishText(kind, building string) string {
	if kind == "building" {
		return building
	}
	return s.Petition.WishKind[kind]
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
