package render

// camera.go（TS render/cameraRig.ts 1:1）：正交相机——固定像素刻度 + 平移 / 旋转 / 缩放。
// 1× 时一个世界单位占 pixelsPerUnit 个 CSS 像素（点），窗口大小只决定看见多少地图。
//
// 移植口径：状态量（方位 / 俯角 / 缩放 / 目标点）全程 float64，与 JS number 同精度，
// 对拍由 camera_test.go 对 TS 的 CameraRig 逐状态比（testdata/golden/render/camera-anchors.json）；
// 相机本体是 scene3d 的 float32（渲染与 AnchorOf 共用同一份矩阵，所见即所报）。
// 三的 camera.zoom 是投影上的乘数，这里折进正交高度（height / zoom），画面逐像素等价。

import (
	"math"

	"github.com/nsgo-dev/game/pkg/math3d"
	"github.com/nsgo-dev/game/pkg/scene3d"

	"tiny-town-go/internal/sim"
)

const (
	// DefaultElevation 是默认俯角：与地平面的夹角，35°（TS DEFAULT_ELEVATION）。
	DefaultElevation = math.Pi / 180 * 35
	// DefaultAzimuth 是默认方位角：45°，网格在屏幕上呈菱形（TS DEFAULT_AZIMUTH）。
	DefaultAzimuth = math.Pi / 4
	// MinZoom / MaxZoom 是缩放倍数范围：0.5×–3×，默认 1×（TS MIN_ZOOM / MAX_ZOOM）。
	MinZoom = 0.5
	MaxZoom = 3

	// 俯角范围（TS MIN_ELEVATION / MAX_ELEVATION）。
	minElevation = math.Pi / 180 * 15
	maxElevation = math.Pi / 180 * 85

	// rotateSpeed 是拖拽旋转灵敏度：每像素多少弧度（TS ROTATE_SPEED）。
	rotateSpeed = 0.005
	// wheelZoomSpeed 是滚轮缩放灵敏度（TS WHEEL_ZOOM_SPEED）。
	wheelZoomSpeed = 0.0026
	// panLimitFactor 是平移边界：网格半对角线的倍数（TS PAN_LIMIT_FACTOR）。
	panLimitFactor = 1.5
)

// CameraView 是当前视角快照（TS CameraView）。
type CameraView struct {
	Azimuth   float64
	Elevation float64
	Zoom      float64
}

// cameraRig 是正交相机的状态机（TS CameraRig）。
type cameraRig struct {
	camera *scene3d.Camera

	// target 是取景目标点（可平移），center 是地图中心（平移边界绕它算），y 都是 0。
	targetX, targetY, targetZ float64
	centerX, centerY, centerZ float64
	panLimit                  float64
	// distance 是相机离目标点的距离：正交投影下不影响画面大小，只决定 near / far。
	distance float64

	azimuth   float64
	elevation float64
	zoom      float64
	// viewportWidth / Height 是视口尺寸（点）；pixelsPerUnit 是 1× 时一个世界单位占多少点。
	viewportWidth  float64
	viewportHeight float64
	pixelsPerUnit  float64
}

// newCameraRig 建相机（TS constructor）：bounds 给地图包围盒，pixelsPerUnit 给像素刻度。
func newCameraRig(bounds sim.GridBounds, pixelsPerUnit float64) *cameraRig {
	r := &cameraRig{
		centerX:        bounds.Center.X,
		centerY:        0,
		centerZ:        bounds.Center.Z,
		panLimit:       math.Hypot(bounds.Width, bounds.Depth) / 2 * panLimitFactor,
		distance:       math.Max(bounds.Width, bounds.Depth) * 2,
		azimuth:        DefaultAzimuth,
		elevation:      DefaultElevation,
		zoom:           1,
		viewportWidth:  1,
		viewportHeight: 1,
		pixelsPerUnit:  pixelsPerUnit,
	}
	r.targetX, r.targetY, r.targetZ = r.centerX, r.centerY, r.centerZ
	r.apply()
	return r
}

// view 是当前视角快照（TS view getter）。
func (r *cameraRig) view() CameraView {
	return CameraView{Azimuth: r.azimuth, Elevation: r.elevation, Zoom: r.zoom}
}

// resize 是视口尺寸变了：按同样的刻度重铺视锥，只是看见的世界范围变了（TS resize）。
func (r *cameraRig) resize(width, height float64) {
	if width <= 0 || height <= 0 {
		return
	}
	r.viewportWidth = width
	r.viewportHeight = height
	r.apply()
}

// setExtent 更新地图范围（TS setExtent）：只改中心与平移边界，镜头不动。
func (r *cameraRig) setExtent(bounds sim.GridBounds) {
	r.centerX, r.centerY, r.centerZ = bounds.Center.X, 0, bounds.Center.Z
	r.panLimit = math.Hypot(bounds.Width, bounds.Depth) / 2 * panLimitFactor
	r.apply()
}

// pan 是拖拽平移：画面跟着指针走；目标点夹在网格附近，别把画面拖没（TS pan）。
func (r *cameraRig) pan(dx, dy float64) {
	right := r.camera.Right()
	up := r.camera.Up()
	// 屏幕上 1 像素对应多少世界单位（TS：(camera.top - camera.bottom) / (zoom * viewportHeight)）
	worldPerPixel := r.frustumHeight() / (r.zoom * r.viewportHeight)
	r.targetX += -dx*worldPerPixel*float64(right.X) + dy*worldPerPixel*float64(up.X)
	r.targetY += -dx*worldPerPixel*float64(right.Y) + dy*worldPerPixel*float64(up.Y)
	r.targetZ += -dx*worldPerPixel*float64(right.Z) + dy*worldPerPixel*float64(up.Z)
	r.clampTarget()
	r.apply()
}

// targetPoint 是目标点的世界坐标（lookAt 点；TS targetPoint，拍照/寻路镜头用）。
func (r *cameraRig) targetPoint() (x, z float64) {
	return r.targetX, r.targetZ
}

// moveTo 目标点直接挪到 (x, z)：与拖拽同一条边界（TS moveTo，v0.4.0 新增）。
func (r *cameraRig) moveTo(x, z float64) {
	r.targetX, r.targetY, r.targetZ = x, r.centerY, z
	r.clampTarget()
	r.apply()
}

// clampTarget 目标点夹在网格附近，别把画面拖没（TS clampTarget）。
func (r *cameraRig) clampTarget() {
	r.targetX = r.centerX + clamp(r.targetX-r.centerX, -r.panLimit, r.panLimit)
	r.targetY = r.centerY + clamp(r.targetY-r.centerY, -r.panLimit, r.panLimit)
	r.targetZ = r.centerZ + clamp(r.targetZ-r.centerZ, -r.panLimit, r.panLimit)
}

// rotate 是拖拽旋转：左右改方位角，上下改俯角（TS rotate）。
func (r *cameraRig) rotate(dx, dy float64) {
	r.azimuth -= dx * rotateSpeed
	r.elevation = clamp(r.elevation+dy*rotateSpeed, minElevation, maxElevation)
	r.apply()
}

// zoomByWheel 是滚轮缩放：向上滚（deltaY < 0）放大（TS zoomByWheel）。
func (r *cameraRig) zoomByWheel(deltaY float64) {
	r.zoom = clamp(r.zoom*math.Exp(-deltaY*wheelZoomSpeed), MinZoom, MaxZoom)
	r.apply()
}

// zoomTo 是直接置缩放（捏合手势用；夹在 0.5×–3×）。
func (r *cameraRig) zoomTo(zoom float64) {
	r.zoom = clamp(zoom, MinZoom, MaxZoom)
	r.apply()
}

// reset 是回到默认视角：中心、45° 方位、35° 俯角、1×（TS reset）。
func (r *cameraRig) reset() {
	r.azimuth = DefaultAzimuth
	r.elevation = DefaultElevation
	r.zoom = 1
	r.targetX, r.targetY, r.targetZ = r.centerX, r.centerY, r.centerZ
	r.apply()
}

// frustumHeight 是视锥高度（世界单位，未乘 zoom）：视口点数 ÷ 每单位点数（TS apply 的 height）。
func (r *cameraRig) frustumHeight() float64 {
	return r.viewportHeight / r.pixelsPerUnit
}

// apply 把状态落进相机（TS apply）：位置 = 目标 + 方向 × 距离，视锥按固定刻度铺开。
func (r *cameraRig) apply() {
	dir := orbitDirection(r.elevation, r.azimuth)
	target := math3d.Vec3{X: float32(r.targetX), Y: float32(r.targetY), Z: float32(r.targetZ)}
	eye := math3d.Vec3{
		X: float32(r.targetX + dir[0]*r.distance),
		Y: float32(r.targetY + dir[1]*r.distance),
		Z: float32(r.targetZ + dir[2]*r.distance),
	}
	height := r.frustumHeight()
	aspect := r.viewportWidth / r.viewportHeight
	// 三的 camera.zoom 是投影乘数：折进正交高度等价（updateProjectionMatrix 按 1/zoom 缩放视锥）
	cam := scene3d.NewOrthographicCamera(eye, float32(height/r.zoom), float32(aspect), 0.1, float32(r.distance*4))
	cam.LookAt(target, math3d.Vec3Up())
	r.camera = cam
}

// orbitDirection 是相机相对目标点的方向（单位向量，TS orbitDirection）。
func orbitDirection(elevation, azimuth float64) [3]float64 {
	return [3]float64{
		math.Cos(elevation) * math.Sin(azimuth),
		math.Sin(elevation),
		math.Cos(elevation) * math.Cos(azimuth),
	}
}

// projectNdc 把世界点投影到裁剪空间，返回 x / y（TS Vector3.project(camera)）。
func (r *cameraRig) projectNdc(x, y, z float64) (float64, float64) {
	clip := r.camera.ViewProj().MulVec4(math3d.Vec4{X: float32(x), Y: float32(y), Z: float32(z), W: 1})
	return float64(clip.X), float64(clip.Y)
}

// anchorAt 把世界点投影到视图内的屏幕坐标（TS anchorOf 的投影段）：
// rect 是视图的布局框（原点相对父级），返回值与 TS 一样是「页面上的屏幕位置」。
func (r *cameraRig) anchorAt(x, y, z, rectX, rectY, rectWidth, rectHeight float64) (float64, float64) {
	ndcX, ndcY := r.projectNdc(x, y, z)
	return rectX + ((ndcX+1)/2)*rectWidth, rectY + ((1-ndcY)/2)*rectHeight
}

// groundAtScreenPoint 屏幕点 → 地面（y = 0）世界点（P4.7，TS raycaster × groundPlane）。
// 正交射线：过该像素的那条线从眼点出发沿视线走，打到 y = 0 就是地面点。
func (r *cameraRig) groundAtScreenPoint(px, py, rectX, rectY, rectWidth, rectHeight float64) (x, z float64, ok bool) {
	if rectWidth <= 0 || rectHeight <= 0 || r.camera == nil {
		return 0, 0, false
	}
	ndcX := ((px-rectX)/rectWidth)*2 - 1
	ndcY := 1 - ((py-rectY)/rectHeight)*2
	dir := orbitDirection(r.elevation, r.azimuth)
	eyeX := r.targetX + dir[0]*r.distance
	eyeY := r.targetY + dir[1]*r.distance
	eyeZ := r.targetZ + dir[2]*r.distance
	halfH := r.frustumHeight() / r.zoom / 2
	halfW := halfH * (r.viewportWidth / r.viewportHeight)
	right := r.camera.Right()
	up := r.camera.Up()
	oX := eyeX + float64(right.X)*ndcX*halfW + float64(up.X)*ndcY*halfH
	oY := eyeY + float64(right.Y)*ndcX*halfW + float64(up.Y)*ndcY*halfH
	oZ := eyeZ + float64(right.Z)*ndcX*halfW + float64(up.Z)*ndcY*halfH
	// 视线 = 眼点 → 目标（= -orbitDirection）
	fX, fY, fZ := -dir[0], -dir[1], -dir[2]
	if fY > -1e-9 && fY < 1e-9 {
		return 0, 0, false
	}
	t := -oY / fY
	return oX + fX*t, oZ + fZ*t, true
}

func clamp(value, min, max float64) float64 {
	if value < min {
		return min
	}
	if value > max {
		return max
	}
	return value
}
