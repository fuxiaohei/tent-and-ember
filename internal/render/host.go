package render

// host.go：场景的宿主页——gpu.View（透明清屏）+ 相机输入（TS createHexGridScene 的
// 画布 / 指针 / 滚轮那半边）。driver.Mount() 经 Host.CreateScene 建场景后绑定进来；
// 宿主页先挂进 UI 树，场景后到也不影响清屏与输入。
//
// 输入口径（TS hexGridScene 的 onPointer* / onWheel）：
//   - 拖拽 4 点内不计移动（DRAG_THRESHOLD_PX），抬手仍按点击处理；
//   - 拖拽按 mode 走平移 / 旋转，滚轮缩放，缩放与复原都报 OnZoomChange；
//   - 点击 → OnTileClick / OnPlace 要拾取（TS tileAtPointer），归 P4.7。
//
// 有意偏差：TS 用 pointer capture 把拖拽拖出画布继续；NSGo 无 capture 语义，
// 指针离开视图即放弃拖拽（同 lantern3d 示例），不影响「同视角」的相机语义。
//
// 清屏透明（TS setClearColor(0, 0)）：露出页面底色；夜里不透明的清屏色与
// ADR-004 的线性中间目标一起归 P4.2 / P4.6（首层几何落地时接）。

import (
	"errors"
	"log"
	"strconv"
	"time"

	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/gpu"

	"tiny-town-go/internal/assets"
	"tiny-town-go/internal/game"
)

// dragThresholdPx 是指针移动不超过这个点数仍算点击（TS DRAG_THRESHOLD_PX）。
const dragThresholdPx = 4

// Host 是场景宿主：game.CreateSceneFunc 的实现 + UI 树上的视图节点。
//
// 装载合流：色板（resources/render/terrain-seasons.json）与 GPU 设备各走各的路，
// 都齐了才建渲染资源（scene.maybeBuild）；没齐就只透明清屏。
type Host struct {
	scene *Scene
	// rect 是宿主的布局框（CreateScene 早于布局时由它兜底）。
	rect core.Bounds
	// captureRef 挂在画布节点上：Capture 截纯画布（TS scene.capture 同款，不含 UI）。
	captureRef *core.Ref

	cx        *core.Scope
	dev       *gpu.Device
	terrain   *terrainSeasons
	nature    *natureAssets
	buildings *buildingAssets
	villagers *villagerAssets

	// pinchStart 是捏合手势开始时的缩放（OnPinch 的 Value 是从起点累计的倍数）。
	pinchStart float64
	// 交互日志节流（滚轮 / 捏合 / resize 是高频流，降频到人能读的节奏）。
	lastWheelLog  time.Time
	lastPinchLog  time.Time
	lastResizeLog time.Time

	// 拖拽状态（TS drag）：moved 是超没超过点击阈值。
	dragging  bool
	dragMoved bool
	lastX     float64
	lastY     float64
	startX    float64
	startY    float64
}

// NewHost 建宿主。
func NewHost() *Host { return &Host{captureRef: &core.Ref{}} }

// Capture 截一帧画布出 PNG 字节（TS scene.capture）：回调在引擎 goroutine。
// 画布节点没挂上时回调错误（宿主没 Node 过）。
func (h *Host) Capture(done func([]byte, error)) {
	if h.cx == nil {
		go done(nil, errors.New("render: 宿主还没挂画布节点"))
		return
	}
	h.cx.Capture(h.captureRef, done)
}

// hostScene 把渲染场景与宿主的 Capture 接起来：驱动层 CapturePhoto 按
// `interface{ Capture(func([]byte, error)) }` 断言场景（TS scene.capture），
// 而 cx.Capture 与 captureRef 在 Host 上——不包一层照片快门永远落到
// 「scene 不支持截图」。
type hostScene struct {
	game.Scene
	host *Host
}

func (s *hostScene) Capture(done func([]byte, error)) { s.host.Capture(done) }

// CreateScene 建场景（game.CreateSceneFunc）：驱动层 Mount 时调用，建好即绑定。
func (h *Host) CreateScene(options game.SceneOptions) (game.Scene, error) {
	s, err := newScene(options)
	if err != nil {
		return nil, err
	}
	// 布局先到（宿主已挂树）就按当前框取景；TS 收尾的 notifyZoom() 同款报一次初始缩放。
	s.setRect(float64(h.rect.Origin.X), float64(h.rect.Origin.Y), float64(h.rect.Size.Width), float64(h.rect.Size.Height))
	s.notifyZoom()
	h.scene = s
	if h.terrain != nil {
		s.setTerrain(h.terrain)
	}
	if h.nature != nil {
		s.setNature(h.nature)
	}
	if h.buildings != nil {
		s.setBuildings(h.buildings)
	}
	if h.villagers != nil {
		s.setVillagerAssets(h.villagers)
	}
	s.maybeBuild(h.cx, h.dev)
	return &hostScene{Scene: s, host: h}, nil
}

// loadModels 装载物件层数据（P4.3/P4.4）：nature（树套件 / 影盘）与 buildings（三态）的
// GLB 逐个拉好，组装后送进场景。
func (h *Host) loadModels(m *assets.Models, err error) {
	if err != nil {
		log.Printf("tiny-town/render: 模型清单装载失败：%v", err)
		return
	}
	n := m.Nature
	refs := map[string]assets.FileRef{}
	for _, ref := range n.Files() {
		refs[ref.File] = ref
	}
	for _, ref := range m.Buildings.Files() {
		refs[ref.File] = ref
	}
	for _, ref := range m.Villager.Files() {
		refs[ref.File] = ref
	}
	for _, ref := range m.Skeletons.Files() {
		refs[ref.File] = ref
	}
	// 田地（P4.6）：一田四茬各一份，部件 = 本体 + 贴地影
	for _, field := range m.Fields.Fields {
		for _, rec := range field.Stages {
			one := rec
			refs[one.File] = assets.FileRef{File: one.File, Rec: &one}
		}
	}
	var files []string
	for _, kit := range n.Trees.Kits {
		files = append(files, kit.File)
	}
	disc, ok := n.ShadowDiscs[strconv.Itoa(n.Trees.Shadow.Segments)]
	if !ok {
		log.Printf("tiny-town/render: nature.json 没有 %d 边的影圆盘", n.Trees.Shadow.Segments)
		return
	}
	files = append(files, disc.File)
	for _, building := range m.Buildings.Buildings {
		for _, stage := range building.Stages {
			files = append(files, stage.File)
		}
	}
	// 村民套件（P4.5）：部件 / 影 / 工具 / 车 / 驮驴 / 商队件全部逐个装载（走清单，别手列——
	// 手工清单漏过驮驴件，构建失败把整个物件层都带没了）
	for _, fileRef := range m.Villager.Files() {
		files = append(files, fileRef.File)
	}
	for _, field := range m.Fields.Fields {
		for _, rec := range field.Stages {
			files = append(files, rec.File)
		}
	}

	glbs := map[string]*assets.GLB{}
	var load func(int)
	load = func(index int) {
		if index == len(files) {
			nature, err := buildBuildingAssetsWrap(n, m, glbs)
			if err != nil {
				log.Printf("tiny-town/render: 物件层数据构建失败：%v", err)
				return
			}
			villager, err := buildVillagerAssets(m.Villager, glbs)
			if err != nil {
				log.Printf("tiny-town/render: 村民套件构建失败：%v", err)
				return
			}
			fields, err := buildFieldsAssets(m.Fields, glbs)
			if err != nil {
				log.Printf("tiny-town/render: 田地套件构建失败：%v", err)
				return
			}
			h.nature = nature.nature
			h.buildings = nature.buildings
			h.villagers = villager
			log.Printf("tiny-town/render: 物件层数据就绪（%d 套件、%d 边影盘、石模板 %d 顶点、建筑 %d 种、村民部件 %d 块）",
				len(n.Trees.Kits), n.Trees.Shadow.Segments, len(n.Rock.Template.Vertices), len(m.Buildings.Buildings), len(m.Villager.Pieces))
			if h.scene != nil {
				h.scene.setNature(nature.nature)
				h.scene.setBuildings(nature.buildings)
				h.scene.setVillagerAssets(villager)
				h.scene.setFieldsAssets(fields)
				h.scene.maybeBuild(h.cx, h.dev)
			}
			return
		}
		file := files[index]
		ref, ok := refs[file]
		if !ok {
			log.Printf("tiny-town/render: 清单里没有 %s 的文件记录", file)
			return
		}
		assets.LoadGLBAsset(h.cx, ref, func(glb *assets.GLB, err error) {
			if err != nil {
				log.Printf("tiny-town/render: %s 装载失败：%v", file, err)
				return
			}
			glbs[file] = glb
			load(index + 1)
		})
	}
	load(0)
}

// natureBundle 是物件层两套数据的一次性组装产物。
type natureBundle struct {
	nature    *natureAssets
	buildings *buildingAssets
}

func buildBuildingAssetsWrap(n *assets.NatureIndex, m *assets.Models, glbs map[string]*assets.GLB) (*natureBundle, error) {
	nature, err := buildNatureAssets(n, glbs)
	if err != nil {
		return nil, err
	}
	buildings, err := buildBuildingAssets(m.Buildings, glbs)
	if err != nil {
		return nil, err
	}
	skeletons, err := buildSkeletonSet(m.Skeletons, glbs)
	if err != nil {
		return nil, err
	}
	buildings.skeletons = skeletons
	return &natureBundle{nature: nature, buildings: buildings}, nil
}

// Node 是宿主页节点：外层 core.View 收输入，内层 gpu.View 出画面。
func (h *Host) Node(cx *core.Scope) core.Node {
	h.cx = cx
	var terrain terrainSeasons
	assets.LoadJSON(cx, "render/terrain-seasons.json", &terrain, func(err error) {
		if err != nil {
			log.Printf("tiny-town/render: 地形色板装载失败：%v", err)
			return
		}
		h.terrain = &terrain
		if h.scene != nil {
			h.scene.setTerrain(&terrain)
			h.scene.maybeBuild(h.cx, h.dev)
		}
	})
	// 物件层数据（P4.3/P4.4）：模型清单 → 全部 GLB（树套件 / 影盘 / 建筑三态）逐个装载 → 组装。
	assets.LoadModels(cx, h.loadModels)
	return core.View{
		TestID: "scene-root",
		Style:  core.Style{FlexGrow: 1, Position: core.Absolute, Top: core.Pt(0), Right: core.Pt(0), Bottom: core.Pt(0), Left: core.Pt(0)},
		OnLayout: func(b core.Bounds) {
			h.rect = b
			if h.scene != nil {
				h.scene.setRect(float64(b.Origin.X), float64(b.Origin.Y), float64(b.Size.Width), float64(b.Size.Height))
			}
		},
		OnMouseDown:  h.onMouseDown,
		OnMouseMove:  h.onMouseMove,
		OnMouseUp:    h.onMouseUp,
		OnMouseLeave: h.onMouseLeave,
		OnWheel:      h.onWheel,
		OnPinch:      h.onPinch,
		Children: []core.Node{
			gpu.View(cx, gpu.ViewProps{
				TestID:          "scene-gpu",
				Ref:             h.captureRef,
				DepthFormat:     gpu.FormatDepth24Plus,
				RetainResources: true,
				Style:           core.Style{FlexGrow: 1, FlexShrink: core.Shrink(1)},
				OnReady: func(dev *gpu.Device) {
					log.Printf("tiny-town/render: OnReady（设备就绪/恢复）")
					h.dev = dev
					if h.scene != nil {
						h.scene.maybeBuild(h.cx, dev)
					}
				},
				OnResize: func(width, height int) {
					if time.Since(h.lastResizeLog) >= 300*time.Millisecond {
						h.lastResizeLog = time.Now()
						log.Printf("tiny-town/render: 视口 drawable 尺寸 %dx%d", width, height)
					}
				},
				OnDeviceLost: func(ev gpu.DeviceLostEvent) {
					log.Printf("tiny-town/render: 设备丢失 reason=%v msg=%s", ev.Reason, ev.Message)
				},
				OnDeviceRestored: func(dev *gpu.Device) {
					log.Printf("tiny-town/render: 设备恢复（retained 资源已自动重建）")
					h.dev = dev
					if h.scene != nil {
						h.scene.maybeBuild(h.cx, dev)
					}
				},
				OnSuspend: func() {
					log.Printf("tiny-town/render: 挂起（后台，GPU 提交暂停）")
				},
				OnResume: func() {
					log.Printf("tiny-town/render: 恢复前台")
				},
				OnFrame: func(frame *gpu.Frame) {
					if h.scene != nil {
						h.scene.draw(frame)
						return
					}
					// 场景没建好（建场景 / 装载资源之前）：只透明清屏（P4.1）
					pass := frame.BeginRenderPass(gpu.RenderPassDesc{
						Label: "tiny-town.render.clear",
						ColorAttachments: []gpu.ColorAttachment{{
							LoadOp: gpu.LoadClear, StoreOp: gpu.StoreStore, ClearColor: core.RGBA(0x000000, 0),
						}},
					})
					pass.End()
					frame.Submit()
				},
				OnError: func(err gpu.Error) {
					log.Printf("tiny-town/render: GPU 错误：%v", err)
				},
			}),
		},
	}
}

func (h *Host) onMouseDown(ev core.MouseButtonEvent) {
	if h.scene == nil {
		return
	}
	if ev.Button != core.MouseButtonLeft {
		log.Printf("tiny-town/render: 非左键按下 button=%d pos=(%.0f,%.0f)", ev.Button, ev.Position.X, ev.Position.Y)
		return
	}
	log.Printf("tiny-town/render: 按下 pos=(%.0f,%.0f)", ev.Position.X, ev.Position.Y)
	h.scene.CancelFly() // 手动接管镜头：飞行让位（TS onPointerDown → cancelFly）
	h.dragging = true
	h.dragMoved = false
	h.lastX, h.lastY = float64(ev.Position.X), float64(ev.Position.Y)
	h.startX, h.startY = h.lastX, h.lastY
}

func (h *Host) onMouseMove(ev core.MouseEvent) {
	if h.scene == nil {
		return
	}
	// 不管在不在放置态都记指针位置：进放置态的瞬间用它定悬停格
	// （否则点完建造、鼠标不动，虚影要等再动一下才出来）。
	h.scene.NotePointer(float64(ev.Position.X), float64(ev.Position.Y))
	if !h.dragging {
		// 不拖拽就当悬停（P4.7）：放置模式的虚影 / 覆盖圈跟指针走。
		// 只在放置模式更新（TS scenePointer 的 isPlacing 门控）——平时每动一下都重铺描边没有意义。
		if h.scene.buildMode != nil {
			h.scene.HoverAt(float64(ev.Position.X), float64(ev.Position.Y))
		}
		return
	}
	x, y := float64(ev.Position.X), float64(ev.Position.Y)
	dx, dy := x-h.lastX, y-h.lastY
	// 小幅抖动不算拖拽：相机不动，这次抬手仍按点击处理（TS 同款）
	if !h.dragMoved {
		if abs(x-h.startX) <= dragThresholdPx && abs(y-h.startY) <= dragThresholdPx {
			return
		}
		h.dragMoved = true
		log.Printf("tiny-town/render: 拖拽开始 pos=(%.0f,%.0f) mode=%s", x, y, h.scene.mode)
	}
	h.lastX, h.lastY = x, y
	if h.scene.mode == "rotate" {
		h.scene.rig.rotate(dx, dy)
		h.scene.ApplyViewYaw() // 居民层的 viewYaw 跟着方位角（TS applyViewYaw，暂停时也跟）
	} else {
		h.scene.rig.pan(dx, dy)
	}
}

func (h *Host) onMouseUp(ev core.MouseButtonEvent) {
	if ev.Button != core.MouseButtonLeft || !h.dragging {
		return
	}
	moved := h.dragMoved
	h.dragging = false
	if moved {
		log.Printf("tiny-town/render: 拖拽结束 pos=(%.0f,%.0f)", ev.Position.X, ev.Position.Y)
		return
	}
	log.Printf("tiny-town/render: 点击（未达拖拽阈值）pos=(%.0f,%.0f)", ev.Position.X, ev.Position.Y)
	// 点击 → 拾取（P4.7，TS tileAtPointer → OnTileClick / OnPlace）：取**按下点**
	//（TS startX/startY：微动 ≤4px 的抬手仍按起点拾取，取抬起点会在格缘偏一格）。
	if h.scene != nil {
		h.scene.ClickAt(h.startX, h.startY)
	}
}

// onMouseLeave 放弃拖拽（有意偏差：TS pointer capture 会把拖拽拖出画布继续）
// 并清掉悬停：放置模式的虚影 / 覆盖圈不留在画布外（TS scenePointer onPointerLeave → clearHover）。
func (h *Host) onMouseLeave(core.MouseEvent) {
	h.dragging = false
	if h.scene != nil {
		h.scene.SetHover(nil)
	}
}

func (h *Host) onWheel(ev core.WheelEvent) {
	if h.scene == nil {
		return
	}
	h.scene.CancelFly() // 手动接管镜头：飞行让位（TS onWheel → cancelFly）
	h.scene.rig.zoomByWheel(float64(ev.Delta.Y))
	if time.Since(h.lastWheelLog) >= 150*time.Millisecond {
		h.lastWheelLog = time.Now()
		log.Printf("tiny-town/render: 滚轮 deltaY=%.1f touchpad=%v → zoom=%.2f", ev.Delta.Y, ev.Touchpad, h.scene.rig.view().Zoom)
	}
	// TS onWheel 还重铺选中描边宽度与覆盖范围（P4.7）；缩放变了报给页面
	h.scene.notifyZoom()
}

// onPinch 是触控板双指捏合缩放（TS 侧对应 DOM 的 pinch/wheel 序列）：
// Value 是从手势起点累计的倍数，按「起点缩放 × 倍数」走，夹在 0.5×–3×。
func (h *Host) onPinch(ev core.GestureEvent) {
	if h.scene == nil {
		return
	}
	switch ev.Phase {
	case core.GestureBegan:
		h.scene.CancelFly() // 手动接管镜头：飞行让位
		h.pinchStart = h.scene.rig.view().Zoom
		log.Printf("tiny-town/render: 捏合开始 scale=1 → 起点 zoom=%.2f", h.pinchStart)
	case core.GestureChanged:
		h.scene.rig.zoomTo(h.pinchStart * float64(ev.Value))
		if time.Since(h.lastPinchLog) >= 150*time.Millisecond {
			h.lastPinchLog = time.Now()
			log.Printf("tiny-town/render: 捏合 scale=%.3f → zoom=%.2f", ev.Value, h.scene.rig.view().Zoom)
		}
		h.scene.notifyZoom()
	case core.GestureEnded:
		log.Printf("tiny-town/render: 捏合结束 scale=%.3f → zoom=%.2f", ev.Value, h.scene.rig.view().Zoom)
	}
}

func abs(v float64) float64 {
	if v < 0 {
		return -v
	}
	return v
}
