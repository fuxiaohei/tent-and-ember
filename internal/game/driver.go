// driver.go（TS game/driver.ts 1:1）：驱动层——世界 + 场景 + 命令 / 事件。
//
// UI 只跟这四样打交道：读 View() 每帧快照；命令走具名方法（倍率 / 暂停 / 视角 / 选中）；
// 事件走 OnEvent（选格 / 缩放 / 统计 / 场景失败）；步进走 Step(realSeconds)，
// 宿主帧循环逐帧调 StepFrame。
//
// 不 import UI / 文案：UI 壳订阅事件、发命令；场景建不起来时只发 SceneFailedEvent，
// 提示文案归壳。不调用 Mount() 也能用 Step() 与命令（测试 / 无渲染宿主）。
//
// 有意偏差（合同 §B.4，记录不改）：
// ① TS mount(container: HTMLElement) → Mount()：NSGo 无 DOM 容器，SceneOptions 已带全量上下文。
// ② TS mount 起的 rAF 自动循环删除（start/stop 两个闭包随之消失）：帧循环归宿主，
// 逐帧调 StepFrame，MAX_FRAME_MS 语义保留。
// ③ createScene 的 Promise 异步 → 同步 CreateSceneFunc：mounting 中重复 Mount / 异步
// dispose 竞态窗口随之消失，行为差异仅限该窗口（TS 的 mounting 标志不再需要）。
// ④ performance.now 由宿主帧循环代劳，驱动层不再取时间。
// ⑤ TS 只在 import.meta.env.DEV 接 onStatsChange（prod 不采样、不发 stats-changed）：
// Go 以 gamedebug.Enabled() 收口（-tags release 整包空操作 ⇒ 不接线 ⇔ TS prod）。
package game

import (
	"errors"
	"log"
	"math"
	"strconv"
	"strings"

	"github.com/nsgo-dev/game/pkg/tooling/gamedebug"

	"tiny-town-go/internal/sim"
	"tiny-town-go/internal/sim/world"
)

// 买地显形动画时长（现实秒）与全显进度（TS driver REVEAL_SECONDS / reveal REVEAL_FULL）。
const (
	revealSeconds = 6
	revealFull    = 1.08
)

// maxFrameMs 是单帧最多推进的现实毫秒数：切后台回来别让世界时钟跳一大段（TS MAX_FRAME_MS）。
const maxFrameMs = 250

// jsRound 是 JS Math.round（小数部分恰好 0.5 时向 +∞，math.Round 离零会错）：
// signatureOf 的 Math.round(x*100) 一律走它（合同 §B 要点 1）。
func jsRound(x float64) float64 {
	return math.Floor(x + 0.5)
}

// jsNumber 是 JS String(number) 的近似：整数不带小数点、小数原样。
// 指纹只与自己比对，格式稳定即可（超出 1e21 的指数记法差异不影响判等）。
func jsNumber(v float64) string {
	return strconv.FormatFloat(v, 'f', -1, 64)
}

// GameEvent 是驱动层事件（TS GameEvent 判别联合）：载荷都是纯数据。
type GameEvent interface{ gameEvent() }

// TileSelectedEvent 是选中格结果；Tile = nil 收起。
// Changed = 玩家真的换了选中格（false 是同格卡片刷新）。
type TileSelectedEvent struct {
	Tile    *TileSelection
	Changed bool
}

func (TileSelectedEvent) gameEvent() {}

// VillagerSelectedEvent 是选中人（名片）结果；Villager = nil 收起。
// Changed = 玩家真的换了选中人（false 是同人卡片刷新，TS villager-selected）。
type VillagerSelectedEvent struct {
	Villager *world.SelectedVillagerView
	Changed  bool
}

func (VillagerSelectedEvent) gameEvent() {}

// ZoomChangedEvent 是镜头缩放变了（含初始与复原）。
type ZoomChangedEvent struct{ Zoom float64 }

func (ZoomChangedEvent) gameEvent() {}

// StatsChangedEvent 是调试统计刷新。
type StatsChangedEvent struct{ Stats SceneStats }

func (StatsChangedEvent) gameEvent() {}

// SceneFailedEvent 是场景建不起来（显卡 / 权限）；文案归壳。
type SceneFailedEvent struct{ Message string }

func (SceneFailedEvent) gameEvent() {}

// SceneReadyEvent 是场景建好就绪；loading 壳用它判揭幕。
type SceneReadyEvent struct{}

func (SceneReadyEvent) gameEvent() {}

// DayStartedEvent 是游戏日翻页（跨过 0 点）：壳写自动存档，一次 tick 跨多天也只发一条。
type DayStartedEvent struct{}

func (DayStartedEvent) gameEvent() {}

// BuildingPlacedEvent 是建筑落位成功：壳退出放置模式。
type BuildingPlacedEvent struct{ Building string }

func (BuildingPlacedEvent) gameEvent() {}

// BuildBlockedEvent 是这一格落不下去：壳在格子上方弹一句原因。
type BuildBlockedEvent struct {
	Coord  sim.TileCoord
	Reason string // PlaceBlockReason：空串 ⇔ TS null 不会出现在事件里
}

func (BuildBlockedEvent) gameEvent() {}

// ExperienceChangedEvent 是经验涨跌（实际生效的量）：壳在顶部居中弹一条 toast。
// Milestone 带 Goal、order 带 Order（TS 三种形态；milestone 没带 goal / order
// 没带 order 时不发，与 TS 同款）。
type ExperienceChangedEvent struct {
	Reason string
	Delta  float64
	Goal   string
	Order  []string
}

func (ExperienceChangedEvent) gameEvent() {}

// TownFoundedEvent 是建镇成功（升级那一拍）：壳弹总结弹框（5.9 ReportPanel，
// 未接线前 toast）。读档不补弹。
type TownFoundedEvent struct{ At float64 }

func (TownFoundedEvent) gameEvent() {}

// CityCompletedEvent 是建城收尾达成（那一拍立即弹建城总结，读档不补弹）。
type CityCompletedEvent struct{ At float64 }

func (CityCompletedEvent) gameEvent() {}

// ChronicleEntryEvent 是大事记新增一条（Entry.Type = departure / arrival）。
// 逐条发一条；读档 / 首帧对齐那拍不补报。
type ChronicleEntryEvent struct{ Entry sim.ChronicleEvent }

func (ChronicleEntryEvent) gameEvent() {}

// GuestsArrivedEvent 是门外新人走到中心（Count = 几个人）。
type GuestsArrivedEvent struct{ Count int }

func (GuestsArrivedEvent) gameEvent() {}

// GuestsExpiredEvent 是门外新人没等到答复就走了（答复后消失不报）。
type GuestsExpiredEvent struct{}

func (GuestsExpiredEvent) gameEvent() {}

// GameDriverOptions 是驱动层的开局配置与回调（TS GameDriverOptions）。
type GameDriverOptions struct {
	// Frame 是地图帧：形状在这个尺寸里生成。
	Frame sim.TileFrame
	// Seed 是地图种子，nil = 用世界默认值。
	Seed *uint32
	// Terrain 是地形档（v0.4.0）：存档里的 Terrain 优先（TS terrainKindOf 归一）。
	Terrain sim.TerrainKind
	// StartSeconds 是开局游戏秒数，缺省 0。
	StartSeconds float64
	// Resources 是开局仓储，nil = 默认资源表（?resource= 从这里进来）。
	Resources *sim.ResourceStock
	// Name 是地图名字，进存档用。
	Name string
	// Save 是存档开局：种子 / 时间 / 状态都以它为准。
	Save *sim.GameSave
	// OnEvent 是事件流：游戏 + 场景输入。
	OnEvent func(GameEvent)
	// OnFrame 是每帧推进完调一次：changed = 世界快照换了对象（没人动时是同一个，
	// 壳可以照它省掉重绘）。
	OnFrame func(view *world.WorldView, changed bool)
	// CreateScene 是建场景的工厂：TS 缺省 three 网格场景；Go 实现归 P4，
	// 之前必须由宿主给（Mount 时没给就发 SceneFailedEvent）。
	CreateScene CreateSceneFunc
}

// GameDriver 是游戏驱动（TS GameDriver）：字段全部不导出，UI 走方法。
type GameDriver struct {
	options GameDriverOptions
	world   *world.GameWorld

	scene    Scene
	disposed bool

	// lastView 是上一帧的快照：changed 按指针恒等判（TS `next !== lastView`）。
	lastView *world.WorldView
	// lastDayIndex 是上一次见到的游戏日序号：翻页就发 DayStartedEvent。
	lastDayIndex int
	// lastNoticeId 是上一次发过的经验变动 id：队列里只发没见过的。
	lastNoticeId int
	// reportedEntries 是已经报过的大事记条数：新增的逐条发 ChronicleEntryEvent，
	// 读档 / 首帧那拍不补报（TS createGameDriver 同款）。
	reportedEntries int
	// lastFoundedAt 是上一次报过的建镇时刻：升级那一拍弹总结，读档不补弹。
	lastFoundedAt *float64
	// lastCityCompletedAt 是上一次报过的建城完成时刻：达成那一拍弹建城总结，读档不补弹。
	lastCityCompletedAt *float64
	// guestsPhase / guestsVanish / vanishWalkOut 是门外客人的边沿记账：走到中心
	// 报到场、没答复消失报超时；答复后消失不报（TS 同款）。vanishWalkOut 归
	// 场景层（5.9 sceneGuests）：收下的人不走回、请回 / 超时的走回。
	guestsPhase   string
	guestsVanish  string // "" / "answer"（收下）/ "leave"（请回）
	vanishWalkOut bool
	// clockOverride 是照片模式的时钟覆盖（当天秒数）：只换场景色调、世界时钟
	// 不动；nil = 不覆盖（TS clockOverride）。
	clockOverride *float64
	// reportedFailure 是 tick 失败已记过日（TS console.error 只报一次）。
	reportedFailure bool
	// resumeSpeed 是暂停前记一份倍率，继续时回到这里。
	resumeSpeed int
	cameraMode  CameraMode
	weather     sim.Weather
	season      sim.SeasonKind
	selected    *sim.TileCoord
	// shownSignature 是选中格上一次报给 UI 的样子：人数 / 木头 / 采集状态变了就主动重发一次。
	// 空串 ⇔ TS null（没有选中格）。
	shownSignature string
	// shownVillagerSignature 是名片上一次报给 UI 的样子：调岗 / 心情变了就重发（TS 同名）。
	// 空串 ⇔ TS null（没有选中人）。
	shownVillagerSignature string
	// placing 是正在落哪一座；"" ⇔ TS null。场景建好之前点过也记着。
	placing string
	// parcelsSeen / mapDirty / revealElapsed / revealResume 是买地显形（v0.4.8）。
	parcelsSeen   int
	mapDirty      bool
	revealElapsed float64
	revealResume  int
	// dayNight 是日夜交替开关：false = 定格白天。
	dayNight bool
}

// NewGameDriver 建驱动层（TS createGameDriver）：世界立即建好，场景等 Mount()。
func NewGameDriver(options GameDriverOptions) *GameDriver {
	d := &GameDriver{options: options}
	d.world = world.CreateGameWorld(world.GameWorldOptions{
		Frame:        options.Frame,
		Seed:         options.Seed,
		Terrain:      options.Terrain,
		StartSeconds: options.StartSeconds,
		Resources:    options.Resources,
		Name:         options.Name,
		Save:         options.Save,
	})
	d.lastView = d.world.View()
	d.lastDayIndex = int(math.Floor(d.lastView.Seconds / sim.DayGameSeconds))
	// lastNoticeId = 0 / reportedFailure = false 走零值；首帧对齐的三件不补报
	d.reportedEntries = len(d.lastView.Chronicle.Events)
	if d.lastView.Founded != nil {
		at := d.lastView.Founded.At
		d.lastFoundedAt = &at
	}
	if d.lastView.CityGoal.CompletedAt != nil {
		at := *d.lastView.CityGoal.CompletedAt
		d.lastCityCompletedAt = &at
	}
	d.guestsPhase = "none"
	if g := d.lastView.Guests; g != nil {
		d.guestsPhase = g.Phase
	}
	d.vanishWalkOut = true
	d.parcelsSeen = len(d.lastView.Parcels)
	d.revealElapsed = -1
	d.revealResume = sim.DefaultSpeed
	d.dayNight = true
	d.resumeSpeed = sim.DefaultSpeed
	d.cameraMode = "pan"
	d.weather = sim.DefaultWeather
	// 开局季节跟世界时钟（读档到秋天就直接铺秋色，不做春→秋的假淡入——
	// TS 建场即当季；下面 Mount 会把它推给场景，晚到的色板按它铺底）。
	d.season = sim.CalendarAt(d.lastView.Seconds).Season
	return d
}

// View 是这一帧的世界快照。
func (d *GameDriver) View() *world.WorldView { return d.world.View() }

// Speed 是当前倍率（含已提交但还没 tick 的命令）。
func (d *GameDriver) Speed() int { return d.speedNow() }

// Step 同步推进一帧：realSeconds 是现实秒（倍率由世界乘）。
// TS 的 rAF 循环只是自动调它（偏差②），测试里可以手动步进。
func (d *GameDriver) Step(realSeconds float64) {
	if d.disposed {
		return
	}
	d.world.Input.RealSeconds = realSeconds
	_, tickErr := d.world.Tick()
	if tickErr != nil && !d.reportedFailure {
		d.reportedFailure = true
		// TS console.error('game world tick failed', result.error)；低频事件才记日志
		log.Printf("tiny-town/game: world tick failed: %v", tickErr)
	}
	next := d.world.View()
	// 拓土那一拍：暂停 → 镜头飞新块 → 新格从接缝显形 → 放完恢复买入前倍率
	if len(next.Parcels) > d.parcelsSeen {
		d.parcelsSeen = len(next.Parcels)
		reveal := sim.UnlockRevealOf(sim.ParcelGeometryOf(next.Grid.Seed, next.Expansion), len(next.Parcels)-1)
		d.revealResume = d.speedNow()
		d.SetSpeed(0)
		if d.scene != nil {
			d.scene.SetRevealOf(reveal.RevealOf)
			d.scene.SetReveal(0)
			d.CenterOn(reveal.Center)
		}
		d.mapDirty = true
		d.revealElapsed = 0
	}
	if d.revealElapsed >= 0 {
		d.revealElapsed += realSeconds
		t := math.Min(d.revealElapsed/revealSeconds, 1)
		if d.scene != nil {
			d.scene.SetReveal(revealFull * (1 - (1-t)*(1-t)))
		}
		if t >= 1 {
			d.revealElapsed = -1
			d.SetSpeed(d.revealResume)
		}
	}
	changed := next != d.lastView
	if changed {
		d.lastView = next
	}
	dayIndex := int(math.Floor(next.Seconds / sim.DayGameSeconds))
	if dayIndex != d.lastDayIndex {
		d.lastDayIndex = dayIndex
		d.emit(DayStartedEvent{})
	}
	// 经验变动：队列里没见过的各发一条事件，toast 按它报消息（TS 三分支）
	for _, notice := range next.Experience.Notices {
		if notice.ID <= d.lastNoticeId {
			continue
		}
		d.lastNoticeId = notice.ID
		switch {
		case notice.Reason == "milestone" && notice.Goal != "":
			d.emit(ExperienceChangedEvent{Reason: "milestone", Delta: notice.Delta, Goal: notice.Goal})
		case notice.Reason == "order" && len(notice.Order) > 0:
			d.emit(ExperienceChangedEvent{Reason: "order", Delta: notice.Delta, Order: notice.Order})
		case notice.Reason != "milestone" && notice.Reason != "order":
			d.emit(ExperienceChangedEvent{Reason: string(notice.Reason), Delta: notice.Delta})
		}
	}
	// 建镇：升级那一拍立即弹总结弹框，读档不补弹
	foundedAt := (*float64)(nil)
	if next.Founded != nil {
		foundedAt = &next.Founded.At
	}
	if foundedAt != nil && (d.lastFoundedAt == nil || *foundedAt != *d.lastFoundedAt) {
		d.emit(TownFoundedEvent{At: *foundedAt})
	}
	d.lastFoundedAt = foundedAt
	// 建城收尾：达成那一拍立即弹建城总结，读档不补弹
	cityCompletedAt := next.CityGoal.CompletedAt
	if cityCompletedAt != nil && (d.lastCityCompletedAt == nil || *cityCompletedAt != *d.lastCityCompletedAt) {
		d.emit(CityCompletedEvent{At: *cityCompletedAt})
	}
	d.lastCityCompletedAt = cityCompletedAt
	// 大事记：新增的条目逐条发一条，读档 / 首帧对齐那拍不报
	if n := len(next.Chronicle.Events); n > d.reportedEntries {
		for _, entry := range next.Chronicle.Events[d.reportedEntries:] {
			d.emit(ChronicleEntryEvent{Entry: entry})
		}
		d.reportedEntries = n
	}
	// 门外客人：走到中心报一次到场；没答复就消失报一次超时
	guestsNow := "none"
	if next.Guests != nil {
		guestsNow = next.Guests.Phase
	}
	if guestsNow == "waiting" && d.guestsPhase != "waiting" && next.Guests != nil {
		d.emit(GuestsArrivedEvent{Count: len(next.Guests.People)})
	}
	if guestsNow == "none" && d.guestsPhase != "none" {
		if d.guestsVanish == "" {
			d.emit(GuestsExpiredEvent{})
		}
		d.vanishWalkOut = d.guestsVanish != "answer"
		d.guestsVanish = ""
	}
	// 答复没生效（还在路上点的）：回卷记账，免得后面消失时被当成超时
	if guestsNow != "none" {
		d.guestsVanish = ""
	}
	d.guestsPhase = guestsNow
	// 派工 / 采集会改选中格：不重新点也要把卡片刷到 1/2、2/2 或新的木头数
	if d.selected != nil {
		tile := d.tileOf(d.selected)
		signature := signatureOf(tile)
		if tile != nil && signature != d.shownSignature {
			d.shownSignature = signature
			d.emit(TileSelectedEvent{Tile: tile, Changed: false})
		}
	}
	// 同理，名片跟着调岗 / 心情刷新（TS 同款）
	if d.world.Input.SelectVillager != nil {
		signature := villagerSignatureOf(next.SelectedVillager)
		if signature != d.shownVillagerSignature {
			d.shownVillagerSignature = signature
			d.emit(VillagerSelectedEvent{Villager: next.SelectedVillager, Changed: false})
		}
	}
	// 树摆与湖面波光走同一根时间轴：暂停（倍率 0）时一起停；云影过渡吃现实秒；
	// 昼夜色调看游戏总秒数，同一时刻不重算；工地阶段由快照带出来
	if d.scene != nil {
		if d.mapDirty {
			d.scene.SetMap(next.Grid, next.Tiles)
			d.mapDirty = false
		}
		d.scene.SetTime(d.sceneTime(next.Seconds))
		d.scene.SetProps(next.Props)
		d.scene.SetSnow(next.Snow)
		d.scene.SetTiles(next.Tiles)
		d.scene.SetSites(d.siteList(next))
		d.scene.SetCaravan(next.Caravan)
		d.scene.SetFields(next.Fields)
		// 路先同步：分工那一帧居民层要按最新路网算上班路线
		d.scene.SetRoads(next.Roads)
		d.scene.SetStoneRoads(next.StoneRoads)
		d.scene.SetVillagers(next.Villagers, next.VillageSpots, next.VillagersOut, next.Sites)
		// 门外客人 / 节庆摊场（5.9-3，TS scene.setGuests/setFestival 同款）
		d.scene.SetGuests(next.Guests, d.vanishWalkOut)
		d.syncFestival(next)
		d.scene.Advance(realSeconds*float64(next.Speed), realSeconds)
	}
	if d.options.OnFrame != nil {
		d.options.OnFrame(next, changed)
	}
}

// StepFrame 是宿主帧循环的一帧（TS rAF tick 体，偏差②把循环交给宿主）：
// clamp MAX_FRAME_MS 后转秒推进。
func (d *GameDriver) StepFrame(elapsedMs float64) {
	// TS `Math.min(now - lastFrame, MAX_FRAME_MS)`：只封顶不托底
	ms := math.Min(elapsedMs, maxFrameMs)
	d.Step(ms / 1000)
}

// Mount 建场景并按当前状态补一次，发 scene-ready / scene-failed（TS mount）。
// 有意偏差①③：无 DOM 容器、createScene 同步化；偏差②：不起 rAF 自动循环——
// 循环归宿主逐帧调 StepFrame。
func (d *GameDriver) Mount() error {
	// TS `if (disposed || scene !== null || mounting) return`：重复 Mount / dispose 后
	// Mount 静默返回（mounting 竞态窗口已随偏差③消失）
	if d.disposed || d.scene != nil {
		return nil
	}
	initial := d.world.View()
	factory := d.options.CreateScene
	if factory == nil {
		// TS 缺省 createHexGridScene（three）；Go 实现归 P4，必须由宿主给工厂
		err := errors.New("CreateScene 未配置（TS 缺省 createHexGridScene，Go 实现归 P4）")
		d.sceneCreateFailed(err)
		return err
	}
	opts := SceneOptions{
		Grid:  initial.Grid,
		Tiles: initial.Tiles,
		Props: initial.Props,
		Snow:  initial.Snow,
		// onTileClick / onPlace 直接挂命令入口（TS 同款）
		OnTileClick: d.Select,
		OnPlace:     d.placeBuilding,
		OnVillagerClick: func(id int) {
			// 场景点人 = 独立人物卡（TS onVillagerClick: selectVillager）
			v := id
			d.applyVillager(&v, false)
		},
		OnZoomChange: func(zoom float64) {
			d.emit(ZoomChangedEvent{Zoom: zoom})
		},
	}
	// 有意偏差⑤：stats 回调照 TS 只在 DEV 接线（gamedebug 关着就不给场景，
	// 采样与 stats-changed 事件面都对齐 TS prod）。
	if gamedebug.Enabled() {
		opts.OnStatsChange = func(stats SceneStats) {
			d.emit(StatsChangedEvent{Stats: stats})
		}
	}
	created, err := factory(opts)
	if err != nil {
		// TS catch：console.error + scene-failed + stop()（stop 停 rAF，偏差②后不存在）
		if d.disposed {
			return err
		}
		d.sceneCreateFailed(err)
		return err
	}
	if d.disposed {
		// TS then 分支：等场景建好时已经 dispose，就地拆掉
		created.Dispose()
		return nil
	}
	d.scene = created
	// 建场景期间可能已经点过工具栏：按当前状态补一次
	created.SetMode(d.cameraMode)
	created.SetWeather(d.weather)
	created.SetSeason(d.season)
	created.SetDayNight(d.dayNight)
	created.SetTime(d.sceneTime(initial.Seconds))
	created.SetProps(initial.Props)
	created.SetSnow(initial.Snow)
	created.SetSites(d.siteList(initial))
	created.SetCaravan(initial.Caravan)
	created.SetFields(initial.Fields)
	created.SetRoads(initial.Roads)
	created.SetStoneRoads(initial.StoneRoads)
	created.SetVillagers(initial.Villagers, initial.VillageSpots, initial.VillagersOut, initial.Sites)
	if d.placing == "" {
		created.SetBuildMode(nil)
	} else {
		mode := d.buildModeOf(d.placing)
		created.SetBuildMode(&mode)
	}
	created.SetSelected(d.selected)
	d.mapDirty = false
	d.emit(SceneReadyEvent{})
	return nil
}

// sceneCreateFailed 是建场景失败的统一出口（TS console.error + scene-failed）。
func (d *GameDriver) sceneCreateFailed(err error) {
	log.Printf("tiny-town/game: failed to create hex grid scene: %v", err)
	// TS message: String(error)
	d.emit(SceneFailedEvent{Message: err.Error()})
}

// Dispose 是全拆：停循环（偏差②：循环归宿主，这里没有循环可停）、释放场景。
func (d *GameDriver) Dispose() {
	if d.disposed {
		return
	}
	d.disposed = true
	if d.scene != nil {
		d.scene.Dispose()
		d.scene = nil
	}
}

// SaveGame 是存档快照。
func (d *GameDriver) SaveGame() sim.GameSave { return d.world.Save() }

// LoadGame 载入存档：整局换掉，场景照常逐帧刷新；镜头与倍率不动
// （resumeSpeed 保留；lastNoticeId / lastDayIndex / shownSignature 重置）。
func (d *GameDriver) LoadGame(save sim.GameSave) {
	if d.disposed {
		return
	}
	speed := d.speedNow()
	if d.revealElapsed >= 0 {
		speed = d.revealResume
	}
	// TS `createGameWorld({ frame: options.frame, save })`：种子 / 时间 / 状态都以存档为准
	d.world = world.CreateGameWorld(world.GameWorldOptions{Frame: d.options.Frame, Save: &save})
	d.world.Input.Speed = &speed
	d.SetPlacing("")
	d.revealElapsed = -1
	d.mapDirty = true
	d.lastView = d.world.View()
	d.parcelsSeen = len(d.lastView.Parcels)
	d.shownSignature = ""
	d.lastDayIndex = int(math.Floor(save.Seconds / sim.DayGameSeconds))
	// 新世界的变动队列从头排号，已发过的要清掉
	d.lastNoticeId = 0
	// 大事记同理：档里已有的不补报；建镇 / 客人边沿同理
	d.reportedEntries = len(d.lastView.Chronicle.Events)
	d.lastFoundedAt = nil
	if d.lastView.Founded != nil {
		at := d.lastView.Founded.At
		d.lastFoundedAt = &at
	}
	d.lastCityCompletedAt = nil
	if d.lastView.CityGoal.CompletedAt != nil {
		at := *d.lastView.CityGoal.CompletedAt
		d.lastCityCompletedAt = &at
	}
	d.guestsPhase = "none"
	if g := d.lastView.Guests; g != nil {
		d.guestsPhase = g.Phase
	}
	d.guestsVanish = ""
	d.vanishWalkOut = true
}

// —— 命令：只填宿主输入 / 改驱动状态，结果等下一帧 View() 回来 ——

// SetSpeed 直接设倍率（0 = 暂停）；非 0 会记成下次继续的倍率。
func (d *GameDriver) SetSpeed(speed int) {
	// 买地飞镜期间不接受打断
	if d.revealElapsed >= 0 {
		return
	}
	if speed != 0 {
		d.resumeSpeed = speed
	}
	d.world.Input.Speed = &speed
}

// TogglePause 暂停 ↔ 继续：继续时回到暂停前的倍率。
func (d *GameDriver) TogglePause() {
	if d.speedNow() == 0 {
		d.SetSpeed(d.resumeSpeed)
	} else {
		d.SetSpeed(0)
	}
}

// SetCameraMode 镜头拖拽行为：平移 / 旋转。
func (d *GameDriver) SetCameraMode(mode CameraMode) {
	d.cameraMode = mode
	if d.scene != nil {
		d.scene.SetMode(mode)
	}
}

// SetWeather 天气：多云铺云影，雨天再下雨。
func (d *GameDriver) SetWeather(weather sim.Weather) {
	d.weather = weather
	if d.scene != nil {
		d.scene.SetWeather(weather)
	}
}

// SetSeason 季节：地面与森林按当季换色。
func (d *GameDriver) SetSeason(season sim.SeasonKind) {
	d.season = season
	if d.scene != nil {
		d.scene.SetSeason(season)
	}
}

// SetDayNight 日夜交替：false = 场景定格白天（TS setDayNight）。
func (d *GameDriver) SetDayNight(enabled bool) {
	d.dayNight = enabled
	if d.scene != nil {
		d.scene.SetDayNight(enabled)
	}
}

// SetWeatherPin 调试栏钉住的天气：钉住期间雪量直接到位；nil = 回自动档（TS setWeatherPin）。
func (d *GameDriver) SetWeatherPin(pin *sim.Weather) {
	d.world.Input.WeatherPin = pin
}

// NotePointer 记下最后指针位置（根窗口坐标，来自菜单点击等非画布来源）：
// 进放置态时拿它立刻算悬停格——在菜单/卡片上点选时画布收不到 mouse move
// （P5.4 实机：虚影要等再动一下鼠标才出来）。坐标 ≤0 视为无效（不覆盖）。
func (d *GameDriver) NotePointer(x, y float64) {
	if d.scene == nil || x <= 0 || y <= 0 {
		return
	}
	if noter, ok := d.scene.(interface{ NotePointer(px, py float64) }); ok {
		noter.NotePointer(x, y)
	}
}

// SetPlacing 进出放置模式：场景里跟着鼠标画这一座的虚影与覆盖范围；"" ⇔ TS null = 退出。
func (d *GameDriver) SetPlacing(building string) {
	d.placing = building
	if d.scene == nil {
		return
	}
	if building == "" {
		d.scene.SetBuildMode(nil)
	} else {
		mode := d.buildModeOf(building)
		d.scene.SetBuildMode(&mode)
	}
}

// SetSitePaused 暂停 / 恢复一座建成的生产建筑；结果等下一帧 View() 回来。
func (d *GameDriver) SetSitePaused(coord sim.TileCoord, paused bool) {
	d.world.Input.SitePause = &world.SitePauseRequest{Coord: coord, Paused: paused}
}

// UpgradeCamp 把营地升级成 grand camp：条件判定在世界里再做一遍，不满足不动。
func (d *GameDriver) UpgradeCamp() {
	requested := true
	d.world.Input.UpgradeCamp = &requested
}

// ConfirmFestival 确认今年的节（TS confirmFestival）：资源够才生效，不够当没点。
func (d *GameDriver) ConfirmFestival() {
	confirmed := true
	d.world.Input.ConfirmFestival = &confirmed
}

// CenterOn 镜头平滑挪到那一格（TS centerOn）。
func (d *GameDriver) CenterOn(coord sim.TileCoord) {
	if fly, ok := d.scene.(interface{ FlyToTile(sim.TileCoord) }); ok {
		fly.FlyToTile(coord)
	}
}

// UpgradeGreatCamp 把大营建镇（found-town，v0.4.0）：条件判定在世界里再做一遍。
func (d *GameDriver) UpgradeGreatCamp() {
	requested := true
	d.world.Input.UpgradeGreatCamp = &requested
}

// Trade 成交一整单资源换金币：合法性在世界里再判一遍，不满足当没点。
func (d *GameDriver) Trade(request sim.TradeRequest) {
	d.world.Input.Trade = &request
}

// Buy 用金币买货（TS buy）：金币不够 / 放不下在世界里再判一遍，不满足当没点。
func (d *GameDriver) Buy(request sim.TradeRequest) {
	d.world.Input.Buy = &request
}

// DeliverOrder 交割第几张订单（TS deliverOrder）：货不齐在世界里再判一遍。
func (d *GameDriver) DeliverOrder(index int) {
	d.world.Input.DeliverOrder = &index
}

// BuyTech 买一项科技：金币不够 / 已买过在世界里再判一遍，不满足当没点。
func (d *GameDriver) BuyTech(tech string) {
	d.world.Input.BuyTech = &tech
}

// UpgradeLumberCamp 把一座建成的伐木场升级成 timber camp：科技、空位在世界里再判一遍。
func (d *GameDriver) UpgradeLumberCamp(coord sim.TileCoord) {
	d.world.Input.UpgradeLumberCamp = &coord
}

// UpgradeQuarry 把一座采石场升级成石料场（v0.4.8）。
func (d *GameDriver) UpgradeQuarry(coord sim.TileCoord) {
	d.world.Input.UpgradeQuarry = &coord
}

// UpgradeResidence 把一座住宅升级成石造住宅（v0.4.8）。
func (d *GameDriver) UpgradeResidence(coord sim.TileCoord) {
	d.world.Input.UpgradeResidence = &coord
}

// SetMealChoices 换小镇口粮选择：至少一种由世界再兜一遍，不满足回到默认。
func (d *GameDriver) SetMealChoices(choices []string) {
	d.world.Input.MealChoices = choices
}

// SetPlantationCrop 把一座种植园改成种什么：能不能改由世界再判一遍（玉米要买下 Corn 科技）。
func (d *GameDriver) SetPlantationCrop(coord sim.TileCoord, crop string) {
	d.world.Input.PlantationCrop = &world.PlantationCropRequest{Coord: coord, Crop: crop}
}

// AnchorOf 是某一格在屏幕上的位置（气泡锚点）；场景没起来时 false（TS undefined）。
func (d *GameDriver) AnchorOf(coord sim.TileCoord) (Anchor, bool) {
	if d.scene == nil {
		return Anchor{}, false
	}
	return d.scene.AnchorOf(coord), true
}

// ResetView 回到默认视角。
func (d *GameDriver) ResetView() {
	if d.scene != nil {
		d.scene.ResetView()
	}
}

// Select 场景点选一格；同一格再点收起，点 nil 保持原样（TS select）。
func (d *GameDriver) Select(coord *sim.TileCoord) {
	next := sim.NextSelectedTile(d.selected, coord)
	if next == d.selected {
		return
	}
	tile := d.tileOf(next)
	// 非场景来源的调用可能点到图外：当作没点，别把面板切到空
	if next != nil && tile == nil {
		return
	}
	// 换格 / 收起时把人一起收掉（选人格不反过来收格，TS select 同款）
	if d.world.Input.SelectVillager != nil {
		d.world.Input.SelectVillager = nil
		d.shownVillagerSignature = ""
		d.sceneSetSelectedVillager(nil)
		d.emit(VillagerSelectedEvent{Villager: nil, Changed: true})
	}
	d.selected = next
	d.shownSignature = signatureOf(tile)
	if d.scene != nil {
		d.scene.SetSelected(next)
	}
	d.emit(TileSelectedEvent{Tile: tile, Changed: true})
}

// FocusVillager 点名单选人：同一个人再点收起；不动选中格，镜头顺滑挪到他脚底
// （TS focusVillager = applyVillager(id, keepTile=true)）。
func (d *GameDriver) FocusVillager(id *int) { d.applyVillager(id, true) }

// SelectVillager 场点人：独立人物卡，选人时收掉选中格（TS selectVillager）。
func (d *GameDriver) SelectVillager(id *int) { d.applyVillager(id, false) }

// applyVillager 选人状态落定：两处入口共用，keepTile 决定收不收格（TS applyVillager）。
func (d *GameDriver) applyVillager(id *int, keepTile bool) {
	current := d.world.Input.SelectVillager
	// toggle：同一个人再点 = 收起（TS `next = id === current ? null : id`）
	var next *int
	if id != nil && (current == nil || *id != *current) {
		v := *id
		next = &v
	}
	if next == nil && current == nil {
		return
	}
	d.world.Input.SelectVillager = next
	// 换成独立人物卡：把格收掉（收人 / 就地展开不动格）
	if !keepTile && next != nil && d.selected != nil {
		d.selected = nil
		d.shownSignature = ""
		if d.scene != nil {
			d.scene.SetSelected(nil)
		}
		d.emit(TileSelectedEvent{Tile: nil, Changed: true})
	}
	villager := d.world.View().SelectedVillager
	d.shownVillagerSignature = villagerSignatureOf(villager)
	d.sceneSetSelectedVillager(next)
	// 点名单选人：镜头顺滑挪到他脚底（场景里点人不动镜头）
	if keepTile && next != nil {
		if fly, ok := d.scene.(interface{ FlyToVillager(int) }); ok {
			fly.FlyToVillager(*next)
		}
	}
	d.emit(VillagerSelectedEvent{Villager: villager, Changed: true})
}

// SetClockOverride 是照片模式的时钟覆盖（当天秒数；nil = 不覆盖，TS
// setClockOverride）：只换场景色调，世界时钟不动。入参按 TS 钳到
// [0, DayGameSeconds-1] 并取整。
func (d *GameDriver) SetClockOverride(seconds *float64) {
	if seconds == nil {
		d.clockOverride = nil
		return
	}
	v := math.Min(sim.DayGameSeconds-1, math.Max(0, math.Floor(*seconds)))
	d.clockOverride = &v
}

// sceneTime 是场景该上色的时刻：照片模式的时钟覆盖优先（TS
// `scene.setTime(clockOverride ?? next.seconds)`）。
func (d *GameDriver) sceneTime(seconds float64) float64 {
	if d.clockOverride != nil {
		return *d.clockOverride
	}
	return seconds
}

// CapturePhoto 截一帧画布出 PNG 字节（TS capturePhoto = scene.capture）。
// 走匿名接口断言（NotePointer 先例）：Scene 接口不扩，渲染侧可选实现。
func (d *GameDriver) CapturePhoto(done func([]byte, error)) {
	if c, ok := d.scene.(interface{ Capture(func([]byte, error)) }); ok {
		c.Capture(done)
		return
	}
	done(nil, errors.New("scene 不支持截图"))
}

// SettleGuests 答复门外的客人："accept" 都收下 / "reject" 都请回（TS settleGuests）。
// 合法性在世界里再判一遍，不满足当没点。记 guestsVanish：之后消失时不报超时
// （收下的不走回、请回的走回，5.9 sceneGuests 用）。
func (d *GameDriver) SettleGuests(decision string) {
	d.guestsVanish = "leave"
	if decision == "accept" {
		d.guestsVanish = "answer"
	}
	d.world.Input.Guests = &decision
}

// syncFestival 喂节庆摊场（TS driver 的 setFestival 段）：办成的那场画面按
// 「时刻 + 结果」现算；散场 / 取消传 nil。
func (d *GameDriver) syncFestival(next *world.WorldView) {
	camp := (*world.SiteView)(nil)
	for i := range next.Sites {
		if b := next.Sites[i].Building; b == "base-camp" || b == "grand-camp" {
			camp = &next.Sites[i]
			break
		}
	}
	if !next.Festival.Holding || camp == nil {
		d.scene.SetFestival(nil, false, nil)
		return
	}
	buildSites := make([]sim.BuildSite, 0, len(next.Sites))
	for _, s := range next.Sites {
		buildSites = append(buildSites, s.BuildSite)
	}
	at := sim.FestivalTileOf(camp.Coord, next.Tiles, buildSites, next.CaravanPost)
	spots := sim.FestivalSpotsOf(at, next.Tiles, buildSites, next.CaravanPost)
	grand := next.Festival.Result != nil && *next.Festival.Result == "grand"
	d.scene.SetFestival(&at, grand, spots)
}

// sceneSetSelectedVillager 选中人圈跟这个人；nil 收起。
// 走匿名接口断言（NotePointer 先例）：Scene 接口不扩，渲染侧可选实现。
func (d *GameDriver) sceneSetSelectedVillager(id *int) {
	if setter, ok := d.scene.(interface{ SetSelectedVillager(*int) }); ok {
		setter.SetSelectedVillager(id)
	}
}

// —— 内部小函数（TS createGameDriver 的闭包）——

func (d *GameDriver) emit(event GameEvent) {
	if d.options.OnEvent != nil {
		d.options.OnEvent(event)
	}
}

// speedNow 是当前倍率：优先读还没被消费的输入，其次读世界的倍率。
// 这样按钮点下去到下一帧之间，UI 也能拿到刚设的值。
func (d *GameDriver) speedNow() int {
	if d.world.Input.Speed != nil {
		return *d.world.Input.Speed
	}
	return d.world.View().Speed
}

func (d *GameDriver) tileOf(coord *sim.TileCoord) *TileSelection {
	if coord == nil {
		return nil
	}
	return SelectionOf(selectionViewOf(d.world.View()), *coord)
}

// signatureOf 是选中格的变化指纹：人数 / 木头 / 采集标记 / 元素变了才重发卡片。
// join('|') 的指纹字段与空值替代（?? ” / -1 / false）逐个照 TS；nil 交回 ""（TS null）。
func signatureOf(tile *TileSelection) string {
	if tile == nil {
		return ""
	}
	// 田：茬口 / 进度百分比 / 剩余量 / 是否在采，任一变了卡片都要重发
	field := ""
	if tile.Field != nil {
		harvesting := 0
		if tile.Field.Harvesting {
			harvesting = 1
		}
		// TS `${stage}:${Math.round(progress * 100)}:${remaining}:${harvesting ? 1 : 0}`
		field = tile.Field.Stage + ":" +
			strconv.Itoa(int(jsRound(tile.Field.Progress*100))) + ":" +
			jsNumber(tile.Field.Remaining) + ":" +
			strconv.Itoa(harvesting)
	}
	stored := -1.0     // tile.inventory?.stored ?? -1
	exhausted := false // tile.inventory?.exhausted ?? false
	crop := ""         // tile.inventory?.crop ?? ''
	cropChoices := 0   // tile.inventory?.cropChoices?.length ?? 0
	raws := ""         // tile.inventory?.raws?.map(...).join(',') ?? ''
	if inventory := tile.Inventory; inventory != nil {
		stored = inventory.Stored
		if inventory.Exhausted != nil {
			exhausted = *inventory.Exhausted
		}
		crop = inventory.Crop
		cropChoices = len(inventory.CropChoices)
		if inventory.Raws != nil {
			items := make([]string, len(inventory.Raws))
			for i, raw := range inventory.Raws {
				// 原料仓每条都进签名：锯木厂一条、熏鱼坊两条
				items[i] = raw.Kind + ":" + jsNumber(raw.Stored)
			}
			raws = strings.Join(items, ",")
		}
	}
	total := -1.0 // tile.storage?.total ?? -1
	if tile.Storage != nil {
		total = tile.Storage.Total
	}
	assigned := -1 // tile.job?.assigned ?? -1
	if tile.Job != nil {
		assigned = tile.Job.Assigned
	}
	paused := "" // tile.pause?.paused ?? ''
	if tile.Pause != nil {
		paused = strconv.FormatBool(tile.Pause.Paused)
	}
	upgrade := "-" // tile.upgrade === undefined ? '-'
	if tile.Upgrade != nil {
		// 升级项从无到有（买到科技）也要重发：TS `block ?? 'ready'` 里
		// null（"" ⇔ 可以升级）与没有升级分开
		upgrade = tile.Upgrade.Block
		if upgrade == "" {
			upgrade = "ready"
		}
	}
	growth := "-" // tile.growth === undefined ? '-'
	if tile.Growth != nil {
		// 幼林进度按整百分点进指纹，涨一格就重发
		growth = strconv.Itoa(int(jsRound(tile.Growth.Progress * 100)))
	}
	supply := "-"
	if tile.Supply != nil {
		supply = strconv.Itoa(tile.Supply.Plank) + "," + strconv.Itoa(tile.Supply.Brick) + "," + strconv.Itoa(tile.Supply.Tools)
	}
	return strings.Join([]string{
		strconv.Itoa(tile.Coord.Col),
		strconv.Itoa(tile.Coord.Row),
		string(tile.Element), // ?? ''（GroundElement 是定义类型，转回 string 进指纹）
		tile.Building,        // ?? ''
		strconv.Itoa(tile.Resources.Wood),
		strconv.Itoa(tile.Resources.Stone),
		strconv.Itoa(tile.Resources.Clay),
		strconv.Itoa(tile.Resources.Iron),
		strconv.Itoa(tile.Resources.Fish.Current),
		tile.Gathering, // ?? ''
		field,
		jsNumber(stored),
		strconv.FormatBool(exhausted),
		crop,
		strconv.Itoa(cropChoices),
		raws,
		jsNumber(total),
		strconv.Itoa(assigned),
		paused,
		upgrade,
		growth,
		supply,
	}, "|")
}

// villagerSignatureOf 是名片的变化指纹：派工 / 调岗变了工作地、心情分数与档位变了
// 就要重发卡片（TS villagerSignature）；nil 交回 ""（TS null）。
func villagerSignatureOf(villager *world.SelectedVillagerView) string {
	if villager == nil {
		return ""
	}
	// tile.inventory 里的 workplace?.coord.col ?? '' 系列
	col, row, building := "", "", ""
	if villager.Workplace != nil {
		col = strconv.Itoa(villager.Workplace.Coord.Col)
		row = strconv.Itoa(villager.Workplace.Coord.Row)
		building = villager.Workplace.Building
	}
	return strings.Join([]string{
		strconv.Itoa(villager.ID),
		col,
		row,
		building,
		string(sim.MoodBandOf(villager.Mood)),
		strconv.Itoa(int(jsRound(villager.Mood))),
		func() string {
			if villager.Supply == nil {
				return "-"
			}
			return strconv.Itoa(villager.Supply.Plank) + "," + strconv.Itoa(villager.Supply.Brick) + "," + strconv.Itoa(villager.Supply.Tools)
		}(),
	}, "|")
}

// siteStatesOf 是 TS 的结构化子类型：视图的 SiteView[] 传给要 BuildSite[] 的纯函数。
func siteStatesOf(view *world.WorldView) []sim.BuildSite {
	sites := make([]sim.BuildSite, len(view.Sites))
	for i := range view.Sites {
		sites[i] = view.Sites[i].BuildSite
	}
	return sites
}

// blockAt 是放置模式的判定，只读当前快照：规则全在 core/construction。
// 空串 ⇔ TS null = 能落。
func (d *GameDriver) blockAt(building string, coord sim.TileCoord) sim.PlaceBlockReason {
	view := d.world.View()
	return sim.PlaceBlockAt(building, coord, view.Tiles, siteStatesOf(view), view.Storage, view.FieldSlots, view.CaravanPost, view.Roads, view.Seconds)
}

// siteList 是场景的工地流：商队出现点并成一座建成建筑一起画；居民层仍只收真工地
// （TS siteList）。
func (d *GameDriver) siteList(view *world.WorldView) []SiteOnIsland {
	sites := make([]SiteOnIsland, 0, len(view.Sites)+1)
	for _, site := range view.Sites {
		sites = append(sites, SiteOnIsland{
			Coord:    site.Coord,
			Annex:    site.FirstAnnex(),
			Building: site.Building,
			Stage:    site.Stage,
			Progress: site.Progress,
			Working:  site.Working,
			Paused:   site.Paused,
			WorkNow:  site.WorkNow,
		})
	}
	if view.CaravanPost != nil {
		sites = append(sites, SiteOnIsland{
			Coord:    *view.CaravanPost,
			Building: "caravan-post",
			Stage:    "finished",
			Progress: 1,
			Working:  false,
			Paused:   false,
			WorkNow:  true,
		})
	}
	return sites
}

// buildModeOf 是虚影上色只问能不能落；哪一座按当前放置状态（TS buildModeOf）。
func (d *GameDriver) buildModeOf(building string) BuildMode {
	return BuildMode{
		Building: building,
		CanPlace: func(coord sim.TileCoord) bool {
			return d.blockAt(building, coord) == ""
		},
	}
}

// placeBuilding 是点下工地：先按同一份规则判一次，能造才写输入；
// 不能造就把原因弹回给壳（TS placeBuilding，喂给 SceneOptions.OnPlace）。
func (d *GameDriver) placeBuilding(coord sim.TileCoord) bool {
	building := d.placing
	if building == "" {
		return false
	}
	reason := d.blockAt(building, coord)
	if reason != "" {
		d.emit(BuildBlockedEvent{Coord: coord, Reason: reason})
		return false
	}
	d.world.Input.Place = &sim.PlaceRequest{Building: building, Coord: coord}
	d.SetPlacing("")
	d.emit(BuildingPlacedEvent{Building: building})
	return true
}
