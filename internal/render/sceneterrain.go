package render

// sceneterrain.go（P9.3 ⑦）：地形素材层的挂载与状态机（TS render/sceneTerrain.ts 1:1）——
// terrainField 的分带几何挂进场景：surface 批（换季淡变 + 昼夜 + 水面波光）、草叶花头实例批（吃风）。
// 镜头 LOD 两道：缩放低于阈值整层收起（fade/grow uniform 淡入淡出），转镜头按带的包围球剔除；
// 换季 / 积雪走「当前 / 换之后」两份颜色淡变（settle），建筑 / 田地的格不撒草（setBlocked 重建受影响带）。

import (
	"math"

	"tiny-town-go/internal/sim"
)

// TERRAIN_LOD_FADE_START/END 镜头缩放的淡入淡出区间：低于 START 全隐，高于 END 全显。
const (
	TerrainLODFadeStart = 0.78
	TerrainLODFadeEnd   = 0.96
	// lodFadeTau 淡入淡出的时间缓动（秒）：滚轮一格跳变也拉成顺滑过渡
	lodFadeTau = 0.12
)

// lodTargetOf 缩放 → 目标透明度：区间内平滑扫过。
func lodTargetOf(zoom float64) float64 {
	t := math.Min(1, math.Max(0, (zoom-TerrainLODFadeStart)/(TerrainLODFadeEnd-TerrainLODFadeStart)))
	return t * t * (3 - 2*t)
}

// seasonBloom 花季：春天五成、夏天全开、秋冬不开（花排在实例末尾，只改 count）。
var seasonBloom = map[string]float64{"spring": 0.5, "summer": 1, "autumn": 0, "winter": 0}

// TerrainBandMount 一带三类网格的挂载描述（供 renderer 建 GPU 批次）。
type TerrainBandMount struct {
	Surface     *TerrainFieldBand // surface 批（顶点级：positions/colors/colorsNext/waterMix）
	Blades      *TerrainInstances // 草叶实例批
	Heads       *TerrainInstances // 花头实例批
	BladeBase   int
	FlowerCount int
	BladeCount  int // 当前显形条数（bloom 控制：bladeBase + open）
	HeadCount   int
	Visible     bool
}

// TerrainLayer 地形素材层：分带挂载 + LOD / 换季 / 阻挡的状态机。
type TerrainLayer struct {
	Field       *TerrainField
	Mounts      []TerrainBandMount
	Season      string // 当前季
	NextSeason  string
	Snow        float64
	Fade        float64 // LOD 淡入（fade/grow uniform）
	ColorsDirty bool    // recolor/settle 后 GPU colors 要重传
	Enabled     bool
	Visible     bool
	zoom        float64
	fadeReady   bool
	targetFade  float64
	surfaceOf   func(season string) TerrainSurfaceOf
}

// NewTerrainLayer 建层（TS createTerrainLayer）：建场 + 两份颜色初写。
func NewTerrainLayer(cells []sim.TileCoord, terrainOf func(col, row int) string, seed uint32, blocked func() map[string]bool, density float64, surfaceOf func(season string) TerrainSurfaceOf) *TerrainLayer {
	season := "spring"
	palette := TerrainTileColorsOf(season, false)
	field := BuildTerrainField(cells, terrainOf, seed, blocked, density, palette)
	layer := &TerrainLayer{
		Field:      field,
		Season:     season,
		NextSeason: season,
		Enabled:    true,
		surfaceOf:  surfaceOf,
	}
	for i := range field.Bands {
		layer.Mounts = append(layer.Mounts, TerrainBandMount{
			Surface:     &field.Bands[i],
			Blades:      &field.Bands[i].Blades,
			Heads:       &field.Bands[i].Heads,
			BladeBase:   field.Bands[i].BladeBase,
			FlowerCount: field.Bands[i].FlowerCount,
		})
	}
	layer.applyBloom(season)
	layer.Field.Recolor("now", palette, 0, surfaceOf(season))
	layer.Field.Recolor("next", palette, 0, surfaceOf(season))
	layer.refreshTarget()
	return layer
}

// applyBloom 花季显形：花排在实例末尾，只改 count。
func (l *TerrainLayer) applyBloom(season string) {
	bloom := seasonBloom[season]
	for i := range l.Mounts {
		m := &l.Mounts[i]
		open := int(math.Round(float64(m.FlowerCount) * bloom))
		m.BladeCount = m.BladeBase + open
		m.HeadCount = open
	}
}

// setVisible 显隐落到三类网格上。
func (l *TerrainLayer) setVisible(next bool) {
	if next == l.Visible {
		return
	}
	l.Visible = next
	for i := range l.Mounts {
		l.Mounts[i].Visible = next
	}
}

// applyFade 把当前淡入值落到显隐上（fade/grow uniform 由 renderer 写）。
func (l *TerrainLayer) applyFade() {
	l.setVisible(l.Enabled && l.Fade > 0.001)
}

// refreshTarget 缩放 / 开关变了：直接落定淡入值。
// TS 是 0.12s 指数缓动（advance 推）；这里即变——缓动依赖真实秒推进（sceneTime 受倍速影响），
// 视觉差异仅滚轮一格的 0.12s 顺滑，记偏差（P9.3）。
func (l *TerrainLayer) refreshTarget() {
	if l.Enabled {
		l.targetFade = lodTargetOf(l.zoom)
	} else {
		l.targetFade = 0
	}
	l.fadeReady = true
	l.Fade = l.targetFade
	l.applyFade()
}

// SetZoom 镜头缩放变了。
func (l *TerrainLayer) SetZoom(zoom float64) {
	l.zoom = zoom
	l.refreshTarget()
}

// Advance 每帧推淡入淡出缓动：还在变返回 true（场景要重画）。
func (l *TerrainLayer) Advance(realSeconds float64) bool {
	if !l.fadeReady || l.Fade == l.targetFade {
		return false
	}
	if math.Abs(l.targetFade-l.Fade) < 0.002 {
		l.Fade = l.targetFade
		l.applyFade()
		return false
	}
	t := 0.0
	if realSeconds > 0 {
		t = 1 - math.Exp(-realSeconds/lodFadeTau)
	}
	l.Fade += (l.targetFade - l.Fade) * t
	l.applyFade()
	return true
}

// SetEnabled 开关：关 = 整层收起。
func (l *TerrainLayer) SetEnabled(next bool) {
	l.Enabled = next
	l.refreshTarget()
}

// SetBlocked 挡草的格（建筑 / 田地）：变了只重建受影响的带。
func (l *TerrainLayer) SetBlocked(next map[string]bool) {
	blocked := l.Field.blocked()
	affected := map[int]bool{}
	for key := range next {
		if !blocked[key] {
			affected[l.bandOfKey(key)] = true
		}
	}
	for key := range blocked {
		if !next[key] {
			affected[l.bandOfKey(key)] = true
		}
	}
	if len(affected) == 0 {
		return
	}
	l.Field.blocked = func() map[string]bool { return next }
	for index := range affected {
		if index < 0 || index >= len(l.Mounts) {
			continue
		}
		built := l.Field.RebuildBand(index)
		l.Mounts[index].Surface = built
		l.Mounts[index].Blades = &built.Blades
		l.Mounts[index].Heads = &built.Heads
		l.Mounts[index].BladeBase = built.BladeBase
		l.Mounts[index].FlowerCount = built.FlowerCount
	}
	// 新带的颜色是占位色：两份各按当前 / 换之后的季与雪量补上
	paletteNow := TerrainTileColorsOf(l.Season, false)
	l.Field.Recolor("now", paletteNow, l.Snow, l.surfaceOf(l.Season))
	paletteNext := TerrainTileColorsOf(l.NextSeason, false)
	l.Field.Recolor("next", paletteNext, l.Snow, l.surfaceOf(l.NextSeason))
	l.applyBloom(l.NextSeason)
}

// RecolorNext 换季：写「换之后」那份色，淡变走共享的 seasonBlend。
func (l *TerrainLayer) RecolorNext(season string) {
	l.ColorsDirty = true
	l.NextSeason = season
	palette := TerrainTileColorsOf(season, false)
	l.Field.Recolor("next", palette, l.Snow, l.surfaceOf(season))
	l.applyBloom(season)
}

// RecolorNow 直切重上色（积雪逐小时变）：两份一起写当前色。
func (l *TerrainLayer) RecolorNow(season string, snow float64) {
	l.ColorsDirty = true
	l.Season = season
	l.NextSeason = season
	l.Snow = snow
	palette := TerrainTileColorsOf(season, false)
	l.Field.Recolor("now", palette, snow, l.surfaceOf(season))
	l.Field.Recolor("next", palette, snow, l.surfaceOf(season))
	l.applyBloom(season)
}

// Settle 淡变收尾：把「后」按进度落成「前」（与地面 / 树同一条接）。
func (l *TerrainLayer) Settle(t float64) {
	l.ColorsDirty = true
	settlePair := func(now, next []float32) {
		for index := range now {
			now[index] += (next[index] - now[index]) * float32(t)
		}
	}
	for i := range l.Field.Bands {
		band := &l.Field.Bands[i]
		settlePair(band.Colors, band.ColorsNext)
		settlePair(band.Blades.ColorsNow, band.Blades.ColorsNext)
		settlePair(band.Heads.ColorsNow, band.Heads.ColorsNext)
	}
	if t >= 1 {
		l.Season = l.NextSeason
	}
}

// bandOfKey 键（col,row）落在哪一带：SetBlocked 按它找要重建的带。
func (l *TerrainLayer) bandOfKey(key string) int {
	var col, row int
	for i := 0; i < len(key); i++ {
		if key[i] == ',' {
			parseCoord(key[:i], &col)
			parseCoord(key[i+1:], &row)
			break
		}
	}
	return l.Field.BandIndexOf(col, row)
}

func parseCoord(s string, out *int) {
	v := 0
	neg := false
	for i := 0; i < len(s); i++ {
		if s[i] == '-' {
			neg = true
			continue
		}
		v = v*10 + int(s[i]-'0')
	}
	if neg {
		v = -v
	}
	*out = v
}

// BlockedKeysOf 挡草的格：建筑 / 田地占的格。
func BlockedKeysOf(sites []sim.TileCoord, fields []sim.TileCoord) map[string]bool {
	keys := map[string]bool{}
	for _, c := range sites {
		keys[sim.TileKey(c)] = true
	}
	for _, c := range fields {
		keys[sim.TileKey(c)] = true
	}
	return keys
}
