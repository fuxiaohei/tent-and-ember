package render

// 天气层（P4.6，TS sceneWeather/cloudLayout/cloudShadows/precipitation 1:1）：
// 云影一片片铺在地块上匀速飘（28 片一 draw，漂移在顶点、毛边在片元、地块遮罩裁剪），
// 雨丝 / 雪花是恒宽面带（软件光栅无 1px 线拓扑，沿 P4.2 网格线的面带口径）。
// 淡入淡出按现实秒走（暂停也走完），漂移与下落跟倍率。

import (
	"math"

	"tiny-town-go/internal/sim"
)

// —— 云影布局（cloudLayout.ts 1:1：纯数学）——

const (
	cloudFieldMargin   = 10 // 影子铺开的矩形：地块四周各留这么多（大于最大半径）
	cloudRows          = 4  // 影子的排布：四排 × 每排七片
	cloudCols          = 7
	cloudRadiusMin     = 6 // 影子半径区间（世界单位）
	cloudRadiusSpread  = 2
	cloudXJitter       = 0.6 // 网格抖动
	cloudZJitter       = 0.6
	cloudSpeedMin      = 2.0 // 漂移速度区间（世界单位 / 缩放秒）
	cloudSpeedSpread   = 2.8
	cloudPlaceSalt     = 0x6a09e667
	cloudDirectionSalt = 0xbb67ae85
	cloudShapeSalt     = 0x3c6ef372
	cloudBlobSalt      = 0x9e3779b9 // 形状种子 → 波瓣参数
)

// cloudBlob 一片云影：位置、半径、形状种子。
type cloudBlob struct {
	x, z   float64
	radius float64
	shape  int
}

// shadowField 一整套云影：铺开的区域、飘的方向与速度、每一片影子。
type shadowField struct {
	minX, maxX, minZ, maxZ float64
	speed                  float64
	dirX, dirZ             float64 // 单位向量
	blobs                  []cloudBlob
}

// layoutCloudShadows 按种子铺一套云影（TS layoutCloudShadows；rng 流顺序 = TS）。
func layoutCloudShadows(rect sim.FrameRect, seed uint32) shadowField {
	area := [4]float64{rect.MinX - cloudFieldMargin, rect.MaxX + cloudFieldMargin,
		rect.MinZ - cloudFieldMargin, rect.MaxZ + cloudFieldMargin}
	width := area[1] - area[0]
	depth := area[3] - area[2]
	placeRng := sim.Mulberry32(sim.MixSeed(seed, cloudPlaceSalt))
	directionRng := sim.Mulberry32(sim.MixSeed(seed, cloudDirectionSalt))
	shapeRng := sim.Mulberry32(sim.MixSeed(seed, cloudShapeSalt))

	field := shadowField{minX: area[0], maxX: area[1], minZ: area[2], maxZ: area[3]}
	for row := 0; row < cloudRows; row++ {
		for col := 0; col < cloudCols; col++ {
			field.blobs = append(field.blobs, cloudBlob{
				x:      area[0] + ((float64(col)+0.5+(placeRng()-0.5)*cloudXJitter)/cloudCols)*width,
				z:      area[2] + ((float64(row)+0.5+(placeRng()-0.5)*cloudZJitter)/cloudRows)*depth,
				radius: cloudRadiusMin + placeRng()*cloudRadiusSpread,
				shape:  int(shapeRng() * 0x7fffffff),
			})
		}
	}
	angle := directionRng() * math.Pi * 2
	field.speed = cloudSpeedMin + directionRng()*cloudSpeedSpread
	field.dirX, field.dirZ = math.Cos(angle), math.Sin(angle)
	return field
}

// —— 云影运行态（cloudShadows.ts 的 CPU 面；几何 / 材质在渲染侧）——

const (
	cloudFadeSeconds = 1.6 // 天气过渡秒（TS WEATHER_FADE_SECONDS）
)

// 轮廓的起伏：三个正弦波（瓣数 / 幅度区间），波瓣参数按形状种子抽（TS LOBES）。
var (
	cloudLobeWaves  = [3]int{2, 3, 5}
	cloudLobeMin    = [3]float64{0.08, 0.05, 0.02}
	cloudLobeSpread = [3]float64{0.14, 0.09, 0.05}
)

// cloudShadowRun 一套云影的运行态（漂移 / 淡入淡出 / 覆盖过渡）。
type cloudShadowRun struct {
	field shadowField

	elapsed    float64 // 漂移累计的缩放秒
	progress   float64 // 淡入淡出进度 0~1（smoothstep 后进 uniform）
	targetShow bool
	visible    bool // 在画面里（含淡出中的几帧）

	coverage         float64 // 面积倍率（边长口径：开方后进轮廓半径）
	coverageFrom     float64
	coverageTo       float64
	coverageProgress float64
}

// newCloudShadowRun 挂一套云影（TS createCloudShadows 的运行态部分）。
func newCloudShadowRun(field shadowField) *cloudShadowRun {
	return &cloudShadowRun{field: field, coverage: 1, coverageFrom: 1, coverageTo: 1, coverageProgress: 1}
}

// setVisible 多云 / 雨天显示；晴天先淡出，到 0 后整组藏起来。
func (c *cloudShadowRun) setVisible(visible bool) {
	c.targetShow = visible
	if visible {
		c.visible = true
	}
}

// setCoverage 覆盖面积倍率：1 = 多云，雨 / 雪更大；在 1.6 秒里平滑补过去。
func (c *cloudShadowRun) setCoverage(next float64) {
	if next == c.coverageTo {
		return
	}
	c.coverageFrom, c.coverageTo, c.coverageProgress = c.coverage, next, 0
}

// advance 推进云影：scaled 跟倍率（漂移），real 只给淡入淡出与覆盖过渡。
func (c *cloudShadowRun) advance(scaled, real float64) bool {
	changed := false
	if c.visible && scaled > 0 {
		c.elapsed += scaled
		changed = true
	}
	if real > 0 {
		sign := -1.0
		if c.targetShow {
			sign = 1
		}
		next := clamp01(c.progress + sign*real/cloudFadeSeconds)
		if next != c.progress {
			c.progress = next
			changed = true
		}
		if c.coverageProgress < 1 {
			c.coverageProgress = math.Min(1, c.coverageProgress+real/cloudFadeSeconds)
			t := c.coverageProgress * c.coverageProgress * (3 - 2*c.coverageProgress)
			c.coverage = c.coverageFrom + (c.coverageTo-c.coverageFrom)*t
			changed = true
		}
	}
	if !c.targetShow && c.progress == 0 {
		c.visible = false
	}
	return changed
}

// cloudCoverageOf 云影的覆盖面积倍率：多云是基准，雨雪盖得多两成（TS cloudCoverageOf）。
func cloudCoverageOf(weather string) float64 {
	if weather == "rain" || weather == "snow" {
		return 1.32
	}
	return 1
}

// —— 降水（precipitation.ts 的 CPU 面：flakes 模拟 + 每帧写段顶点）——

const (
	precipFallHeight  = 7.0  // 落区高度：从地面往上几格
	precipDropRadius  = 0.85 // 撒点半径：不超过六边形的内切圆
	precipSwingFactor = 0    // 占位（雪的摇摆参数在 precipKind）
)

// precipKind 一场降水的参数：雨与雪只差这张表（TS KINDS）。
type precipKind struct {
	perCell                 int
	speedMin, speedSpread   float64
	lengthMin, lengthSpread float64
	slantMin, slantSpread   float64
	color                   [3]float64
	opacity                 float64
	swayAmp, swayRate       float64
	salt                    uint32
}

var precipRain = precipKind{
	perCell: 3, speedMin: 13, speedSpread: 5,
	lengthMin: 0.35, lengthSpread: 0.25,
	slantMin: 0.16, slantSpread: 0.12,
	color: [3]float64{0xe8 / 255.0, 0xee / 255.0, 0xf6 / 255.0}, opacity: 0.55,
	swayAmp: 0, swayRate: 0, salt: 0x510e527f,
}

var precipSnow = precipKind{
	perCell: 10, speedMin: 1.2, speedSpread: 0.8,
	lengthMin: 0.08, lengthSpread: 0.06,
	slantMin: 0.04, slantSpread: 0.04,
	color: [3]float64{1, 1, 1}, opacity: 0.85,
	swayAmp: 0.2, swayRate: 1.2, salt: 0x2f8e4c1d,
}

// precipFlake 一片降水：位置、落速、大小、摇摆相位。
type precipFlake struct {
	x, y, z float64
	speed   float64
	length  float64
	phase   float64
}

// precipitation 一场降水的运行态（下落 / 重生 / 淡入淡出）。
type precipitation struct {
	params precipKind
	cells  []sim.TileCoord
	rng    func() float64

	windX, windZ              float64
	slant                     float64
	streakX, streakY, streakZ float64

	flakes     []precipFlake
	positions  []float32 // 段顶点（每片 2 点 × 3；面带展开在建流时做）
	elapsed    float64   // 摇摆相位的场景时钟
	progress   float64
	targetShow bool
	visible    bool
}

// newPrecipitation 撒一场降水（TS createPrecipitation；rng 流顺序 = TS）。
func newPrecipitation(cells []sim.TileCoord, seed uint32, params precipKind) *precipitation {
	rng := sim.Mulberry32(sim.MixSeed(seed, params.salt))
	angle := rng() * math.Pi * 2
	slant := params.slantMin + rng()*params.slantSpread
	p := &precipitation{
		params: params,
		cells:  cells,
		rng:    rng,
		windX:  math.Cos(angle), windZ: math.Sin(angle),
		slant: slant,
	}
	norm := math.Sqrt(1 + slant*slant)
	p.streakX = (p.windX * slant) / norm
	p.streakY = -1 / norm
	p.streakZ = (p.windZ * slant) / norm

	for i := 0; i < len(cells)*params.perCell; i++ {
		at := p.spawn()
		p.flakes = append(p.flakes, precipFlake{
			x: at[0], y: p.rng() * precipFallHeight, z: at[1],
			speed:  params.speedMin + p.rng()*params.speedSpread,
			length: params.lengthMin + p.rng()*params.lengthSpread,
			phase:  p.phase(),
		})
	}
	p.positions = make([]float32, len(p.flakes)*6)
	p.writePositions()
	return p
}

// phase 相位只给带摇摆的种类抽（TS 同款）。
func (p *precipitation) phase() float64 {
	if p.params.swayAmp == 0 {
		return 0
	}
	return p.rng() * math.Pi * 2
}

// spawn 在随机格子里撒一个随机点（TS spawn）。
func (p *precipitation) spawn() [2]float64 {
	cell := p.cells[int(p.rng()*float64(len(p.cells)))]
	center := sim.TileCenter(cell.Col, cell.Row)
	angle := p.rng() * math.Pi * 2
	radius := math.Sqrt(p.rng()) * precipDropRadius
	return [2]float64{center.X + math.Cos(angle)*radius, center.Z + math.Sin(angle)*radius}
}

// writePositions 把每片降水的线段写进顶点数组（TS writePositions）。
func (p *precipitation) writePositions() {
	for i := range p.flakes {
		flake := &p.flakes[i]
		half := flake.length / 2
		sway := 0.0
		if p.params.swayAmp != 0 {
			sway = math.Sin(p.elapsed*p.params.swayRate+flake.phase) * p.params.swayAmp
		}
		swayX, swayZ := p.windX*sway, p.windZ*sway
		off := i * 6
		p.positions[off] = float32(flake.x + swayX - p.streakX*half)
		p.positions[off+1] = float32(flake.y - p.streakY*half)
		p.positions[off+2] = float32(flake.z + swayZ - p.streakZ*half)
		p.positions[off+3] = float32(flake.x + swayX + p.streakX*half)
		p.positions[off+4] = float32(flake.y + p.streakY*half)
		p.positions[off+5] = float32(flake.z + swayZ + p.streakZ*half)
	}
}

// setVisible 降水中显示；晴天 / 多云先淡出，到 0 后整组藏起来。
func (p *precipitation) setVisible(visible bool) {
	p.targetShow = visible
	if visible {
		p.visible = true
	}
}

// advance 推进降水：下落跟倍率、淡入淡出按现实秒（TS advance）。
func (p *precipitation) advance(scaled, real float64) bool {
	changed := false
	if p.visible && scaled > 0 {
		p.elapsed += scaled
		for i := range p.flakes {
			flake := &p.flakes[i]
			flake.y -= flake.speed * scaled
			flake.x += p.windX * p.slant * flake.speed * scaled
			flake.z += p.windZ * p.slant * flake.speed * scaled
			if flake.y < 0 {
				// 单帧下落可能超过整个落区高度，按落区取模才不会留在地面以下
				flake.y = math.Mod(math.Mod(flake.y, precipFallHeight)+precipFallHeight, precipFallHeight)
				at := p.spawn()
				flake.x, flake.z = at[0], at[1]
			}
		}
		p.writePositions()
		changed = true
	}
	if real > 0 {
		sign := -1.0
		if p.targetShow {
			sign = 1
		}
		next := clamp01(p.progress + sign*real/cloudFadeSeconds)
		if next != p.progress {
			p.progress = next
			changed = true
		}
	}
	if !p.targetShow && p.progress == 0 {
		p.visible = false
	}
	return changed
}

// —— 天气层（sceneWeather.ts 1:1）——

// weatherLayer 云影 + 降水的一层：切天气、逐帧推进。
type weatherLayer struct {
	mask   mapMask
	shards *cloudShadowRun
	rain   *precipitation
	snow   *precipitation

	weather string
	reseed  int // 重掷次数（云影换套的种子偏移）
}

// newWeatherLayer 建一层天气（mapMask 烘一次；云影切出去时重掷、降水常驻待命）。
func newWeatherLayer(frame sim.TileFrame, tiles *sim.TileMap, cells []sim.TileCoord, seed uint32) *weatherLayer {
	l := &weatherLayer{
		mask:    buildMapMask(frame, tiles),
		rain:    newPrecipitation(cells, seed, precipRain),
		snow:    newPrecipitation(cells, seed, precipSnow),
		weather: "sunny",
	}
	return l
}

// setWeather 切天气（TS setWeather）：只在从晴天完整切出去时重掷一套云；
// 快速来回切时沿用同一套云，淡入淡出反向走。
func (l *weatherLayer) setWeather(next string, seed uint32) {
	shadowsVisible := next != "sunny"
	if shadowsVisible && l.weather == "sunny" && (l.shards == nil || !l.shards.visible) {
		l.shards = newCloudShadowRun(layoutCloudShadows(l.mask.rect, seed&0x7fffffff))
	}
	l.weather = next
	if l.shards != nil {
		l.shards.setVisible(shadowsVisible)
		l.shards.setCoverage(cloudCoverageOf(next))
	}
	l.rain.setVisible(next == "rain")
	l.snow.setVisible(next == "snow")
}
