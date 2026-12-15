package render

// camera_test.go：①镜像 TS test/render/cameraRig.test.ts 的行为基准；
// ②对拍 testdata/golden/render/camera-anchors.json —— 同一脚本驱动 TS CameraRig
// 落的基准（scripts/camera-anchors.mjs 生成），Go 侧重放 steps[].calls 逐状态比。
//
// 容差口径（两类数值）：
//   - 状态量（view / 正交高度）：float64 同式计算，1e-9（exp / cos 的最后一位差异）；
//   - 相机与投影（位置 / near / far / 锚点）：scene3d float32 vs three float64 的舍入，
//     位置 1e-3 世界单位、投影参数 1e-4、NDC 1e-5、屏幕 5e-2 点（≈1/20 px）。

import (
	"encoding/json"
	"math"
	"os"
	"path/filepath"
	"testing"

	"tiny-town-go/internal/sim"
)

// tsPixelsPerUnit 是 TS cameraRig.test.ts 的像素刻度（行为基准专用）。
const tsPixelsPerUnit = 40.0

// tsBounds 是 TS cameraRig.test.ts 的包围盒：gridBounds(32, 40)。
func tsBounds() sim.GridBounds { return sim.GridBoundsOf(32, 40, sim.HexSize) }

func newTestRig() *cameraRig {
	rig := newCameraRig(tsBounds(), tsPixelsPerUnit)
	rig.resize(1600, 1000)
	return rig
}

// TestCameraRigBehavior 镜像 TS「正交相机」用例（取景刻度 / 缩放夹紧 / 俯角夹紧 / 复原）。
func TestCameraRigBehavior(t *testing.T) {
	rig := newTestRig()
	height := rig.frustumHeight()

	if got := rig.view().Zoom; got != 1 {
		t.Errorf("初始缩放 %v ≠ 1", got)
	}
	// 视口 1000 点、每单位 40 点 → 视锥高 25 个世界单位；缩放不该改它（乘数在 zoom 上）
	if math.Abs(height-1000/tsPixelsPerUnit) > 1e-9 {
		t.Errorf("视锥高 %v ≠ 25", height)
	}
	if math.Abs(float64(rig.camera.Projection.Aspect)-1600.0/1000.0) > 1e-6 {
		t.Errorf("宽高比 %v ≠ 1.6", rig.camera.Projection.Aspect)
	}
	rig.zoomByWheel(-260)
	if math.Abs(rig.frustumHeight()-height) > 1e-9 {
		t.Errorf("缩放改了视锥高：%v ≠ %v", rig.frustumHeight(), height)
	}
	// 三的 zoom 折进正交高度：25 / zoom
	if math.Abs(float64(rig.camera.Projection.OrthoHeight)-height/rig.view().Zoom) > 1e-4 {
		t.Errorf("正交高 %v ≠ 视锥高/缩放 %v", rig.camera.Projection.OrthoHeight, height/rig.view().Zoom)
	}

	// 缩放夹在 0.5×–3×：一直滚也不会滚出范围，向上滚是放大
	zoomRig := newTestRig()
	zoomRig.zoomByWheel(-1000)
	if zoomRig.view().Zoom <= 1 {
		t.Errorf("向上滚应放大：%v", zoomRig.view().Zoom)
	}
	zoomRig.zoomByWheel(-100000)
	if zoomRig.view().Zoom != MaxZoom {
		t.Errorf("缩放上界 %v ≠ %v", zoomRig.view().Zoom, MaxZoom)
	}
	zoomRig.zoomByWheel(100000)
	if zoomRig.view().Zoom != MinZoom {
		t.Errorf("缩放下界 %v ≠ %v", zoomRig.view().Zoom, MinZoom)
	}

	// 拖拽旋转的俯角夹在 15°–85°；复原回到默认视角
	rig = newTestRig()
	rig.rotate(0, 100000)
	if math.Abs(rig.view().Elevation-(math.Pi/180*85)) > 1e-9 {
		t.Errorf("俯角上界 %v ≠ 85°", rig.view().Elevation)
	}
	rig.rotate(0, -100000)
	if math.Abs(rig.view().Elevation-(math.Pi/180*15)) > 1e-9 {
		t.Errorf("俯角下界 %v ≠ 15°", rig.view().Elevation)
	}

	resetRig := newTestRig()
	resetRig.pan(400, -200)
	resetRig.rotate(500, 500)
	resetRig.zoomByWheel(-400)
	resetRig.reset()
	view := resetRig.view()
	if view.Azimuth != DefaultAzimuth || view.Elevation != DefaultElevation || view.Zoom != 1 {
		t.Errorf("复原后视角 %+v ≠ {%v %v 1}", view, DefaultAzimuth, DefaultElevation)
	}
}

// goldenCall 是一步里的一个 CameraRig 调用（生成器与测试共用这份定义）。
type goldenCall struct {
	Method string    `json:"method"`
	Args   []float64 `json:"args"`
}

// cameraGolden 是 testdata/golden/render/camera-anchors.json。
type cameraGolden struct {
	Note          string  `json:"note"`
	TSRev         string  `json:"tsRev"`
	PixelsPerUnit float64 `json:"pixelsPerUnit"`
	AnchorY       float64 `json:"anchorY"`
	Bounds        struct {
		Cols int `json:"cols"`
		Rows int `json:"rows"`
	} `json:"bounds"`
	Tiles [][2]int `json:"tiles"`
	Steps []struct {
		Name  string       `json:"name"`
		Calls []goldenCall `json:"calls"`
		View  struct {
			Azimuth   float64 `json:"azimuth"`
			Elevation float64 `json:"elevation"`
			Zoom      float64 `json:"zoom"`
		} `json:"view"`
		Camera struct {
			Position    [3]float64 `json:"position"`
			Near        float64    `json:"near"`
			Far         float64    `json:"far"`
			OrthoHeight float64    `json:"orthoHeight"`
			Aspect      float64    `json:"aspect"`
		} `json:"camera"`
		Rect    [4]float64   `json:"rect"`
		Anchors [][4]float64 `json:"anchors"`
	} `json:"steps"`
}

// TestCameraRigMatchesTSGolden 按 golden 的脚本重放，逐状态对拍 TS CameraRig。
// TestCameraRigMoveTo moveTo/targetPoint（TS v0.4.0 新增 API）：目标点直接挪、与拖拽同一条边界。
func TestCameraRigMoveTo(t *testing.T) {
	rig := newTestRig()
	rig.moveTo(3, -2)
	x, z := rig.targetPoint()
	if math.Abs(x-3) > 1e-9 || math.Abs(z+2) > 1e-9 {
		t.Fatalf("targetPoint (%v,%v) ≠ (3,-2)", x, z)
	}
	// 越界：逐轴夹回 panLimit（与 pan 同一条边界）
	rig.moveTo(1e6, -1e6)
	x, z = rig.targetPoint()
	dx, dz := x-rig.centerX, z-rig.centerZ
	if math.Abs(dx) > rig.panLimit+1e-9 || math.Abs(dz) > rig.panLimit+1e-9 {
		t.Errorf("moveTo 越界未夹住：偏移 (%v,%v) 超 panLimit %v", dx, dz, rig.panLimit)
	}
}

func TestCameraRigMatchesTSGolden(t *testing.T) {
	raw, err := os.ReadFile(filepath.Join("..", "..", "testdata", "golden", "render", "camera-anchors.json"))
	if err != nil {
		t.Fatalf("读 golden：%v", err)
	}
	var golden cameraGolden
	if err := json.Unmarshal(raw, &golden); err != nil {
		t.Fatalf("解析 golden：%v", err)
	}
	if golden.TSRev != "354c5b9" {
		t.Errorf("golden 的 tsRev %q ≠ 354c5b9（v0.4.8 冻结基准）", golden.TSRev)
	}
	// 像素刻度与生产常量必须同一份（场景取景靠它）
	if math.Abs(golden.PixelsPerUnit-pixelsPerUnit) > 1e-12 {
		t.Errorf("golden 的 pixelsPerUnit %.15f ≠ 生产常量 %.15f", golden.PixelsPerUnit, pixelsPerUnit)
	}

	rig := newCameraRig(sim.GridBoundsOf(golden.Bounds.Cols, golden.Bounds.Rows, sim.HexSize), pixelsPerUnit)
	worstPos, worstNdc, worstScreen := 0.0, 0.0, 0.0
	for _, step := range golden.Steps {
		for _, call := range step.Calls {
			switch call.Method {
			case "resize":
				rig.resize(call.Args[0], call.Args[1])
			case "pan":
				rig.pan(call.Args[0], call.Args[1])
			case "rotate":
				rig.rotate(call.Args[0], call.Args[1])
			case "zoomByWheel":
				rig.zoomByWheel(call.Args[0])
			case "reset":
				rig.reset()
			default:
				t.Fatalf("%s：未知调用 %q", step.Name, call.Method)
			}
		}

		view := rig.view()
		if math.Abs(view.Azimuth-step.View.Azimuth) > 1e-9 || math.Abs(view.Elevation-step.View.Elevation) > 1e-9 || math.Abs(view.Zoom-step.View.Zoom) > 1e-9 {
			t.Errorf("%s：视角 (%v %v %v) ≠ TS (%v %v %v)", step.Name,
				view.Azimuth, view.Elevation, view.Zoom,
				step.View.Azimuth, step.View.Elevation, step.View.Zoom)
		}
		eye := rig.camera.Pos
		for channel, want := range step.Camera.Position {
			got := []float32{eye.X, eye.Y, eye.Z}[channel]
			if diff := math.Abs(float64(got) - want); diff > 1e-3 {
				t.Errorf("%s：相机位置[%d] %v ≠ TS %v（float32 容差 1e-3）", step.Name, channel, got, want)
			} else if diff > worstPos {
				worstPos = diff
			}
		}
		proj := rig.camera.Projection
		if math.Abs(float64(proj.Near)-step.Camera.Near) > 1e-4 {
			t.Errorf("%s：near %v ≠ TS %v", step.Name, proj.Near, step.Camera.Near)
		}
		if math.Abs(float64(proj.Far)-step.Camera.Far) > 1e-4 {
			t.Errorf("%s：far %v ≠ TS %v", step.Name, proj.Far, step.Camera.Far)
		}
		if math.Abs(float64(proj.OrthoHeight)-step.Camera.OrthoHeight) > 1e-4 {
			t.Errorf("%s：正交高 %v ≠ TS %v", step.Name, proj.OrthoHeight, step.Camera.OrthoHeight)
		}
		if math.Abs(float64(proj.Aspect)-step.Camera.Aspect) > 1e-4 {
			t.Errorf("%s：宽高比 %v ≠ TS %v", step.Name, proj.Aspect, step.Camera.Aspect)
		}
		for index, tile := range golden.Tiles {
			center := sim.TileCenter(tile[0], tile[1])
			want := step.Anchors[index]
			ndcX, ndcY := rig.projectNdc(center.X, golden.AnchorY, center.Z)
			ndcDiff := math.Max(math.Abs(ndcX-want[0]), math.Abs(ndcY-want[1]))
			if ndcDiff > 1e-5 {
				t.Errorf("%s 格(%d,%d)：NDC (%v %v) ≠ TS (%v %v)", step.Name, tile[0], tile[1], ndcX, ndcY, want[0], want[1])
			} else if ndcDiff > worstNdc {
				worstNdc = ndcDiff
			}
			x, y := rig.anchorAt(center.X, golden.AnchorY, center.Z, step.Rect[0], step.Rect[1], step.Rect[2], step.Rect[3])
			screenDiff := math.Max(math.Abs(x-want[2]), math.Abs(y-want[3]))
			if screenDiff > 5e-2 {
				t.Errorf("%s 格(%d,%d)：屏幕 (%v %v) ≠ TS (%v %v)（容差 5e-2 点）", step.Name, tile[0], tile[1], x, y, want[2], want[3])
			} else if screenDiff > worstScreen {
				worstScreen = screenDiff
			}
		}
	}
	t.Logf("vs TS：位置 ≤ %.2e 世界单位 · NDC ≤ %.2e · 屏幕 ≤ %.2e 点", worstPos, worstNdc, worstScreen)
}
