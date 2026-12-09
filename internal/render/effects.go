package render

// 特效收尾（P4.8）：火堆 halo 光晕贴片（假 bloom）与放置虚影的悬停抖动。
//
// halo：TS `buildingMount` 的 Sprite 径向渐变贴片 1:1——64×64 暖色渐变纹理（sRGB），
// 内 / 外两层各一片（外层 2.2× 大、0.35 成数），加色混合、不写深度、面朝相机；
// 透明度按夜色两档（FIRE_HALO day 0.4 / night 0.57）。贴片在 CPU 展开成方片（正交下
// sizeAttenuation 的 Sprite ≈ 定尺寸面片），纹理上传走 P4.6 铺的贴图基建。
// 悬停抖动：不能落的格子上虚影 x 向甩 0.2s 衰减（TS SHAKE_* 同式）。

import (
	"math"

	"tiny-town-go/internal/sim"
)

// halo 常量（TS buildingMount.ts）。
const (
	fireHaloSize    = 0.8  // 光晕直径（世界单位）
	haloOuterSize   = 2.2  // 外层放大的倍数
	haloOuterDim    = 0.35 // 外层透明度成数
	haloLift        = 0.16 // 光晕离火根的抬升
	haloDay         = 0.4  // 透明度：白天档
	haloNight       = 0.57 // 透明度：夜里档
	haloTextureSize = 64   // 贴图边长
)

// shake 常量（TS scenePlacement.ts 的 SHAKE_*）。
const (
	shakeSeconds = 0.2
	shakeAmp     = 0.06
	shakeFreq    = 70
)

// fireHaloOpacity 光晕透明度：内 / 外层共用一条曲线，外层按成数压（TS fireHaloOpacity）。
func fireHaloOpacity(nightness, dim float64) float64 {
	return (haloDay + (haloNight-haloDay)*nightness) * dim
}

// haloTexture 火堆光晕贴图：中心亮、向外一圈圈化开的暖色渐变（TS createFireHaloTexture 1:1，
// sRGB 值存 RGBA8；径向渐变逐纹素插值）。返回 RGBA 字节。
func haloTexture() []uint8 {
	size := haloTextureSize
	out := make([]uint8, size*size*4)
	// 三个渐变站（sRGB + alpha）：0 / 0.4 / 1
	type stop struct {
		at float64
		r  float64
		g  float64
		b  float64
		a  float64
	}
	stops := []stop{
		{0, 255, 227, 181, 0.9},
		{0.4, 255, 199, 135, 0.34},
		{1, 255, 183, 110, 0},
	}
	center := (float64(size) - 1) / 2
	for row := 0; row < size; row++ {
		for col := 0; col < size; col++ {
			dx, dy := float64(col)-center, float64(row)-center
			radius := math.Hypot(dx, dy) / (float64(size) / 2)
			if radius > 1 {
				radius = 1
			}
			var at stop
			for i := 1; i < len(stops); i++ {
				if radius <= stops[i].at {
					prev, next := stops[i-1], stops[i]
					t := (radius - prev.at) / (next.at - prev.at)
					at = stop{r: prev.r + (next.r-prev.r)*t,
						g: prev.g + (next.g-prev.g)*t,
						b: prev.b + (next.b-prev.b)*t,
						a: prev.a + (next.a-prev.a)*t}
					break
				}
			}
			off := (row*size + col) * 4
			out[off] = uint8(at.r)
			out[off+1] = uint8(at.g)
			out[off+2] = uint8(at.b)
			out[off+3] = uint8(math.Round(at.a * 255))
		}
	}
	return out
}

// haloSpot 一处火根：halo 摆在火根上方（内层 + 外层各一片）。
type haloSpot struct {
	x, y, z float64
}

// writeHaloVertices 光晕方片面朝相机展开（内 / 外两层，逐顶点 uv + dim）：
// 6 float/顶点（pos 3 + uv 2 + dim 1），每片 6 顶点。
func writeHaloVertices(spots []haloSpot, rightX, rightY, rightZ, upX, upY, upZ float64) []float32 {
	out := make([]float32, 0, len(spots)*2*36)
	type layer struct {
		size float64
		dim  float64
	}
	layers := [2]layer{{fireHaloSize, 1}, {fireHaloSize * haloOuterSize, haloOuterDim}}
	corners := [6][2]float64{{-1, -1}, {1, -1}, {1, 1}, {-1, -1}, {1, 1}, {-1, 1}}
	uvs := [6][2]float64{{0, 1}, {1, 1}, {1, 0}, {0, 1}, {1, 0}, {0, 0}}
	for _, spot := range spots {
		for _, one := range layers {
			half := one.size / 2
			for i, corner := range corners {
				out = append(out,
					float32(spot.x+rightX*corner[0]*half+upX*corner[1]*half),
					float32(spot.y+rightY*corner[0]*half+upY*corner[1]*half),
					float32(spot.z+rightZ*corner[0]*half+upZ*corner[1]*half),
					float32(uvs[i][0]), float32(uvs[i][1]),
					float32(one.dim))
			}
		}
	}
	return out
}

// shakeOffset 虚影的悬停抖动偏移（TS advanceEffects 的 ghost.position.x 项）：
// 不能落的格子上甩 0.2s，幅度线性衰减；返回偏移与「还在抖吗」。
func shakeOffset(shakeT float64) (offset float64, active bool) {
	if shakeT < 0 {
		return 0, false
	}
	return math.Sin(shakeT*shakeFreq) * shakeAmp * (1 - shakeT/shakeSeconds), true
}

// pop 常量（TS confetti.ts 的 POP_*）：完工弹一下 0.85 → 1。
const (
	popFrom    = 0.85
	popSeconds = 0.25
)

// popRun 一次完工弹跳（P4.8）：站点在弹的 0.25s 里不进合批，用成品本体 × 缩放矩阵单画。
type popRun struct {
	coord    sim.TileCoord
	building string
	yaw      float64
	t        float64
}

// popScale 当前缩放（smoothstep 两端斜率 0，弹起来不生硬）。
func (p *popRun) scale() float64 {
	t := clamp01(p.t / popSeconds)
	return popFrom + (1-popFrom)*smoothstep01(t)
}
