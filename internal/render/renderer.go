package render

// renderer.go：地面层的 GPU 渲染（ADR-004）——场景画进**线性 RGBA16Float 中间目标**
// （MSAA 4×，设备不报 MSAA4x 时 1 采样；FXAA 兜底归 P4.9），透明层在线性空间混合，
// render3d.ToneMapPass（None / 曝光 1 / Gamma 0 = 精确 sRGB）整屏编码一次；画布透明清屏。
//
// 管线是 ADR-001 方案 B 的「动画 unlit」布局：@group(0) 相机 / @group(1) anim /
// @group(2) draw。地面 / 湖面共用 draw uniform（model + tint）；网格线有独立的 LineU
// （色 + 相机前向 + 半宽）——线是屏幕恒定 1px 的面带（见 shaders.go lineWGSL 头注）。
// 颜色缓冲与几何缓冲分开，换季只重写颜色那一个。原型见 spike/season/renderer.go。

import (
	"encoding/binary"
	"fmt"
	"log"
	"math"
	"os"
	"time"

	"github.com/nsgo-dev/game/pkg/render3d"
	"github.com/nsgo-dev/game/pkg/scene3d"
	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/gpu"
)

const (
	// animSize 是 group(1) uniform 的字节数：time / season_blend / lake_frozen / lake_seed
	// + pair_from(3+pad) + pair_to(3+pad) + day_tint(3+pad) + reveal/pad（shaders.go 的 Anim）。
	animSize = 80
	// drawSize 是 group(2) per-draw uniform 的字节数：model mat4 + tint vec4（地面 / 湖面）。
	drawSize = 80
	// lineUSize 是线的 group(2) uniform 字节数：tint vec4 + forward vec3 + half_width。
	lineUSize = 32

	posStride      = 12 // vec3
	colorStride    = 24 // vec3 color + vec3 color_next
	lakeAttrStride = 16 // shimmerPhase / shimmerRate / flipPhase / flipRate
	lineStride     = 28 // vec3 pos + vec3 dir + f32 side
	swayStride     = 16 // flex / phase / amp / rate（树风摆四件套）
)

// groundGeometry 是地面层的静态几何（CPU 侧打包好，setup 时一次性上传）。
type groundGeometry struct {
	groundPos          []float32 // 地面填充位置（y = 0）
	groundColors       *colorPair
	groundReveal       []float32 // 地面逐顶点显形序（-1 常显，0..1 淡入）
	lakePos            []float32 // 湖面位置（与 groundPos 同式）
	lakeAttrs          []float32 // 湖面逐顶点参数（shimmer/flip 相位与频率，lakeAttrStride）
	lakeColors         *colorPair
	lakeReveal         []float32
	lineInner          []float32 // 内部网格线面带（lineStride）
	lineBoundary       []float32 // 地图轮廓面带
	lineInnerReveal    []float32
	lineBoundaryReveal []float32
}

// animState 是每帧写进 group(1) 的动态值（场景状态的 GPU 面）。
type animState struct {
	time        float64
	seasonBlend float64
	lakeFrozen  float64
	lakeSeed    float64 // seed * 0.013（CPU 按 TS 同式算好，见 shaders.go）
	pairFrom    [3]float64
	pairTo      [3]float64
	dayTint     [3]float64 // 昼夜色调（线性；P4.6：吃色调的材质片元乘它）
	reveal      float64    // 显形进度（-0.08 只有旧图，1.08 全显）
	// 夜色 0~1 与昼夜火焰色（P4.6 接线；缺省白天纯白）：写 fireDrawU。
	nightness float64
	flameTint [3]float64
}

// lineColors 是两组线的颜色（线性空间；TS 内联色 × 昼夜色调，P4.6 接色调）。
type lineColors struct {
	inner    [3]float64
	boundary [3]float64
}

// sceneRenderer 是地面层的 GPU 资源与绘制。
type sceneRenderer struct {
	cx         *core.Scope // 资源创建的稳定 scope（每帧 cx.Run 里的 setProps 也用它）
	cam        *render3d.CameraBuffer
	hdr        *render3d.HDRTarget
	encodePass *render3d.ToneMapPass

	groundPipeline, groundRevealPipeline, lakePipeline, linePipeline *gpu.Pipeline
	terrainSurfacePipeline, bladePipeline                            *gpu.Pipeline
	terrainDrawBuf                                                   *gpu.Buffer
	terrainDrawGroup                                                 *gpu.BindGroup
	terrainBands                                                     []terrainBandGPU
	terrainLayer                                                     *TerrainLayer
	// P4.3 物件层：树（风摆）/ 贴地影（alpha 混合）两条新管线；石 / 路复用地面管线。
	treePipeline, shadowPipeline *gpu.Pipeline
	// P4.4-2 火光系统：门帘 / 旗（swayWGSL 两档风）、火苗、光池、门洞暖光。
	bodyPipeline, flagPipeline, flamePipeline, poolPipeline, doorPipeline *gpu.Pipeline
	// P4.4-3 放置虚影（ghostWGSL）：摆位走 draw uniform，几何按建筑缓存。
	ghostPipeline                            *gpu.Pipeline
	villagerPipeline, villagerShadowPipeline *gpu.Pipeline
	donkeyPipeline, donkeyShadowPipeline     *gpu.Pipeline
	cloudPipeline, rainPipeline              *gpu.Pipeline
	haloPipeline                             *gpu.Pipeline
	haloBindLayout                           *gpu.BindGroupLayout
	cropPipeline                             *gpu.Pipeline
	// P4.4-4 建造抖动（shakeWGSL：未建成本体合一合批）与烟柱（smokeWGSL：逐串 draw）。
	shakePipeline, smokePipeline *gpu.Pipeline

	animBuf   *gpu.Buffer
	animGroup *gpu.BindGroup
	// drawLayout 是 group(2) 的布局（draw 组 / 影的 tint 组共用）。
	drawLayout *gpu.BindGroupLayout
	// 天气两组（P4.6）：云影（uniform + 遮罩贴图 + 采样器）与降水（lineU）。
	cloudBindLayout *gpu.BindGroupLayout
	lineBindLayout  *gpu.BindGroupLayout
	// draw 组：地面 / 湖面 / 石 / 路 / 树 / 影共用「单位变换 + 白 tint」；两组线各有 LineU。
	whiteDrawBuf                      *gpu.Buffer
	whiteDrawGroup                    *gpu.BindGroup
	lineInnerU, lineBoundaryU         *gpu.Buffer
	lineInnerGroup, lineBoundaryGroup *gpu.BindGroup

	groundPos, groundColors, groundReveal, lakePos, lakeAttrs, lakeColors, lakeReveal *gpu.Buffer
	lineInner, lineBoundary, lineInnerReveal, lineBoundaryReveal                      *gpu.Buffer
	groundCount, lakeCount, lineInnerCount, lineBoundaryCount                         uint32

	// fireDrawU 是火光三件套共用的 draw uniform：tint.rgb = 昼夜火焰色（P4.6 接线）、
	// tint.a = 夜色 0~1（光池 / 门光的强度与摆幅都跟它）。
	fireDrawBuf   *gpu.Buffer
	fireDrawGroup *gpu.BindGroup

	// 虚影：每帧状态（scene 落）+ 按建筑缓存的模型空间本体。
	ghostDrawBuf   *gpu.Buffer
	ghostDrawGroup *gpu.BindGroup
	popDrawBuf     *gpu.Buffer
	popDrawGroup   *gpu.BindGroup
	ghosts         map[string]*ghostBuffers
	ghostBuilding  string
	ghostModel     [16]float32
	ghostTint      [4]float32
	ghostVisible   bool
	popBuilding    string
	popModel       [16]float32
	popVisible     bool
	// HDR 尺寸防抖（P4.9）：拖拽改窗按节流重分配，防抖期用旧尺寸画。
	hdrLastW, hdrLastH uint32
	hdrResizeAt        time.Time

	// props 是 P4.3 物件层批次（树 / 石 / 路 / 影，各自一个 draw；换季只重写树色）。
	props *propsBuffers

	// frameDraws / frameTris 是本帧 draw call 与三角形数（每帧清零，帧统计日志读）。
	frameDraws int
	frameTris  uint64

	// targetFormat 是中间目标的实际格式（日志用：不支持 half-float 的设备会退回 8 位线性）。
	targetFormat gpu.TextureFormat
	msaa         bool
}

// newSceneRenderer 建 GPU 资源（Host 在 dev 与色板都就绪后调用一次）。
func newSceneRenderer(cx *core.Scope, dev *gpu.Device, geo *groundGeometry) (*sceneRenderer, error) {
	r := &sceneRenderer{}
	cam, err := render3d.NewCameraBuffer(cx, dev)
	if err != nil {
		return nil, err
	}
	r.cam = cam

	// —— uniform 组：camera(0) / anim(1) / draw(2) ——
	uniformLayout := func(label string) (*gpu.BindGroupLayout, error) {
		return dev.CreateBindGroupLayoutDesc(cx, gpu.BindGroupLayoutDesc{
			Label: label,
			Entries: []gpu.BindGroupLayoutEntry{{
				Binding:    0,
				Visibility: gpu.StageVertex | gpu.StageFragment,
				Type:       gpu.BindingUniform,
			}},
		})
	}
	animLayout, err := uniformLayout("tiny-town.render.anim.layout")
	if err != nil {
		return nil, err
	}
	drawLayout, err := uniformLayout("tiny-town.render.draw.layout")
	if err != nil {
		return nil, err
	}
	lineLayout, err := uniformLayout("tiny-town.render.line.layout")
	if err != nil {
		return nil, err
	}
	layouts := []*gpu.BindGroupLayout{render3d.CameraGroup: cam.Layout(), 1: animLayout, 2: drawLayout}
	lineLayouts := []*gpu.BindGroupLayout{render3d.CameraGroup: cam.Layout(), 1: animLayout, 2: lineLayout}
	r.cx, r.drawLayout = cx, drawLayout
	r.lineBindLayout = lineLayout

	newUniform := func(label string, size uint64, data []byte) (*gpu.Buffer, error) {
		return dev.CreateBuffer(cx, gpu.BufferDesc{
			Label: label, Size: size, Usage: gpu.UsageUniform | gpu.UsageCopyDst, Data: data, Retained: true,
		})
	}
	uniformGroup := func(label string, layout *gpu.BindGroupLayout, buf *gpu.Buffer, size uint64) (*gpu.BindGroup, error) {
		return dev.CreateBindGroupDesc(cx, gpu.BindGroupDesc{
			Label: label, Layout: layout,
			Entries: []gpu.BindGroupEntry{{Binding: 0, Buffer: buf, Size: size}},
		})
	}
	if r.animBuf, err = newUniform("tiny-town.render.anim", animSize, make([]byte, animSize)); err != nil {
		return nil, err
	}
	if r.animGroup, err = uniformGroup("tiny-town.render.anim.group", animLayout, r.animBuf, animSize); err != nil {
		return nil, err
	}
	identity := identityMat4
	if r.whiteDrawBuf, err = newUniform("tiny-town.render.draw.white", drawSize, encodeDraw(nil, identity, [4]float32{1, 1, 1, 1})); err != nil {
		return nil, err
	}
	if r.terrainDrawBuf, err = newUniform("tiny-town.render.draw.terrain", drawSize, encodeDraw(nil, identity, [4]float32{1, 1, 1, 1})); err != nil {
		return nil, err
	}
	if r.terrainDrawGroup, err = uniformGroup("tiny-town.render.draw.terrain.group", drawLayout, r.terrainDrawBuf, drawSize); err != nil {
		return nil, err
	}
	if r.whiteDrawGroup, err = uniformGroup("tiny-town.render.draw.white.group", drawLayout, r.whiteDrawBuf, drawSize); err != nil {
		return nil, err
	}
	if r.fireDrawBuf, err = newUniform("tiny-town.render.fire.u", drawSize, encodeDraw(nil, identity, [4]float32{1, 1, 1, 0})); err != nil {
		return nil, err
	}
	if r.fireDrawGroup, err = uniformGroup("tiny-town.render.fire.u.group", drawLayout, r.fireDrawBuf, drawSize); err != nil {
		return nil, err
	}
	if r.ghostDrawBuf, err = newUniform("tiny-town.render.ghost.u", drawSize, encodeDraw(nil, identity, [4]float32{0, 0, 0, 0})); err != nil {
		return nil, err
	}
	if r.ghostDrawGroup, err = uniformGroup("tiny-town.render.ghost.u.group", drawLayout, r.ghostDrawBuf, drawSize); err != nil {
		return nil, err
	}
	if r.popDrawBuf, err = newUniform("tiny-town.render.pop.u", drawSize, make([]byte, drawSize)); err != nil {
		return nil, err
	}
	if r.popDrawGroup, err = uniformGroup("tiny-town.render.pop.u.group", drawLayout, r.popDrawBuf, drawSize); err != nil {
		return nil, err
	}

	// —— 中间目标 + 编码 pass（ADR-004 §3）——
	samples := 1
	// TINY_TOWN_RENDER_NO_MSAA=1 关 MSAA（测试加速：软件光栅逐采样解释执行，
	// 4× 采样就是 4× 帧耗时；G2 像素对拍类测试不设，保持 MSAA 真实输出）。
	if dev.Features().MSAA4x && os.Getenv("TINY_TOWN_RENDER_NO_MSAA") != "1" {
		samples = 4
		r.msaa = true
	}
	if r.hdr, err = render3d.NewHDRTarget(cx, dev, render3d.HDRTargetDesc{
		Label: "tiny-town.render.hdr", Width: 1, Height: 1,
		DepthFormat: gpu.FormatDepth24Plus, SampleCount: samples, Retained: true,
	}); err != nil {
		return nil, err
	}
	r.targetFormat = r.hdr.Format()
	if r.encodePass, err = render3d.NewToneMapPass(cx, dev, render3d.ToneMapPassDesc{
		Label: "tiny-town.render.encode", TargetFormat: dev.SurfaceFormat(), NearestFilter: true, Retained: true,
	}); err != nil {
		return nil, err
	}

	// —— 管线（片元出口走线性中间目标那条）——
	encode := encodeLinear
	colorBuffer := gpu.VertexBufferLayout{
		Stride: colorStride,
		Attributes: []gpu.VertexAttribute{
			{Format: gpu.VertexFloat32x3, Offset: 0, Location: 1},
			{Format: gpu.VertexFloat32x3, Offset: 12, Location: 2},
		},
	}
	posBuffer := gpu.VertexBufferLayout{
		Stride:     posStride,
		Attributes: []gpu.VertexAttribute{{Format: gpu.VertexFloat32x3, Offset: 0, Location: 0}},
	}
	lakeAttrBuffer := gpu.VertexBufferLayout{
		Stride: lakeAttrStride,
		Attributes: []gpu.VertexAttribute{
			{Format: gpu.VertexFloat32, Offset: 0, Location: 3},
			{Format: gpu.VertexFloat32, Offset: 4, Location: 4},
			{Format: gpu.VertexFloat32, Offset: 8, Location: 5},
			{Format: gpu.VertexFloat32, Offset: 12, Location: 6},
		},
	}
	lineAttrBuffer := gpu.VertexBufferLayout{
		Stride: lineStride,
		Attributes: []gpu.VertexAttribute{
			{Format: gpu.VertexFloat32x3, Offset: 0, Location: 0},
			{Format: gpu.VertexFloat32x3, Offset: 12, Location: 1},
			{Format: gpu.VertexFloat32, Offset: 24, Location: 2},
		},
	}
	revealBuffer := gpu.VertexBufferLayout{
		Stride:     4,
		Attributes: []gpu.VertexAttribute{{Format: gpu.VertexFloat32, Offset: 0, Location: 3}},
	}
	revealLakeBuffer := gpu.VertexBufferLayout{
		Stride:     4,
		Attributes: []gpu.VertexAttribute{{Format: gpu.VertexFloat32, Offset: 0, Location: 7}},
	}
	// swayAttrBuffer 是树的风摆四件套（flex / phase / amp / rate，16B/顶点）。
	swayAttrBuffer := gpu.VertexBufferLayout{
		Stride: swayStride,
		Attributes: []gpu.VertexAttribute{
			{Format: gpu.VertexFloat32, Offset: 0, Location: 3},
			{Format: gpu.VertexFloat32, Offset: 4, Location: 4},
			{Format: gpu.VertexFloat32, Offset: 8, Location: 5},
			{Format: gpu.VertexFloat32, Offset: 12, Location: 6},
		},
	}
	// P4.4-2：建筑风摆（柔度 + 朝向）/ 火苗（高度 + 焰芯 + 火根）/ 光池（vec4 色）。
	plainColorBuffer := gpu.VertexBufferLayout{
		Stride:     12,
		Attributes: []gpu.VertexAttribute{{Format: gpu.VertexFloat32x3, Offset: 0, Location: 1}},
	}
	swayMetaBuffer := gpu.VertexBufferLayout{
		Stride: 8,
		Attributes: []gpu.VertexAttribute{
			{Format: gpu.VertexFloat32, Offset: 0, Location: 2},
			{Format: gpu.VertexFloat32, Offset: 4, Location: 3},
		},
	}
	flameMetaBuffer := gpu.VertexBufferLayout{
		Stride: 8,
		Attributes: []gpu.VertexAttribute{
			{Format: gpu.VertexFloat32, Offset: 0, Location: 1},
			{Format: gpu.VertexFloat32, Offset: 4, Location: 2},
		},
	}
	flameBaseBuffer := gpu.VertexBufferLayout{
		Stride:     12,
		Attributes: []gpu.VertexAttribute{{Format: gpu.VertexFloat32x3, Offset: 0, Location: 3}},
	}
	flameYawBuffer := gpu.VertexBufferLayout{
		Stride:     4,
		Attributes: []gpu.VertexAttribute{{Format: gpu.VertexFloat32, Offset: 0, Location: 4}},
	}
	glowColorBuffer := gpu.VertexBufferLayout{
		Stride:     16,
		Attributes: []gpu.VertexAttribute{{Format: gpu.VertexFloat32x4, Offset: 0, Location: 1}},
	}
	shakeCenterBuffer := gpu.VertexBufferLayout{
		Stride:     12,
		Attributes: []gpu.VertexAttribute{{Format: gpu.VertexFloat32x3, Offset: 0, Location: 4}},
	}
	shakePhaseBuffer := gpu.VertexBufferLayout{
		Stride:     4,
		Attributes: []gpu.VertexAttribute{{Format: gpu.VertexFloat32, Offset: 0, Location: 5}},
	}
	smokeTBuffer := gpu.VertexBufferLayout{
		Stride:     4,
		Attributes: []gpu.VertexAttribute{{Format: gpu.VertexFloat32, Offset: 0, Location: 2}},
	}
	// P4.5-2 村民刚性蒙皮：逐顶点骨号（0..10 骨 / 11 根）
	boneBuffer := gpu.VertexBufferLayout{
		Stride:     4,
		Attributes: []gpu.VertexAttribute{{Format: gpu.VertexFloat32, Offset: 0, Location: 2}},
	}
	build := func(name, src string, buffers []gpu.VertexBufferLayout, groupLayouts []*gpu.BindGroupLayout, depthWrite bool, blend *gpu.BlendState) (*gpu.Pipeline, error) {
		module, err := gpu.CompileWGSL(src)
		if err != nil {
			return nil, fmt.Errorf("%s shader: %w", name, err)
		}
		return dev.CreatePipeline(cx, gpu.PipelineDesc{
			Label:         "tiny-town.render." + name,
			Vertex:        gpu.ShaderStage{Module: module, EntryPoint: "vs_main"},
			Fragment:      gpu.ShaderStage{Module: module, EntryPoint: "fs_main"},
			Layouts:       groupLayouts,
			VertexBuffers: buffers,
			Primitive:     gpu.PrimitiveState{Topology: gpu.TopologyTriangleList, FrontFace: gpu.FrontCCW, CullMode: gpu.CullNone},
			Targets:       []gpu.ColorTargetState{{Format: r.hdr.Format(), Blend: blend}},
			SampleCount:   r.hdr.SampleCount(),
			DepthStencil: &gpu.DepthStencilState{
				Format: gpu.FormatDepth24Plus, DepthWrite: depthWrite, DepthCompare: gpu.CompareLess,
			},
			Retained: true,
		})
	}
	if r.groundPipeline, err = build("ground", shaderWithDayEncode(groundWGSL, encode),
		[]gpu.VertexBufferLayout{posBuffer, colorBuffer}, layouts, true, gpu.BlendOpaque()); err != nil {
		return nil, err
	}
	if r.groundRevealPipeline, err = build("ground.reveal", shaderWithDayEncode(groundRevealWGSL, encode),
		[]gpu.VertexBufferLayout{posBuffer, colorBuffer, revealBuffer}, layouts, true, gpu.BlendAlpha()); err != nil {
		return nil, err
	}
	if r.lakePipeline, err = build("lake", shaderWithDayEncode(lakeWGSL, encode),
		[]gpu.VertexBufferLayout{posBuffer, colorBuffer, lakeAttrBuffer, revealLakeBuffer}, layouts, true, gpu.BlendAlpha()); err != nil {
		return nil, err
	}
	// 线：屏幕恒定 1px 的面带，不写深度（TS LineBasicMaterial depthWrite 关掉，不与地面抢深度）
	if r.linePipeline, err = build("line", shaderWithDayEncode(lineWGSL, encode),
		[]gpu.VertexBufferLayout{lineAttrBuffer, revealBuffer}, lineLayouts, false, gpu.BlendAlpha()); err != nil {
		return nil, err
	}
	// 树：风摆 + 换季色；石 / 路复用地面管线（静态颜色对 now == next）
	if r.treePipeline, err = build("tree", shaderWithDayEncode(treeWGSL, encode),
		[]gpu.VertexBufferLayout{posBuffer, colorBuffer, swayAttrBuffer}, layouts, true, gpu.BlendOpaque()); err != nil {
		return nil, err
	}
	// 贴地影：alpha 混合、不写深度（被树石挡住的部分靠深度测试裁）
	if r.shadowPipeline, err = build("shadow", shaderWithDayEncode(shadowWGSL, encode),
		[]gpu.VertexBufferLayout{posBuffer}, layouts, false, gpu.BlendAlpha()); err != nil {
		return nil, err
	}
	// 地形素材层：surface 批（换季淡变 + 昼夜 + 波光；alpha 淡入）+ 草叶花头实例批（弯摆吃风）
	// 素材层的颜色是两份独立缓冲（now/next 各 12 字节）——不能共用 ground 的 24 字节交错 colorBuffer
	terrainColor := gpu.VertexBufferLayout{Stride: 12, Attributes: []gpu.VertexAttribute{{Format: gpu.VertexFloat32x3, Offset: 0, Location: 1}}}
	terrainColorNext := gpu.VertexBufferLayout{Stride: 12, Attributes: []gpu.VertexAttribute{{Format: gpu.VertexFloat32x3, Offset: 0, Location: 2}}}
	terrainWater := gpu.VertexBufferLayout{Stride: 4, Attributes: []gpu.VertexAttribute{{Format: gpu.VertexFloat32, Offset: 0, Location: 3}}}
	bladeColor := gpu.VertexBufferLayout{Stride: 12, Attributes: []gpu.VertexAttribute{{Format: gpu.VertexFloat32x3, Offset: 0, Location: 1}}}
	bladeMixBuffer := gpu.VertexBufferLayout{Stride: 8, Attributes: []gpu.VertexAttribute{{Format: gpu.VertexFloat32x2, Offset: 0, Location: 2}}}
	if r.terrainSurfacePipeline, err = build("terrain.surface", shaderWithDayEncode(terrainSurfaceWGSL, encode),
		[]gpu.VertexBufferLayout{posBuffer, terrainColor, terrainColorNext, terrainWater}, layouts, true, gpu.BlendAlpha()); err != nil {
		return nil, err
	}
	if r.bladePipeline, err = build("blade", shaderWithDayEncode(bladeWGSL, encode),
		[]gpu.VertexBufferLayout{posBuffer, bladeColor, bladeMixBuffer, bladeInstanceLayout()}, layouts, true, gpu.BlendAlpha()); err != nil {
		return nil, err
	}
	// P4.4-2：门帘 / 旗吃风（swayWGSL 两档风常量，不透明双面）、火苗 / 光池 / 门光
	// （透明不写深度；光池与门光加色混合，夜色与火焰色走 fireDrawU）。
	if r.bodyPipeline, err = build("body", shaderWithDayEncode(swayWGSL(canvasWind), encode),
		[]gpu.VertexBufferLayout{posBuffer, plainColorBuffer, swayMetaBuffer}, layouts, true, gpu.BlendOpaque()); err != nil {
		return nil, err
	}
	// P4.6 田地：作物风摆（CROP_WIND）——与建筑本体同顶点格式，风常量不同
	if r.cropPipeline, err = build("crop", shaderWithDayEncode(swayWGSL(cropWind), encode),
		[]gpu.VertexBufferLayout{posBuffer, plainColorBuffer, swayMetaBuffer}, layouts, true, gpu.BlendOpaque()); err != nil {
		return nil, err
	}
	if r.flagPipeline, err = build("flag", shaderWithDayEncode(swayWGSL(flagWind), encode),
		[]gpu.VertexBufferLayout{posBuffer, plainColorBuffer, swayMetaBuffer}, layouts, true, gpu.BlendOpaque()); err != nil {
		return nil, err
	}
	if r.flamePipeline, err = build("flame", shaderWithEncode(flameWGSL(), encode),
		[]gpu.VertexBufferLayout{posBuffer, flameMetaBuffer, flameBaseBuffer, flameYawBuffer}, layouts, false, gpu.BlendAlpha()); err != nil {
		return nil, err
	}
	if r.poolPipeline, err = build("pool", shaderWithEncode(poolWGSL, encode),
		[]gpu.VertexBufferLayout{posBuffer, glowColorBuffer}, layouts, false, gpu.BlendAdditive()); err != nil {
		return nil, err
	}
	if r.doorPipeline, err = build("door", shaderWithEncode(doorWGSL, encode),
		[]gpu.VertexBufferLayout{posBuffer, plainColorBuffer}, layouts, false, gpu.BlendAdditive()); err != nil {
		return nil, err
	}
	if r.ghostPipeline, err = build("ghost", shaderWithEncode(ghostWGSL, encode),
		[]gpu.VertexBufferLayout{posBuffer, plainColorBuffer}, layouts, false, gpu.BlendAlpha()); err != nil {
		return nil, err
	}
	if r.shakePipeline, err = build("shake", shaderWithDayEncode(shakeWGSL, encode),
		[]gpu.VertexBufferLayout{posBuffer, plainColorBuffer, swayMetaBuffer, shakeCenterBuffer, shakePhaseBuffer},
		layouts, true, gpu.BlendOpaque()); err != nil {
		return nil, err
	}
	if r.smokePipeline, err = build("smoke", shaderWithDayEncode(smokeWGSL, encode),
		[]gpu.VertexBufferLayout{posBuffer, plainColorBuffer, smokeTBuffer},
		layouts, false, gpu.BlendAlpha()); err != nil {
		return nil, err
	}
	// P4.5-2 村民：刚性蒙皮本体（不透明）+ 贴地影（alpha 不写深度）
	if r.villagerPipeline, err = build("villager", shaderWithDayEncode(villagerWGSL, encode),
		[]gpu.VertexBufferLayout{posBuffer, plainColorBuffer, boneBuffer}, layouts, true, gpu.BlendOpaque()); err != nil {
		return nil, err
	}
	if r.villagerShadowPipeline, err = build("villager.shadow", shaderWithDayEncode(villagerShadowWGSL, encode),
		[]gpu.VertexBufferLayout{posBuffer, plainColorBuffer, boneBuffer}, layouts, false, gpu.BlendAlpha()); err != nil {
		return nil, err
	}
	// P4.5-3c 驮驴：15 槽变体（0 纯根 + 14 骨）
	if r.donkeyPipeline, err = build("donkey", shaderWithDayEncode(donkeyWGSL, encode),
		[]gpu.VertexBufferLayout{posBuffer, plainColorBuffer, boneBuffer}, layouts, true, gpu.BlendOpaque()); err != nil {
		return nil, err
	}
	if r.donkeyShadowPipeline, err = build("donkey.shadow", shaderWithDayEncode(donkeyShadowWGSL, encode),
		[]gpu.VertexBufferLayout{posBuffer, plainColorBuffer, boneBuffer}, layouts, false, gpu.BlendAlpha()); err != nil {
		return nil, err
	}
	// P4.6 天气：云影（关深度测试压在所有几何之上）+ 降水（alpha 淡入淡出）
	cloudMetaLayout := gpu.VertexBufferLayout{
		Stride: 12,
		Attributes: []gpu.VertexAttribute{
			{Format: gpu.VertexFloat32x3, Offset: 0, Location: 1},
		},
	}
	cloudLobeLayout := gpu.VertexBufferLayout{
		Stride: 24,
		Attributes: []gpu.VertexAttribute{
			{Format: gpu.VertexFloat32x3, Offset: 0, Location: 2},
			{Format: gpu.VertexFloat32x3, Offset: 12, Location: 3},
		},
	}
	cloudLayout, err := dev.CreateBindGroupLayoutDesc(r.cx, gpu.BindGroupLayoutDesc{
		Label: "tiny-town.render.cloud.layout",
		Entries: []gpu.BindGroupLayoutEntry{
			{Binding: 0, Visibility: gpu.StageVertex | gpu.StageFragment, Type: gpu.BindingUniform},
			{Binding: 1, Visibility: gpu.StageFragment, Type: gpu.BindingTexture},
			{Binding: 2, Visibility: gpu.StageFragment, Type: gpu.BindingSampler},
		},
	})
	if err != nil {
		return nil, err
	}
	r.cloudBindLayout = cloudLayout
	// P4.8 火堆光晕贴片：径向渐变纹理 + 加色方片（面朝相机，CPU 展开）
	haloLayout, err := dev.CreateBindGroupLayoutDesc(r.cx, gpu.BindGroupLayoutDesc{
		Label: "tiny-town.render.halo.layout",
		Entries: []gpu.BindGroupLayoutEntry{
			{Binding: 0, Visibility: gpu.StageFragment, Type: gpu.BindingUniform},
			{Binding: 1, Visibility: gpu.StageFragment, Type: gpu.BindingTexture},
			{Binding: 2, Visibility: gpu.StageFragment, Type: gpu.BindingSampler},
		},
	})
	if err != nil {
		return nil, err
	}
	r.haloBindLayout = haloLayout
	haloAttrLayout := gpu.VertexBufferLayout{
		Stride: 24,
		Attributes: []gpu.VertexAttribute{
			{Format: gpu.VertexFloat32x3, Offset: 0, Location: 0},
			{Format: gpu.VertexFloat32x2, Offset: 12, Location: 1},
			{Format: gpu.VertexFloat32, Offset: 20, Location: 2},
		},
	}
	haloModule, err := gpu.CompileWGSL(shaderWithEncode(haloWGSL, encode))
	if err != nil {
		return nil, fmt.Errorf("halo shader: %w", err)
	}
	r.haloPipeline, err = dev.CreatePipeline(r.cx, gpu.PipelineDesc{
		Label:         "tiny-town.render.halo",
		Vertex:        gpu.ShaderStage{Module: haloModule, EntryPoint: "vs_main"},
		Fragment:      gpu.ShaderStage{Module: haloModule, EntryPoint: "fs_main"},
		Layouts:       []*gpu.BindGroupLayout{render3d.CameraGroup: cam.Layout(), 1: animLayout, 2: haloLayout},
		VertexBuffers: []gpu.VertexBufferLayout{haloAttrLayout},
		Primitive:     gpu.PrimitiveState{Topology: gpu.TopologyTriangleList, FrontFace: gpu.FrontCCW, CullMode: gpu.CullNone},
		Targets:       []gpu.ColorTargetState{{Format: r.hdr.Format(), Blend: gpu.BlendAdditive()}},
		SampleCount:   r.hdr.SampleCount(),
		DepthStencil: &gpu.DepthStencilState{
			Format: gpu.FormatDepth24Plus, DepthWrite: false, DepthCompare: gpu.CompareLess,
		},
		Retained: true,
	})
	if err != nil {
		return nil, err
	}
	cloudModule, err := gpu.CompileWGSL(shaderWithEncode(cloudWGSL, encode))
	if err != nil {
		return nil, fmt.Errorf("cloud shader: %w", err)
	}
	r.cloudPipeline, err = dev.CreatePipeline(r.cx, gpu.PipelineDesc{
		Label:         "tiny-town.render.cloud",
		Vertex:        gpu.ShaderStage{Module: cloudModule, EntryPoint: "vs_main"},
		Fragment:      gpu.ShaderStage{Module: cloudModule, EntryPoint: "fs_main"},
		Layouts:       []*gpu.BindGroupLayout{render3d.CameraGroup: cam.Layout(), 1: animLayout, 2: cloudLayout},
		VertexBuffers: []gpu.VertexBufferLayout{posBuffer, cloudMetaLayout, cloudLobeLayout},
		Primitive:     gpu.PrimitiveState{Topology: gpu.TopologyTriangleList, FrontFace: gpu.FrontCCW, CullMode: gpu.CullNone},
		Targets:       []gpu.ColorTargetState{{Format: r.hdr.Format(), Blend: gpu.BlendAlpha()}},
		SampleCount:   r.hdr.SampleCount(),
		DepthStencil: &gpu.DepthStencilState{
			Format: gpu.FormatDepth24Plus, DepthWrite: false, DepthCompare: gpu.CompareAlways,
		},
		Retained: true,
	})
	if err != nil {
		return nil, err
	}
	if r.rainPipeline, err = build("rain", shaderWithEncode(rainWGSL, encode),
		[]gpu.VertexBufferLayout{lineAttrBuffer}, lineLayouts, false, gpu.BlendAlpha()); err != nil {
		return nil, err
	}
	r.ghosts = map[string]*ghostBuffers{}

	// —— 几何缓冲（换季只重写颜色那一个；空几何不建，draw 按计数跳过）——
	newBuffer := func(label string, data []byte) (*gpu.Buffer, error) {
		if len(data) == 0 {
			return nil, nil
		}
		return dev.CreateBuffer(cx, gpu.BufferDesc{
			Label: label, Size: uint64(len(data)), Usage: gpu.UsageVertex | gpu.UsageCopyDst, Data: data, Retained: true,
		})
	}
	if r.groundPos, err = newBuffer("tiny-town.render.ground.pos", packFloats(geo.groundPos)); err != nil {
		return nil, err
	}
	if r.groundColors, err = newBuffer("tiny-town.render.ground.colors", packColors(geo.groundColors)); err != nil {
		return nil, err
	}
	if r.groundReveal, err = newBuffer("tiny-town.render.ground.reveal", packReveal(geo.groundReveal, len(geo.groundPos)/3)); err != nil {
		return nil, err
	}
	if r.lakePos, err = newBuffer("tiny-town.render.lake.pos", packFloats(geo.lakePos)); err != nil {
		return nil, err
	}
	if r.lakeAttrs, err = newBuffer("tiny-town.render.lake.attrs", packFloats(geo.lakeAttrs)); err != nil {
		return nil, err
	}
	if r.lakeColors, err = newBuffer("tiny-town.render.lake.colors", packColors(geo.lakeColors)); err != nil {
		return nil, err
	}
	if r.lakeReveal, err = newBuffer("tiny-town.render.lake.reveal", packReveal(geo.lakeReveal, len(geo.lakePos)/3)); err != nil {
		return nil, err
	}
	if r.lineInner, err = newBuffer("tiny-town.render.line.inner", packFloats(geo.lineInner)); err != nil {
		return nil, err
	}
	if r.lineInnerReveal, err = newBuffer("tiny-town.render.line.inner.reveal", packReveal(geo.lineInnerReveal, len(geo.lineInner)/(lineStride/4))); err != nil {
		return nil, err
	}
	if r.lineBoundary, err = newBuffer("tiny-town.render.line.boundary", packFloats(geo.lineBoundary)); err != nil {
		return nil, err
	}
	if r.lineBoundaryReveal, err = newBuffer("tiny-town.render.line.boundary.reveal", packReveal(geo.lineBoundaryReveal, len(geo.lineBoundary)/(lineStride/4))); err != nil {
		return nil, err
	}
	r.groundCount = uint32(len(geo.groundPos) / 3)
	r.lakeCount = uint32(len(geo.lakePos) / 3)
	r.lineInnerCount = uint32(len(geo.lineInner) / (lineStride / 4))
	r.lineBoundaryCount = uint32(len(geo.lineBoundary) / (lineStride / 4))

	// 两组线的 LineU（颜色 / 前向 / 半宽，随视角与缩放重写）
	newLineU := func(label string) (*gpu.Buffer, *gpu.BindGroup, error) {
		buf, err := newUniform(label, lineUSize, make([]byte, lineUSize))
		if err != nil {
			return nil, nil, err
		}
		group, err := uniformGroup(label+".group", lineLayout, buf, lineUSize)
		return buf, group, err
	}
	if r.lineInnerU, r.lineInnerGroup, err = newLineU("tiny-town.render.line.inner.u"); err != nil {
		return nil, err
	}
	if r.lineBoundaryU, r.lineBoundaryGroup, err = newLineU("tiny-town.render.line.boundary.u"); err != nil {
		return nil, err
	}
	return r, nil
}

// packReveal 把逐顶点显形序打包成 float32 缓冲；缺的按 -1 常显。
func packReveal(orders []float32, count int) []byte {
	if count <= 0 {
		return nil
	}
	values := make([]float32, count)
	for i := range values {
		if i < len(orders) {
			values[i] = orders[i]
		} else {
			values[i] = -1
		}
	}
	return packFloats(values)
}

// replaceGround 整副换图时重建地面 / 湖 / 线缓冲（TS setMap 清旧层建新层同款）。
func (r *sceneRenderer) replaceGround(dev *gpu.Device, geo *groundGeometry) error {
	for _, buf := range []*gpu.Buffer{r.groundPos, r.groundColors, r.groundReveal,
		r.lakePos, r.lakeAttrs, r.lakeColors, r.lakeReveal,
		r.lineInner, r.lineBoundary, r.lineInnerReveal, r.lineBoundaryReveal} {
		if buf != nil {
			_ = buf.Close()
		}
	}
	newBuffer := func(label string, data []byte) (*gpu.Buffer, error) {
		if len(data) == 0 {
			return nil, nil
		}
		return dev.CreateBuffer(r.cx, gpu.BufferDesc{
			Label: label, Size: uint64(len(data)), Usage: gpu.UsageVertex | gpu.UsageCopyDst, Data: data, Retained: true,
		})
	}
	var err error
	if r.groundPos, err = newBuffer("tiny-town.render.ground.pos", packFloats(geo.groundPos)); err != nil {
		return err
	}
	if r.groundColors, err = newBuffer("tiny-town.render.ground.colors", packColors(geo.groundColors)); err != nil {
		return err
	}
	if r.groundReveal, err = newBuffer("tiny-town.render.ground.reveal", packReveal(geo.groundReveal, len(geo.groundPos)/3)); err != nil {
		return err
	}
	if r.lakePos, err = newBuffer("tiny-town.render.lake.pos", packFloats(geo.lakePos)); err != nil {
		return err
	}
	if r.lakeAttrs, err = newBuffer("tiny-town.render.lake.attrs", packFloats(geo.lakeAttrs)); err != nil {
		return err
	}
	if r.lakeColors, err = newBuffer("tiny-town.render.lake.colors", packColors(geo.lakeColors)); err != nil {
		return err
	}
	if r.lakeReveal, err = newBuffer("tiny-town.render.lake.reveal", packReveal(geo.lakeReveal, len(geo.lakePos)/3)); err != nil {
		return err
	}
	if r.lineInner, err = newBuffer("tiny-town.render.line.inner", packFloats(geo.lineInner)); err != nil {
		return err
	}
	if r.lineInnerReveal, err = newBuffer("tiny-town.render.line.inner.reveal", packReveal(geo.lineInnerReveal, len(geo.lineInner)/(lineStride/4))); err != nil {
		return err
	}
	if r.lineBoundary, err = newBuffer("tiny-town.render.line.boundary", packFloats(geo.lineBoundary)); err != nil {
		return err
	}
	if r.lineBoundaryReveal, err = newBuffer("tiny-town.render.line.boundary.reveal", packReveal(geo.lineBoundaryReveal, len(geo.lineBoundary)/(lineStride/4))); err != nil {
		return err
	}
	r.groundCount = uint32(len(geo.groundPos) / 3)
	r.lakeCount = uint32(len(geo.lakePos) / 3)
	r.lineInnerCount = uint32(len(geo.lineInner) / (lineStride / 4))
	r.lineBoundaryCount = uint32(len(geo.lineBoundary) / (lineStride / 4))
	return nil
}

// setLineView 落两组线的 LineU：颜色（线性空间）、相机前向（正交下的屏幕垂直基准）与半宽
// （半宽 = 0.5 像素的世界长度 = 0.5 / (pixelsPerUnit × zoom)）。
func (r *sceneRenderer) setLineView(dev *gpu.Device, colors lineColors, forward [3]float32, halfWidth float32) {
	encode := func(color [3]float64) []byte {
		data := make([]byte, lineUSize)
		putFloat32At(data, 0, float32(color[0]))
		putFloat32At(data, 4, float32(color[1]))
		putFloat32At(data, 8, float32(color[2]))
		putFloat32At(data, 12, 1)
		putFloat32At(data, 16, forward[0])
		putFloat32At(data, 20, forward[1])
		putFloat32At(data, 24, forward[2])
		putFloat32At(data, 28, halfWidth)
		return data
	}
	dev.WriteBuffer(r.lineInnerU, 0, encode(colors.inner))
	dev.WriteBuffer(r.lineBoundaryU, 0, encode(colors.boundary))
}

// draw 画一帧：中间目标里画地面 / 湖面 / 线，整屏编码到画布（画布先透明清屏）。
func (r *sceneRenderer) draw(frame *gpu.Frame, cam *scene3d.Camera, anim animState) error {
	r.frameDraws, r.frameTris = 0, 0 // 帧统计每帧清零
	width, height := frame.Size()
	if width <= 0 || height <= 0 {
		return nil
	}
	dev := frame.Device()
	r.cam.WriteCamera(cam)

	var data [animSize]byte
	putFloat32At(data[:], 0, float32(anim.time))
	putFloat32At(data[:], 4, float32(anim.seasonBlend))
	putFloat32At(data[:], 8, float32(anim.lakeFrozen))
	putFloat32At(data[:], 12, float32(anim.lakeSeed))
	for channel := 0; channel < 3; channel++ {
		putFloat32At(data[:], 16+channel*4, float32(anim.pairFrom[channel]))
		putFloat32At(data[:], 32+channel*4, float32(anim.pairTo[channel]))
		putFloat32At(data[:], 48+channel*4, float32(anim.dayTint[channel]))
	}
	putFloat32At(data[:], 64, float32(anim.reveal))
	dev.WriteBuffer(r.animBuf, 0, data[:])
	// 火光 uniform：tint.rgb = 昼夜火焰色、tint.a = 夜色（光池 / 门光跟它）
	dev.WriteBuffer(r.fireDrawBuf, 0, encodeDraw(nil, identityMat4,
		[4]float32{float32(anim.flameTint[0]), float32(anim.flameTint[1]), float32(anim.flameTint[2]), float32(anim.nightness)}))
	// 放置虚影 uniform：模型矩阵（悬停格 + 朝向）× 绿 / 红 tint
	if r.ghostVisible {
		dev.WriteBuffer(r.ghostDrawBuf, 0, encodeDraw(nil, r.ghostModel, r.ghostTint))
	}
	// 完工弹一下（P4.8）：成品本体 × 白 tint × 缩放模型矩阵（0.85→1）
	if r.popVisible {
		dev.WriteBuffer(r.popDrawBuf, 0, encodeDraw(nil, r.popModel, [4]float32{1, 1, 1, 1}))
	}

	// 换季只重写颜色缓冲：位置与逐顶点参数那整个缓冲不动（ADR-004 §1）——
	// 颜色脏写由 writeColors 处理（scene 按 colorPair.dirty 调）。

	// 中间目标随画布尺寸重建；自愈（纹理被关立即重建）+ 尺寸防抖（P4.9）：
	// 拖拽改窗时重分配按 100ms 节流（P4.2 遗留的「拖拽期 730 次重分配」收口），
	// 防抖期用旧尺寸画（画面轻微拉伸看不出来）；每帧仍无条件走这道自愈检查——
	// 帧回调里建的资源挂在帧回调 owner 上，surface 事件（切屏 / 窗口重建）会让 owner
	// 「再跑一遍」并执行清理（纹理被 Close），Resize 的早退条件是 t.Valid()，
	// 被关就整套重分配（引擎行为，已实证）。
	if r.hdr.ColorTexture() != nil && !r.hdr.ColorTexture().Valid() {
		log.Printf("tiny-town/render: HDR 目标纹理被清理（owner 再跑的清理钩子），自愈重建 %dx%d", width, height)
		r.hdrLastW, r.hdrLastH = 0, 0 // 强制这帧重建
	}
	if (uint32(width) != r.hdrLastW || uint32(height) != r.hdrLastH) &&
		(r.hdrLastW == 0 || time.Since(r.hdrResizeAt) >= hdrResizeMinInterval) {
		r.hdrLastW, r.hdrLastH, r.hdrResizeAt = uint32(width), uint32(height), time.Now()
		if err := r.hdr.Resize(dev, uint32(width), uint32(height)); err != nil {
			return err
		}
	}

	// 清屏：白天透明露页面底色；夜里 NIGHT_SKY 盖到 nightness 不透明（TS setClearColor）
	clear := core.RGBA(0x000000, 0)
	if anim.nightness > 0 {
		clear = core.RGBA(0x1e2a44, float32(anim.nightness))
	}
	pass := frame.BeginRenderPass(r.hdr.RenderPassDesc(clear, 1))
	pass.SetBindGroup(render3d.CameraGroup, r.cam.BindGroup())
	pass.SetBindGroup(1, r.animGroup)

	pass.SetPipeline(r.groundRevealPipeline)
	pass.SetBindGroup(2, r.whiteDrawGroup)
	pass.SetVertexBuffer(0, r.groundPos, 0)
	pass.SetVertexBuffer(1, r.groundColors, 0)
	pass.SetVertexBuffer(2, r.groundReveal, 0)
	r.drawCounted(pass, r.groundCount, 0)

	if r.lakeCount > 0 {
		pass.SetPipeline(r.lakePipeline)
		pass.SetBindGroup(2, r.whiteDrawGroup)
		pass.SetVertexBuffer(0, r.lakePos, 0)
		pass.SetVertexBuffer(1, r.lakeColors, 0)
		pass.SetVertexBuffer(2, r.lakeAttrs, 0)
		pass.SetVertexBuffer(3, r.lakeReveal, 0)
		r.drawCounted(pass, r.lakeCount, 0)
	}

	if r.lineInnerCount > 0 && r.lineInner != nil {
		pass.SetPipeline(r.linePipeline)
		pass.SetBindGroup(2, r.lineInnerGroup)
		pass.SetVertexBuffer(0, r.lineInner, 0)
		pass.SetVertexBuffer(1, r.lineInnerReveal, 0)
		r.drawCounted(pass, r.lineInnerCount, 0)
	}
	if r.lineBoundaryCount > 0 && r.lineBoundary != nil {
		pass.SetPipeline(r.linePipeline)
		pass.SetBindGroup(2, r.lineBoundaryGroup)
		pass.SetVertexBuffer(0, r.lineBoundary, 0)
		pass.SetVertexBuffer(1, r.lineBoundaryReveal, 0)
		r.drawCounted(pass, r.lineBoundaryCount, 0)
	}
	r.drawTerrainLayer(dev, pass, anim)
	if r.props != nil {
		r.drawProps(pass, r.props)
	}
	pass.End()

	// 整屏编码：不做色调映射、曝光 1、精确 sRGB（与 three 的 Output Color Transform 等价）
	encode := frame.BeginRenderPass(gpu.RenderPassDesc{Label: "tiny-town.render.encode"})
	encode.ClearColor(clear)
	if err := r.encodePass.DrawTarget(encode, dev, r.hdr, render3d.ToneMapOptions{
		Operator: render3d.ToneMapNone, Exposure: 1, Gamma: 0,
	}); err != nil {
		encode.End()
		return err
	}
	encode.End()
	frame.Submit()
	return nil
}

// writeColors 在换季脏了重写一份颜色缓冲（24B/顶点，now/next 交错）。
func (r *sceneRenderer) writeColors(dev *gpu.Device, pair *colorPair, buf *gpu.Buffer) {
	dev.WriteBuffer(buf, 0, packColors(pair))
	pair.dirty = false
}

// writeVillagerPoses 每帧落各村民的骨矩阵（12 mat4）与贴地影 tint：
// bones[i] 是列主序 mat4x4（与 WGSL 一致），index 11 = 根（影 / 推车用）。
// visible 控制逐人 draw 的显隐（在屋里 / 进屋的人画不出）。
func (r *sceneRenderer) writeVillagerPoses(dev *gpu.Device, bones [][12][16]float32, visible []bool, tint [4]float32) {
	r.writeFigurePoses(dev, r.props.villagerDraws, bones, visible, tint)
}

// writeCaravanPoses 每帧落商队人的骨矩阵（12 mat4，与村民同管线）。
func (r *sceneRenderer) writeCaravanPoses(dev *gpu.Device, bones [][12][16]float32, visible []bool, tint [4]float32) {
	r.writeFigurePoses(dev, r.props.caravanDraws, bones, visible, tint)
}

// writeFigurePoses 12 槽刚性蒙皮批的逐帧骨矩阵落盘（村民 / 商队人共用）。
func (r *sceneRenderer) writeFigurePoses(dev *gpu.Device, draws []villagerAnimDraw, bones [][12][16]float32, visible []bool, tint [4]float32) {
	if r.props == nil {
		return
	}
	var dst []byte
	for i, matrices := range bones {
		if i >= len(draws) {
			break
		}
		draw := &draws[i]
		if i < len(visible) {
			if visible[i] {
				draw.bodyCount, draw.shadowCount = draw.bodyFull, draw.shadowFull
			} else {
				draw.bodyCount, draw.shadowCount = 0, 0
			}
		}
		dst = dst[:0]
		for _, matrix := range matrices {
			for _, value := range matrix {
				dst = putFloat32(dst, value)
			}
		}
		for _, value := range tint {
			dst = putFloat32(dst, value)
		}
		dev.WriteBuffer(draw.uniform, 0, dst)
	}
}

// writeDonkeyPoses 每帧落各驴的骨矩阵（15 mat4：0 纯根 + 14 骨）与贴地影 tint。
func (r *sceneRenderer) writeDonkeyPoses(dev *gpu.Device, bones [][15][16]float32, visible []bool, tint [4]float32) {
	if r.props == nil {
		return
	}
	var dst []byte
	for i, matrices := range bones {
		if i >= len(r.props.donkeyDraws) {
			break
		}
		draw := &r.props.donkeyDraws[i]
		if i < len(visible) {
			if visible[i] {
				draw.bodyCount, draw.shadowCount = draw.bodyFull, draw.shadowFull
			} else {
				draw.bodyCount, draw.shadowCount = 0, 0
			}
		}
		dst = dst[:0]
		for _, matrix := range matrices {
			for _, value := range matrix {
				dst = putFloat32(dst, value)
			}
		}
		for _, value := range tint {
			dst = putFloat32(dst, value)
		}
		dev.WriteBuffer(draw.uniform, 0, dst)
	}
}

// writeSmokeLevels 每帧落各串烟的浓淡（tint.a）：model 不动，只写浓淡那一分量。
func (r *sceneRenderer) writeSmokeLevels(dev *gpu.Device, levels map[string]float64) {
	if r.props == nil {
		return
	}
	for key, smoke := range r.props.smokeDraws {
		level := levels[key]
		dev.WriteBuffer(smoke.buf, 0, encodeDraw(nil, smoke.model, [4]float32{1, 1, 1, float32(level)}))
	}
}

// smokeModel 是一串烟的摆位：火根锚平移 + 朝向旋转（列局部系几何不动）。
func smokeModel(column smokeColumn) [16]float32 {
	cos, sin := math.Cos(column.Yaw), math.Sin(column.Yaw)
	return [16]float32{
		float32(cos), 0, float32(sin), 0,
		0, 1, 0, 0,
		float32(-sin), 0, float32(cos), 0,
		float32(column.At[0]), float32(column.At[1]), float32(column.At[2]), 1,
	}
}

// —— P4.3 物件层批次（树 / 石 / 路 / 影）——

// propsGeometry 是物件层批次的 CPU 侧打包。验收「森林一个 batch」：
// 全部树实例进一份几何、一个 draw；石 / 路 / 两组影同理，共 5 个 draw 封顶。
type propsGeometry struct {
	treePos    []float32
	treeSway   []float32 // flex / phase / amp / rate（swayStride，静态）
	treeColors *colorPair
	rockPos    []float32
	rockColors *colorPair // 静态（now == next）
	roadPos    []float32
	roadColors *colorPair // 静态（now == next）
	treeShadow []float32  // 树影盘位置（y = nature.shadow.Y）
	rockShadow []float32  // 石影盘位置（y = rock.shadow.Y）
	// —— P4.5 村民（P4.5-2 刚性蒙皮：骨头局部几何 + 逐村民 draw 与骨矩阵）——
	villagerPos        []float32 // 骨头局部坐标（缩放后；世界位移在骨矩阵里）
	villagerColors     *colorPair
	villagerBone       []float32 // 逐顶点骨号（0..10 骨 / 11 根）
	villagerRanges     []villagerRange
	villagerShadowTint [4]float32
	// —— P4.5-3c 商队人（12 骨，走村民管线）+ 驮驴（15 槽独立批）——
	caravanPos    []float32
	caravanColors *colorPair
	caravanBone   []float32
	caravanRanges []villagerRange
	donkeyPos     []float32
	donkeyColors  *colorPair
	donkeyBone    []float32
	donkeyRanges  []villagerRange
	// —— P4.6 天气：云影（28 片一 draw）+ 降水（段顶点每帧重写）——
	cloudPos, cloudMeta, cloudLobe []float32
	cloudCount                     uint32
	rainAttr                       []float32 // pos+dir+side 交错（lineStride 同款）
	rainCount                      uint32
	// —— P4.6 田地：本体（CROP_WIND 风摆四件套）+ 贴地影 ——
	fieldPos, fieldColors, fieldFlex, fieldYaw []float32
	fieldShadowPos                             []float32
	// —— P4.6 纸屑：粒子方片（每帧 CPU 重写，走 ghost 管线 + 白 drawU）——
	confettiPos, confettiColors []float32
	confettiCount               uint32
	// —— P4.7 描边：选中环带 + 服务范围虚线（静态色面带）——
	ringPos, coveragePos []float32
	// 影的 draw uniform（颜色 × 透明度；线性空间 alpha 混合）。
	treeShadowTint [4]float32
	rockShadowTint [4]float32
	// —— P4.4 建筑通道（全部工地合并；本体烘顶点色，影同贴地软影）——
	bodyPos        []float32
	bodyColors     []float32 // 静态顶点色（swayWGSL 单色流）
	bodyFlex       []float32 // _FLAGFLEX（门帘柔度）
	bodyYaw        []float32
	bodyShadowPos  []float32
	bodyShadowTint [4]float32
	// —— P4.4-2 火光系统（火苗 / 光池 / 门光 / 旗）——
	flagPos, flagColors, flagFlex, flagYaw []float32
	flamePos, flameH, flameCore            []float32
	flameBase, flameYaw                    []float32
	doorPos, doorColors                    []float32
	glowPos, glowColors4                   []float32
	// —— P4.4-4 建造抖动 + 烟柱 ——
	shakePos, shakeColors, shakeFlex  []float32
	shakeYaw, shakeCenter, shakePhase []float32
	smokeColumns                      []smokeColumn
	smokeParts                        map[string]*buildingPart // 建筑 → 列局部系烟几何
}

// staticColorPair 是静态色的「双色缓冲」：now == next（换季 mix 结果不变）。
func staticColorPair(colors []float32) *colorPair {
	return &colorPair{now: colors, next: colors}
}

// villagerRange 一个村民在合并批次里的段（本体段 + 贴地影段）。
type villagerRange struct {
	bodyFirst, bodyCount     uint32
	shadowFirst, shadowCount uint32
}

// ghostBuffers 是一座建筑的虚影几何（模型空间成品本体，按建筑缓存）。
type ghostBuffers struct {
	pos, colors *gpu.Buffer
	count       uint32
}

// ensureGhost 缓存 / 建一座建筑的虚影几何（模型空间；摆位每帧走 draw uniform）。
func (r *sceneRenderer) ensureGhost(dev *gpu.Device, building string, pos, colors []float32) {
	if _, ok := r.ghosts[building]; ok {
		return
	}
	posBuf, err := dev.CreateBuffer(r.cx, gpu.BufferDesc{
		Label: "tiny-town.render.ghost." + building + ".pos", Size: uint64(len(pos) * 4),
		Usage: gpu.UsageVertex | gpu.UsageCopyDst, Data: packFloats(pos), Retained: true,
	})
	if err != nil {
		return
	}
	colorBuf, err := dev.CreateBuffer(r.cx, gpu.BufferDesc{
		Label: "tiny-town.render.ghost." + building + ".colors", Size: uint64(len(colors) * 4),
		Usage: gpu.UsageVertex | gpu.UsageCopyDst, Data: packFloats(colors), Retained: true,
	})
	if err != nil {
		return
	}
	r.ghosts[building] = &ghostBuffers{pos: posBuf, colors: colorBuf, count: uint32(len(pos) / 3)}
}

// propsBuffers 是物件层的 GPU 缓冲（重建时整组换掉）。
type propsBuffers struct {
	treePos, treeSway, treeColors                    *gpu.Buffer
	rockPos, rockColors                              *gpu.Buffer
	roadPos, roadColors                              *gpu.Buffer
	villagerPos, villagerColors, villagerBone        *gpu.Buffer
	villagerDraws                                    []villagerAnimDraw
	caravanPos, caravanColors, caravanBone           *gpu.Buffer
	caravanDraws                                     []villagerAnimDraw
	donkeyPos, donkeyColors, donkeyBone              *gpu.Buffer
	donkeyDraws                                      []villagerAnimDraw
	cloudPos, cloudMeta, cloudLobe                   *gpu.Buffer
	cloudU                                           *gpu.Buffer
	cloudGroup                                       *gpu.BindGroup
	maskTex                                          *gpu.Texture
	maskSamp                                         *gpu.Sampler
	cloudCount                                       uint32
	rainAttr                                         *gpu.Buffer
	rainU, snowU                                     *gpu.Buffer
	rainGroup, snowGroup                             *gpu.BindGroup
	rainCount, snowCount                             uint32
	fieldPos, fieldColors, fieldMeta                 *gpu.Buffer
	fieldShadowBuf                                   *gpu.Buffer
	fieldCount, fieldShadowCount                     uint32
	confettiPos, confettiColors                      *gpu.Buffer
	confettiVCount                                   uint32
	ringPos, ringColors, coveragePos, coverageColors *gpu.Buffer
	ringCount, coverageCount                         uint32
	haloAttr                                         *gpu.Buffer
	haloU                                            *gpu.Buffer
	haloGroup                                        *gpu.BindGroup
	haloTex                                          *gpu.Texture
	haloSamp                                         *gpu.Sampler
	haloVCount                                       uint32
	treeShadowBuf, rockShadowBuf                     *gpu.Buffer
	treeShadowU, rockShadowU                         *gpu.Buffer
	treeShadowGroup, rockShadowGroup                 *gpu.BindGroup
	bodyPos, bodyColors, bodyMeta                    *gpu.Buffer
	bodyShadowBuf                                    *gpu.Buffer
	bodyShadowU                                      *gpu.Buffer
	bodyShadowGroup                                  *gpu.BindGroup
	flagPos, flagColors, flagMeta                    *gpu.Buffer
	flamePos, flameMeta, flameBaseBuf, flameYawBuf   *gpu.Buffer
	doorPos, doorColors                              *gpu.Buffer
	glowPos, glowColors                              *gpu.Buffer
	shakePos, shakeColors, shakeMeta                 *gpu.Buffer
	shakeCenterBuf, shakePhaseBuf                    *gpu.Buffer
	smokeGeos                                        map[string]*smokeGeometry // 建筑 → 列局部系烟几何
	smokeDraws                                       map[string]*smokeDraw     // 站点 → 逐串 draw
	treeCount, rockCount, roadCount                  uint32
	treeShadowCount, rockShadowCount                 uint32
	bodyCount, bodyShadowCount                       uint32
	flagCount, flameCount                            uint32
	doorCount, glowCount                             uint32
	shakeCount                                       uint32
}

// smokeGeometry 是一座建筑的烟柱几何（列局部系：火根为原点，按建筑缓存）。
type smokeGeometry struct {
	pos, colors, smokeT *gpu.Buffer
	count               uint32
}

// smokeDraw 是一串烟的 draw 状态：几何（按建筑）+ 自己的 model / 浓淡 uniform。
type smokeDraw struct {
	geo   *smokeGeometry
	buf   *gpu.Buffer
	group *gpu.BindGroup
	model [16]float32
}

// villagerAnimDraw 一个村民的动画 draw：合并批次里的段 + 自己的骨矩阵 uniform。
// 本体与贴地影共用同一组 uniform（影走 bone 11 = 根）。
// bodyFull/shadowFull 是满额段长（显隐只把 bodyCount/shadowCount 归零再恢复）。
type villagerAnimDraw struct {
	bodyFirst, bodyCount     uint32
	shadowFirst, shadowCount uint32
	bodyFull, shadowFull     uint32
	uniform                  *gpu.Buffer
	group                    *gpu.BindGroup
}

// villagerUniformSize 是一个村民的骨矩阵 uniform 字节数：12 mat4 + tint vec4。
const villagerUniformSize = 12*64 + 16

// hdrResizeMinInterval 是 HDR 中间目标重分配的最小间隔（P4.9 防抖）：
// 拖拽改窗时每帧重分配太勤，节流到 100ms 一次；防抖期用旧尺寸画。
const hdrResizeMinInterval = 100 * time.Millisecond

// villagerBatchLogged 村民批形状日志的一次性开关（低频日志原则）。
var villagerBatchLogged bool

// drawCounted 记一笔 draw call 与三角形数再画（每秒帧统计日志用）。
func (r *sceneRenderer) drawCounted(pass *gpu.RenderPass, count, first uint32) {
	r.frameDraws++
	r.frameTris += uint64(count) / 3
	pass.Draw(count, first)
}

// setProps 上传物件层批次（旧的整组关掉）：树摆参数 / 位置静态，换季只重写树色。
// which 分节上传（secNature / secBody / secVillager）：只换脏的那几节，其余缓冲不动。
const (
	secNature = 1 << iota
	secBody
	secVillager
	secAll = secNature | secBody | secVillager
)

func (r *sceneRenderer) setProps(dev *gpu.Device, geo *propsGeometry, which int) error {
	if r.props == nil {
		r.props = &propsBuffers{}
	}
	p := r.props
	p.closeSection(which)
	newBuf := func(label string, data []byte) (*gpu.Buffer, error) {
		if len(data) == 0 {
			return nil, nil
		}
		return dev.CreateBuffer(r.cx, gpu.BufferDesc{
			Label: label, Size: uint64(len(data)), Usage: gpu.UsageVertex | gpu.UsageCopyDst, Data: data, Retained: true,
		})
	}
	newShadowU := func(label string, tint [4]float32) (*gpu.Buffer, *gpu.BindGroup, error) {
		buf, err := dev.CreateBuffer(r.cx, gpu.BufferDesc{
			Label: label, Size: drawSize, Usage: gpu.UsageUniform | gpu.UsageCopyDst,
			Data: encodeDraw(nil, identityMat4, tint), Retained: true,
		})
		if err != nil {
			return nil, nil, err
		}
		group, err := dev.CreateBindGroupDesc(r.cx, gpu.BindGroupDesc{
			Label: label + ".group", Layout: r.drawLayout,
			Entries: []gpu.BindGroupEntry{{Binding: 0, Buffer: buf, Size: drawSize}},
		})
		return buf, group, err
	}
	var err error
	if which&secNature != 0 {
		if p.treePos, err = newBuf("tiny-town.render.tree.pos", packFloats(geo.treePos)); err != nil {
			return err
		}
		if p.treeSway, err = newBuf("tiny-town.render.tree.sway", packFloats(geo.treeSway)); err != nil {
			return err
		}
		if p.treeColors, err = newBuf("tiny-town.render.tree.colors", packColors(geo.treeColors)); err != nil {
			return err
		}
		if p.rockPos, err = newBuf("tiny-town.render.rock.pos", packFloats(geo.rockPos)); err != nil {
			return err
		}
		if p.rockColors, err = newBuf("tiny-town.render.rock.colors", packColors(geo.rockColors)); err != nil {
			return err
		}
		if p.roadPos, err = newBuf("tiny-town.render.road.pos", packFloats(geo.roadPos)); err != nil {
			return err
		}
		if p.roadColors, err = newBuf("tiny-town.render.road.colors", packColors(geo.roadColors)); err != nil {
			return err
		}
	}
	if which&secVillager != 0 {
		if p.villagerPos, err = newBuf("tiny-town.render.villager.pos", packFloats(geo.villagerPos)); err != nil {
			return err
		}
		// 颜色走 plainColorBuffer（12B/顶点）：packFloats 而非 packColors（后者是换季双份 24B）。
		// 没村民时 villagerColors 可能是 nil（实机 nil 解引用 panic 的教训）。
		villagerColors := []float32(nil)
		if geo.villagerColors != nil {
			villagerColors = geo.villagerColors.now
		}
		if p.villagerColors, err = newBuf("tiny-town.render.villager.colors", packFloats(villagerColors)); err != nil {
			return err
		}
		if p.villagerBone, err = newBuf("tiny-town.render.villager.bone", packFloats(geo.villagerBone)); err != nil {
			return err
		}
		// 村民逐人一份骨矩阵 uniform（每帧写）；先给全零，首帧 pose 落地前不可见也无害
		p.villagerDraws = make([]villagerAnimDraw, len(geo.villagerRanges))
		if len(geo.villagerRanges) > 0 && !villagerBatchLogged {
			villagerBatchLogged = true // 低频日志：批次形状只报一次（重建不重报）
			log.Printf("tiny-town/render: 村民批 pos=%d colors=%d bone=%d 段=%d 首段body=[%d,%d) shadow=[%d,%d)",
				len(geo.villagerPos), len(geo.villagerColors.now), len(geo.villagerBone), len(geo.villagerRanges),
				geo.villagerRanges[0].bodyFirst, geo.villagerRanges[0].bodyCount,
				geo.villagerRanges[0].shadowFirst, geo.villagerRanges[0].shadowCount)
		}
		for i, vr := range geo.villagerRanges {
			uniform, err := dev.CreateBuffer(r.cx, gpu.BufferDesc{
				Label: fmt.Sprintf("tiny-town.render.villager.%d.u", i), Size: villagerUniformSize,
				Usage: gpu.UsageUniform | gpu.UsageCopyDst, Data: make([]byte, villagerUniformSize), Retained: true,
			})
			if err != nil {
				return err
			}
			group, err := dev.CreateBindGroupDesc(r.cx, gpu.BindGroupDesc{
				Label:   fmt.Sprintf("tiny-town.render.villager.%d.u.group", i),
				Layout:  r.drawLayout,
				Entries: []gpu.BindGroupEntry{{Binding: 0, Buffer: uniform, Size: villagerUniformSize}},
			})
			if err != nil {
				return err
			}
			p.villagerDraws[i] = villagerAnimDraw{
				bodyFirst: vr.bodyFirst, bodyCount: vr.bodyCount,
				shadowFirst: vr.shadowFirst, shadowCount: vr.shadowCount,
				bodyFull: vr.bodyCount, shadowFull: vr.shadowCount,
				uniform: uniform, group: group,
			}
		}
		// —— 商队人（12 骨，走村民管线）+ 驮驴（15 槽）：同流程建流 + 逐人 uniform ——
		if err := r.uploadFigureBatch(dev, "caravan", geo.caravanPos, geo.caravanColors, geo.caravanBone,
			geo.caravanRanges, villagerUniformSize, &p.caravanPos, &p.caravanColors, &p.caravanBone, &p.caravanDraws); err != nil {
			return err
		}
		if err := r.uploadFigureBatch(dev, "donkey", geo.donkeyPos, geo.donkeyColors, geo.donkeyBone,
			geo.donkeyRanges, donkeyUniformSize, &p.donkeyPos, &p.donkeyColors, &p.donkeyBone, &p.donkeyDraws); err != nil {
			return err
		}
	}
	if which&secBody != 0 {
		if p.bodyPos, err = newBuf("tiny-town.render.building.body", packFloats(geo.bodyPos)); err != nil {
			return err
		}
		if p.bodyColors, err = newBuf("tiny-town.render.building.body.colors", packFloats(geo.bodyColors)); err != nil {
			return err
		}
		if p.bodyMeta, err = newBuf("tiny-town.render.building.body.meta", packFloats(interleave2(geo.bodyFlex, geo.bodyYaw))); err != nil {
			return err
		}
		if p.bodyShadowBuf, err = newBuf("tiny-town.render.building.shadow", packFloats(geo.bodyShadowPos)); err != nil {
			return err
		}
		// 田地（P4.6）：本体风摆四件套 + 贴地影
		if p.fieldPos, err = newBuf("tiny-town.render.field.pos", packFloats(geo.fieldPos)); err != nil {
			return err
		}
		if p.fieldColors, err = newBuf("tiny-town.render.field.colors", packFloats(geo.fieldColors)); err != nil {
			return err
		}
		if p.fieldMeta, err = newBuf("tiny-town.render.field.meta", packFloats(interleave2(geo.fieldFlex, geo.fieldYaw))); err != nil {
			return err
		}
		if p.fieldShadowBuf, err = newBuf("tiny-town.render.field.shadow", packFloats(geo.fieldShadowPos)); err != nil {
			return err
		}
		// 描边 / 覆盖虚线（P4.7）：静态色面带（色值转线性，ground 管线乘昼夜色后统一编码）。
		// 色流必须走 packColors（24B/顶点 = 色 + 换季下一色双份）——ground 管线的
		// colorBuffer 布局就是双 vec3（colorStride）；用 packFloats（12B/顶点）时
		// 管线按 24B 跨步读，前一半顶点碰巧读到纯色、后一半读出缓冲尾外的垃圾内存，
		// 描边变「几段对、几段彩虹」且随内存内容时隐时现（P5.3 实测坑）。
		ringColor := fillSolidColor(geo.ringPos, linearTint(hexRGB(selectedColor)))
		coverageCol := fillSolidColor(geo.coveragePos, linearTint(hexRGB(coverageColor)))
		if p.ringPos, err = newBuf("tiny-town.render.ring.pos", packFloats(geo.ringPos)); err != nil {
			return err
		}
		if p.ringColors, err = newBuf("tiny-town.render.ring.colors", packColors(staticColorPair(ringColor))); err != nil {
			return err
		}
		if p.coveragePos, err = newBuf("tiny-town.render.coverage.pos", packFloats(geo.coveragePos)); err != nil {
			return err
		}
		if p.coverageColors, err = newBuf("tiny-town.render.coverage.colors", packColors(staticColorPair(coverageCol))); err != nil {
			return err
		}
		if p.flagPos, err = newBuf("tiny-town.render.flag.pos", packFloats(geo.flagPos)); err != nil {
			return err
		}
		if p.flagColors, err = newBuf("tiny-town.render.flag.colors", packFloats(geo.flagColors)); err != nil {
			return err
		}
		if p.flagMeta, err = newBuf("tiny-town.render.flag.meta", packFloats(interleave2(geo.flagFlex, geo.flagYaw))); err != nil {
			return err
		}
		if p.flamePos, err = newBuf("tiny-town.render.flame.pos", packFloats(geo.flamePos)); err != nil {
			return err
		}
		if p.flameMeta, err = newBuf("tiny-town.render.flame.meta", packFloats(interleave2(geo.flameH, geo.flameCore))); err != nil {
			return err
		}
		if p.flameBaseBuf, err = newBuf("tiny-town.render.flame.base", packFloats(geo.flameBase)); err != nil {
			return err
		}
		if p.flameYawBuf, err = newBuf("tiny-town.render.flame.yaw", packFloats(geo.flameYaw)); err != nil {
			return err
		}
		if p.doorPos, err = newBuf("tiny-town.render.door.pos", packFloats(geo.doorPos)); err != nil {
			return err
		}
		if p.doorColors, err = newBuf("tiny-town.render.door.colors", packFloats(geo.doorColors)); err != nil {
			return err
		}
		if p.glowPos, err = newBuf("tiny-town.render.glow.pos", packFloats(geo.glowPos)); err != nil {
			return err
		}
		if p.glowColors, err = newBuf("tiny-town.render.glow.colors", packFloats(geo.glowColors4)); err != nil {
			return err
		}
		if p.shakePos, err = newBuf("tiny-town.render.shake.pos", packFloats(geo.shakePos)); err != nil {
			return err
		}
		if p.shakeColors, err = newBuf("tiny-town.render.shake.colors", packFloats(geo.shakeColors)); err != nil {
			return err
		}
		if p.shakeMeta, err = newBuf("tiny-town.render.shake.meta", packFloats(interleave2(geo.shakeFlex, geo.shakeYaw))); err != nil {
			return err
		}
		if p.shakeCenterBuf, err = newBuf("tiny-town.render.shake.center", packFloats(geo.shakeCenter)); err != nil {
			return err
		}
		if p.shakePhaseBuf, err = newBuf("tiny-town.render.shake.phase", packFloats(geo.shakePhase)); err != nil {
			return err
		}
		// 烟柱：几何按建筑缓存（列局部系），逐串一份 model / 浓淡 uniform
		p.smokeGeos = map[string]*smokeGeometry{}
		p.smokeDraws = map[string]*smokeDraw{}
		for building, part := range geo.smokeParts {
			posBuf, err := dev.CreateBuffer(r.cx, gpu.BufferDesc{
				Label: "tiny-town.render.smoke." + building + ".pos", Size: uint64(len(part.pos) * 4),
				Usage: gpu.UsageVertex | gpu.UsageCopyDst, Data: packFloats(part.pos), Retained: true,
			})
			if err != nil {
				return err
			}
			colorBuf, err := dev.CreateBuffer(r.cx, gpu.BufferDesc{
				Label: "tiny-town.render.smoke." + building + ".colors", Size: uint64(len(part.colors) * 4),
				Usage: gpu.UsageVertex | gpu.UsageCopyDst, Data: packFloats(part.colors), Retained: true,
			})
			if err != nil {
				return err
			}
			tBuf, err := dev.CreateBuffer(r.cx, gpu.BufferDesc{
				Label: "tiny-town.render.smoke." + building + ".t", Size: uint64(len(part.smokeT) * 4),
				Usage: gpu.UsageVertex | gpu.UsageCopyDst, Data: packFloats(part.smokeT), Retained: true,
			})
			if err != nil {
				return err
			}
			p.smokeGeos[building] = &smokeGeometry{pos: posBuf, colors: colorBuf, smokeT: tBuf, count: uint32(len(part.pos) / 3)}
		}
		for _, column := range geo.smokeColumns {
			geometry, ok := p.smokeGeos[column.Building]
			if !ok {
				continue
			}
			buf, err := dev.CreateBuffer(r.cx, gpu.BufferDesc{
				Label: "tiny-town.render.smoke.u." + column.Key, Size: drawSize,
				Usage: gpu.UsageUniform | gpu.UsageCopyDst,
				Data:  encodeDraw(nil, smokeModel(column), [4]float32{1, 1, 1, 0}), Retained: true,
			})
			if err != nil {
				return err
			}
			group, err := dev.CreateBindGroupDesc(r.cx, gpu.BindGroupDesc{
				Label: "tiny-town.render.smoke.u." + column.Key + ".group", Layout: r.drawLayout,
				Entries: []gpu.BindGroupEntry{{Binding: 0, Buffer: buf, Size: drawSize}},
			})
			if err != nil {
				return err
			}
			p.smokeDraws[column.Key] = &smokeDraw{geo: geometry, buf: buf, group: group, model: smokeModel(column)}
		}
	}
	if which&secNature != 0 {
		if p.treeShadowBuf, err = newBuf("tiny-town.render.shadow.tree", packFloats(geo.treeShadow)); err != nil {
			return err
		}
		if p.rockShadowBuf, err = newBuf("tiny-town.render.shadow.rock", packFloats(geo.rockShadow)); err != nil {
			return err
		}
		if p.treeShadowU, p.treeShadowGroup, err = newShadowU("tiny-town.render.shadow.tree.u", geo.treeShadowTint); err != nil {
			return err
		}
		if p.rockShadowU, p.rockShadowGroup, err = newShadowU("tiny-town.render.shadow.rock.u", geo.rockShadowTint); err != nil {
			return err
		}
	}
	if which&secBody != 0 {
		if p.bodyShadowU, p.bodyShadowGroup, err = newShadowU("tiny-town.render.building.shadow.u", geo.bodyShadowTint); err != nil {
			return err
		}
	}
	p.treeCount = uint32(len(geo.treePos) / 3)
	p.rockCount = uint32(len(geo.rockPos) / 3)
	p.roadCount = uint32(len(geo.roadPos) / 3)
	p.treeShadowCount = uint32(len(geo.treeShadow) / 3)
	p.rockShadowCount = uint32(len(geo.rockShadow) / 3)
	p.bodyCount = uint32(len(geo.bodyPos) / 3)
	p.bodyShadowCount = uint32(len(geo.bodyShadowPos) / 3)
	p.fieldCount = uint32(len(geo.fieldPos) / 3)
	p.fieldShadowCount = uint32(len(geo.fieldShadowPos) / 3)
	p.ringCount = uint32(len(geo.ringPos) / 3)
	p.coverageCount = uint32(len(geo.coveragePos) / 3)
	p.flagCount = uint32(len(geo.flagPos) / 3)
	p.flameCount = uint32(len(geo.flamePos) / 3)
	p.doorCount = uint32(len(geo.doorPos) / 3)
	p.glowCount = uint32(len(geo.glowPos) / 3)
	p.shakeCount = uint32(len(geo.shakePos) / 3)
	r.props = p
	return nil
}

// draw 画物件层：不透明（路 → 石 → 树）先走，贴地影（alpha、不写深度）压轴。
func (r *sceneRenderer) drawProps(pass *gpu.RenderPass, p *propsBuffers) {
	if p.roadCount > 0 {
		pass.SetPipeline(r.groundPipeline)
		pass.SetBindGroup(2, r.whiteDrawGroup)
		pass.SetVertexBuffer(0, p.roadPos, 0)
		pass.SetVertexBuffer(1, p.roadColors, 0)
		r.drawCounted(pass, p.roadCount, 0)
	}
	if p.rockCount > 0 {
		pass.SetPipeline(r.groundPipeline)
		pass.SetBindGroup(2, r.whiteDrawGroup)
		pass.SetVertexBuffer(0, p.rockPos, 0)
		pass.SetVertexBuffer(1, p.rockColors, 0)
		r.drawCounted(pass, p.rockCount, 0)
	}
	// 描边 / 覆盖虚线（P4.7）：贴地面带（ground 管线：吃昼夜色）
	if p.ringCount > 0 {
		pass.SetPipeline(r.groundPipeline)
		pass.SetBindGroup(2, r.whiteDrawGroup)
		pass.SetVertexBuffer(0, p.ringPos, 0)
		pass.SetVertexBuffer(1, p.ringColors, 0)
		r.drawCounted(pass, p.ringCount, 0)
	}
	if p.coverageCount > 0 {
		pass.SetPipeline(r.groundPipeline)
		pass.SetBindGroup(2, r.whiteDrawGroup)
		pass.SetVertexBuffer(0, p.coveragePos, 0)
		pass.SetVertexBuffer(1, p.coverageColors, 0)
		r.drawCounted(pass, p.coverageCount, 0)
	}
	for _, v := range p.villagerDraws {
		if v.bodyCount > 0 {
			pass.SetPipeline(r.villagerPipeline)
			pass.SetBindGroup(2, v.group)
			pass.SetVertexBuffer(0, p.villagerPos, 0)
			pass.SetVertexBuffer(1, p.villagerColors, 0)
			pass.SetVertexBuffer(2, p.villagerBone, 0)
			r.drawCounted(pass, v.bodyCount, v.bodyFirst)
		}
		if v.shadowCount > 0 {
			// 贴地影：同一组骨矩阵（bone 11 = 根），与建筑影同款着色
			pass.SetPipeline(r.villagerShadowPipeline)
			pass.SetBindGroup(2, v.group)
			pass.SetVertexBuffer(0, p.villagerPos, 0)
			pass.SetVertexBuffer(1, p.villagerColors, 0)
			pass.SetVertexBuffer(2, p.villagerBone, 0)
			r.drawCounted(pass, v.shadowCount, v.shadowFirst)
		}
	}
	// 商队人（12 骨，与村民同管线）
	for _, v := range p.caravanDraws {
		if v.bodyCount > 0 {
			pass.SetPipeline(r.villagerPipeline)
			pass.SetBindGroup(2, v.group)
			pass.SetVertexBuffer(0, p.caravanPos, 0)
			pass.SetVertexBuffer(1, p.caravanColors, 0)
			pass.SetVertexBuffer(2, p.caravanBone, 0)
			r.drawCounted(pass, v.bodyCount, v.bodyFirst)
		}
		if v.shadowCount > 0 {
			pass.SetPipeline(r.villagerShadowPipeline)
			pass.SetBindGroup(2, v.group)
			pass.SetVertexBuffer(0, p.caravanPos, 0)
			pass.SetVertexBuffer(1, p.caravanColors, 0)
			pass.SetVertexBuffer(2, p.caravanBone, 0)
			r.drawCounted(pass, v.shadowCount, v.shadowFirst)
		}
	}
	// 驮驴（15 槽独立管线）
	for _, v := range p.donkeyDraws {
		if v.bodyCount > 0 {
			pass.SetPipeline(r.donkeyPipeline)
			pass.SetBindGroup(2, v.group)
			pass.SetVertexBuffer(0, p.donkeyPos, 0)
			pass.SetVertexBuffer(1, p.donkeyColors, 0)
			pass.SetVertexBuffer(2, p.donkeyBone, 0)
			r.drawCounted(pass, v.bodyCount, v.bodyFirst)
		}
		if v.shadowCount > 0 {
			pass.SetPipeline(r.donkeyShadowPipeline)
			pass.SetBindGroup(2, v.group)
			pass.SetVertexBuffer(0, p.donkeyPos, 0)
			pass.SetVertexBuffer(1, p.donkeyColors, 0)
			pass.SetVertexBuffer(2, p.donkeyBone, 0)
			r.drawCounted(pass, v.shadowCount, v.shadowFirst)
		}
	}
	if p.bodyCount > 0 {
		pass.SetPipeline(r.bodyPipeline)
		pass.SetBindGroup(2, r.whiteDrawGroup)
		pass.SetVertexBuffer(0, p.bodyPos, 0)
		pass.SetVertexBuffer(1, p.bodyColors, 0)
		pass.SetVertexBuffer(2, p.bodyMeta, 0)
		r.drawCounted(pass, p.bodyCount, 0)
	}
	if p.flagCount > 0 {
		pass.SetPipeline(r.flagPipeline)
		pass.SetBindGroup(2, r.whiteDrawGroup)
		pass.SetVertexBuffer(0, p.flagPos, 0)
		pass.SetVertexBuffer(1, p.flagColors, 0)
		pass.SetVertexBuffer(2, p.flagMeta, 0)
		r.drawCounted(pass, p.flagCount, 0)
	}
	if p.shakeCount > 0 {
		pass.SetPipeline(r.shakePipeline)
		pass.SetBindGroup(2, r.whiteDrawGroup)
		pass.SetVertexBuffer(0, p.shakePos, 0)
		pass.SetVertexBuffer(1, p.shakeColors, 0)
		pass.SetVertexBuffer(2, p.shakeMeta, 0)
		pass.SetVertexBuffer(3, p.shakeCenterBuf, 0)
		pass.SetVertexBuffer(4, p.shakePhaseBuf, 0)
		r.drawCounted(pass, p.shakeCount, 0)
	}
	if p.treeCount > 0 {
		pass.SetPipeline(r.treePipeline)
		pass.SetBindGroup(2, r.whiteDrawGroup)
		pass.SetVertexBuffer(0, p.treePos, 0)
		pass.SetVertexBuffer(1, p.treeColors, 0)
		pass.SetVertexBuffer(2, p.treeSway, 0)
		r.drawCounted(pass, p.treeCount, 0)
	}
	if p.treeShadowCount > 0 {
		pass.SetPipeline(r.shadowPipeline)
		pass.SetBindGroup(2, p.treeShadowGroup)
		pass.SetVertexBuffer(0, p.treeShadowBuf, 0)
		r.drawCounted(pass, p.treeShadowCount, 0)
	}
	if p.rockShadowCount > 0 {
		pass.SetPipeline(r.shadowPipeline)
		pass.SetBindGroup(2, p.rockShadowGroup)
		pass.SetVertexBuffer(0, p.rockShadowBuf, 0)
		r.drawCounted(pass, p.rockShadowCount, 0)
	}
	if p.bodyShadowCount > 0 {
		pass.SetPipeline(r.shadowPipeline)
		pass.SetBindGroup(2, p.bodyShadowGroup)
		pass.SetVertexBuffer(0, p.bodyShadowBuf, 0)
		r.drawCounted(pass, p.bodyShadowCount, 0)
	}
	// 田地（P4.6）：作物风摆本体 + 贴地影（与建筑影同 tint）
	if p.fieldCount > 0 {
		pass.SetPipeline(r.cropPipeline)
		pass.SetBindGroup(2, r.whiteDrawGroup)
		pass.SetVertexBuffer(0, p.fieldPos, 0)
		pass.SetVertexBuffer(1, p.fieldColors, 0)
		pass.SetVertexBuffer(2, p.fieldMeta, 0)
		r.drawCounted(pass, p.fieldCount, 0)
	}
	if p.fieldShadowCount > 0 {
		pass.SetPipeline(r.shadowPipeline)
		pass.SetBindGroup(2, p.bodyShadowGroup)
		pass.SetVertexBuffer(0, p.fieldShadowBuf, 0)
		r.drawCounted(pass, p.fieldShadowCount, 0)
	}
	// 火光三件套（透明不写深度）：火苗在下、加色的光池与门光叠在上
	if p.flameCount > 0 {
		pass.SetPipeline(r.flamePipeline)
		pass.SetBindGroup(2, r.fireDrawGroup)
		pass.SetVertexBuffer(0, p.flamePos, 0)
		pass.SetVertexBuffer(1, p.flameMeta, 0)
		pass.SetVertexBuffer(2, p.flameBaseBuf, 0)
		pass.SetVertexBuffer(3, p.flameYawBuf, 0)
		r.drawCounted(pass, p.flameCount, 0)
	}
	if p.doorCount > 0 {
		pass.SetPipeline(r.doorPipeline)
		pass.SetBindGroup(2, r.fireDrawGroup)
		pass.SetVertexBuffer(0, p.doorPos, 0)
		pass.SetVertexBuffer(1, p.doorColors, 0)
		r.drawCounted(pass, p.doorCount, 0)
	}
	if p.glowCount > 0 {
		pass.SetPipeline(r.poolPipeline)
		pass.SetBindGroup(2, r.fireDrawGroup)
		pass.SetVertexBuffer(0, p.glowPos, 0)
		pass.SetVertexBuffer(1, p.glowColors, 0)
		r.drawCounted(pass, p.glowCount, 0)
	}
	// 火堆光晕贴片（P4.8）：加色、不写深度，压在火光之上
	r.drawHalo(pass, p)
	// 烟柱（透明不写深度，逐串浓淡）：火光之上、虚影之下
	for _, smoke := range p.smokeDraws {
		pass.SetPipeline(r.smokePipeline)
		pass.SetBindGroup(2, smoke.group)
		pass.SetVertexBuffer(0, smoke.geo.pos, 0)
		pass.SetVertexBuffer(1, smoke.geo.colors, 0)
		pass.SetVertexBuffer(2, smoke.geo.smokeT, 0)
		r.drawCounted(pass, smoke.geo.count, 0)
	}
	// 放置虚影（TS renderOrder 2）：半透明预览
	if r.ghostVisible {
		if ghost := r.ghosts[r.ghostBuilding]; ghost != nil {
			pass.SetPipeline(r.ghostPipeline)
			pass.SetBindGroup(2, r.ghostDrawGroup)
			pass.SetVertexBuffer(0, ghost.pos, 0)
			pass.SetVertexBuffer(1, ghost.colors, 0)
			r.drawCounted(pass, ghost.count, 0)
		}
	}
	// 天气压轴（TS renderOrder 10/20）：云影盖树顶（关深度测试）、降水在最上
	r.drawWeather(pass, p)
}

// close 关掉整组缓冲（重建前调）。
func (p *propsBuffers) close() { p.closeSection(secAll) }

// closeSection 关掉指定节的缓冲（重建前先关自己的那几节，其余缓冲不动）。
func (p *propsBuffers) closeSection(which int) {
	if which&secNature != 0 {
		for _, buf := range []*gpu.Buffer{
			p.treePos, p.treeSway, p.treeColors,
			p.rockPos, p.rockColors,
			p.roadPos, p.roadColors,
			p.treeShadowBuf, p.rockShadowBuf,
			p.treeShadowU, p.rockShadowU,
		} {
			if buf != nil {
				_ = buf.Close()
			}
		}
		p.treePos, p.treeSway, p.treeColors = nil, nil, nil
		p.rockPos, p.rockColors = nil, nil
		p.roadPos, p.roadColors = nil, nil
		p.treeShadowBuf, p.rockShadowBuf = nil, nil
		p.treeShadowU, p.rockShadowU = nil, nil
	}
	if which&secBody != 0 {
		for _, buf := range []*gpu.Buffer{
			p.bodyPos, p.bodyColors, p.bodyMeta, p.bodyShadowBuf, p.bodyShadowU,
			p.fieldPos, p.fieldColors, p.fieldMeta, p.fieldShadowBuf,
			p.ringPos, p.ringColors, p.coveragePos, p.coverageColors,
			p.flagPos, p.flagColors, p.flagMeta,
			p.flamePos, p.flameMeta, p.flameBaseBuf, p.flameYawBuf,
			p.doorPos, p.doorColors, p.glowPos, p.glowColors,
			p.shakePos, p.shakeColors, p.shakeMeta, p.shakeCenterBuf, p.shakePhaseBuf,
		} {
			if buf != nil {
				_ = buf.Close()
			}
		}
		p.bodyPos, p.bodyColors, p.bodyMeta, p.bodyShadowBuf, p.bodyShadowU = nil, nil, nil, nil, nil
		p.fieldPos, p.fieldColors, p.fieldMeta, p.fieldShadowBuf = nil, nil, nil, nil
		p.fieldCount, p.fieldShadowCount = 0, 0
		p.ringPos, p.ringColors, p.coveragePos, p.coverageColors = nil, nil, nil, nil
		p.ringCount, p.coverageCount = 0, 0
		p.flagPos, p.flagColors, p.flagMeta = nil, nil, nil
		p.flamePos, p.flameMeta, p.flameBaseBuf, p.flameYawBuf = nil, nil, nil, nil
		p.doorPos, p.doorColors, p.glowPos, p.glowColors = nil, nil, nil, nil
		p.shakePos, p.shakeColors, p.shakeMeta, p.shakeCenterBuf, p.shakePhaseBuf = nil, nil, nil, nil, nil
		for _, geometry := range p.smokeGeos {
			_ = geometry.pos.Close()
			_ = geometry.colors.Close()
			_ = geometry.smokeT.Close()
		}
		for _, smoke := range p.smokeDraws {
			_ = smoke.buf.Close()
		}
		p.smokeGeos, p.smokeDraws = nil, nil
	}
	if which&secVillager != 0 {
		for _, buf := range []*gpu.Buffer{p.villagerPos, p.villagerColors, p.villagerBone} {
			if buf != nil {
				_ = buf.Close()
			}
		}
		p.villagerPos, p.villagerColors, p.villagerBone = nil, nil, nil
		for _, v := range p.villagerDraws {
			_ = v.uniform.Close()
		}
		p.villagerDraws = nil
		for _, buf := range []*gpu.Buffer{p.caravanPos, p.caravanColors, p.caravanBone,
			p.donkeyPos, p.donkeyColors, p.donkeyBone} {
			if buf != nil {
				_ = buf.Close()
			}
		}
		p.caravanPos, p.caravanColors, p.caravanBone = nil, nil, nil
		p.donkeyPos, p.donkeyColors, p.donkeyBone = nil, nil, nil
		for _, v := range p.caravanDraws {
			_ = v.uniform.Close()
		}
		for _, v := range p.donkeyDraws {
			_ = v.uniform.Close()
		}
		p.caravanDraws, p.donkeyDraws = nil, nil
	}
}

// uploadFigureBatch 一套刚性蒙皮批的上传：合并流三件 + 逐段 draw 与骨矩阵 uniform。
// 商队人（12 槽 uniform）与驴（15 槽）共用这一个流程。
func (r *sceneRenderer) uploadFigureBatch(dev *gpu.Device, label string,
	pos []float32, colors *colorPair, bone []float32, ranges []villagerRange, uniformSize uint64,
	posOut, colorsOut, boneOut **gpu.Buffer, drawsOut *[]villagerAnimDraw) error {
	newBuf := func(name string, data []byte) (*gpu.Buffer, error) {
		if len(data) == 0 {
			return nil, nil
		}
		return dev.CreateBuffer(r.cx, gpu.BufferDesc{
			Label: name, Size: uint64(len(data)), Usage: gpu.UsageVertex | gpu.UsageCopyDst, Data: data, Retained: true,
		})
	}
	var err error
	if *posOut, err = newBuf("tiny-town.render."+label+".pos", packFloats(pos)); err != nil {
		return err
	}
	colorData := []float32(nil)
	if colors != nil {
		colorData = colors.now
	}
	if *colorsOut, err = newBuf("tiny-town.render."+label+".colors", packFloats(colorData)); err != nil {
		return err
	}
	if *boneOut, err = newBuf("tiny-town.render."+label+".bone", packFloats(bone)); err != nil {
		return err
	}
	*drawsOut = make([]villagerAnimDraw, len(ranges))
	for i, vr := range ranges {
		uniform, err := dev.CreateBuffer(r.cx, gpu.BufferDesc{
			Label: fmt.Sprintf("tiny-town.render.%s.%d.u", label, i), Size: uniformSize,
			Usage: gpu.UsageUniform | gpu.UsageCopyDst, Data: make([]byte, uniformSize), Retained: true,
		})
		if err != nil {
			return err
		}
		group, err := dev.CreateBindGroupDesc(r.cx, gpu.BindGroupDesc{
			Label:   fmt.Sprintf("tiny-town.render.%s.%d.u.group", label, i),
			Layout:  r.drawLayout,
			Entries: []gpu.BindGroupEntry{{Binding: 0, Buffer: uniform, Size: uniformSize}},
		})
		if err != nil {
			return err
		}
		(*drawsOut)[i] = villagerAnimDraw{
			bodyFirst: vr.bodyFirst, bodyCount: vr.bodyCount,
			shadowFirst: vr.shadowFirst, shadowCount: vr.shadowCount,
			bodyFull: vr.bodyCount, shadowFull: vr.shadowCount,
			uniform: uniform, group: group,
		}
	}
	return nil
}

// —— 顶点数据打包 ——

func putFloat32(dst []byte, value float32) []byte {
	var raw [4]byte
	binary.LittleEndian.PutUint32(raw[:], math.Float32bits(value))
	return append(dst, raw[:]...)
}

func putFloat32At(dst []byte, offset int, value float32) {
	binary.LittleEndian.PutUint32(dst[offset:], math.Float32bits(value))
}

func packFloats(values []float32) []byte {
	out := make([]byte, 0, len(values)*4)
	for _, value := range values {
		out = putFloat32(out, value)
	}
	return out
}

// interleave2 把两份逐顶点标量交错成一份流（swayMeta / flameMeta 的布局）。
func interleave2(a, b []float32) []float32 {
	out := make([]float32, 0, len(a)*2)
	for index := range a {
		out = append(out, a[index], b[index])
	}
	return out
}

// packColors 打包两份顶点色（24B/顶点）；pair 为 nil 时交回空（通道缺席）。
func packColors(pair *colorPair) []byte {
	if pair == nil {
		return nil
	}
	vertices := len(pair.now) / 3
	out := make([]byte, 0, vertices*colorStride)
	for vertex := 0; vertex < vertices; vertex++ {
		for channel := 0; channel < 3; channel++ {
			out = putFloat32(out, pair.now[vertex*3+channel])
		}
		for channel := 0; channel < 3; channel++ {
			out = putFloat32(out, pair.next[vertex*3+channel])
		}
	}
	return out
}

// encodeDraw 写 group(2) 的 per-draw uniform：model 矩阵 + tint（列主序）。
func encodeDraw(dst []byte, model [16]float32, tint [4]float32) []byte {
	dst = dst[:0]
	for _, value := range model {
		dst = putFloat32(dst, value)
	}
	for _, value := range tint {
		dst = putFloat32(dst, value)
	}
	return dst
}

// identityMat4 是单位矩阵（批次都是世界坐标烘焙的几何，model 恒等）。
var identityMat4 = [16]float32{1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1}
