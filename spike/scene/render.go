package main

// P0.3 spike 的渲染器：render3d 顶点色 unlit 管线 + scene3d 正交相机。
// 与 tiny-town 默认视角一致：35° 俯角、45° 方位、看向世界原点。
// 无模型矩阵（UnlitWGSL 只有 camera + material 两组）：几何全部烤在世界坐标，
// 与 tiny-town「合并网格」的形态一致；逐物体变换是 P0.4/ADR-001 的议题。

import (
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
	spikeElevation = 35 * math.Pi / 180 // tiny-town DEFAULT_ELEVATION
	spikeAzimuth   = 45 * math.Pi / 180 // tiny-town DEFAULT_AZIMUTH
	spikeOrthoH    = 46.0               // 正交视口高度（世界单位），约容下 32×40 岛
	spikeDistance  = 260.0
	spikeNear      = 1.0
	spikeFar       = 800.0
)

// spikeCamera 构造 tiny-town 默认视角的正交相机。
func spikeCamera(aspect float32) scene3d.Camera {
	e, a := spikeElevation, spikeAzimuth
	dir := v3(float32(math.Cos(e)*math.Sin(a)), float32(math.Sin(e)), float32(math.Cos(e)*math.Cos(a)))
	pos := v3(dir.X*float32(spikeDistance), dir.Y*float32(spikeDistance), dir.Z*float32(spikeDistance))
	cam := scene3d.NewOrthographicCamera(pos, float32(spikeOrthoH), aspect, spikeNear, spikeFar)
	cam.LookAt(v3(0, 0, 0), math3d.Vec3Up())
	return *cam
}

type renderer struct {
	cam    *render3d.CameraBuffer
	mat    *render3d.GPUUnlitMaterial
	pipe   *gpu.Pipeline
	draws  []*render3d.GPUColoredMesh
	meshes int
	tris   int

	frames     int
	last       time.Time
	fpsEMA     float64
	lastReport time.Time
	report     func(fps float64, frames, meshes, tris int)
	status     func(string)
}

func (r *renderer) ready() bool { return r.pipe != nil && r.pipe.Valid() }

// setup 在 OnReady 里上传全部几何并建管线。
func (r *renderer) setup(cx *core.Scope, dev *gpu.Device) error {
	defaults, err := render3d.NewMaterialDefaults(cx, dev, render3d.MaterialDefaultsOptions{Label: "spike", Retained: true})
	if err != nil {
		return fmt.Errorf("material defaults: %w", err)
	}
	cam, err := render3d.NewCameraBuffer(cx, dev)
	if err != nil {
		return fmt.Errorf("camera buffer: %w", err)
	}
	mat := render3d.DefaultUnlitMaterial()
	mat.UseVertexColor = true
	mat.DoubleSided = true
	gpuMat, err := render3d.NewGPUUnlitMaterial(cx, dev, defaults, mat, render3d.MaterialUpload{Label: "spike.mat", Retained: true})
	if err != nil {
		return fmt.Errorf("unlit material: %w", err)
	}
	pipe, err := render3d.NewUnlitPipeline(cx, dev, cam.Layout(), defaults.UnlitLayout(), render3d.UnlitPipelineOptions{
		Label:       "spike.unlit",
		DepthFormat: gpu.FormatDepth24Plus,
		DoubleSided: true,
		Retained:    true,
	})
	if err != nil {
		return fmt.Errorf("unlit pipeline: %w", err)
	}

	// 场景：地面（1 mesh）+ 森林 batch（1 mesh）+ 500 栋建筑（500 mesh）。
	type spec struct {
		name string
		mesh render3d.ColoredMesh
	}
	base := buildingMesh()
	specs := []spec{{"spike.ground", hexGroundMesh(32, 40)}, {"spike.forest", forestMesh(300)}}
	for i, b := range scatterBuildings(base, 500) {
		specs = append(specs, spec{fmt.Sprintf("spike.house%03d", i), b})
	}
	var draws []*render3d.GPUColoredMesh
	tris := 0
	for _, s := range specs {
		gm, err := render3d.UploadColoredMesh(cx, dev, s.mesh, render3d.MeshUpload{Label: s.name, Retained: true})
		if err != nil {
			return fmt.Errorf("upload %s: %w", s.name, err)
		}
		draws = append(draws, gm)
		tris += int(gm.Triangles())
	}

	*r = renderer{cam: cam, mat: gpuMat, pipe: pipe, draws: draws, meshes: len(draws), tris: tris, report: r.report, status: r.status}
	return nil
}

// draw 每帧渲染整个场景，返回错误给 HUD。
func (r *renderer) draw(frame *gpu.Frame) error {
	if !r.ready() {
		return nil
	}
	dev := frame.Device()
	_ = dev
	w, h := frame.Size()
	if w <= 0 || h <= 0 {
		return nil
	}
	cam := spikeCamera(float32(w) / float32(h))
	r.cam.WriteCamera(&cam)

	pass := frame.BeginRenderPass(gpu.RenderPassDesc{Label: "spike.forward"})
	pass.ClearColor(core.RGBA(0x000000, 0)) // 透明清屏：判据 1 —— 未画到的像素 alpha 0，窗口底色透出
	pass.ClearDepth(1)
	pass.SetPipeline(r.pipe)
	pass.SetBindGroup(render3d.CameraGroup, r.cam.BindGroup())
	pass.SetBindGroup(render3d.MaterialGroup, r.mat.BindGroup())
	for _, d := range r.draws {
		d.Draw(pass)
	}
	pass.End()
	frame.Submit()

	// 帧率统计：EMA 平滑，≤2Hz 上报。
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
	r.frames++
	if r.report != nil && (r.lastReport.IsZero() || now.Sub(r.lastReport) >= 2*time.Second) {
		r.lastReport = now
		r.report(r.fpsEMA, r.frames, r.meshes, r.tris)
		fmt.Fprintf(os.Stderr, "[spike] frame %d · %.1f fps · %d meshes · %d tris\n", r.frames, r.fpsEMA, r.meshes, r.tris)
	}
	return nil
}
