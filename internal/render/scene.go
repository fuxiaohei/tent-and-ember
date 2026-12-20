package render

// scene.go（TS render/hexGridScene.ts 的 Scene 面）：game.Scene 的渲染实现。
//
// P4.1 落了相机与视图（camera.go / host.go）；P4.2 起地面层接线（地面填充 / 湖面 /
// 网格线，原型 spike/season）；各层按计划逐层接管：树石路 4.3、建筑 4.4、村民商队 4.5、
// 田地天气昼夜 4.6、拾取描边 4.7。对应层落地前的 Set* 方法只收下状态、不产生画面。
//
// 硬规则 2：渲染只读 internal/game 的快照接口，不改模拟状态。

import (
	"errors"
	"fmt"
	"log"
	"math"
	"runtime/debug"
	"slices"
	"time"

	"github.com/nsgo-dev/game/pkg/scene3d"
	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/gpu"

	"tiny-town-go/internal/game"
	"tiny-town-go/internal/sim"
	"tiny-town-go/internal/sim/world"
)

const (
	// tileWidthPx 是 1× 时一格对边宽度折合多少 CSS 像素（TS TILE_WIDTH_PX）。
	tileWidthPx = 70
	// bubbleAnchorY 是提示气泡的锚点高度：格心正上方，高过营地旗杆（TS BUBBLE_ANCHOR_Y）。
	bubbleAnchorY = 1.25
	// gridLineColor / mapBoundaryColor 是内部网格线与地图轮廓（TS GRID_LINE / MAP_BOUNDARY，sRGB）。
	gridLineColor    = "#e4e4e7"
	mapBoundaryColor = "#a1a1aa"
	// ghostOKColor / ghostBlockedColor / ghostOpacity 是放置虚影（TS scenePlacement）：
	// 能落绿、不能落红；白天的原色也压一点透明。
	ghostOKColor      = "#8fc46a"
	ghostBlockedColor = "#d97a6c"
	ghostOpacity      = 0.62
)

var (
	// tileWidth 是六边形的对边宽度（世界单位，TS TILE_WIDTH）。
	tileWidth = math.Sqrt(3) * sim.HexSize
	// pixelsPerUnit 是 1× 时一个世界单位占多少点（TS PIXELS_PER_UNIT）。
	pixelsPerUnit = tileWidthPx / tileWidth
)

// Scene 是六边形网格场景（TS createHexGridScene 的产物）。
type Scene struct {
	opts game.SceneOptions
	rig  *cameraRig

	// rect 是视图的布局框（AnchorOf 的屏幕坐标原点，TS canvas.getBoundingClientRect）。
	rectX, rectY, rectWidth, rectHeight float64

	// mode 是拖拽模式（"pan" 平移 / "rotate" 旋转），宿主拖拽读它。
	mode game.CameraMode
	// disposed 后方法静默返回（TS dispose 之后同款）。
	disposed bool

	// —— P4.2 地面层 ——
	cx      *core.Scope // Host 传入（GPU 资源创建要 scope）
	dev     *gpu.Device
	palette *terrainPalette
	seed    uint32

	landCells       []sim.TileCoord
	waterCells      []sim.TileCoord
	geo             *groundGeometry
	groundFill      *fillLayer
	lakeFill        *fillLayer
	fade            *seasonFade
	terrain         *TerrainLayer // P9.3 地形素材层（分带几何 + LOD / 换季状态机）
	terrainLastTime float64
	lineColors      lineColors

	// —— P4.3 物件层 ——
	nature    *natureAssets   // 树套件 / 石模板 / 影盘（Host 装载后送来）
	buildings *buildingAssets // 建筑三态几何（P4.4）
	treeLayer *treeColorLayer // 树四季色（挂在 fade 上换季重写）
	// 分节脏标记（只在数据真变时置，避免每帧全量重建）：树石 / 建筑 / 路 / 村民互不牵连。
	natureDirty     bool
	sitesDirty      bool // 建筑批变了（连带院子树→nature、院路→roads）
	roadsDirty      bool
	villagersDirty  bool
	propGeo         *propsGeometry      // 批次 CPU 缓存：各节只在脏时重建，上传分节
	cachedYardTrees []sim.TreePlacement // 院内装饰树（建筑节产出，树节消费）

	// 夜色 0~1 与昼夜火焰色（P4.4-2 先给常量缺省：白天纯白；P4.6 昼夜色调接线）。
	nightness float64
	flameTint [3]float64
	// 烟柱运行态（P4.4-4）：每串浓淡自己爬（停 / 放 = !paused），重建时按站点身份续命。
	smokes               map[string]*smokeRun
	villagerAssets       *villagerAssets           // P4.5 村民套件（配方拼装）
	pipelinesLogged      bool                      // 管线就绪/错误日志已发（一次性）
	villagerRosterLogged bool                      // 村民名册日志已发（一次性）
	walkers              []*villagerWalker         // P4.5 运行态（按 id 续命）
	workSitesPrev        []world.SiteView          // 上次同步时的工地状态（改动检测用）
	firstSync            bool                      // 首次同步：载入时已在岗的人直接站工位
	walkerClock          float64                   // 摆姿/走动时钟（场景秒，跟倍率暂停不走）
	viewYaw              float64                   // 相机方位角：砍树时站树的哪一侧（TS setViewYaw）
	cartPaths            map[string][]sim.HexPoint // 推车路线缓存（路网 / 坐标变了才重算）
	caravanRun           *caravanLayer             // 商队运行态（P4.5-3c：四段队形 / 逐帧摆位摆姿）
	weatherRun           *weatherLayer             // P4.6 天气：云影 + 降水
	weatherGPUClouds     *cloudShadowRun           // 已上传到 GPU 的那套云（换了就重建缓冲）
	fieldsAssets         *fieldsAssets             // P4.6 田地套件（作物 → 四茬几何）
	fieldsDirty          bool                      // 田地变了重建合并流
	confetti             *confettiLayer            // P4.6 纸屑：建成彩花 / 动工尘土
	guests               []*guestState             // 5.9-3 门外客人（sceneguests.go）
	festival             festivalState             // 5.9-3 节庆摊场（scenefestival.go）
	festivalAssign       map[int]sim.FestivalSpot  // 围欢站位分配（先分先得）
	festivalWalk         map[int]bool              // 在去站位的路上（festWalk）
	festivalSpots        []sim.FestivalSpot        // 本场站位表（SetFestival 时算好）
	hover                *sim.TileCoord            // 4.7 悬停格（放置模式的虚影 / 覆盖圈跟着它）
	pointerX, pointerY   float64                   // 最后一次指针位置（画布坐标）
	pointerKnown         bool                      // 指针进过画布：进放置态时用它立刻定悬停格
	outlineDirty         bool                      // 4.7 描边 / 覆盖轮廓重建（选中 / 悬停 / 缩放变）
	selectedVillager     *int                      // 4B.3 选中人（人圈跟着走；TS selectVillager）
	fly                  *flyRun                   // 4B.3 镜头飞行（TS Fly；手动拖拽即让位）
	haloSpots            []haloSpot                // 4.8 火根（光晕贴片摆这里）
	shakeT               float64                   // 4.8 悬停抖动：负数 = 没在抖
	shakeKey             string                    // 抖的是哪一格（停在原格不重复）
	pop                  *popRun                   // 4.8 完工弹一下（0.25s 单画缩放后并进合批）
	statSince            time.Time                 // 帧统计窗口起点（每秒一行）
	statFrames           int
	statCPUNano          int64 // procCPUNano 累计 CPU 时间（算进程 CPU 百分比用）

	renderer *sceneRenderer
	// sceneTime 是场景动画时钟（湖面波光；与树摆共用一根，暂停一起冻住，TS SceneClock）。
	sceneTime float64
	// frames 是已画帧数（测试的 settle 用）。
	frames int
	// buildTried 是上一次尝试建渲染器的帧号（重建节流）。
	buildTried int

	// —— 层状态：Set* 每帧从驱动层灌进来，对应层落地时接管（TS 各层的 apply*）——
	selected    *sim.TileCoord             // 4.7 选中格描边
	season      sim.SeasonKind             // 4.6 昼夜色调等；换季已接（fade）
	weather     sim.Weather                // 4.6 云影 / 雨雪
	timeTotal   float64                    // 4.6 昼夜色调
	shownTime   float64                    // 上次上色的时刻（变了才重算色调）
	dayTint     [3]float64                 // 昼夜色调（线性；吃色调的 shader 片元乘它）
	dayNight    bool                       // 日夜交替开关：false = 定格白天（TS dayNightOn）
	reveal      float64                    // 逐格显形进度（TS reveal.progress）
	revealOf    func(x, z float64) float64 // 显形序；nil = 全部常显
	fadeSeconds float64                    // 换季过渡秒数（setMap 重建 fade 用）
	props       *sim.MapProps              // 4.3 树石批次
	snow        sim.SnowCoverStamp         // 4.3 积雪上下文（v0.4.8）
	tiles       *sim.TileMap               // 4.7 拾取（tileAtFramePoint 的可走判定）
	sites       []game.SiteOnIsland        // 4.4 建筑三态
	prevSites   []game.SiteOnIsland        // 上次置脏时的内容（SetSites 比较用，4.8 性能修）
	caravan     *world.CaravanView         // 4.5 商队
	fields      []sim.FarmFieldView        // 4.6 田地
	roads       []sim.RoadLink             // 4.3 土路
	stoneRoads  bool                       // 4.3 石板路科技（路面边提速）
	villagers   []sim.Villager             // 4.5 居民走位
	spots       []sim.HomeSpotRing         // 4.5 空位
	villOut     bool                       // 4.5 出门状态
	workSites   []world.SiteView           // 4.5 工地状态
	buildMode   *game.BuildMode            // 4.7 放置虚影
}

// newScene 建场景（TS createHexGridScene 的建场景段）：相机按地图包围盒取景，
// 地面层的几何就地建好（颜色等色板装载后补）。
func newScene(options game.SceneOptions) (*Scene, error) {
	if options.Grid == nil {
		return nil, errors.New("render: SceneOptions.Grid 必填（取景要地图包围盒）")
	}
	s := &Scene{opts: options, mode: "pan", seed: options.Grid.Seed, snow: options.Snow, flameTint: [3]float64{1, 1, 1}, dayTint: [3]float64{1, 1, 1}, dayNight: true, reveal: revealFull, firstSync: true, shakeT: -1,
		festivalAssign: map[int]sim.FestivalSpot{}, festivalWalk: map[int]bool{}}
	if s.snow.Seed == 0 {
		s.snow.Seed = options.Grid.Seed
	}
	s.rig = newCameraRig(options.Grid.ShapeBounds(), pixelsPerUnit)

	s.tiles = options.Tiles
	s.geo = s.buildGroundGeometry(options.Grid)
	s.lineColors = lineColors{inner: hexLinear(gridLineColor), boundary: hexLinear(mapBoundaryColor)}
	s.season = sim.DefaultSeason // 没人先调 SetSeason 时的兜底；setTerrain 按它铺底色
	return s, nil
}

// terrainOf 是格子的地形查询（TS `tiles.get(cell)?.terrain ?? 'flat'`），随时读最新格子表。
func (s *Scene) terrainOf(coord sim.TileCoord) sim.Terrain {
	if s.tiles != nil {
		if info, ok := s.tiles.Get(coord); ok {
			return info.Terrain
		}
	}
	return sim.TerrainFlat
}

// buildGroundGeometry 按当前地图与显形序重建地面 / 湖 / 网格线几何。
func (s *Scene) buildGroundGeometry(grid *sim.MapShape) *groundGeometry {
	s.landCells, s.waterCells = nil, nil
	for _, cell := range grid.Cells {
		if sim.IsWaterTerrain(s.terrainOf(cell)) {
			s.waterCells = append(s.waterCells, cell)
		} else {
			s.landCells = append(s.landCells, cell)
		}
	}
	segments := sim.BuildEdgeSegments(grid.Frame.Cols, grid.Frame.Rows, grid.InsideLookup())
	return &groundGeometry{
		groundPos:          fillPositions(s.landCells),
		groundReveal:       fillRevealOrders(s.landCells, s.revealOf),
		lakePos:            fillPositions(s.waterCells),
		lakeAttrs:          packLakeAttrs(s.waterCells, grid.Seed, s.terrainOf),
		lakeReveal:         fillRevealOrders(s.waterCells, s.revealOf),
		lineInner:          lineQuads(segments.Inner),
		lineInnerReveal:    lineRevealOrders(segments.Inner, s.revealOf),
		lineBoundary:       lineQuads(segments.Boundary),
		lineBoundaryReveal: lineRevealOrders(segments.Boundary, s.revealOf),
	}
}

// setTerrain 色板装载完成（Host 从 resources/render/terrain-seasons.json 送来）：
// 铺两份填充色（now / next）与换季状态机（ADR-004 §1/§2）。
func (s *Scene) setTerrain(g *terrainSeasons) {
	s.palette = newTerrainPalette(g)
	fillGround := fillColorsFunc(s.palette, s.terrainOf, s.landCells, s.seed)
	fillLake := fillColorsFunc(s.palette, s.terrainOf, s.waterCells, s.seed)
	s.groundFill = &fillLayer{fill: fillGround, colors: newColorPair(fillGround(s.season))}
	s.lakeFill = &fillLayer{fill: fillLake, colors: newColorPair(fillLake(s.season))}
	s.geo.groundColors = s.groundFill.colors
	s.geo.lakeColors = s.lakeFill.colors
	layers := []seasonLayer{s.groundFill}
	if s.lakeFill != nil {
		layers = append(layers, s.lakeFill)
	}
	s.fadeSeconds = g.Constants.SeasonFadeSeconds
	s.fade = newSeasonFade(layers, s.palette.lakePairSum, sim.IsFrozenSeason, s.fadeSeconds, s.season)
	// P9.3 地形素材层：色板 + tiles 就绪后建场挂载（surfaceOf = 老纯色地板的配色，按格与季取）
	surfaceOf := func(season string) TerrainSurfaceOf {
		return func(col, row int, terrain string) [3]float64 {
			return s.palette.colorOf(sim.Terrain(terrain), col, row, s.seed, sim.SeasonKind(season))
		}
	}
	cells := make([]sim.TileCoord, 0, len(s.landCells)+len(s.waterCells))
	cells = append(cells, s.landCells...)
	cells = append(cells, s.waterCells...)
	blocked := BlockedKeysOf(nil, nil)
	terrainOf := func(col, row int) string {
		if info, ok := s.tiles.Get(sim.TileCoord{Col: col, Row: row}); ok {
			return string(info.Terrain)
		}
		return ""
	}
	layer := NewTerrainLayer(cells, terrainOf, s.seed, func() map[string]bool { return blocked }, 1, surfaceOf)
	layer.SetZoom(s.rig.zoom)
	s.terrain = layer
	// GPU 上传在 maybeBuild（设备与色板都齐才建 GPU 资源）
}

// setNature 树 / 石 / 影数据装载完成（Host 从 models/ 送来）：批次待重建。
func (s *Scene) setNature(n *natureAssets) {
	s.nature = n
	s.natureDirty = true
}

// setVillagerAssets 村民套件装载完成（P4.5）：批次待重建。
func (s *Scene) setVillagerAssets(v *villagerAssets) {
	s.villagerAssets = v
	SetVillagerKit(v.kit) // 配方 / 色板查询共用一份
	s.villagersDirty = true
	s.syncCaravan() // 资产到了才能拼商队人 / 驴
}

// setBuildings 建筑三态几何装载完成（P4.4）：批次待重建。
func (s *Scene) setBuildings(b *buildingAssets) {
	s.buildings = b
	s.sitesDirty = true
	s.natureDirty = true // 院内装饰树并进树批
	s.roadsDirty = true  // 院子收边并进路批
}

// setDevice / setTerrain 都齐了就建 GPU 资源（Host 的 OnReady 与装载回调都走这里）。
func (s *Scene) maybeBuild(cx *core.Scope, dev *gpu.Device) {
	if s.disposed || s.renderer != nil || s.palette == nil || dev == nil || cx == nil {
		return
	}
	s.cx, s.dev = cx, dev
	buildStart := time.Now()
	renderer, err := newSceneRenderer(cx, dev, s.geo)
	if err != nil {
		log.Printf("tiny-town/render: 渲染器起不来：%v", err)
		return
	}
	s.renderer = renderer
	// 渲染器是新建的：GPU 缓冲全空，各节都要重新上传（CPU 侧批次缓存仍可复用，重跑一遍最省事）
	s.natureDirty, s.sitesDirty, s.roadsDirty, s.villagersDirty = true, true, true, true
	if s.terrain != nil {
		if err := renderer.setTerrainLayer(dev, s.terrain); err != nil {
			log.Printf("tiny-town/render: 地形素材层上传失败：%v", err)
		}
	}
	log.Printf("tiny-town/render: 中间目标 %v · MSAA4x %v · 构建 %v", renderer.targetFormat, renderer.msaa, time.Since(buildStart))
}

// setRect 是宿主回布局框（点）：相机按它重铺视锥（TS resize）。
func (s *Scene) setRect(x, y, width, height float64) {
	if s.disposed {
		return
	}
	s.rectX, s.rectY, s.rectWidth, s.rectHeight = x, y, width, height
	s.rig.resize(width, height)
}

// notifyZoom 是缩放变了报给页面（TS notifyZoom：初始 / 滚轮 / 复原各一次）。
func (s *Scene) notifyZoom() {
	s.outlineDirty = true // 描边 / 覆盖虚线的屏幕宽度随缩放重算
	if s.opts.OnZoomChange != nil {
		s.opts.OnZoomChange(s.rig.view().Zoom)
	}
}

// camera 是当前帧的相机（rig 的 float32 投影，渲染与 AnchorOf 共用）。
func (s *Scene) camera() *scene3d.Camera { return s.rig.camera }

// draw 画一帧（Host 的 OnFrame 调）：没建好就只透明清屏。
func (s *Scene) draw(frame *gpu.Frame) {
	// panic 先落日志（含完整栈）再 re-panic：宿主的故障面板照弹，但日志留档可查。
	defer func() {
		if err := recover(); err != nil {
			log.Printf("tiny-town/render: 帧回调 panic：%v\n%s", err, debug.Stack())
			panic(err)
		}
	}()
	if s.disposed {
		return
	}
	defer func() { s.frames++ }()
	// 根治（docs/p4.2-实机崩溃排查记录.md §3/§8）：绘制期创建的资源不能挂
	// 「调用时刻的 current owner」——帧回调的 owner 会被生命周期事件（切屏/挂起）
	// 重跑并执行其清理（Solid onCleanup 语义，引擎 c7526ca 只修了注册点、实机
	// tick 执行语境下仍漏）。`core.Scope.Run` 保证其中创建的资源挂 s.cx（稳定
	// scope）：HDR 纹理与 tonemap 绑定组都活到场景销毁；每帧 Resize 的自愈
	// 检测保留作保险丝。s.cx 尚无（未建资源阶段）就直接跑——此刻只清屏、
	// 不创建任何东西。
	if s.cx == nil {
		s.drawLocked(frame)
		return
	}
	s.cx.Run(func() {
		s.drawLocked(frame)
	})
}

// drawLocked 是 draw 的主体，在 s.cx.Run 下执行（资源归属见 draw 头注）。
func (s *Scene) drawLocked(frame *gpu.Frame) {
	frameStart := time.Now()
	phase := time.Now()
	phaseLog := func(name string) {
		if s.frames < 3 {
			log.Printf("tiny-town/render: 第 %d 帧·%s %v", s.frames, name, time.Since(phase))
			phase = time.Now()
		}
	}
	defer func() {
		if s.frames < 6 {
			log.Printf("tiny-town/render: 第 %d 帧耗时 %v", s.frames, time.Since(frameStart))
		}
		// 每秒一行帧统计（fps / CPU / draw call / 三角形）：CPU 高时看这里定性。
		// CPU% = 进程自身累计（用户+系统）CPU 时间差 ÷ 墙钟；多线程可超 100%。
		// 个别无 CPU 时间来源的平台（js/plan9 等，cputime_other.go）跳过，cpu 栏打 n/a。
		s.statFrames++
		if now := time.Now(); now.Sub(s.statSince) >= time.Second {
			draws, tris := 0, uint64(0)
			if s.renderer != nil {
				draws, tris = s.renderer.frameDraws, s.renderer.frameTris
			}
			wall := now.Sub(s.statSince).Nanoseconds()
			cpuStr := "n/a"
			if cpuNano, ok := procCPUNano(); ok {
				cpuStr = fmt.Sprintf("%.0f%%", float64(cpuNano-s.statCPUNano)/float64(wall)*100)
				s.statCPUNano = cpuNano
			}
			log.Printf("tiny-town/render: fps=%.1f cpu=%s draw=%d tris=%d",
				float64(s.statFrames)*1e9/float64(wall), cpuStr, draws, tris)
			// 调试统计回调（game.SceneOptions.OnStatsChange → 驱动层 stats-changed）：
			// 之前只打日志没回调，调试栏 fps/三角形/绘制调用恒空（P5.3 排障实锤）。
			if s.opts.OnStatsChange != nil {
				s.opts.OnStatsChange(game.SceneStats{
					FPS:       float64(s.statFrames) * 1e9 / float64(wall),
					Triangles: float64(tris),
					DrawCalls: float64(draws),
				})
			}
			// 村民状态一览（每秒一行）：谁在哪、什么模式、摆什么姿、露没露面
			if len(s.walkers) > 0 {
				line := ""
				for _, w := range s.walkers {
					vis := "隐"
					if w.visible {
						vis = "露"
					}
					line += fmt.Sprintf(" #%d:%s/%s%s@(%.1f,%.1f)",
						w.villager.ID, w.modeName(), w.action(), vis, w.x, w.z)
				}
				log.Printf("tiny-town/render: 村民状态:%s", line)
			}
			s.statSince, s.statFrames = now, 0
		}
	}()
	if s.renderer != nil && !s.renderer.animBuf.Valid() {
		log.Printf("tiny-town/render: 渲染资源失效，整套重建（surface 重建后的 owner 清理）")
		s.renderer = nil
	}
	if s.renderer == nil && (s.frames == 0 || s.frames-s.buildTried >= 30) {
		s.buildTried = s.frames
		s.maybeBuild(s.cx, s.dev)
	}
	if s.renderer != nil && !s.pipelinesLogged {
		s.pipelinesLogged = true
		s.logPipelineErrors()
	}
	if s.renderer == nil {
		pass := frame.BeginRenderPass(gpu.RenderPassDesc{
			Label: "tiny-town.render.clear",
			ColorAttachments: []gpu.ColorAttachment{{
				LoadOp: gpu.LoadClear, StoreOp: gpu.StoreStore, ClearColor: core.RGBA(0x000000, 0),
			}},
		})
		pass.End()
		frame.Submit()
		return
	}
	// 换季脏了才重写颜色缓冲（换季只动颜色那个缓冲，ADR-004 §1）
	if s.groundFill.colors.dirty {
		s.renderer.writeColors(s.dev, s.groundFill.colors, s.renderer.groundColors)
	}
	if s.lakeFill.colors.dirty {
		s.renderer.writeColors(s.dev, s.lakeFill.colors, s.renderer.lakeColors)
	}
	// P4.3 物件层批次：分节脏了才重建（数据没变不重建不上传）。
	// 六个脏标记全要列上——漏一个就会出现「只置脏、永不重建」：
	// P5.4 实测：漏了 fieldsDirty/outlineDirty，放置时覆盖圈要等别的层
	// 恰好变脏（村民走动）才更新一次 → 范围不立刻出现、也不跟鼠标。
	if s.natureDirty || s.sitesDirty || s.roadsDirty || s.villagersDirty || s.fieldsDirty || s.outlineDirty {
		s.rebuildProps()
	}
	phaseLog("rebuild")
	// 树的换季色：与地面同款，脏了才重写颜色那一个缓冲
	if s.treeLayer != nil && s.treeLayer.colors.dirty && s.renderer.props != nil {
		s.renderer.writeColors(s.dev, s.treeLayer.colors, s.renderer.props.treeColors)
	}
	// 烟浓淡（P4.4-4）与放置虚影（P4.4-3）：状态每帧落
	if len(s.smokes) > 0 {
		levels := make(map[string]float64, len(s.smokes))
		for key, smoke := range s.smokes {
			levels[key] = smoke.strength
		}
		s.renderer.writeSmokeLevels(s.dev, levels)
	}
	s.updateGhost()
	// 村民骨矩阵每帧落（P4.5-2）：走动 / 摆姿都在 CPU 算好写进逐人 uniform
	if len(s.walkers) > 0 {
		poses := make([][12][16]float32, len(s.walkers))
		visible := make([]bool, len(s.walkers))
		for i, walker := range s.walkers {
			poses[i] = walker.boneMatrices(s.walkerClock)
			visible[i] = walker.visible
		}
		s.renderer.writeVillagerPoses(s.dev, poses, visible, shadowTint(buildingShadowHex, buildingShadowOpacity))
	}
	// 商队 / 驮驴骨矩阵每帧落（P4.5-3c）：人 12 槽、驴 15 槽，站位 = 组位姿 × 本地站位
	if s.caravanRun != nil {
		tintV := shadowTint(buildingShadowHex, buildingShadowOpacity)
		if len(s.caravanRun.people) > 0 {
			poses := make([][12][16]float32, len(s.caravanRun.people))
			visible := make([]bool, len(s.caravanRun.people))
			for i, person := range s.caravanRun.people {
				x, z, yaw := s.caravanRun.worldSpot(person.spot)
				poses[i] = figureBoneMatrices(person.figure, villagerPoseOf(person.action, s.walkerClock), [2]float64{x, z}, yaw)
				visible[i] = true
			}
			s.renderer.writeCaravanPoses(s.dev, poses, visible, tintV)
		}
		if len(s.caravanRun.donkeys) > 0 {
			poses := make([][15][16]float32, len(s.caravanRun.donkeys))
			visible := make([]bool, len(s.caravanRun.donkeys))
			for i, donkey := range s.caravanRun.donkeys {
				x, z, yaw := s.caravanRun.worldSpot(donkey.spot)
				scale := donkey.scale
				if scale <= 0 {
					scale = 1
				}
				poses[i] = donkeyBoneMatrices(donkey.figure, donkey.pose, [2]float64{x, z}, yaw, scale)
				visible[i] = true
			}
			s.renderer.writeDonkeyPoses(s.dev, poses, visible, tintV)
		}
	}
	phaseLog("poses")
	// 线的面带宽度 / 垂直方向随视角与缩放（屏幕恒定 1px）
	view := s.rig.view()
	dir := orbitDirection(view.Elevation, view.Azimuth)
	forward := [3]float32{float32(dir[0]), float32(dir[1]), float32(dir[2])}
	s.renderer.setLineView(s.dev, s.lineColors, forward, float32(0.5/(pixelsPerUnit*view.Zoom)))
	phaseLog("draw-pre")
	s.applyTime() // 昼夜色调（P4.6）：时刻变了才重算
	s.syncWeather()
	s.writeConfettiFrame()
	// 完工弹一下（P4.8）：缩放矩阵逐帧写，播完站点并进合批
	if s.pop != nil {
		if geo, err := s.buildings.stage(s.pop.building, "finished"); err == nil && geo.body != nil {
			s.renderer.ensureGhost(s.dev, s.pop.building, geo.body.pos, geo.body.colors)
		}
	}
	s.updatePop(0) // 矩阵只按当下 t 摆（计时归 Advance）
	// 火堆光晕（P4.8）：面朝相机的方片每帧展开，透明度跟夜色
	if len(s.haloSpots) > 0 {
		view := s.rig.view()
		dir := orbitDirection(view.Elevation, view.Azimuth)
		rightX, rightY, rightZ := dir[2], 0.0, -dir[0]
		length := math.Sqrt(rightX*rightX + rightY*rightY + rightZ*rightZ)
		if length > 1e-6 {
			rightX, rightY, rightZ = rightX/length, rightY/length, rightZ/length
		}
		upX := dir[1]*rightZ - dir[2]*rightY
		upY := dir[2]*rightX - dir[0]*rightZ
		upZ := dir[0]*rightY - dir[1]*rightX
		s.renderer.writeHalo(s.dev,
			writeHaloVertices(s.haloSpots, rightX, rightY, rightZ, upX, upY, upZ),
			fireHaloOpacity(s.nightness, 1))
	}
	// 地形素材层：LOD 淡变缓动（sceneTime 差近似真实秒）+ 换季 settle（与树同一条 blend）
	if s.terrain != nil {
		s.terrain.SetZoom(s.rig.zoom)
		s.terrain.Advance(s.sceneTime - s.terrainLastTime)
		s.terrain.Settle(s.fade.blend)
	}
	s.terrainLastTime = s.sceneTime
	err := s.renderer.draw(frame, s.camera(), animState{
		time:        s.sceneTime,
		seasonBlend: s.fade.blend,
		lakeFrozen:  s.fade.frozen,
		lakeSeed:    float64(s.seed) * 0.013,
		pairFrom:    s.fade.pairFrom,
		pairTo:      s.fade.pairTo,
		dayTint:     s.dayTint,
		reveal:      s.reveal,
		nightness:   s.nightness,
		flameTint:   s.flameTint,
	})
	if err != nil {
		log.Printf("tiny-town/render: 绘制失败：%v", err)
		return
	}
	if s.frames == 3 {
		w, h := frame.Size()
		s.drawAudit(w, h)
	}
}

// logPipelineErrors 管线是异步编译的：失败会静默拒画（drawnBound 静默跳过），
// 落日志把编译错误亮出来（一次性）。
func (s *Scene) logPipelineErrors() {
	if s.renderer == nil {
		return
	}
	pipes := map[string]*gpu.Pipeline{
		"villager":        s.renderer.villagerPipeline,
		"villager.shadow": s.renderer.villagerShadowPipeline,
	}
	for name, pipe := range pipes {
		if pipe == nil {
			continue
		}
		go func(name string, pipe *gpu.Pipeline) {
			<-pipe.Done()
			if err := pipe.Err(); err != nil {
				log.Printf("tiny-town/render: 村民管线 %s 编译失败：%v", name, err)
			} else {
				log.Printf("tiny-town/render: 村民管线 %s 就绪", name)
			}
		}(name, pipe)
	}
}

// rebuildProps 重建物件层批次并**按节**上传（树石 / 建筑 / 路 / 村民）。
// 各节只在自己的脏标记置位时重建（数据没变不重建不上传，CPU/GC 大头在此）；
// CPU 侧批次缓存在 s.geo，上传分节只换脏的那几节缓冲。
// 验收「森林一个 batch」：全部树实例进一份几何、一个 draw；石 / 路 / 影同理。
// revealOrderAt 取某位置显形序：没有显形序就是 -1 常显。
func (s *Scene) revealOrderAt(x, z float64) float64 {
	if s.revealOf == nil {
		return -1
	}
	return s.revealOf(x, z)
}

// visibleRoads 按显形序裁路段（两端格都显形才画；常显时原样返回）。
func (s *Scene) visibleRoads() []sim.RoadLink {
	if s.revealOf == nil || s.reveal >= revealFull {
		return s.roads
	}
	out := make([]sim.RoadLink, 0, len(s.roads))
	for _, link := range s.roads {
		from := sim.TileCenter(link.From.Col, link.From.Row)
		to := sim.TileCenter(link.To.Col, link.To.Row)
		if s.revealOrderAt(from.X, from.Z) < s.reveal && s.revealOrderAt(to.X, to.Z) < s.reveal {
			out = append(out, link)
		}
	}
	return out
}

func (s *Scene) rebuildProps() {
	if s.propGeo == nil {
		s.propGeo = &propsGeometry{}
	}
	geo := s.propGeo
	which := 0
	sites := s.sites
	roads := s.visibleRoads()
	// —— 建筑节（P4.4）：三态 + 火光 + 烟柱；连带院树 / 院路要重铺 ——
	if s.sitesDirty && s.buildings != nil {
		festivalSites := s.festivalSite()
		popSites := sites
		if s.pop != nil || len(festivalSites) > 0 {
			// 弹跳里的站点不进合批（0.25s 单画缩放，播完再并进来，TS effects.pop 同款）；
			// 节庆摊场并进批（独立拼装：不写 sites 的共享底层数组）
			popSites = make([]game.SiteOnIsland, 0, len(sites)+len(festivalSites))
			for _, site := range sites {
				if s.pop != nil && site.Coord == s.pop.coord && site.Stage == "finished" {
					continue
				}
				popSites = append(popSites, site)
			}
			popSites = append(popSites, festivalSites...)
		}
		bodyBatch, yardTrees, haloSpots, err := s.buildings.buildSiteBatch(popSites)
		if err != nil {
			log.Printf("tiny-town/render: 建筑批次构建失败：%v", err)
		} else {
			// 商队营地（P4.6）：帐篷 + 火堆并进同一套火光 / 本体通道（位置烘进顶点）
			if s.caravanRun != nil && s.caravanRun.shape == "camp" && s.villagerAssets != nil {
				appendCaravanCamp(bodyBatch, s.caravanRun.x, s.caravanRun.z, s.villagerAssets.campSite)
				haloSpots = append(haloSpots, haloSpot{
					x: s.caravanRun.x + s.villagerAssets.campSite.flameAt[0],
					y: s.villagerAssets.campSite.flameAt[1] + haloLift,
					z: s.caravanRun.z + s.villagerAssets.campSite.flameAt[2],
				})
			}
			s.haloSpots = haloSpots
			geo.bodyPos = bodyBatch.bodyPos
			geo.bodyColors = bodyBatch.bodyColors
			geo.bodyFlex = bodyBatch.bodyFlex
			geo.bodyYaw = bodyBatch.bodyYaw
			geo.bodyShadowPos = bodyBatch.shadowPos
			geo.bodyShadowTint = shadowTint(buildingShadowHex, buildingShadowOpacity)
			// P4.4-2 火光系统：火苗 / 光池 / 门光 / 旗（明灭与夜色在 shader 里走）
			geo.flagPos, geo.flagColors = bodyBatch.flagPos, bodyBatch.flagColors
			geo.flagFlex, geo.flagYaw = bodyBatch.flagFlex, bodyBatch.flagYaw
			geo.flamePos, geo.flameH, geo.flameCore = bodyBatch.flamePos, bodyBatch.flameH, bodyBatch.flameCore
			geo.flameBase, geo.flameYaw = bodyBatch.flameBase, bodyBatch.flameYaw
			geo.doorPos, geo.doorColors = bodyBatch.doorPos, bodyBatch.doorColors
			geo.glowPos, geo.glowColors4 = bodyBatch.glowPos, bodyBatch.glowColors4
			// P4.4-4：未建成本体进抖动批（站点原点 / 相位逐顶点），烟柱逐串
			geo.shakePos, geo.shakeColors = bodyBatch.shakePos, bodyBatch.shakeColors
			geo.shakeFlex, geo.shakeYaw = bodyBatch.shakeFlex, bodyBatch.shakeYaw
			geo.shakeCenter, geo.shakePhase = bodyBatch.shakeCenter, bodyBatch.shakePhase
			geo.smokeColumns = bodyBatch.smokeColumns
			s.cachedYardTrees = yardTrees // 树批要用（院内装饰树）
		}
		// 烟柱（P4.4-4）：几何按建筑送、运行态按站点身份续（重建不清浓淡）
		if len(geo.smokeColumns) > 0 {
			geo.smokeParts = map[string]*buildingPart{}
			smokes := make(map[string]*smokeRun, len(geo.smokeColumns))
			for _, column := range geo.smokeColumns {
				geo.smokeParts[column.Building] = s.buildings.stages[column.Building]["finished"].smoke
				strength := 1.0
				if prev, ok := s.smokes[column.Key]; ok {
					strength = prev.strength
				}
				smokes[column.Key] = &smokeRun{
					model: smokeModel(column), strength: strength, playing: column.Playing,
				}
			}
			s.smokes = smokes
		} else {
			s.smokes = nil
		}
		which |= secBody
	}
	// —— 树 / 石节（P4.3）：props 树 + 院内装饰树 ——
	if s.natureDirty || s.sitesDirty {
		log.Printf("tiny-town/render: 重建树批 natureDirty=%v sitesDirty=%v trees=%d", s.natureDirty, s.sitesDirty, len(treeItemsProbe(s)))
		var treeItems []sim.TreePlacement
		var rocks []sim.RockPlacement
		var deposits []sim.DepositPlacement
		if s.props != nil {
			treeItems, rocks, deposits = s.props.Trees, s.props.Rocks, s.props.Deposits
			if s.revealOf != nil && s.reveal < revealFull {
				filteredTrees := make([]sim.TreePlacement, 0, len(treeItems))
				for _, item := range treeItems {
					if s.revealOrderAt(item.X, item.Z) < s.reveal {
						filteredTrees = append(filteredTrees, item)
					}
				}
				treeItems = filteredTrees
				filteredRocks := make([]sim.RockPlacement, 0, len(rocks))
				for _, item := range rocks {
					if s.revealOrderAt(item.X, item.Z) < s.reveal {
						filteredRocks = append(filteredRocks, item)
					}
				}
				rocks = filteredRocks
				filteredDeposits := make([]sim.DepositPlacement, 0, len(deposits))
				for _, item := range deposits {
					if s.revealOrderAt(item.X, item.Z) < s.reveal {
						filteredDeposits = append(filteredDeposits, item)
					}
				}
				deposits = filteredDeposits
			}
		}
		treeItems = append(append([]sim.TreePlacement(nil), treeItems...), s.cachedYardTrees...)
		stampedTrees := make([]sim.TreePlacement, len(treeItems))
		for index, item := range treeItems {
			item.Snow = 0
			if sim.SnowCoveredAt(s.snow, "tree", sim.SnowCoverItem{X: item.X, Z: item.Z, Young: item.Young}) {
				item.Snow = 1
			}
			stampedTrees[index] = item
		}
		rockSnows := make([]float64, len(rocks))
		for index, item := range rocks {
			if sim.SnowCoveredAt(s.snow, "rock", sim.SnowCoverItem{X: item.X, Z: item.Z}) {
				rockSnows[index] = 1
			}
		}
		depositSnows := make([]float64, len(deposits))
		for index, item := range deposits {
			if item.Kind == "iron-ore" && sim.SnowCoveredAt(s.snow, "iron", sim.SnowCoverItem{X: item.X, Z: item.Z}) {
				depositSnows[index] = 1
			}
		}
		if s.nature != nil {
			if batch, err := s.nature.buildTreeBatch(stampedTrees); err != nil {
				log.Printf("tiny-town/render: 树批次构建失败：%v", err)
			} else {
				geo.treePos = batch.Positions
				geo.treeSway = swayInterleave(batch.Flex, batch.Phase, batch.Amp, batch.Rate)
				geo.treeColors = s.treeColors(batch)
				geo.treeShadow = batch.Shadow
				geo.treeShadowTint = shadowTint(s.nature.shadow.Color, s.nature.shadow.Opacity)
			}
			rockBatch := s.nature.buildRockBatchWithSnow(rocks, rockSnows)
			// 矿点并进石批（同一材质 / 管线，不增 draw call）
			if len(deposits) > 0 {
				depositBatch := s.nature.buildDepositBatch(deposits, depositSnows)
				rockBatch.Positions = append(rockBatch.Positions, depositBatch.Positions...)
				rockBatch.Colors = append(rockBatch.Colors, depositBatch.Colors...)
				rockBatch.Shadow = append(rockBatch.Shadow, depositBatch.Shadow...)
			}
			geo.rockPos = rockBatch.Positions
			geo.rockColors = staticColorPair(rockBatch.Colors)
			geo.rockShadow = rockBatch.Shadow
			geo.rockShadowTint = shadowTint(s.nature.rock.Constants.Shadow.Color, s.nature.rock.Constants.Shadow.Opacity)
		}
		which |= secNature
	}
	// —— 路节（P4.3，上传并入 nature 节）：路网 + 院子收边 ——
	if s.roadsDirty || s.sitesDirty {
		roadBatch := buildRoadBatch(roads, s.yardTiles(), s.seed, s.stoneRoads)
		geo.roadPos = roadBatch.Positions
		geo.roadColors = staticColorPair(roadBatch.Colors)
		which |= secNature
	}
	// —— 村民节（P4.5）：骨局部几何合并批 + 逐村民骨矩阵（每帧写）——
	if s.villagersDirty {
		s.syncVillagers(false, false) // 无关同步（换工具等）不重置作息
		// 村民批：全员按当前运行态烘一次（进屋隐藏见 stepWalkers）
		if s.villagerAssets != nil && len(s.walkers) > 0 {
			pos, colors, bones, ranges := s.villagerAssets.buildVillagerAnim(s.allWalkers())
			geo.villagerPos = pos
			geo.villagerColors = staticColorPair(colors)
			geo.villagerBone = bones
			geo.villagerRanges = ranges
			if !s.villagerRosterLogged {
				s.villagerRosterLogged = true // 低频日志：人员名册只报一次（住址格 + 世界坐标 + 活计）
				for _, walker := range s.walkers {
					log.Printf("tiny-town/render: 村民 #%d 家(%d,%d) 站(%.2f,%.2f) 动作=%q 工具=%q 车=%v",
						walker.villager.ID, walker.villager.Home.Col, walker.villager.Home.Row,
						walker.x, walker.z, walker.action(), walker.tool, walker.cart)
				}
			}
		} else {
			geo.villagerPos, geo.villagerColors, geo.villagerBone, geo.villagerRanges = nil, nil, nil, nil
		}
		// 商队 / 驴批（P4.5-3c）：人 + 牵绳（12 骨）、驴（15 槽）；队形重挂才重建
		if s.caravanRun != nil && s.villagerAssets != nil {
			rope := s.villagerAssets.ropeRest
			if s.caravanRun.shape == "walk" {
				rope = s.villagerAssets.ropeWalk
			}
			cPos, cColors, cBone, cRanges := buildCaravanAnim(s.caravanRun.people, rope)
			geo.caravanPos, geo.caravanBone, geo.caravanRanges = cPos, cBone, cRanges
			geo.caravanColors = staticColorPair(cColors)
			dPos, dColors, dBone, dRanges := buildDonkeyAnim(s.caravanRun.donkeys)
			geo.donkeyPos, geo.donkeyBone, geo.donkeyRanges = dPos, dBone, dRanges
			geo.donkeyColors = staticColorPair(dColors)
		} else {
			geo.caravanPos, geo.caravanColors, geo.caravanBone, geo.caravanRanges = nil, nil, nil, nil
			geo.donkeyPos, geo.donkeyColors, geo.donkeyBone, geo.donkeyRanges = nil, nil, nil, nil
		}
		which |= secVillager
	}
	// —— 田地节（P4.6）：整场田两道通道合并（本体 CROP_WIND 风摆 + 贴地影）——
	if s.fieldsDirty {
		s.fieldsDirty = false
		if s.fieldsAssets != nil && len(s.fields) > 0 {
			stream := s.fieldsAssets.buildFieldStream(s.fields)
			geo.fieldPos, geo.fieldColors, geo.fieldFlex, geo.fieldYaw = stream.pos, stream.colors, stream.flex, stream.yaw
			geo.fieldShadowPos = stream.shadowPos
		} else {
			geo.fieldPos, geo.fieldColors, geo.fieldFlex, geo.fieldYaw, geo.fieldShadowPos = nil, nil, nil, nil, nil
		}
		which |= secBody
	}
	// —— 描边节（P4.7）：选中环带 + 服务范围虚线（屏幕恒定粗细，缩放 / 选中 / 悬停变了重建）——
	if s.outlineDirty {
		s.outlineDirty = false
		geo.ringPos, geo.coveragePos = s.buildOutlines()
		which |= secBody
	}
	if which != 0 {
		if err := s.renderer.setProps(s.dev, geo, which); err != nil {
			log.Printf("tiny-town/render: 物件层上传失败：%v", err)
		}
	}
	s.natureDirty, s.sitesDirty, s.roadsDirty, s.villagersDirty = false, false, false, false
}

// ApplyViewYaw 把相机方位角同步给村民层（TS applyViewYaw / villagers.setViewYaw）：
// 砍树时站树的哪一侧跟着镜头转。旋转输入即时调（暂停时也跟），逐帧推进再兜一次。
func (s *Scene) ApplyViewYaw() {
	if s.disposed {
		return
	}
	s.viewYaw = s.rig.azimuth
}

// smokeRun 是一串烟的运行态（TS MountedSmoke + stepSmoke）：浓淡每帧爬一档
// （播放朝 1、停止朝 0，现实秒 2/s，暂停时也淡得完）。
type smokeRun struct {
	model    [16]float32
	strength float64
	playing  bool
}

func (s *Scene) stepSmokes(realSeconds float64) {
	dt := math.Min(math.Max(realSeconds, 0), 0.25)
	for _, smoke := range s.smokes {
		if smoke.playing {
			smoke.strength = math.Min(1, smoke.strength+dt*2)
		} else {
			smoke.strength = math.Max(0, smoke.strength-dt*2)
		}
	}
}

// updateGhost 落放置虚影的状态（P4.4-3/P4.7）：虚影挂在**悬停格**上跟着鼠标走
// （TS scenePlacement 的 setHover → ghost；P4.4-3 时挂 selected 是权宜，P4.7 拾取
// 到位后已换成 hover），能落绿 / 不能落红（CanPlace 说了算）。
func (s *Scene) updateGhost() {
	mode, tile := s.buildMode, s.hover
	if mode == nil || tile == nil || s.buildings == nil {
		s.renderer.ghostVisible = false
		return
	}
	geo, err := s.buildings.stage(mode.Building, "finished")
	if err != nil || geo.body == nil {
		s.renderer.ghostVisible = false
		return
	}
	s.renderer.ensureGhost(s.dev, mode.Building, geo.body.pos, geo.body.colors)
	center := sim.TileCenter(tile.Col, tile.Row)
	yaw := sim.FacingYaw(sim.FacingAt(*tile, mode.Building))
	cos, sin := math.Cos(yaw), math.Sin(yaw)
	// 悬停抖动（P4.8）：不能落的格子上甩 0.2s，幅度线性衰减
	shakeX, _ := shakeOffset(s.shakeT)
	// 列主序 mat4：绕 y 转 yaw + 平移到格心（摆位只换 uniform，几何不动）。
	// y 抬 4mm：虚影与地面同深度会 z-fight 闪烁（实机「一直在动」的观感来源），
	// 抬一点看不见但稳（TS 侧无此问题：深度缓冲路径不同）。
	s.renderer.ghostModel = [16]float32{
		float32(cos), 0, float32(sin), 0,
		0, 1, 0, 0,
		float32(-sin), 0, float32(cos), 0,
		float32(center.X + shakeX), 0.004, float32(center.Z), 1,
	}
	tint := hexLinear(ghostBlockedColor)
	if mode.CanPlace == nil || mode.CanPlace(*tile) {
		tint = hexLinear(ghostOKColor)
	}
	s.renderer.ghostTint = [4]float32{float32(tint[0]), float32(tint[1]), float32(tint[2]), float32(ghostOpacity)}
	s.renderer.ghostBuilding = mode.Building
	s.renderer.ghostVisible = true
}

// treeColors 把树四季色挂进换季状态机（首次 attach，批次变了就换一份 pair）。
func (s *Scene) treeColors(batch *treeBatch) *colorPair {
	bySeason := make(map[sim.SeasonKind][]float32, len(s.nature.seasons))
	for index, season := range s.nature.seasons {
		bySeason[sim.SeasonKind(season)] = batch.Colors[index]
	}
	season := sim.SeasonKind(s.fade.season)
	if s.treeLayer == nil {
		s.treeLayer = &treeColorLayer{bySeason: bySeason, colors: newColorPair(bySeason[season])}
		s.fade.attach(s.treeLayer)
	} else {
		// 批次换了（砍树 / 种树）顶点数会变，pair 直接换新的；
		// 就地 settle 当前过渡，避免新旧顶点数不齐。
		s.fade.settle()
		s.treeLayer.bySeason = bySeason
		s.treeLayer.colors = newColorPair(bySeason[season])
	}
	return s.treeLayer.colors
}

// yardTiles 有建筑的格（路的院子收边用，TS roadYards = sites.map(s => s.coord)）。
func (s *Scene) yardTiles() []sim.TileCoord {
	out := make([]sim.TileCoord, 0, len(s.sites))
	for _, site := range s.sites {
		out = append(out, site.Coord)
	}
	return out
}

// shadowTint 是影的 draw uniform：颜色（线性空间）× 透明度。
func shadowTint(hex string, opacity float64) [4]float32 {
	c := hexLinear(hex)
	return [4]float32{float32(c[0]), float32(c[1]), float32(c[2]), float32(opacity)}
}

// —— game.Scene ——

// SetMode 切拖拽模式：平移或旋转。
func (s *Scene) SetMode(mode game.CameraMode) {
	if s.disposed {
		return
	}
	if s.mode != mode {
		log.Printf("tiny-town/render: 拖拽模式 → %s", mode)
	}
	s.mode = mode
}

// SetSelected 选中格描边；nil 收起。P4.7 实现。
func (s *Scene) SetSelected(coord *sim.TileCoord) {
	if s.disposed {
		return
	}
	s.selected = coord
	s.outlineDirty = true
}

// SetHover 悬停格（P4.7）：放置模式的虚影与覆盖圈跟着它；nil = 指针离开画布。
func (s *Scene) SetHover(coord *sim.TileCoord) {
	if s.disposed {
		return
	}
	// 同一格内移动不重建：鼠标在格上滑动是 60–120Hz，每次都重建描边就要连着
	// 新建/销毁 GPU 缓冲（ring/coverage 顶点每帧重生成）——纯浪费（P5.4 review）。
	same := (coord == nil && s.hover == nil) ||
		(coord != nil && s.hover != nil && *coord == *s.hover)
	if same {
		return
	}
	s.hover = coord
	s.outlineDirty = true
	// 悬停到不能落的格子抖一小下：换格才抖，停在原格不重复（TS SHAKE_*）
	key := ""
	if s.buildMode != nil && coord != nil && s.buildMode.CanPlace != nil && !s.buildMode.CanPlace(*coord) {
		key = sim.TileKey(*coord)
	}
	if key != "" && key != s.shakeKey {
		s.shakeT = 0
	}
	s.shakeKey = key
}

// TileAtScreenPoint 屏幕点 → 地块（P4.7，TS tileAtPointer）：
// 指针打到地平面（y = 0）再换算格子；背景与地块外返回 nil。
func (s *Scene) TileAtScreenPoint(px, py float64) *sim.TileCoord {
	// 场景先挂、地块数据（SetTiles）后到：这段窗口里鼠标一动就会走到这里——
	// 没数据就当“什么都没点到”（P5.4 实机崩溃：启动即放置态 + 动鼠标）。
	if s.disposed || s.tiles == nil || s.opts.Grid == nil {
		return nil
	}
	x, z, ok := s.rig.groundAtScreenPoint(px, py, s.rectX, s.rectY, s.rectWidth, s.rectHeight)
	if !ok {
		return nil
	}
	coord, found := sim.TileAtFramePoint(s.opts.Grid.Frame, x, z)
	if !found {
		return nil
	}
	if tile, ok := s.tiles.Get(coord); !ok || !tile.Inside {
		return nil
	}
	return &coord
}

// SetSeason 切季节：地面与湖面按当季换色（换季状态机，TS startSeasonFade）。
// 季节先记下再看 fade：色板是异步到货的，fade 可能还没建好——晚到的 setTerrain
// 按 s.season 铺底色（启动即秋天时草地直接是秋色，不走春→秋的假淡入，TS 同款）。
func (s *Scene) SetSeason(season sim.SeasonKind) {
	if s.disposed {
		return
	}
	s.season = season
	if s.terrain != nil {
		s.terrain.RecolorNext(string(season))
	}
	if s.fade == nil {
		return
	}
	s.fade.setSeason(season)
}

// SetWeather 切天气：多云铺云影，雨天再下雨。P4.6 实现，先收状态。
func (s *Scene) SetWeather(weather sim.Weather) {
	if s.disposed {
		return
	}
	s.weather = weather
	if s.weatherRun != nil {
		s.applyWeather()
	}
	// 层是懒建的（Mount 里 SetWeather 先于 SetTiles 到，tiles 没来不能烘遮罩）
}

// applyWeather 把当下天气推给天气层（层建成后每帧可补推）。
func (s *Scene) applyWeather() {
	l := s.weatherRun
	if l == nil || s.opts.Grid == nil {
		return
	}
	// 重掷的种子取地图种子 + 重掷次数（TS 用随机数；Go 这边保持可回放）
	l.setWeather(string(s.weather), s.opts.Grid.Seed+uint32(l.reseed))
	if l.shards != nil && l.weather != "sunny" {
		l.reseed++
	}
}

// SetDayNight 日夜交替：false = 定格白天（TS dayNightOn）；切换后立刻重算当前时刻色调。
func (s *Scene) SetDayNight(enabled bool) {
	if s.disposed || s.dayNight == enabled {
		return
	}
	s.dayNight = enabled
	s.shownTime = math.NaN()
}

// SetTime 同步游戏时刻：地面、湖面、线与天色按清晨 / 白天 / 黄昏 / 夜晚上色。P4.6 实现，先收状态。
func (s *Scene) SetTime(totalGameSeconds float64) {
	if s.disposed {
		return
	}
	s.timeTotal = totalGameSeconds
}

// applyTime 把当前时刻的昼夜色调落到 uniform（TS applyTime）：
// 色调乘在吃色调的材质片元上、夜色管清屏色与火焰色。同一时刻不重算。
func (s *Scene) applyTime() {
	if s.timeTotal == s.shownTime {
		return
	}
	s.shownTime = s.timeTotal
	moment := sim.DayPhaseAt(s.timeTotal)
	if !s.dayNight {
		moment = sim.DayMoment{Phase: "day", Progress: 0}
	}
	s.dayTint = linearTint(dayTintAt(moment.Phase, moment.Progress))
	s.nightness = nightnessAt(moment.Phase, moment.Progress)
	s.flameTint = lerp3(dayFlameColor, fireFlameTint, s.nightness) // 火焰白天纯白、夜里暖黄
}

// SetProps 同步树与石头：树被砍掉后引用会变，重画整片林子。P4.3 实现，先收状态。
// 只在树 / 石内容真变时置脏（driver 每帧推状态，内容多半没变）。
func (s *Scene) SetProps(props *sim.MapProps) {
	if s.disposed {
		return
	}
	if s.props == nil || !slices.Equal(s.props.Trees, props.Trees) || !slices.Equal(s.props.Rocks, props.Rocks) || !slices.Equal(s.props.Deposits, props.Deposits) {
		oldTrees, oldRocks := 0, 0
		if s.props != nil {
			oldTrees, oldRocks = len(s.props.Trees), len(s.props.Rocks)
		}
		log.Printf("tiny-town/render: SetProps 判定不等 → natureDirty（trees %d→%d rocks %d→%d）", oldTrees, len(props.Trees), oldRocks, len(props.Rocks))
		s.natureDirty = true
	}
	s.props = props
}

// SetSnow 同步积雪上下文：雪量 / 年份变了，树重算颜色、石 / 矿重画（布局与 draw 不变）。
func (s *Scene) SetSnow(snow sim.SnowCoverStamp) {
	if s.disposed || s.snow == snow {
		return
	}
	s.snow = snow
	s.natureDirty = true
}

// treeItemsProbe 是日志用的树数（重建日志里对照）。
func treeItemsProbe(s *Scene) []sim.TreePlacement {
	if s.props == nil {
		return nil
	}
	return s.props.Trees
}

// SetTiles 同步格子表：砍树 / 采石后可走范围会变，拾取与居民层兜底读新表。P4.7 起用，先收状态。
func (s *Scene) SetTiles(tiles *sim.TileMap) {
	if s.disposed {
		return
	}
	s.tiles = tiles
	s.cartPaths = nil // 坐标表换了推车路线重算（TS cartPaths.clear）
}

// SetMap 整副换一张地图（TS setMap）：地面 / 湖 / 网格线 / 云影原地重建，镜头范围按新图。
func (s *Scene) SetMap(grid *sim.MapShape, tiles *sim.TileMap) {
	if s.disposed || grid == nil {
		return
	}
	s.opts.Grid = grid
	s.opts.Tiles = tiles
	s.tiles = tiles
	s.seed = grid.Seed
	s.cartPaths = nil
	s.rig.setExtent(grid.ShapeBounds())
	s.geo = s.buildGroundGeometry(grid)
	if s.palette != nil {
		fillGround := fillColorsFunc(s.palette, s.terrainOf, s.landCells, s.seed)
		fillLake := fillColorsFunc(s.palette, s.terrainOf, s.waterCells, s.seed)
		s.groundFill = &fillLayer{fill: fillGround, colors: newColorPair(fillGround(s.season))}
		s.lakeFill = &fillLayer{fill: fillLake, colors: newColorPair(fillLake(s.season))}
		s.geo.groundColors = s.groundFill.colors
		s.geo.lakeColors = s.lakeFill.colors
		if s.fade != nil {
			layers := []seasonLayer{s.groundFill, s.lakeFill}
			s.fade = newSeasonFade(layers, s.palette.lakePairSum, sim.IsFrozenSeason, s.fadeSeconds, s.season)
			if s.treeLayer != nil {
				s.fade.attach(s.treeLayer)
			}
		}
	}
	if s.renderer != nil && s.dev != nil {
		if err := s.renderer.replaceGround(s.dev, s.geo); err != nil {
			log.Printf("tiny-town/render: 换图重建地面失败：%v", err)
		}
	}
	s.weatherRun = nil
	s.weatherGPUClouds = nil
	s.shownTime = math.NaN()
	s.natureDirty, s.sitesDirty, s.roadsDirty, s.fieldsDirty, s.outlineDirty = true, true, true, true, true
}

// SetReveal 逐格显形进度（TS setReveal）：只影响透明度与显形序内的树石路。
func (s *Scene) SetReveal(t float64) {
	if s.disposed || s.reveal == t {
		return
	}
	s.reveal = t
	if s.revealOf != nil && s.reveal < revealFull {
		s.natureDirty = true
		s.roadsDirty = true
	}
}

// SetRevealOf 换一份显形序（解锁下一块时焦点变了）；下一次 SetMap 重建几何时生效。
func (s *Scene) SetRevealOf(revealOf func(x, z float64) float64) {
	if s.disposed {
		return
	}
	s.revealOf = revealOf
}

// SetTerrainLayer 挂地形素材层（P9.3）：tiles/covers 就绪后调，整层上传 GPU 批次。
func (s *Scene) SetTerrainLayer(dev *gpu.Device, layer *TerrainLayer) {
	if s.disposed {
		return
	}
	s.terrain = layer
	if s.renderer != nil {
		if err := s.renderer.setTerrainLayer(dev, layer); err != nil {
			log.Printf("tiny-town/render: 地形素材层上传失败：%v", err)
		}
	}
}

// refreshTerrainBlocked 建筑 / 田地占的格变了：重建受影响的带。
func (s *Scene) refreshTerrainBlocked(sites []game.SiteOnIsland, fields []sim.FarmFieldView) {
	if s.terrain == nil {
		return
	}
	siteKeys := make([]sim.TileCoord, 0, len(sites))
	for _, site := range sites {
		siteKeys = append(siteKeys, site.Coord)
	}
	fieldKeys := make([]sim.TileCoord, 0, len(fields))
	for _, field := range fields {
		fieldKeys = append(fieldKeys, field.Coord)
	}
	s.terrain.SetBlocked(BlockedKeysOf(siteKeys, fieldKeys))
}

// SetSites 同步工地：新落 / 换阶段时重挂这一格的几何，其余不动。P4.4 实现，先收状态。
// 只在站点内容真变时置脏（连带院树→nature、院路→roads）。
func (s *Scene) SetSites(sites []game.SiteOnIsland) {
	if s.disposed {
		return
	}
	if equalSites(s.sites, sites) {
		return
	}
	// 纸屑触发（P4.6，diff 口径）：阶段一换就播——建成喷彩花、动工扬尘
	if s.confetti != nil {
		for _, site := range sites {
			for _, old := range s.sites {
				if old.Coord != site.Coord || old.Building != site.Building || old.Stage == site.Stage {
					continue
				}
				center := sim.TileCenter(site.Coord.Col, site.Coord.Row)
				if site.Stage == "finished" {
					s.confetti.burst(center.X, 1.2, center.Z, "confetti")
					s.startPop(site.Coord, site.Building) // P4.8 完工弹一下
				} else if site.Stage == "construction" {
					s.confetti.burst(center.X, 0.2, center.Z, "dust")
				}
			}
		}
	}
	s.sites = sites
	s.refreshTerrainBlocked(sites, s.fields)
	// 院子变了路就重铺（泥痕在院子边界上停住，TS rebuildRoads）；建筑批次也跟着重建。
	// 只在几何真变时置脏（4.8 性能修 round 2）：只比几何四字段——Working/Paused/WorkNow
	// 是逐帧状态（工人出没/时段），变了不该重建几何批；此前整结构 DeepEqual 被状态帧
	// 每帧打破 → 树批每帧重建（sample 两次采样实证 buildTreeBatch 35% CPU）。
	if !equalSiteGeometry(s.prevSites, sites) {
		s.prevSites = sites
		s.sitesDirty = true
		s.natureDirty = true
		s.roadsDirty = true
		log.Printf("tiny-town/render: 站点几何变 → 重建批（%d 座）", len(sites))
	}
}

// equalSiteGeometry 只比几何四字段（Coord/Annex/Building/Stage）：
// 状态字段（Working/Paused/WorkNow）是逐帧帧，不参与重建判定。
func equalSiteGeometry(a, b []game.SiteOnIsland) bool {
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		if a[i].Coord != b[i].Coord || a[i].Building != b[i].Building || a[i].Stage != b[i].Stage {
			return false
		}
		if (a[i].Annex == nil) != (b[i].Annex == nil) {
			return false
		}
		if a[i].Annex != nil && *a[i].Annex != *b[i].Annex {
			return false
		}
	}
	return true
}

// SetCaravan 同步行商队：不在场传 nil；位置逐帧跟，阶段一换重挂队形。P4.5 实现，先收状态。
func (s *Scene) SetCaravan(view *world.CaravanView) {
	if s.disposed {
		return
	}
	s.caravan = view
	s.syncCaravan()
}

// syncCaravan 商队同步：走世界行商（CaravanView）。
// 只有队形变了才置脏重建（位置逐帧走骨矩阵，不重建——每帧重建是性能事故）；
// 扎营形变还要重挂建筑节（帐篷 + 火堆并进火光批）。
func (s *Scene) syncCaravan() {
	if s.villagerAssets == nil {
		return
	}
	effective := s.caravan
	if effective == nil {
		return
	}
	prevShape := ""
	if s.caravanRun != nil {
		prevShape = s.caravanRun.shape
	}
	if s.caravanRun == nil {
		s.caravanRun = newCaravanLayer(s.villagerAssets)
	}
	s.caravanRun.applyCaravan(effective)
	if s.caravanRun.shape != prevShape {
		s.villagersDirty = true
		s.sitesDirty = true // 扎营帐篷 + 火堆在建筑批里
	}
}

// SetFields 同步莓果田：按格换茬，四茬各一份几何。P4.6 实现。
func (s *Scene) SetFields(fields []sim.FarmFieldView) {
	if s.disposed {
		return
	}
	if equalFields(s.fields, fields) {
		return
	}
	s.fields = fields
	s.refreshTerrainBlocked(s.sites, fields)
	s.fieldsDirty = true
}

// equalFields 田地对比（格 + 作物 + 茬口；逐格 diff 的口径）。
func equalFields(a, b []sim.FarmFieldView) bool {
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		if a[i].Coord != b[i].Coord || a[i].Crop != b[i].Crop || a[i].Stage != b[i].Stage {
			return false
		}
	}
	return true
}

// setFieldsAssets 田地套装装载完成（P4.6）：批次待重建。
func (s *Scene) setFieldsAssets(a *fieldsAssets) {
	s.fieldsAssets = a
	s.fieldsDirty = true
}

// SetRoads 同步土路：路段换了数组才重铺泥痕。P4.3 实现，先收状态。
func (s *Scene) SetRoads(roads []sim.RoadLink) {
	if s.disposed {
		return
	}
	if slices.Equal(s.roads, roads) {
		return
	}
	s.roads = roads
	s.roadsDirty = true
	s.cartPaths = nil // 路网换了推车路线重算（TS cartPaths.clear）
}

// SetStoneRoads 同步石板路科技：路面边按倍率提速（走路耗时与路线缓存同源）。
func (s *Scene) SetStoneRoads(stoneRoads bool) {
	if s.disposed || s.stoneRoads == stoneRoads {
		return
	}
	s.stoneRoads = stoneRoads
	s.roadsDirty = true
	s.cartPaths = nil
}

// SetVillagers 同步居民、空位、作息与工地状态：人名单换了就增删，到点出门 / 回家。P4.5 实现，先收状态。
// 只在名单 / 空位 / 作息真变时置脏（村民每帧走动不触发重建，位置在骨矩阵 uniform 里）。
func (s *Scene) SetVillagers(villagers []sim.Villager, spots []sim.HomeSpotRing, out bool, sites []world.SiteView) {
	if s.disposed {
		return
	}
	s.workSites = sites // 工地状态归行为层（下面的改动检测把它算进去）
	if equalVillagers(s.villagers, villagers) && equalSpotRings(s.spots, spots) &&
		s.villOut == out && equalSiteStates(s.workSitesPrev, sites) {
		return
	}
	s.workSitesPrev = sites
	s.villagers, s.spots, s.villOut = villagers, spots, out
	s.syncVillagers(s.firstSync, true) // 人名单 / 空位 / 作息真变了：增删 + 迁移都跑
	s.firstSync = false
	s.villagersDirty = true // 村民批跟着名单 / 站位重建
}

// —— 改动检测（driver 每帧推状态，内容多半没变；没变不置脏不重建）——

// equalSites 站点列表对比（Annex 是指针，解引用比；其余字段逐个比）。
func equalSites(a, b []game.SiteOnIsland) bool {
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		if a[i].Coord != b[i].Coord || a[i].Building != b[i].Building || a[i].Stage != b[i].Stage ||
			a[i].Working != b[i].Working || a[i].Paused != b[i].Paused {
			return false
		}
		if (a[i].Annex == nil) != (b[i].Annex == nil) {
			return false
		}
		if a[i].Annex != nil && *a[i].Annex != *b[i].Annex {
			return false
		}
	}
	return true
}

// equalVillagers 村民名单对比（Workplace 是指针，解引用比）。
func equalVillagers(a, b []sim.Villager) bool {
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		if a[i].ID != b[i].ID || a[i].Name != b[i].Name || a[i].Seed != b[i].Seed || a[i].Home != b[i].Home {
			return false
		}
		if (a[i].Workplace == nil) != (b[i].Workplace == nil) {
			return false
		}
		if a[i].Workplace != nil && *a[i].Workplace != *b[i].Workplace {
			return false
		}
	}
	return true
}

// equalSiteStates 站点行为状态对比（完工 / 倒班 / 暂停；进度浮点不算）。
// 采集 / 推车读值（3b）上线后归此函数管。
// equalSiteStates 工地状态对比：行为分支看的字段（采集目标 / 田 / 有车 / 工时）真变才算。
// 浮点进度 / phase 逐帧变不算（那归 stepWalkers 逐帧摆，不触发同步）。
func equalSiteStates(a, b []world.SiteView) bool {
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		if a[i].Coord != b[i].Coord || a[i].Building != b[i].Building ||
			a[i].Stage != b[i].Stage || a[i].Working != b[i].Working ||
			a[i].WorkNow != b[i].WorkNow || a[i].Paused != b[i].Paused {
			return false
		}
		if !equalHarvestState(a[i].Harvest, b[i].Harvest) || !equalFarmState(a[i].Farm, b[i].Farm) {
			return false
		}
		if (a[i].Cart == nil) != (b[i].Cart == nil) {
			return false
		}
	}
	return true
}

// equalHarvestState 采集读值：目标格与满仓状态驱动追砍 / 收工。
func equalHarvestState(a, b *world.HarvestView) bool {
	if (a == nil) != (b == nil) {
		return false
	}
	if a == nil {
		return true
	}
	return sameTarget(a.Target, b.Target) && a.Full == b.Full
}

// equalFarmState 田里读值：正在采哪一块、有没有活。
func equalFarmState(a, b *world.FarmView) bool {
	if (a == nil) != (b == nil) {
		return false
	}
	if a == nil {
		return true
	}
	return sameTarget(a.Target, b.Target) && a.Harvesting == b.Harvesting
}

// sameTarget 采集目标对比（都 nil / 同格）。
func sameTarget(a, b *sim.TileCoord) bool {
	if (a == nil) != (b == nil) {
		return false
	}
	return a == nil || *a == *b
}

// equalSpotRings 空位圈对比。
func equalSpotRings(a, b []sim.HomeSpotRing) bool {
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		if a[i].Home != b[i].Home || !slices.Equal(a[i].Spots, b[i].Spots) {
			return false
		}
	}
	return true
}

// SetBuildMode 进出放置模式：虚影跟着 selected 格画（P4.4-3）；nil = 不在放置。
func (s *Scene) SetBuildMode(mode *game.BuildMode) {
	if s.disposed {
		return
	}
	s.buildMode = mode
	// 进出放置模式要重算描边：进了出覆盖圈、退了要收起（只改 buildMode 不置脏
	// 会留一层陈旧的虚线，P5.4 实测）。
	s.outlineDirty = true
	s.shakeKey = "" // 换模式重新允许“悬停在不可落格子上抖一下”
	// 指针已经在画布上时立刻定悬停格：点完建造、鼠标不动，虚影也该马上出来
	// （TS 只靠 pointermove，这里补一步；出图/未进过画布不动）。
	if mode != nil && s.pointerKnown {
		s.hover = nil // 先清掉免得同格守卫拦住重算（进入新模式要重判 CanPlace）
		s.SetHover(s.TileAtScreenPoint(s.pointerX, s.pointerY))
	}
}

// Advance 推进树摆与云：scaledSeconds 跟倍率，realSeconds 给云影淡入淡出。
// P4.2 接湖面波光时钟与换季过渡（TS advance 的活跃度门控随层补齐）。
func (s *Scene) Advance(scaledSeconds, realSeconds float64) {
	if s.disposed {
		return
	}
	// TS propsActive = (trees > 0 || waterCells > 0) && scaledSeconds > 0
	propsActive := len(s.waterCells) > 0 || (s.props != nil && len(s.props.Trees) > 0)
	if propsActive && scaledSeconds > 0 {
		s.sceneTime += scaledSeconds
	}
	// 村民走动（P4.5-3）：状态机按场景秒推进（跟倍率、暂停不走，TS 同款一根时间轴）
	if scaledSeconds > 0 {
		s.ApplyViewYaw() // 砍树站树的哪一侧跟着镜头转（TS setViewYaw）
		s.stepWalkers(scaledSeconds)
		s.stepGuests(scaledSeconds)                       // 5.9-3：客人折返（跟倍率）
		s.stepFestivalWalkers(scaledSeconds, s.sceneTime) // 5.9-3：围欢（跟倍率）
		s.walkerClock += scaledSeconds
		if s.caravanRun != nil {
			s.caravanRun.step(s.walkerClock)
		}
	}
	s.stepFestival(realSeconds) // 5.9-3：烟花按现实秒（暂停也放，TS advance 同款）
	if s.fade != nil {
		s.fade.advance(realSeconds) // 换季按现实秒淡：暂停时也要走完
	}
	s.stepSmokes(realSeconds) // 烟的浓淡爬档（停 / 放按现实秒，4× 不加速）
	if s.weatherRun != nil {
		if s.weatherRun.shards != nil {
			s.weatherRun.shards.advance(scaledSeconds, realSeconds)
		}
		s.weatherRun.rain.advance(scaledSeconds, realSeconds)
		s.weatherRun.snow.advance(scaledSeconds, realSeconds)
	}
	if s.confetti != nil && s.confetti.advance(realSeconds) {
		// 粒子还在播：方片每帧重写（现实秒，暂停也播完）
	}
	// 悬停抖动计时（现实秒，暂停不放完也无妨——0.2s 的事）；完工弹一下同轴
	if s.shakeT >= 0 {
		s.shakeT += realSeconds
		if s.shakeT >= shakeSeconds {
			s.shakeT = -1
		}
		s.updateGhost()
	}
	if s.pop != nil {
		s.updatePop(realSeconds)
	}
	// 镜头飞行与人圈跟随（4B.3，TS selection.advance：现实秒，暂停也走完）
	s.advanceFly(realSeconds)
	if s.selectedVillager != nil {
		s.outlineDirty = true // 人挪了环跟着：世界坐标烘进顶点，逐帧重建（36 顶点，微秒级）
	}
}

// AnchorOf 是某一格在页面上的屏幕位置（提示气泡用，TS anchorOf）。
func (s *Scene) AnchorOf(coord sim.TileCoord) game.Anchor {
	center := sim.TileCenter(coord.Col, coord.Row)
	x, y := s.rig.anchorAt(center.X, bubbleAnchorY, center.Z, s.rectX, s.rectY, s.rectWidth, s.rectHeight)
	return game.Anchor{X: x, Y: y}
}

// ResetView 回到默认视角：地块中心、45° 方位、35° 俯角、1×（TS resetView）。
func (s *Scene) ResetView() {
	if s.disposed {
		return
	}
	log.Printf("tiny-town/render: 视角复原")
	s.rig.reset()
	s.notifyZoom()
}

// Dispose 释放场景资源（TS dispose）。
func (s *Scene) Dispose() {
	s.disposed = true
}

// syncWeather 天气的逐帧同步（P4.6）：云影换套 / 降水缓冲重建时上传，
// 每帧写云 uniform（漂移 / 淡入淡出）与降水段顶点（下落）。
func (s *Scene) syncWeather() {
	// 层懒建：Mount 里天气先到、tiles 后到，都齐了才烘遮罩 / 撒降水
	if s.weatherRun == nil {
		if s.tiles == nil || s.opts.Grid == nil {
			return
		}
		s.weatherRun = newWeatherLayer(s.opts.Grid.Frame, s.tiles, s.opts.Grid.Cells, s.opts.Grid.Seed)
		s.applyWeather()
	}
	l := s.weatherRun
	if l == nil {
		return
	}
	// 云影重掷（sunny → 其它）时重建天气缓冲；降水几何固定只建一次
	if l.shards != s.weatherGPUClouds {
		s.weatherGPUClouds = l.shards
		var field *shadowField
		if l.shards != nil {
			field = &l.shards.field
		}
		rainVerts := buildRainGeometry(l.rain.positions, [3]float64{l.rain.streakX, l.rain.streakY, l.rain.streakZ})
		snowVerts := buildRainGeometry(l.snow.positions, [3]float64{l.snow.streakX, l.snow.streakY, l.snow.streakZ})
		if err := s.renderer.uploadWeather(s.dev, l.mask, field, rainVerts, snowVerts,
			l.rain.params.color, l.snow.params.color,
			l.rain.params.opacity, l.snow.params.opacity); err != nil {
			log.Printf("tiny-town/render: 天气批次上传失败：%v", err)
			return
		}
	}
	if l.shards != nil && l.shards.visible {
		drift := l.shards.elapsed * l.shards.field.speed
		f := l.shards.field
		wrap := sim.FrameRect{MinX: f.minX, MaxX: f.maxX, MinZ: f.minZ, MaxZ: f.maxZ} // 场矩形（图+边距）：回绕边界
		s.renderer.writeCloudU(s.dev,
			f.dirX*drift, f.dirZ*drift,
			math.Sqrt(l.shards.coverage), smoothstep01(l.shards.progress), wrap, l.mask.rect)
	}
	// 降水：两场各写各的段（正在画或淡出中）——面带顶点每帧按段重建（7 float/顶点）
	var verts []float32
	if l.rain.visible {
		verts = buildRainGeometry(l.rain.positions, [3]float64{l.rain.streakX, l.rain.streakY, l.rain.streakZ})
	} else {
		verts = make([]float32, len(l.rain.positions)/6*42) // 不画时给零段（fade=0 透明）
	}
	if l.snow.visible {
		verts = append(verts, buildRainGeometry(l.snow.positions, [3]float64{l.snow.streakX, l.snow.streakY, l.snow.streakZ})...)
	} else {
		verts = append(verts, make([]float32, len(l.snow.positions)/6*42)...)
	}
	s.renderer.writeRain(s.dev, verts)
	view := s.rig.view()
	dir := orbitDirection(view.Elevation, view.Azimuth)
	half := 0.5 / (pixelsPerUnit * view.Zoom)
	s.renderer.writePrecipU(s.dev, s.renderer.props.rainU, l.rain.params.color,
		l.rain.params.opacity*smoothstep01(l.rain.progress), dir[0], dir[1], dir[2], half)
	s.renderer.writePrecipU(s.dev, s.renderer.props.snowU, l.snow.params.color,
		l.snow.params.opacity*smoothstep01(l.snow.progress), dir[0], dir[1], dir[2], half)
}

// writeConfettiFrame 纸屑方片每帧重写：面朝相机的屏幕右 / 上在世界里展开
// （正交下是固定方向；up = forward × right，右手系屏幕上方）。
func (s *Scene) writeConfettiFrame() {
	if s.confetti == nil {
		return
	}
	view := s.rig.view()
	dir := orbitDirection(view.Elevation, view.Azimuth)
	rightX, rightY, rightZ := dir[2], 0.0, -dir[0]
	length := math.Sqrt(rightX*rightX + rightY*rightY + rightZ*rightZ)
	if length > 1e-6 {
		rightX, rightY, rightZ = rightX/length, rightY/length, rightZ/length
	}
	upX := dir[1]*rightZ - dir[2]*rightY
	upY := dir[2]*rightX - dir[0]*rightZ
	upZ := dir[0]*rightY - dir[1]*rightX
	s.renderer.writeConfetti(s.dev, s.confetti.writeVertices(rightX, rightY, rightZ, upX, upY, upZ))
}

// buildOutlines 选中环带 + 服务范围虚线（P4.7）：
// 环带挂选中格；覆盖圈口径 = TS coverageSource——放置模式跟悬停格，
// 平时看选中里的建成服务建筑；没有就不出圈。
func (s *Scene) buildOutlines() (ring, coverage []float32) {
	if s.selected != nil {
		center := sim.TileCenter(s.selected.Col, s.selected.Row)
		positions := hexRingPositions(bandWorld(selectedBandPx, s.rig.view().Zoom), selectedY)
		// 环带是格心局部几何，摆到选中格
		ring = make([]float32, 0, len(positions))
		for i := 0; i+2 < len(positions); i += 3 {
			ring = append(ring, positions[i]+float32(center.X), positions[i+1], positions[i+2]+float32(center.Z))
		}
	}
	// 选中人圈（4B.3，TS sceneSelection 的 villagerRing）：同一套环带几何摆到人脚底，与格圈并存
	if s.selectedVillager != nil {
		for _, w := range s.walkers {
			if w.villager.ID != *s.selectedVillager || w.mode == walkerHidden || w.mode == walkerGone {
				continue
			}
			positions := hexRingPositions(bandWorld(selectedBandPx, s.rig.view().Zoom), selectedY)
			for i := 0; i+2 < len(positions); i += 3 {
				ring = append(ring, positions[i]+float32(w.x), positions[i+1], positions[i+2]+float32(w.z))
			}
			break
		}
	}
	// 覆盖圈（TS coverageSource）
	var sourceCenter *sim.TileCoord
	var sourceRadius int
	if s.buildMode != nil {
		if s.hover != nil {
			if radius, ok := sim.CoverageRadiusOf(s.buildMode.Building); ok {
				sourceCenter, sourceRadius = s.hover, radius
			}
		}
	} else if s.selected != nil {
		for _, site := range s.sites {
			if site.Coord != *s.selected || site.Stage != "finished" {
				continue
			}
			if radius, ok := sim.CoverageRadiusOf(site.Building); ok {
				sourceCenter, sourceRadius = s.selected, radius
			}
		}
	}
	if sourceCenter != nil {
		cells := sim.CoverageCells(*sourceCenter, sourceRadius, s.tiles)
		coverage = buildCoverageOutline(cells,
			bandWorld(coverageBandPx, s.rig.view().Zoom),
			bandWorld(coverageDashPx, s.rig.view().Zoom),
			bandWorld(coverageGapPx, s.rig.view().Zoom),
			coverageY)
	}
	return ring, coverage
}

// ClickAt 点击派发（P4.7，TS 抬手的点击段）：放置模式走 OnPlace，
// v0.4.0 起村民优先于地块（TS onPointerUp），其余走 OnTileClick。
func (s *Scene) ClickAt(px, py float64) {
	coord := s.TileAtScreenPoint(px, py)
	// 放置模式：点了就尝试落子，**无条件不选格选人**（TS onPointerUp 的
	// isPlacing 分支落子后一律 return——落子失败/点空也不穿透到选择）。
	// 曾经的缺口：被拒/点空会掉进选格分支，放置中弹出地块卡。
	if s.buildMode != nil {
		if s.opts.OnPlace != nil && coord != nil {
			s.opts.OnPlace(*coord)
		}
		return
	}
	if id := s.VillagerAtScreenPoint(px, py); id != nil && s.opts.OnVillagerClick != nil {
		s.opts.OnVillagerClick(*id)
		return
	}
	if s.opts.OnTileClick != nil {
		s.opts.OnTileClick(coord)
	}
}

// HoverAt 悬停派发（P4.7）：虚影 / 覆盖圈跟悬停格；出图收起。
func (s *Scene) HoverAt(px, py float64) {
	s.NotePointer(px, py)
	s.SetHover(s.TileAtScreenPoint(px, py))
}

// NotePointer 记下新的指针位置（每次 mouse move 都调，不管在不在放置态）：
// 进放置态时（SetBuildMode）用它立刻算出悬停格——否则要等用户再动一下鼠标，
// 虚影与覆盖圈才出来（P5.4 实机反馈）。
func (s *Scene) NotePointer(px, py float64) {
	s.pointerX, s.pointerY = px, py
	s.pointerKnown = true
}

// startPop 完工弹一下（P4.8）：0.25s 内站点单画缩放，播完并进合批（TS effects.pop）。
func (s *Scene) startPop(coord sim.TileCoord, building string) {
	yaw := sim.FacingYaw(sim.FacingAt(coord, building))
	s.pop = &popRun{coord: coord, building: building, yaw: yaw}
}

// updatePop 弹跳的逐帧矩阵：T(格心)·Ry(朝向)·S(0.85→1)；播完收回、置脏让站点并进合批。
func (s *Scene) updatePop(realSeconds float64) {
	if s.pop == nil {
		s.renderer.popVisible = false
		return
	}
	p := s.pop
	if realSeconds > 0 {
		p.t += realSeconds
		if p.t >= popSeconds {
			s.pop = nil
			s.renderer.popVisible = false
			s.sitesDirty = true // 播完并进合批（TS pop 的 onDone → mergeSite）
			return
		}
	}
	center := sim.TileCenter(p.coord.Col, p.coord.Row)
	k := p.scale()
	cos, sin := math.Cos(p.yaw)*k, math.Sin(p.yaw)*k
	s.renderer.popBuilding = p.building
	s.renderer.popModel = [16]float32{
		float32(cos), 0, float32(sin), 0,
		0, float32(k), 0, 0,
		float32(-sin), 0, float32(cos), 0,
		float32(center.X), 0, float32(center.Z), 1,
	}
	s.renderer.popVisible = true
}

// drawAudit draw call 一次性审计（P4.9）：分类报数 + 视口尺寸（核 DPI 缩放）。
// 固定批与逐人批分开报：逐人批 = 村民 / 商队 / 驴，每只 2 draw（本体 + 影）。
func (s *Scene) drawAudit(frameW, frameH int) {
	p := s.renderer.props
	if p == nil {
		return
	}
	fixed := 0
	for _, count := range []uint32{
		p.treeCount, p.rockCount, p.roadCount, p.ringCount, p.coverageCount,
		p.treeShadowCount, p.rockShadowCount, p.bodyShadowCount,
		p.fieldCount, p.fieldShadowCount, p.bodyCount, p.flagCount,
		p.flameCount, p.doorCount, p.glowCount, p.shakeCount,
	} {
		if count > 0 {
			fixed++
		}
	}
	for _, count := range []uint32{p.haloVCount, p.cloudCount, p.rainCount, p.snowCount, p.confettiVCount} {
		if count > 0 {
			fixed++
		}
	}
	for range p.smokeDraws {
		fixed++
	}
	perFigure := (len(p.villagerDraws) + len(p.caravanDraws) + len(p.donkeyDraws)) * 2
	ghost := 0
	if s.renderer.ghostVisible {
		ghost++
	}
	log.Printf("tiny-town/render: draw 审计：固定批 %d + 逐人 %d（村民 %d / 商队 %d / 驴 %d × 本体+影）+ 虚影 %d；视口 %dx%d",
		fixed, perFigure,
		len(p.villagerDraws), len(p.caravanDraws), len(p.donkeyDraws),
		ghost, frameW, frameH)
}
