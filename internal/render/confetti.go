package render

// 瞬时效果（P4.6，TS confetti.ts 1:1 的粒子部分）：建成彩花、动工尘土、节庆烟花。
// 粒子按撮走：一撮一撮播完即毁、同时最多 6 撮（满了先收最老的）；吃现实秒——暂停也播完。
// v0.4.0 变化：TS 也把 Points 换成朝镜头面片（WebGPU 点精灵恒 1px）= 与本层现有方案同款，
// 并新增 firework 档（粒多、外扩大、重力轻）。
//
// TS 用 Points（点精灵）；全后端统一三角形列表，这里改「面朝相机的方片」等价：
// 正交投影下 sizeAttenuation 的点就是定尺寸方片，2 三角一粒。顶点每帧 CPU 重写（一撮几十粒）。
// 完工「弹一下」（POP 0.85→1）是逐建筑的缩放动画，归 P4.8 特效（合批里逐件缩放要另开档）。

import "math"

const (
	maxBursts = 6 // 同时在播的粒子撮数：再多先收最老的

	// 彩花：一撮几粒 / 粒子边长 / 上抛速度 / 外扩速度 / 重力 / 生命（TS CONFETTI_*）
	confettiCount   = 26
	confettiSize    = 0.12
	confettiUpMin   = 2.4
	confettiUpMax   = 3.6
	confettiOutMin  = 0.6
	confettiOutMax  = 1.6
	confettiGravity = 6
	confettiLife    = 1.3
	// 尘土：贴地低抛、短促、土色（TS DUST_*）
	dustCount   = 14
	dustSize    = 0.16
	dustUpMin   = 0.3
	dustUpMax   = 0.8
	dustOutMin  = 0.35
	dustOutMax  = 0.9
	dustGravity = 1.6
	dustLife    = 0.8
	// 烟花：粒多、外扩大、重力轻，彩色（TS FIREWORK_*，v0.4.0 新增）
	fireworkCount   = 90
	fireworkSize    = 0.12
	fireworkUpMin   = 1.2
	fireworkUpMax   = 2.4
	fireworkOutMin  = 1.6
	fireworkOutMax  = 3.2
	fireworkGravity = 0.9
	fireworkLife    = 1.6
)

// burstSpec 一撮的参数表（TS v0.4.0 BurstSpec/BURST_SPECS）。
type burstSpec struct {
	count          int
	size           float64
	upMin, upMax   float64
	outMin, outMax float64
	gravity        float64
	life           float64
	colorful       bool // 彩花六色随机 vs 固定尘土色
}

// burstSpecs 三档撮的规格表。
var burstSpecs = map[string]burstSpec{
	"confetti": {confettiCount, confettiSize, confettiUpMin, confettiUpMax, confettiOutMin, confettiOutMax, confettiGravity, confettiLife, true},
	"dust":     {dustCount, dustSize, dustUpMin, dustUpMax, dustOutMin, dustOutMax, dustGravity, dustLife, false},
	"firework": {fireworkCount, fireworkSize, fireworkUpMin, fireworkUpMax, fireworkOutMin, fireworkOutMax, fireworkGravity, fireworkLife, true},
}

// confettiColors 彩花六色（TS CONFETTI_COLORS，sRGB）。
var confettiColors = [6][3]float64{
	{0xe2 / 255.0, 0x70 / 255.0, 0x7f / 255.0},
	{0xe9 / 255.0, 0xb4 / 255.0, 0x4c / 255.0},
	{0x7f / 255.0, 0xbf / 255.0, 0x8e / 255.0},
	{0x6a / 255.0, 0x9f / 255.0, 0xd8 / 255.0},
	{0xc7 / 255.0, 0x8b / 255.0, 0xd6 / 255.0},
	{0xf2 / 255.0, 0xe9 / 255.0, 0xd8 / 255.0},
}

// dustColor 尘土色（TS DUST_COLOR #cbb894）。
var dustColor = [3]float64{0xcb / 255.0, 0xb8 / 255.0, 0x94 / 255.0}

// confettiParticle 一粒：位置与速度，落地就趴着等生命走完。
type confettiParticle struct {
	x, y, z    float64
	vx, vy, vz float64
	r, g, b    float64
}

// confettiBurst 一撮粒子（彩花 / 尘土共用结构，参数不同）。
type confettiBurst struct {
	particles []confettiParticle
	gravity   float64
	life      float64
	age       float64
	size      float64
}

// confettiLayer 粒子层（TS createEffectsLayer 的 burst/advance 部分）。
type confettiLayer struct {
	bursts []*confettiBurst
	rng    func() float64
}

// newConfettiLayer 建粒子层（rng 给喷射角 / 速度抖动；确定性可回放）。
func newConfettiLayer(seed uint32) *confettiLayer {
	return &confettiLayer{rng: mulberry32Fixed(seed)}
}

// mulberry32Fixed 固定种子的逐次随机（粒子层自己的流）。
func mulberry32Fixed(seed uint32) func() float64 {
	state := seed
	return func() float64 {
		state += 0x6D2B79F5
		t := state
		t = (t ^ (t >> 15)) * (t | 1)
		t ^= t + (t^(t>>7))*(t|61)
		return float64((t^(t>>14))>>0) / float64(uint64(1)<<32)
	}
}

// burst 喷一撮粒子：confetti = 建成彩花（建筑顶抛散），dust = 动工尘土（贴地扬尘），
// firework = 烟花（粒多外扩重力轻，节庆用；TS v0.4.0 新增档）。
func (c *confettiLayer) burst(x, y, z float64, kind string) {
	spec := burstSpecs[kind]
	b := &confettiBurst{gravity: spec.gravity, life: spec.life, size: spec.size}
	for i := 0; i < spec.count; i++ {
		angle := c.rng() * 2 * math.Pi
		out := spec.outMin + c.rng()*(spec.outMax-spec.outMin)
		color := dustColor
		if spec.colorful {
			color = confettiColors[int(c.rng()*float64(len(confettiColors)))%len(confettiColors)]
		}
		b.particles = append(b.particles, confettiParticle{
			x: x, y: y, z: z,
			vx: math.Cos(angle) * out,
			vy: spec.upMin + c.rng()*(spec.upMax-spec.upMin),
			vz: math.Sin(angle) * out,
			r:  color[0], g: color[1], b: color[2],
		})
	}
	c.bursts = append(c.bursts, b)
	// 满了先收最老的（TS MAX_BURSTS）
	for len(c.bursts) > maxBursts {
		c.bursts = c.bursts[1:]
	}
}

// advance 推进粒子（现实秒：暂停也播完）；返回还有没有在播。
func (c *confettiLayer) advance(realSeconds float64) bool {
	kept := c.bursts[:0:0]
	for _, b := range c.bursts {
		b.age += realSeconds
		if b.age >= b.life {
			continue
		}
		for i := range b.particles {
			p := &b.particles[i]
			p.vy -= b.gravity * realSeconds
			p.x += p.vx * realSeconds
			p.y += p.vy * realSeconds
			p.z += p.vz * realSeconds
		}
		kept = append(kept, b)
	}
	c.bursts = kept
	return len(c.bursts) > 0
}

// writeVertices 把在播粒子写成面朝相机的方片（pos + color，6 float/顶点；两三角）。
// right/up 是相机的屏幕右 / 上（正交下世界向量）；方片在 CPU 展开，着色器就是普通色三角。
func (c *confettiLayer) writeVertices(rightX, rightY, rightZ, upX, upY, upZ float64) []float32 {
	out := make([]float32, 0, len(c.bursts)*confettiCount*36)
	corners := [6][2]float64{{-1, -1}, {1, -1}, {1, 1}, {-1, -1}, {1, 1}, {-1, 1}}
	for _, b := range c.bursts {
		half := b.size / 2
		for i := range b.particles {
			p := &b.particles[i]
			for _, corner := range corners {
				out = append(out,
					float32(p.x+rightX*corner[0]*half+upX*corner[1]*half),
					float32(p.y+rightY*corner[0]*half+upY*corner[1]*half),
					float32(p.z+rightZ*corner[0]*half+upZ*corner[1]*half),
					float32(p.r), float32(p.g), float32(p.b))
			}
		}
	}
	return out
}
