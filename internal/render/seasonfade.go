package render

// seasonfade.go：换季状态机（TS hexGridScene.ts 的 startSeasonFade / settleSeasonFade / advance
// 的直译）。原型见 spike/season/fade.go（P3.3 毛坯；树层随 P4.3 并入）。
//
// 机制（ADR-004 §1）：
//   - 每层换色的几何带**两份**顶点色：`now`（当前显示）与 `next`（换之后），着色器按 `blend` 混；
//   - 换季只重算 `next`（地面 / 湖面：colorOf 按季重算），`blend` 按**现实秒** 1 秒走完（暂停也走完）；
//   - 走完（或中途又换季）先 `settle`：把 `now` 逐顶点混到当前画面上（`now += (next − now)·t`），
//     `blend` 归零 —— 中途换季时当前画面就是新一段的起点，不会跳色；
//   - 湖面另有一对「两档色之和」`pairFrom/pairTo` 与冰封程度 `frozen`（0 水 / 1 冰），同一根 `blend` 推。
//
// 纯 CPU：层只管两份颜色数组与脏标记，GPU 缓冲由渲染器在脏时重写。

import (
	"fmt"
	"math"

	"tiny-town-go/internal/sim"
)

// colorPair 是一层换色几何的两份顶点色。
type colorPair struct {
	now   []float32
	next  []float32
	dirty bool
}

func newColorPair(colors []float32) *colorPair {
	return &colorPair{now: append([]float32(nil), colors...), next: append([]float32(nil), colors...), dirty: true}
}

// setNow / setNext 直接铺一份颜色（截图用；状态机走 writeNext）。
// 长度必须与底模一致：copy 短了会留旧值尾巴、长了静默截断，都无痕。
func (c *colorPair) setNow(colors []float32) {
	if len(colors) != len(c.now) {
		panic(fmt.Sprintf("render: setNow 长度 %d ≠ 底模 %d", len(colors), len(c.now)))
	}
	copy(c.now, colors)
	c.dirty = true
}

func (c *colorPair) setNext(colors []float32) {
	if len(colors) != len(c.next) {
		panic(fmt.Sprintf("render: setNext 长度 %d ≠ 底模 %d", len(colors), len(c.next)))
	}
	copy(c.next, colors)
	c.dirty = true
}

// settle 把当前显示落成新起点：t=1 就是整份换过去，t<1 是停在当前画面上。
func (c *colorPair) settle(t float64) {
	for index := range c.now {
		c.now[index] = float32(float64(c.now[index]) + (float64(c.next[index])-float64(c.now[index]))*t)
	}
	c.dirty = true
}

// seasonLayer 是一层跟着季节换色的几何。
type seasonLayer interface {
	colorsOf(season sim.SeasonKind) []float32
	pair() *colorPair
}

// fillLayer 是一份按格填充（地面 / 湖面）：颜色按季现算（colorOf × 微噪）。
type fillLayer struct {
	fill   func(season sim.SeasonKind) []float32
	colors *colorPair
}

func (l *fillLayer) colorsOf(season sim.SeasonKind) []float32 { return l.fill(season) }
func (l *fillLayer) pair() *colorPair                         { return l.colors }

// seasonFade 是换季过渡的状态机。
type seasonFade struct {
	season      sim.SeasonKind // 这一次要去的季节（TS 的 season）
	from        sim.SeasonKind // 换之前的季节（在跑的过渡里新批次跟着它；中途再换是混合色，见 attach）
	fading      bool
	blend       float64 // 0 = 换之前，1 = 换之后
	frozen      float64 // 冰封程度：0 水 / 1 冰
	frozenFrom  float64
	frozenTo    float64
	pairFrom    [3]float64 // 湖面两档色之和
	pairTo      [3]float64
	fadeSeconds float64
	layers      []seasonLayer
	lakePair    func(sim.SeasonKind) [3]float64
	isFrozen    func(sim.SeasonKind) bool
}

func newSeasonFade(layers []seasonLayer, lakePair func(sim.SeasonKind) [3]float64, isFrozen func(sim.SeasonKind) bool, fadeSeconds float64, initial sim.SeasonKind) *seasonFade {
	return &seasonFade{
		season:      initial,
		from:        initial,
		fadeSeconds: fadeSeconds,
		layers:      layers,
		lakePair:    lakePair,
		isFrozen:    isFrozen,
		pairFrom:    lakePair(initial),
		pairTo:      lakePair(initial),
	}
}

// setSeason 换季：只把「换之后」的顶点色重算出来，颜色按 blend 淡过去。
func (f *seasonFade) setSeason(next sim.SeasonKind) {
	if next == f.season && !f.fading {
		return
	}
	f.settle()
	f.from = f.season
	f.season = next
	f.fading = true
	f.blend = 0
	for _, layer := range f.layers {
		layer.pair().setNext(layer.colorsOf(next))
	}
	f.pairTo = f.lakePair(next)
	f.frozenFrom = f.frozen
	f.frozenTo = 0
	if f.isFrozen(next) {
		f.frozenTo = 1
	}
}

// settle 把当前显示的颜色落成新起点。
func (f *seasonFade) settle() {
	if !f.fading {
		return
	}
	t := f.blend
	for _, layer := range f.layers {
		layer.pair().settle(t)
	}
	f.pairFrom = lerp3(f.pairFrom, f.pairTo, t)
	f.frozen = f.frozenFrom + (f.frozenTo-f.frozenFrom)*t
	f.fading = false
	f.blend = 0
	f.from = f.season
}

// advance 按现实秒推进过渡；返回这一帧是否在过渡（TS 用它决定要不要重画）。
func (f *seasonFade) advance(realSeconds float64) bool {
	if !f.fading {
		return false
	}
	f.blend = math.Min(1, f.blend+realSeconds/f.fadeSeconds)
	f.frozen = f.frozenFrom + (f.frozenTo-f.frozenFrom)*f.blend
	if f.blend >= 1 {
		f.settle()
	}
	return true
}

// show 直接摆出「from 季 → to 季、过渡走到 t」的画法（截图与对拍用）：
// 与状态机走到 t 时画面等价（mix(now, next, t) 与 settle 后的 now 逐顶点相同）。
func (f *seasonFade) show(from, to sim.SeasonKind, t float64) {
	f.season = to
	f.from = from
	f.fading = false
	f.blend = t
	for _, layer := range f.layers {
		layer.pair().setNow(layer.colorsOf(from))
		layer.pair().setNext(layer.colorsOf(to))
	}
	f.pairFrom = f.lakePair(from)
	f.pairTo = f.lakePair(to)
	f.frozenFrom, f.frozenTo = 0, 0
	if f.isFrozen(from) {
		f.frozenFrom = 1
	}
	if f.isFrozen(to) {
		f.frozenTo = 1
	}
	f.frozen = f.frozenFrom + (f.frozenTo-f.frozenFrom)*t
}

// attach 挂一份新层（树批次晚于色板到达）：在跑的过渡就跟着走（now=换之前、next=换之后，
// 与在场层同一根 blend），不过渡就直接摆到当前季（与 TS 的批次重建一致，不做淡入）。
// **不能 settle**——settle 会把整场钉在半途：启动即秋天时树批次晚到几百毫秒，
// 草地就永久停在半绿（P5.x 实测坑）。中途再换季时 from 是混合色，新批次按纯色起步，
// 1 秒内轻微不同步，落定后一致（TS 无此路径，有意偏差）。
func (f *seasonFade) attach(layer seasonLayer) {
	if f.fading {
		layer.pair().setNow(layer.colorsOf(f.from))
		layer.pair().setNext(layer.colorsOf(f.season))
	} else {
		layer.pair().setNow(layer.colorsOf(f.season))
		layer.pair().setNext(layer.colorsOf(f.season))
	}
	f.layers = append(f.layers, layer)
}

func lerp3(a, b [3]float64, t float64) [3]float64 {
	return [3]float64{a[0] + (b[0]-a[0])*t, a[1] + (b[1]-a[1])*t, a[2] + (b[2]-a[2])*t}
}
