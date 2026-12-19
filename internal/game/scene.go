// scene.go（TS render/hexGridScene.ts 的接口面，P4 在 internal/render 实现渲染）：
// 场景抽象——驱动层只认 Scene 一个接口，换渲染器只改一处（TS 驱动层本就重导出这些类型，
// 首页不 import render/）。这里只有类型与接口，没有渲染实现。
//
// 有意偏差（合同 §B.4，记录不改；与 driver.go 同编号）：
// ① TS createHexGridScene(container: HTMLElement, options) → CreateSceneFunc(options)：
// NSGo 无 DOM 容器，SceneOptions 已带全量上下文。
// ③ createScene 的 Promise 异步 → 同步 (Scene, error)（竞态窗口随之消失）。
package game

import (
	"tiny-town-go/internal/sim"
	"tiny-town-go/internal/sim/world"
)

// CameraMode 是镜头拖拽行为："pan" 平移 / "rotate" 旋转（TS type CameraMode）。
type CameraMode = string

// BuildMode 是放置模式：场景只拿判定给虚影上色、按 id 取几何与范围，规则一行都不在这儿。
type BuildMode struct {
	// Building 是正在落哪一座：虚影取它的几何与朝向，覆盖范围按它的半径。
	Building string
	// CanPlace 是这一格能不能落（虚影上色只问它）。
	CanPlace func(sim.TileCoord) bool
}

// SiteOnIsland 是场景要画的一座建筑：在哪一格、画到哪一步（阶段由世界读模型算好）；
// 商队出现点也走它（驱动层 siteList 合成一条）。
type SiteOnIsland struct {
	Coord sim.TileCoord
	// Annex 是双格建筑的附属格：几何按它对准隔壁格；nil = 单格。
	Annex *sim.TileCoord
	// Building 是哪一座建筑。
	Building string
	// Stage 是画到哪一步（"foundation" / "construction" / "finished"）。
	Stage string
	// Progress 是建造进度 0~1（两段工期合起来算）：施工骨架按它摆姿态（TS site.progress）。
	Progress float64
	// Working 是已经在动工：岗位满员且到岗时刻已到。
	Working bool
	// Paused 是生产建筑暂停。
	Paused bool
	// WorkNow 是现在在不在这一座的工作时段里：工人出没按它。
	WorkNow bool
}

// SceneStats 是每秒报一次的调试读数。
type SceneStats struct {
	FPS       float64
	Triangles float64
	DrawCalls float64
}

// SceneOptions 是建场景的上下文（TS HexGridSceneOptions，字段序照 TS）。
type SceneOptions struct {
	// Grid 是地图形状：由世界快照给。
	Grid *sim.MapShape
	// Tiles 是坐标 → 格子信息：地形色与拾取都读它。
	Tiles *sim.TileMap
	// Props 是树与石头的位置：由世界快照给。
	Props *sim.MapProps
	// Snow 是积雪上下文（v0.4.8）：逐件盖雪按它挑。
	Snow sim.SnowCoverStamp
	// OnTileClick 是点击地块时回调；coord = nil 表示点到空白。
	OnTileClick func(*sim.TileCoord)
	// OnVillagerClick 是点到人时回调（v0.4.0：村民优先于地块）；id = 村民 id。
	OnVillagerClick func(int)
	// OnPlace 是放置模式下点下一格：交给驱动层判能不能落，true = 落下了。
	OnPlace func(sim.TileCoord) bool
	// OnZoomChange 是缩放倍数变了（滚轮 / 复原）时通知页面刷读数。
	OnZoomChange func(float64)
	// OnStatsChange 是每秒一次：fps 与绘制量。
	OnStatsChange func(SceneStats)
}

// Anchor 是某一格在屏幕上的位置（提示气泡锚点，TS {x, y} 屏幕坐标）。
type Anchor struct {
	X float64
	Y float64
}

// Scene 是场景接口（TS HexGridScene 全方法，逐字对齐；渲染实现归 P4）。
type Scene interface {
	// SetMode 切拖拽模式：平移或旋转。
	SetMode(mode CameraMode)
	// SetSelected 选中格描边；nil 收起。
	SetSelected(coord *sim.TileCoord)
	// SetSeason 切季节：地面与森林按当季换色。
	SetSeason(season sim.SeasonKind)
	// SetWeather 切天气：多云铺云影，雨天再下雨。
	SetWeather(weather sim.Weather)
	// SetTime 同步游戏时刻：地面、湖面、线与天色按清晨 / 白天 / 黄昏 / 夜晚上色。
	SetTime(totalGameSeconds float64)
	// SetProps 同步树与石头：树被砍掉后引用会变，重画整片林子。
	SetProps(props *sim.MapProps)
	// SetTiles 同步格子表：砍树 / 采石后可走范围会变，居民层的路线兜底读新表。
	SetTiles(tiles *sim.TileMap)
	// SetMap 整副换一张地图（拓土解锁后）：地面 / 岸线 / 云影原地重建，镜头不动。
	SetMap(grid *sim.MapShape, tiles *sim.TileMap)
	// SetReveal 逐格显形进度：0 = 新格全透明，1 = 全显（TS setReveal）。
	SetReveal(t float64)
	// SetRevealOf 换一份显形序（解锁下一块时焦点变了）；nil = 全部常显。
	SetRevealOf(revealOf func(x, z float64) float64)
	// SetDayNight 日夜交替：false = 定格白天（TS setDayNight）。
	SetDayNight(enabled bool)
	// SetSnow 同步积雪上下文：树重算颜色、石/矿重画（v0.4.8）。
	SetSnow(snow sim.SnowCoverStamp)
	// SetSites 同步工地：新落 / 换阶段时重挂这一格的几何，其余不动。
	SetSites(sites []SiteOnIsland)
	// SetCaravan 同步行商队：不在场传 nil；位置逐帧跟，阶段一换重挂队形。
	// TS CaravanOnIsland {stage, route, progress} 与 world.CaravanView 同构（后者多 Target），
	// 驱动层原样传世界快照，渲染侧取子集即可。
	SetCaravan(view *world.CaravanView)
	// SetFields 同步莓果田：按格换茬，四茬各一份几何。
	SetFields(fields []sim.FarmFieldView)
	// SetRoads 同步土路：路段换了数组才重铺泥痕。
	SetRoads(roads []sim.RoadLink)
	// SetStoneRoads 同步石板路科技：路面边按石板路倍率缩短行走耗时。
	SetStoneRoads(stoneRoads bool)
	// SetVillagers 同步居民、空位、作息与工地状态：人名单换了就增删，到点出门 / 回家，
	// 分工的去工地。TS 的 WorkSite 是 SiteView 的结构化子类型，驱动层原样传世界快照 sites。
	SetVillagers(villagers []sim.Villager, spots []sim.HomeSpotRing, out bool, sites []world.SiteView)
	// SetGuests 同步门外客人（5.9-3）：nil 时 leaving 为真沿路折返走回再拆、
	// 为假就地拆（TS scene.setGuests(guests, vanishWalkOut)）。
	SetGuests(guests *world.GuestView, leaving bool)
	// SetFestival 节庆摊场（5.9-3）：开席 / 散场（at=nil = 散场）；spots 是围欢
	// 站位表（驱动层按 sim.FestivalSpotsOf 算好）。
	SetFestival(at *sim.TileCoord, grand bool, spots []sim.FestivalSpot)
	// SetBuildMode 进出放置模式：虚影跟着悬停格画；nil = 不在放置。
	SetBuildMode(mode *BuildMode)
	// Advance 推进树摆与云：scaledSeconds 跟倍率，realSeconds 给云影淡入淡出。
	Advance(scaledSeconds, realSeconds float64)
	// AnchorOf 是某一格在页面上的屏幕位置（提示气泡用）。
	AnchorOf(coord sim.TileCoord) Anchor
	// ResetView 回到默认视角：地块中心、45° 方位、35° 俯角、1×。
	ResetView()
	// Dispose 释放场景资源。
	Dispose()
}

// CreateSceneFunc 是建场景的工厂（TS `(container, options) => Promise<HexGridScene>`）。
// 有意偏差①③：无 DOM 容器、Promise → 同步 (Scene, error)。TS 缺省的 createHexGridScene
// （three 网格场景）实现归 P4 的 internal/render；P4 之前必须由宿主给这个工厂。
type CreateSceneFunc func(options SceneOptions) (Scene, error)
