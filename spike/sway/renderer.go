package main

// P0.4 spike 渲染器：两条自建管线（A 近似 / B 自定义属性），共享
// render3d.CameraBuffer（group 0）+ 自建 anim（group 1）与 draw（group 2）uniform。
// group 2 的 model matrix 每帧写一次就把「村民」盒子走起来 —— 顶点缓冲零重烤。

import (
	"encoding/binary"
	"fmt"
	"math"
	"os"
	"time"

	"github.com/nsgo-dev/game/pkg/math3d"
	"github.com/nsgo-dev/game/pkg/render3d"
	"github.com/nsgo-dev/game/pkg/scene3d"
	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/gpu"
)

const (
	swayElevation = 35 * math.Pi / 180
	swayAzimuth   = 45 * math.Pi / 180
	swayOrthoH    = 26.0
	swayDistance  = 130.0

	animSize = 16  // time, season_blend, amp, rate
	drawSize = 80  // mat4 model + vec4 tint
)

// swayGPUMesh 是方案 B 布局的已上传网格（自带顶点/索引缓冲与绘制）。
type swayGPUMesh struct {
	vbuf, ibuf *gpu.Buffer
	indices    uint32
	triangles  int
}

func (g *swayGPUMesh) Draw(pass *gpu.RenderPass) {
	pass.SetVertexBuffer(0, g.vbuf, 0)
	pass.SetIndexBuffer(g.ibuf, gpu.IndexUint32, 0)
	pass.DrawIndexed(g.indices, 0, 0)
}

type swayRenderer struct {
	cam *render3d.CameraBuffer

	pipeA *gpu.Pipeline // 方案 A：标准布局 + hash 近似
	pipeB *gpu.Pipeline // 方案 B：自定义属性 + 模型矩阵

	animBuf   *gpu.Buffer
	animGroup *gpu.BindGroup
	// draw 组：静态（两片树共用）与动态（行走盒子）
	staticDrawBuf   *gpu.Buffer
	staticDrawGroup *gpu.BindGroup
	boxDrawBuf      *gpu.Buffer
	boxDrawGroup    *gpu.BindGroup

	patchA *render3d.GPUColoredMesh // 左：方案 A
	patchB *swayGPUMesh             // 右：方案 B
	box    *swayGPUMesh             // 中：模型矩阵演示

	frames     int
	elapsed    float64
	last       time.Time
	fpsEMA     float64
	lastReport time.Time
	report     func(fps float64, frames int)
	status     func(string)
}

func (r *swayRenderer) ready() bool { return r.pipeA != nil && r.pipeA.Valid() && r.pipeB != nil && r.pipeB.Valid() }

func uniformLayout(cx *core.Scope, dev *gpu.Device, label string) (*gpu.BindGroupLayout, error) {
	return dev.CreateBindGroupLayoutDesc(cx, gpu.BindGroupLayoutDesc{
		Label:   label,
		Entries: []gpu.BindGroupLayoutEntry{{Binding: 0, Visibility: gpu.StageVertex, Type: gpu.BindingUniform}},
	})
}

func uniformGroup(cx *core.Scope, dev *gpu.Device, label string, layout *gpu.BindGroupLayout, buf *gpu.Buffer, size uint64) (*gpu.BindGroup, error) {
	return dev.CreateBindGroupDesc(cx, gpu.BindGroupDesc{
		Label:   label,
		Layout:  layout,
		Entries: []gpu.BindGroupEntry{{Binding: 0, Buffer: buf, Size: size}},
	})
}

// swayVertexLayout 是方案 B 的顶点布局（60B/顶点，见 geom.go 注释）。
func swayVertexLayout() gpu.VertexBufferLayout {
	return gpu.VertexBufferLayout{
		Stride: swayStride,
		Attributes: []gpu.VertexAttribute{
			{Format: gpu.VertexFloat32x3, Offset: 0, Location: 0},
			{Format: gpu.VertexFloat32x4, Offset: 12, Location: 1},
			{Format: gpu.VertexFloat32x4, Offset: 28, Location: 2},
			{Format: gpu.VertexFloat32, Offset: 44, Location: 3},
			{Format: gpu.VertexFloat32, Offset: 48, Location: 4},
			{Format: gpu.VertexFloat32, Offset: 52, Location: 5},
			{Format: gpu.VertexFloat32, Offset: 56, Location: 6},
		},
	}
}

func buildPipeline(cx *core.Scope, dev *gpu.Device, name, src string, vbl gpu.VertexBufferLayout, layouts []*gpu.BindGroupLayout) (*gpu.Pipeline, error) {
	mod, err := gpu.CompileWGSL(src)
	if err != nil {
		return nil, fmt.Errorf("%s shader: %w", name, err)
	}
	return dev.CreatePipeline(cx, gpu.PipelineDesc{
		Label:         "spike.sway." + name,
		Vertex:        gpu.ShaderStage{Module: mod, EntryPoint: "vs_main"},
		Fragment:      gpu.ShaderStage{Module: mod, EntryPoint: "fs_main"},
		Layouts:       layouts,
		VertexBuffers: []gpu.VertexBufferLayout{vbl},
		Primitive:     gpu.PrimitiveState{Topology: gpu.TopologyTriangleList, FrontFace: gpu.FrontCCW, CullMode: gpu.CullNone},
		Targets:       []gpu.ColorTargetState{{Format: dev.SurfaceFormat()}},
		DepthStencil: &gpu.DepthStencilState{
			Format: gpu.FormatDepth24Plus, DepthWrite: true, DepthCompare: gpu.CompareLess,
		},
		Retained: true,
	})
}

func encodeDraw(dst []byte, model [16]float32, tint math3d.Vec4) []byte {
	dst = dst[:0]
	put := func(f float32) {
		var b [4]byte
		binary.LittleEndian.PutUint32(b[:], math.Float32bits(f))
		dst = append(dst, b[:]...)
	}
	for _, f := range model {
		put(f)
	}
	put(tint.X)
	put(tint.Y)
	put(tint.Z)
	put(tint.W)
	return dst
}

func (r *swayRenderer) setup(cx *core.Scope, dev *gpu.Device) error {
	cam, err := render3d.NewCameraBuffer(cx, dev)
	if err != nil {
		return err
	}
	animLayout, err := uniformLayout(cx, dev, "spike.sway.anim.layout")
	if err != nil {
		return err
	}
	drawLayout, err := uniformLayout(cx, dev, "spike.sway.draw.layout")
	if err != nil {
		return err
	}
	layouts := []*gpu.BindGroupLayout{render3d.CameraGroup: cam.Layout(), 1: animLayout, 2: drawLayout}

	pipeA, err := buildPipeline(cx, dev, "approx", swayApproxWGSL, render3d.ColoredVertexLayout(), layouts)
	if err != nil {
		return err
	}
	pipeB, err := buildPipeline(cx, dev, "attrs", swayAttrsWGSL, swayVertexLayout(), layouts)
	if err != nil {
		return err
	}

	newBuf := func(label string, size uint64, data []byte) (*gpu.Buffer, error) {
		return dev.CreateBuffer(cx, gpu.BufferDesc{
			Label: label, Size: size, Usage: gpu.UsageUniform | gpu.UsageCopyDst,
			Data: data, Retained: true,
		})
	}
	animBuf, err := newBuf("spike.sway.anim", animSize, make([]byte, animSize))
	if err != nil {
		return err
	}
	animGroup, err := uniformGroup(cx, dev, "spike.sway.anim.group", animLayout, animBuf, animSize)
	if err != nil {
		return err
	}
	scratch := make([]byte, drawSize)
	staticDrawBuf, err := newBuf("spike.sway.draw.static", drawSize, encodeDraw(scratch, modelMatrix(0, 0, 0, 0), v4(1, 1, 1, 1)))
	if err != nil {
		return err
	}
	staticDrawGroup, err := uniformGroup(cx, dev, "spike.sway.draw.static.group", drawLayout, staticDrawBuf, drawSize)
	if err != nil {
		return err
	}
	boxDrawBuf, err := newBuf("spike.sway.draw.box", drawSize, encodeDraw(scratch, modelMatrix(0, 0, 0, 0), v4(1, 1, 1, 1)))
	if err != nil {
		return err
	}
	boxDrawGroup, err := uniformGroup(cx, dev, "spike.sway.draw.box.group", drawLayout, boxDrawBuf, drawSize)
	if err != nil {
		return err
	}

	// 左片：方案 A（标准布局，单色）
	treesA := treePatch(-13, 0, -6, 6)
	var plain render3d.ColoredMesh
	for _, d := range treesA {
		appendTreePlain(&plain, d)
	}
	patchA, err := render3d.UploadColoredMesh(cx, dev, plain, render3d.MeshUpload{Label: "spike.sway.patchA", Retained: true})
	if err != nil {
		return err
	}
	// 右片：方案 B（自定义属性，双色）
	treesB := treePatch(13, 0, -6, 6)
	var attrs swayMesh
	for _, d := range treesB {
		appendTreeAttrs(&attrs, d)
	}
	patchB, err := uploadSway(cx, dev, "spike.sway.patchB", attrs)
	if err != nil {
		return err
	}
	box, err := uploadSway(cx, dev, "spike.sway.villager", boxMesh())
	if err != nil {
		return err
	}

	*r = swayRenderer{
		cam: cam, pipeA: pipeA, pipeB: pipeB,
		animBuf: animBuf, animGroup: animGroup,
		staticDrawBuf: staticDrawBuf, staticDrawGroup: staticDrawGroup,
		boxDrawBuf: boxDrawBuf, boxDrawGroup: boxDrawGroup,
		patchA: patchA, patchB: patchB, box: box,
		report: r.report, status: r.status,
	}
	return nil
}

// treePatch 生成一片 4×4 的树（cx 为中心）。
func treePatch(cx, cy, z0, z1 float32) []treeDesc {
	var out []treeDesc
	for i := 0; i < 4; i++ {
		for j := 0; j < 4; j++ {
			x := cx - 5.4 + float32(i)*3.6
			z := z0 + float32(j)*(z1-z0)/3
			h := hash21(x, z)
			out = append(out, treeDesc{
				x: x, z: z, scale: 0.85 + h*0.35,
				summer: v4(0.30, 0.52, 0.30, 1), winter: v4(0.72, 0.78, 0.86, 1),
				amp: 0.16 + h*0.14, rate: 1.5 + h*0.9,
			})
		}
	}
	return out
}

func uploadSway(cx *core.Scope, dev *gpu.Device, label string, m swayMesh) (*swayGPUMesh, error) {
	vbuf, err := dev.CreateBuffer(cx, gpu.BufferDesc{
		Label: label + ".v", Usage: gpu.UsageVertex | gpu.UsageCopyDst,
		Data: m.vertexData(), Retained: true,
	})
	if err != nil {
		return nil, err
	}
	ibuf, err := dev.CreateBuffer(cx, gpu.BufferDesc{
		Label: label + ".i", Usage: gpu.UsageIndex | gpu.UsageCopyDst,
		Data: m.indexData(), Retained: true,
	})
	if err != nil {
		_ = vbuf.Close()
		return nil, err
	}
	return &swayGPUMesh{vbuf: vbuf, ibuf: ibuf, indices: uint32(len(m.Indices)), triangles: m.Triangles()}, nil
}

func (r *swayRenderer) draw(frame *gpu.Frame) error {
	if !r.ready() {
		return nil
	}
	w, h := frame.Size()
	if w <= 0 || h <= 0 {
		return nil
	}
	now := time.Now()
	if !r.last.IsZero() {
		if dt := now.Sub(r.last).Seconds(); dt > 0 {
			inst := 1 / dt
			if r.fpsEMA == 0 {
				r.fpsEMA = inst
			} else {
				r.fpsEMA += (inst - r.fpsEMA) * 0.05
			}
		}
	}
	r.last = now
	r.elapsed = now.Sub(start).Seconds()

	// 相机（与 tiny-town 默认视角一致）
	e, a := swayElevation, swayAzimuth
	dir := v3(float32(math.Cos(e)*math.Sin(a)), float32(math.Sin(e)), float32(math.Cos(e)*math.Cos(a)))
	cam := scene3d.NewOrthographicCamera(
		v3(dir.X*float32(swayDistance), dir.Y*float32(swayDistance), dir.Z*float32(swayDistance)),
		float32(swayOrthoH), float32(w)/float32(h), 1, 400)
	cam.LookAt(v3(0, 1, 0), math3d.Vec3Up())
	r.cam.WriteCamera(cam)

	dev := frame.Device()
	// anim uniform：时间 + 季节混色（0.5+0.5·sin 缓慢摆动）
	blend := 0.5 + 0.5*float32(math.Sin(r.elapsed*0.35))
	var anim [animSize]byte
	binary.LittleEndian.PutUint32(anim[0:], math.Float32bits(float32(r.elapsed)))
	binary.LittleEndian.PutUint32(anim[4:], math.Float32bits(blend))
	binary.LittleEndian.PutUint32(anim[8:], math.Float32bits(0.22))
	binary.LittleEndian.PutUint32(anim[12:], math.Float32bits(1.9))
	dev.WriteBuffer(r.animBuf, 0, anim[:])

	// 行走盒子：model matrix 每帧写 uniform（顶点缓冲不动）
	t := float32(r.elapsed)
	pos := v3(float32(math.Cos(float64(t*0.6)))*5.5, 0, float32(math.Sin(float64(t*0.6)))*5.5)
	model := modelMatrix(pos.X, pos.Y, pos.Z, -t*0.6+float32(math.Pi)/2)
	dev.WriteBuffer(r.boxDrawBuf, 0, encodeDraw(make([]byte, 0, drawSize), model, v4(1, 1, 1, 1)))

	pass := frame.BeginRenderPass(gpu.RenderPassDesc{Label: "spike.sway"})
	pass.ClearColor(core.RGBA(0x000000, 0))
	pass.ClearDepth(1)

	// 方案 A
	pass.SetPipeline(r.pipeA)
	pass.SetBindGroup(render3d.CameraGroup, r.cam.BindGroup())
	pass.SetBindGroup(1, r.animGroup)
	pass.SetBindGroup(2, r.staticDrawGroup)
	r.patchA.Draw(pass)

	// 方案 B + 模型矩阵盒子
	pass.SetPipeline(r.pipeB)
	pass.SetBindGroup(render3d.CameraGroup, r.cam.BindGroup())
	pass.SetBindGroup(1, r.animGroup)
	pass.SetBindGroup(2, r.staticDrawGroup)
	r.patchB.Draw(pass)
	pass.SetBindGroup(2, r.boxDrawGroup)
	r.box.Draw(pass)

	pass.End()
	frame.Submit()

	r.frames++
	if r.report != nil && (r.lastReport.IsZero() || now.Sub(r.lastReport) >= 2*time.Second) {
		r.lastReport = now
		r.report(r.fpsEMA, r.frames)
		fmt.Fprintf(os.Stderr, "[sway] frame %d · %.1f fps · seasonBlend=%.2f\n", r.frames, r.fpsEMA, blend)
	}
	return nil
}

var start = time.Now()
