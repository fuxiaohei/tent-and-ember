package main

// P3.3 spike 渲染器：地面填充 + 贴地影 + 树，三条管线共用相机（group 0）、anim（group 1）与
// draw（group 2）三组 uniform。颜色缓冲与几何缓冲分开，换季只重写颜色那一份。

import (
	"encoding/binary"
	"fmt"
	"math"

	"github.com/nsgo-dev/game/pkg/math3d"
	"github.com/nsgo-dev/game/pkg/render3d"
	"github.com/nsgo-dev/game/pkg/scene3d"
	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/gpu"

	"tiny-town-go/internal/sim"
)

const (
	animSize = 16 // time, season_blend, lake_frozen, pad
	drawSize = 80 // mat4 model + vec4 tint

	posStride      = 12 // vec3
	colorStride    = 24 // vec3 color + vec3 color_next
	treeGeomStride = 28 // vec3 pos + flex + phase + amp + rate
)

type seasonRenderer struct {
	assets  *assets
	palette *terrainPalette
	batch   *treeBatch
	fade    *seasonFade

	cam *render3d.CameraBuffer
	// direct 组直接画到画布（片元里编码 sRGB，透明层在 gamma 空间混合）；
	// linear 组画进 RGBA16Float 中间目标（透明层在线性空间混合），再由 encodePass 整屏编码。
	direct     layerPipelines
	linear     layerPipelines
	linearPath bool
	hdr        *render3d.HDRTarget
	encodePass *render3d.ToneMapPass
	// MSAA 4×：同一套管线按 4 采样再建一组（管线的采样数必须与 pass 一致），中间目标带 resolve。
	// 缺省开（与 tiny-town 的 `antialias: true` 对齐）；只有做像素对照基线时才关。
	msaa       bool
	hdrMSAA    *render3d.HDRTarget
	linearMSAA layerPipelines
	// msaaSupported 是设备报不报 MSAA4x（软件 GPU 可能不报，测出来给日志）。
	msaaSupported bool

	animBuf      *gpu.Buffer
	animGroup    *gpu.BindGroup
	drawBuf      *gpu.Buffer
	drawGroup    *gpu.BindGroup
	shadowBuf    *gpu.Buffer
	shadowGroup  *gpu.BindGroup
	treeGeom     *gpu.Buffer
	treeColors   *gpu.Buffer
	groundGeom   *gpu.Buffer
	groundColors *gpu.Buffer
	shadowGeom   *gpu.Buffer

	treeCount, groundCount, shadowCount uint32

	treePair   *colorPair
	groundPair *colorPair

	// time 是场景动画时钟（树摆）；截图时固定为 0。
	time float64
	// targetFormat 是中间目标的实际格式（日志用：不支持 half-float 的设备会退回 8 位线性）。
	targetFormat gpu.TextureFormat
	// setupErr 是 setup / draw 的失败原因（测试读它）。
	setupErr error
	// hideTrees 只画地面（单独验地面换季色时用）。
	hideTrees bool
	frames    int
}

func (r *seasonRenderer) ready() bool {
	return r.direct.ready() && r.linear.ready() && (!r.msaaSupported || r.linearMSAA.ready())
}

func uniformLayout(cx *core.Scope, dev *gpu.Device, label string) (*gpu.BindGroupLayout, error) {
	return dev.CreateBindGroupLayoutDesc(cx, gpu.BindGroupLayoutDesc{
		Label: label,
		Entries: []gpu.BindGroupLayoutEntry{{
			Binding:    0,
			Visibility: gpu.StageVertex | gpu.StageFragment,
			Type:       gpu.BindingUniform,
		}},
	})
}

func uniformGroup(cx *core.Scope, dev *gpu.Device, label string, layout *gpu.BindGroupLayout, buf *gpu.Buffer, size uint64) (*gpu.BindGroup, error) {
	return dev.CreateBindGroupDesc(cx, gpu.BindGroupDesc{
		Label:   label,
		Layout:  layout,
		Entries: []gpu.BindGroupEntry{{Binding: 0, Buffer: buf, Size: size}},
	})
}

// layerPipelines 是同一层几何在某个目标格式下的三条管线（树 / 地面 / 影）。
type layerPipelines struct {
	tree, ground, shadow *gpu.Pipeline
}

func (p *layerPipelines) ready() bool {
	return p.tree != nil && p.tree.Valid() && p.ground != nil && p.ground.Valid() && p.shadow != nil && p.shadow.Valid()
}

func buildPipeline(cx *core.Scope, dev *gpu.Device, name, src string, buffers []gpu.VertexBufferLayout, layouts []*gpu.BindGroupLayout, blend *gpu.BlendState, depthWrite bool, colorFormat gpu.TextureFormat, sampleCount int) (*gpu.Pipeline, error) {
	module, err := gpu.CompileWGSL(src)
	if err != nil {
		return nil, fmt.Errorf("%s shader: %w", name, err)
	}
	return dev.CreatePipeline(cx, gpu.PipelineDesc{
		Label:         "spike.season." + name,
		Vertex:        gpu.ShaderStage{Module: module, EntryPoint: "vs_main"},
		Fragment:      gpu.ShaderStage{Module: module, EntryPoint: "fs_main"},
		Layouts:       layouts,
		VertexBuffers: buffers,
		Primitive:     gpu.PrimitiveState{Topology: gpu.TopologyTriangleList, FrontFace: gpu.FrontCCW, CullMode: gpu.CullNone},
		Targets:       []gpu.ColorTargetState{{Format: colorFormat, Blend: blend}},
		SampleCount:   sampleCount,
		DepthStencil: &gpu.DepthStencilState{
			Format: gpu.FormatDepth24Plus, DepthWrite: depthWrite, DepthCompare: gpu.CompareLess,
		},
		Retained: true,
	})
}

// fillColors 是地面填充的顶点色：每格 18 个顶点同色（地形色 × 微噪）。
func fillColors(a *assets, palette *terrainPalette, season string) []float32 {
	out := make([]float32, 0, len(a.cells)*sim.HexFillVertices*3)
	for _, cell := range a.cells {
		color := palette.colorOf(cell.Terrain, cell.Col, cell.Row, a.spec.Seed, season)
		jitter := groundJitter(cell.Col, cell.Row, a.spec.Seed)
		for vertex := 0; vertex < sim.HexFillVertices; vertex++ {
			out = append(out, float32(color[0]*jitter), float32(color[1]*jitter), float32(color[2]*jitter))
		}
	}
	return out
}

func (r *seasonRenderer) setup(cx *core.Scope, dev *gpu.Device) error {
	a, err := loadAssets()
	if err != nil {
		return err
	}
	r.assets = a
	r.palette = newTerrainPalette(a.terrain)
	r.batch = buildTreeBatch(a, a.trees.Items)

	cells := make([]sim.TileCoord, 0, len(a.cells))
	for _, cell := range a.cells {
		cells = append(cells, sim.TileCoord{Col: cell.Col, Row: cell.Row})
	}
	groundPositions := make([]float32, 0, len(a.cells)*sim.HexFillVertices*3)
	for _, value := range sim.BuildFillPositions(cells, 0) {
		groundPositions = append(groundPositions, float32(value))
	}
	fill := func(season string) []float32 { return fillColors(a, r.palette, season) }

	seasons := a.nature.Trees.Seasons
	r.treePair = newColorPair(r.batch.Colors[seasonIndex(seasons, "spring")])
	r.groundPair = newColorPair(fill("spring"))
	r.fade = newSeasonFade(
		[]seasonLayer{
			&treeLayer{batch: r.batch, seasons: seasons, colors: r.treePair},
			&groundLayer{fill: fill, colors: r.groundPair},
		},
		r.palette.lakePairSum,
		sim.IsFrozenSeason,
		a.terrain.Constants.SeasonFadeSeconds,
	)

	cam, err := render3d.NewCameraBuffer(cx, dev)
	if err != nil {
		return err
	}
	r.cam = cam
	animLayout, err := uniformLayout(cx, dev, "spike.season.anim.layout")
	if err != nil {
		return err
	}
	drawLayout, err := uniformLayout(cx, dev, "spike.season.draw.layout")
	if err != nil {
		return err
	}
	layouts := []*gpu.BindGroupLayout{render3d.CameraGroup: cam.Layout(), 1: animLayout, 2: drawLayout}

	colorBuffers := gpu.VertexBufferLayout{
		Stride: colorStride,
		Attributes: []gpu.VertexAttribute{
			{Format: gpu.VertexFloat32x3, Offset: 0, Location: 1},
			{Format: gpu.VertexFloat32x3, Offset: 12, Location: 2},
		},
	}
	positionBuffer := gpu.VertexBufferLayout{
		Stride:     posStride,
		Attributes: []gpu.VertexAttribute{{Format: gpu.VertexFloat32x3, Offset: 0, Location: 0}},
	}
	treeBuffers := []gpu.VertexBufferLayout{
		{
			Stride: treeGeomStride,
			Attributes: []gpu.VertexAttribute{
				{Format: gpu.VertexFloat32x3, Offset: 0, Location: 0},
				{Format: gpu.VertexFloat32, Offset: 12, Location: 3},
				{Format: gpu.VertexFloat32, Offset: 16, Location: 4},
				{Format: gpu.VertexFloat32, Offset: 20, Location: 5},
				{Format: gpu.VertexFloat32, Offset: 24, Location: 6},
			},
		},
		colorBuffers,
	}
	// 两条路各一组管线：目标格式与片元出口的编码表达式不同，几何布局与 uniform 完全一样
	r.linearPath = true
	buildLayers := func(label, encode string, format gpu.TextureFormat, samples int) (layerPipelines, error) {
		var out layerPipelines
		var err error
		if out.tree, err = buildPipeline(cx, dev, label+".tree", shaderWithEncode(seasonTreeWGSL, encode), treeBuffers, layouts, gpu.BlendOpaque(), true, format, samples); err != nil {
			return out, err
		}
		if out.ground, err = buildPipeline(cx, dev, label+".ground", shaderWithEncode(seasonGroundWGSL, encode), []gpu.VertexBufferLayout{positionBuffer, colorBuffers}, layouts, gpu.BlendOpaque(), true, format, samples); err != nil {
			return out, err
		}
		out.shadow, err = buildPipeline(cx, dev, label+".shadow", shaderWithEncode(seasonShadowWGSL, encode), []gpu.VertexBufferLayout{positionBuffer}, layouts, gpu.BlendAlpha(), false, format, samples)
		return out, err
	}
	if r.direct, err = buildLayers("direct", encodeDirect, dev.SurfaceFormat(), 1); err != nil {
		return err
	}
	// 中间目标：线性 RGBA16Float（设备不支持时 render3d 会退回 8 位，目标格式随之变）
	newHDR := func(label string, samples int) (*render3d.HDRTarget, error) {
		return render3d.NewHDRTarget(cx, dev, render3d.HDRTargetDesc{
			Label: label, Width: 1, Height: 1, DepthFormat: gpu.FormatDepth24Plus, SampleCount: samples, Retained: true,
		})
	}
	if r.hdr, err = newHDR("spike.season.hdr", 1); err != nil {
		return err
	}
	if r.encodePass, err = render3d.NewToneMapPass(cx, dev, render3d.ToneMapPassDesc{
		Label: "spike.season.encode", TargetFormat: dev.SurfaceFormat(), NearestFilter: true, Retained: true,
	}); err != nil {
		return err
	}
	if r.linear, err = buildLayers("linear", encodeLinear, r.hdr.Format(), 1); err != nil {
		return err
	}
	r.targetFormat = r.hdr.Format()
	// MSAA 4×：设备报 MSAA4x 才建（render3d 在不支持的设备上会悄悄退回 1 采样，这里直接不建，免得拿它当证据）
	r.msaaSupported = dev.Features().MSAA4x
	r.msaa = r.msaaSupported
	if r.msaaSupported {
		if r.hdrMSAA, err = newHDR("spike.season.hdr.msaa", 4); err != nil {
			return err
		}
		if r.linearMSAA, err = buildLayers("linear.msaa", encodeLinear, r.hdrMSAA.Format(), r.hdrMSAA.SampleCount()); err != nil {
			return err
		}
	}

	newBuffer := func(label string, data []byte) (*gpu.Buffer, error) {
		return dev.CreateBuffer(cx, gpu.BufferDesc{
			Label: label, Size: uint64(len(data)), Usage: gpu.UsageVertex | gpu.UsageCopyDst, Data: data, Retained: true,
		})
	}
	newUniform := func(label string, size uint64, data []byte) (*gpu.Buffer, error) {
		return dev.CreateBuffer(cx, gpu.BufferDesc{
			Label: label, Size: size, Usage: gpu.UsageUniform | gpu.UsageCopyDst, Data: data, Retained: true,
		})
	}
	if r.animBuf, err = newUniform("spike.season.anim", animSize, make([]byte, animSize)); err != nil {
		return err
	}
	if r.animGroup, err = uniformGroup(cx, dev, "spike.season.anim.group", animLayout, r.animBuf, animSize); err != nil {
		return err
	}
	identity := modelMatrix(0, 0, 0, 0)
	if r.drawBuf, err = newUniform("spike.season.draw", drawSize, encodeDraw(nil, identity, v4(1, 1, 1, 1))); err != nil {
		return err
	}
	if r.drawGroup, err = uniformGroup(cx, dev, "spike.season.draw.group", drawLayout, r.drawBuf, drawSize); err != nil {
		return err
	}
	shadow := a.nature.Trees.Shadow
	shadowColor := hexLinear(shadow.Color)
	if r.shadowBuf, err = newUniform("spike.season.draw.shadow", drawSize, encodeDraw(nil, identity, v4(
		float32(shadowColor[0]), float32(shadowColor[1]), float32(shadowColor[2]), float32(shadow.Opacity)))); err != nil {
		return err
	}
	if r.shadowGroup, err = uniformGroup(cx, dev, "spike.season.draw.shadow.group", drawLayout, r.shadowBuf, drawSize); err != nil {
		return err
	}

	if r.treeGeom, err = newBuffer("spike.season.tree.geom", packTreeGeom(r.batch)); err != nil {
		return err
	}
	if r.treeColors, err = newBuffer("spike.season.tree.colors", packColors(r.treePair)); err != nil {
		return err
	}
	if r.groundGeom, err = newBuffer("spike.season.ground.geom", packFloats(groundPositions)); err != nil {
		return err
	}
	if r.groundColors, err = newBuffer("spike.season.ground.colors", packColors(r.groundPair)); err != nil {
		return err
	}
	if r.shadowGeom, err = newBuffer("spike.season.shadow.geom", packFloats(r.batch.Shadow)); err != nil {
		return err
	}
	r.treeCount = uint32(r.batch.Vertices())
	r.groundCount = uint32(len(groundPositions) / 3)
	r.shadowCount = uint32(len(r.batch.Shadow) / 3)
	r.treePair.dirty, r.groundPair.dirty = false, false
	return nil
}

// camera 按 scene.json 的方位 / 俯角 / 正交高度摆相机（与 TS cameraRig 的 orbitDirection 同式）。
func (r *seasonRenderer) camera(aspect float32) *scene3d.Camera {
	spec := r.assets.spec.Camera
	elevation := spec.ElevationDeg * math.Pi / 180
	azimuth := spec.AzimuthDeg * math.Pi / 180
	dir := math3d.Vec3{
		X: float32(math.Cos(elevation) * math.Sin(azimuth)),
		Y: float32(math.Sin(elevation)),
		Z: float32(math.Cos(elevation) * math.Cos(azimuth)),
	}
	target := math3d.Vec3{X: float32(spec.Target[0]), Y: float32(spec.Target[1]), Z: float32(spec.Target[2])}
	eye := math3d.Vec3{
		X: target.X + dir.X*float32(spec.Distance),
		Y: target.Y + dir.Y*float32(spec.Distance),
		Z: target.Z + dir.Z*float32(spec.Distance),
	}
	cam := scene3d.NewOrthographicCamera(eye, float32(spec.OrthoHeight), aspect, float32(spec.Near), float32(spec.Far))
	cam.LookAt(target, math3d.Vec3Up())
	return cam
}

func (r *seasonRenderer) draw(frame *gpu.Frame) error {
	if !r.ready() {
		return nil
	}
	width, height := frame.Size()
	if width <= 0 || height <= 0 {
		return nil
	}
	dev := frame.Device()
	r.cam.WriteCamera(r.camera(float32(width) / float32(height)))

	var anim [animSize]byte
	binary.LittleEndian.PutUint32(anim[0:], math.Float32bits(float32(r.time)))
	binary.LittleEndian.PutUint32(anim[4:], math.Float32bits(float32(r.fade.blend)))
	binary.LittleEndian.PutUint32(anim[8:], math.Float32bits(float32(r.fade.frozen)))
	dev.WriteBuffer(r.animBuf, 0, anim[:])

	// 换季只重写颜色缓冲：位置与风摆参数那一整个缓冲不动
	if r.treePair.dirty {
		dev.WriteBuffer(r.treeColors, 0, packColors(r.treePair))
		r.treePair.dirty = false
	}
	if r.groundPair.dirty {
		dev.WriteBuffer(r.groundColors, 0, packColors(r.groundPair))
		r.groundPair.dirty = false
	}

	layers := r.direct
	desc := gpu.RenderPassDesc{Label: "spike.season"}
	clear := core.RGBA(0xffffff, 1)
	target := r.hdr // 这帧实际画进去的中间目标（1× 采样或 MSAA）
	if r.linearPath {
		// 线性路：场景画进中间目标（线性色，透明层在线性空间混合），画布尺寸变了跟着重建
		layers = r.linear
		if r.msaa && r.hdrMSAA != nil {
			layers, target = r.linearMSAA, r.hdrMSAA
		}
		if int(target.Width()) != int(width) || int(target.Height()) != int(height) {
			if err := target.Resize(dev, uint32(width), uint32(height)); err != nil {
				return err
			}
		}
		desc = target.RenderPassDesc(clear, 1)
	} else {
		desc.ColorAttachments = []gpu.ColorAttachment{{LoadOp: gpu.LoadClear, StoreOp: gpu.StoreStore, ClearColor: clear}}
		desc.DepthStencil = &gpu.DepthStencilAttachment{DepthLoadOp: gpu.LoadClear, ClearDepth: 1, DepthStoreOp: gpu.StoreStore}
	}
	pass := frame.BeginRenderPass(desc)
	pass.SetBindGroup(render3d.CameraGroup, r.cam.BindGroup())
	pass.SetBindGroup(1, r.animGroup)

	pass.SetPipeline(layers.ground)
	pass.SetBindGroup(2, r.drawGroup)
	pass.SetVertexBuffer(0, r.groundGeom, 0)
	pass.SetVertexBuffer(1, r.groundColors, 0)
	pass.Draw(r.groundCount, 0)

	// 影：alpha 混合、不写深度；画在树之前，树身盖住它（只画地面时不画影）
	if !r.hideTrees {
		pass.SetPipeline(layers.shadow)
		pass.SetBindGroup(2, r.shadowGroup)
		pass.SetVertexBuffer(0, r.shadowGeom, 0)
		pass.Draw(r.shadowCount, 0)
	}
	if !r.hideTrees {
		pass.SetPipeline(layers.tree)
		pass.SetBindGroup(2, r.drawGroup)
		pass.SetVertexBuffer(0, r.treeGeom, 0)
		pass.SetVertexBuffer(1, r.treeColors, 0)
		pass.Draw(r.treeCount, 0)
	}
	pass.End()

	if r.linearPath {
		// 整屏编码：不做色调映射、曝光 1、精确 sRGB（与 three 的 Output Color Transform 等价）
		encode := frame.BeginRenderPass(gpu.RenderPassDesc{Label: "spike.season.encode"})
		encode.ClearColor(clear)
		if err := r.encodePass.DrawTarget(encode, dev, target, render3d.ToneMapOptions{Operator: render3d.ToneMapNone, Exposure: 1, Gamma: 0}); err != nil {
			encode.End()
			return err
		}
		encode.End()
	}
	frame.Submit()
	r.frames++
	return nil
}

// —— 顶点数据打包 ——

func putFloat32(dst []byte, value float32) []byte {
	var raw [4]byte
	binary.LittleEndian.PutUint32(raw[:], math.Float32bits(value))
	return append(dst, raw[:]...)
}

func packFloats(values []float32) []byte {
	out := make([]byte, 0, len(values)*4)
	for _, value := range values {
		out = putFloat32(out, value)
	}
	return out
}

// packTreeGeom 打包位置 + 风摆四件套（28B/顶点）。
func packTreeGeom(batch *treeBatch) []byte {
	out := make([]byte, 0, batch.Vertices()*treeGeomStride)
	for vertex := 0; vertex < batch.Vertices(); vertex++ {
		out = putFloat32(out, batch.Positions[vertex*3])
		out = putFloat32(out, batch.Positions[vertex*3+1])
		out = putFloat32(out, batch.Positions[vertex*3+2])
		out = putFloat32(out, batch.Flex[vertex])
		out = putFloat32(out, batch.Phase[vertex])
		out = putFloat32(out, batch.Amp[vertex])
		out = putFloat32(out, batch.Rate[vertex])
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

// encodeDraw 写 group(2) 的 per-draw uniform：model 矩阵 + tint。
func encodeDraw(dst []byte, model [16]float32, tint math3d.Vec4) []byte {
	dst = dst[:0]
	for _, value := range model {
		dst = putFloat32(dst, value)
	}
	dst = putFloat32(dst, tint.X)
	dst = putFloat32(dst, tint.Y)
	dst = putFloat32(dst, tint.Z)
	dst = putFloat32(dst, tint.W)
	return dst
}

// modelMatrix 是平移 + 绕 Y 旋转的模型矩阵（列主序）。
func modelMatrix(x, y, z, yaw float32) [16]float32 {
	c, s := float32(math.Cos(float64(yaw))), float32(math.Sin(float64(yaw)))
	return [16]float32{
		c, 0, -s, 0,
		0, 1, 0, 0,
		s, 0, c, 0,
		x, y, z, 1,
	}
}

func v4(x, y, z, w float32) math3d.Vec4 { return math3d.Vec4{X: x, Y: y, Z: z, W: w} }

// HDRSupportName 是日志用的格式名（half-float 还是 8 位回退）。
func (r *seasonRenderer) HDRSupportName() string {
	if r.targetFormat == gpu.FormatRGBA16Float {
		return "RGBA16Float（线性 half-float）"
	}
	return fmt.Sprintf("%v（8 位线性回退，暗部会分层）", r.targetFormat)
}
