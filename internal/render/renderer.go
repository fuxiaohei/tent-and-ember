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

	"github.com/nsgo-dev/game/pkg/render3d"
	"github.com/nsgo-dev/game/pkg/scene3d"
	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/gpu"
)

const (
	// animSize 是 group(1) uniform 的字节数：time / season_blend / lake_frozen / lake_seed
	// + pair_from(3+pad) + pair_to(3+pad)（shaders.go 的 Anim）。
	animSize = 48
	// drawSize 是 group(2) per-draw uniform 的字节数：model mat4 + tint vec4（地面 / 湖面）。
	drawSize = 80
	// lineUSize 是线的 group(2) uniform 字节数：tint vec4 + forward vec3 + half_width。
	lineUSize = 32

	posStride      = 12 // vec3
	colorStride    = 24 // vec3 color + vec3 color_next
	lakeAttrStride = 16 // shimmerPhase / shimmerRate / flipPhase / flipRate
	lineStride     = 28 // vec3 pos + vec3 dir + f32 side
)

// groundGeometry 是地面层的静态几何（CPU 侧打包好，setup 时一次性上传）。
type groundGeometry struct {
	groundPos    []float32 // 地面填充位置（y = 0）
	groundColors *colorPair
	lakePos      []float32 // 湖面位置（与 groundPos 同式）
	lakeAttrs    []float32 // 湖面逐顶点参数（shimmer/flip 相位与频率，lakeAttrStride）
	lakeColors   *colorPair
	lineInner    []float32 // 内部网格线面带（lineStride）
	lineBoundary []float32 // 地图轮廓面带
}

// animState 是每帧写进 group(1) 的动态值（场景状态的 GPU 面）。
type animState struct {
	time        float64
	seasonBlend float64
	lakeFrozen  float64
	lakeSeed    float64 // seed * 0.013（CPU 按 TS 同式算好，见 shaders.go）
	pairFrom    [3]float64
	pairTo      [3]float64
}

// lineColors 是两组线的颜色（线性空间；TS 内联色 × 昼夜色调，P4.6 接色调）。
type lineColors struct {
	inner    [3]float64
	boundary [3]float64
}

// sceneRenderer 是地面层的 GPU 资源与绘制。
type sceneRenderer struct {
	cam        *render3d.CameraBuffer
	hdr        *render3d.HDRTarget
	encodePass *render3d.ToneMapPass

	groundPipeline, lakePipeline, linePipeline *gpu.Pipeline

	animBuf   *gpu.Buffer
	animGroup *gpu.BindGroup
	// draw 组：地面 / 湖面共用「单位变换 + 白 tint」；两组线各有 LineU（色 + 前向 + 半宽）。
	whiteDrawBuf                      *gpu.Buffer
	whiteDrawGroup                    *gpu.BindGroup
	lineInnerU, lineBoundaryU         *gpu.Buffer
	lineInnerGroup, lineBoundaryGroup *gpu.BindGroup

	groundPos, groundColors, lakePos, lakeAttrs, lakeColors, lineInner, lineBoundary *gpu.Buffer
	groundCount, lakeCount, lineInnerCount, lineBoundaryCount                        uint32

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
	identity := [16]float32{1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1}
	if r.whiteDrawBuf, err = newUniform("tiny-town.render.draw.white", drawSize, encodeDraw(nil, identity, [4]float32{1, 1, 1, 1})); err != nil {
		return nil, err
	}
	if r.whiteDrawGroup, err = uniformGroup("tiny-town.render.draw.white.group", drawLayout, r.whiteDrawBuf, drawSize); err != nil {
		return nil, err
	}

	// —— 中间目标 + 编码 pass（ADR-004 §3）——
	samples := 1
	if dev.Features().MSAA4x {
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
	build := func(name, src string, buffers []gpu.VertexBufferLayout, groupLayouts []*gpu.BindGroupLayout, depthWrite bool) (*gpu.Pipeline, error) {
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
			Targets:       []gpu.ColorTargetState{{Format: r.hdr.Format(), Blend: gpu.BlendOpaque()}},
			SampleCount:   r.hdr.SampleCount(),
			DepthStencil: &gpu.DepthStencilState{
				Format: gpu.FormatDepth24Plus, DepthWrite: depthWrite, DepthCompare: gpu.CompareLess,
			},
			Retained: true,
		})
	}
	if r.groundPipeline, err = build("ground", shaderWithEncode(groundWGSL, encode),
		[]gpu.VertexBufferLayout{posBuffer, colorBuffer}, layouts, true); err != nil {
		return nil, err
	}
	if r.lakePipeline, err = build("lake", shaderWithEncode(lakeWGSL, encode),
		[]gpu.VertexBufferLayout{posBuffer, colorBuffer, lakeAttrBuffer}, layouts, true); err != nil {
		return nil, err
	}
	// 线：屏幕恒定 1px 的面带，不写深度（TS LineBasicMaterial depthWrite 关掉，不与地面抢深度）
	if r.linePipeline, err = build("line", shaderWithEncode(lineWGSL, encode),
		[]gpu.VertexBufferLayout{lineAttrBuffer}, lineLayouts, false); err != nil {
		return nil, err
	}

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
	if r.lakePos, err = newBuffer("tiny-town.render.lake.pos", packFloats(geo.lakePos)); err != nil {
		return nil, err
	}
	if r.lakeAttrs, err = newBuffer("tiny-town.render.lake.attrs", packFloats(geo.lakeAttrs)); err != nil {
		return nil, err
	}
	if r.lakeColors, err = newBuffer("tiny-town.render.lake.colors", packColors(geo.lakeColors)); err != nil {
		return nil, err
	}
	if r.lineInner, err = newBuffer("tiny-town.render.line.inner", packFloats(geo.lineInner)); err != nil {
		return nil, err
	}
	if r.lineBoundary, err = newBuffer("tiny-town.render.line.boundary", packFloats(geo.lineBoundary)); err != nil {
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
	}
	dev.WriteBuffer(r.animBuf, 0, data[:])

	// 换季只重写颜色缓冲：位置与逐顶点参数那整个缓冲不动（ADR-004 §1）——
	// 颜色脏写由 writeColors 处理（scene 按 colorPair.dirty 调）。

	// 中间目标随画布尺寸重建；**每帧无条件调**（HDRTarget.Resize 在尺寸未变且纹理有效时
	// 直接返回）——这是自愈关键：帧回调里建的资源挂在帧回调 owner 上，surface 事件
	// （切屏 / 窗口重建）会让 owner「再跑一遍」并执行清理（纹理被 Close），
	// Resize 的早退条件是 t.Valid()，纹理被关就整套重分配（引擎行为，已实证）。
	if r.hdr.ColorTexture() != nil && !r.hdr.ColorTexture().Valid() {
		log.Printf("tiny-town/render: HDR 目标纹理被清理（owner 再跑的清理钩子），自愈重建 %dx%d", width, height)
	}
	if err := r.hdr.Resize(dev, uint32(width), uint32(height)); err != nil {
		return err
	}

	clear := core.RGBA(0x000000, 0)
	pass := frame.BeginRenderPass(r.hdr.RenderPassDesc(clear, 1))
	pass.SetBindGroup(render3d.CameraGroup, r.cam.BindGroup())
	pass.SetBindGroup(1, r.animGroup)

	pass.SetPipeline(r.groundPipeline)
	pass.SetBindGroup(2, r.whiteDrawGroup)
	pass.SetVertexBuffer(0, r.groundPos, 0)
	pass.SetVertexBuffer(1, r.groundColors, 0)
	pass.Draw(r.groundCount, 0)

	if r.lakeCount > 0 {
		pass.SetPipeline(r.lakePipeline)
		pass.SetBindGroup(2, r.whiteDrawGroup)
		pass.SetVertexBuffer(0, r.lakePos, 0)
		pass.SetVertexBuffer(1, r.lakeColors, 0)
		pass.SetVertexBuffer(2, r.lakeAttrs, 0)
		pass.Draw(r.lakeCount, 0)
	}

	if r.lineInnerCount > 0 && r.lineInner != nil {
		pass.SetPipeline(r.linePipeline)
		pass.SetBindGroup(2, r.lineInnerGroup)
		pass.SetVertexBuffer(0, r.lineInner, 0)
		pass.Draw(r.lineInnerCount, 0)
	}
	if r.lineBoundaryCount > 0 && r.lineBoundary != nil {
		pass.SetPipeline(r.linePipeline)
		pass.SetBindGroup(2, r.lineBoundaryGroup)
		pass.SetVertexBuffer(0, r.lineBoundary, 0)
		pass.Draw(r.lineBoundaryCount, 0)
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

// packColors 打包两份顶点色（24B/顶点）。
func packColors(pair *colorPair) []byte {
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
