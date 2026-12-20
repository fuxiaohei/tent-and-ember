package render

// blademodel.go（P9.3）：草叶 / 花头的单件几何与实例打包（TS models/terrain/bladeModel.ts 1:1）——
// 一份小几何 × N 个实例：单件只画一次形状（明暗烘进顶点色），每根的位置 / 朝向 / 高宽走实例矩阵，
// 倒幅 / 风摆 / 颜色走实例属性（bladeMix 逐顶点柔度与渐变、bladeLean/bladeWind/bladeColorA/B 实例）。

import "math"

// BladeInstance 一根草叶（也当花茎用）的实例参数：颜色已混好雪盖。
type BladeInstance struct {
	X, Y, Z   float64
	Yaw       float64
	Width     float64 // 全宽（单件左右各 0.5）
	Height    float64
	Lean      float64 // 尖端倒幅（世界单位，沿 yaw 方向倒）
	Phase     float64
	Amp       float64
	Rate      float64
	Root, Tip [3]float64
}

// HeadInstance 一朵花头的实例参数：Petal 是花瓣色、Core 是花心色。
type HeadInstance struct {
	X, Y, Z float64
	Yaw     float64
	Size    float64 // 花头缩放（1 = 单件原大）
	Phase   float64
	Amp     float64
	Rate    float64
	Petal   [3]float64
	Core    [3]float64
}

// TerrainUnit 单件几何：位置 + 明暗 + 混色 / 柔度两元组（逐顶点）。
type TerrainUnit struct {
	Positions []float32 // 3 × 顶点
	Colors    []float32 // 3 × 顶点（假光照明暗）
	Mix       []float32 // 2 × 顶点（x = 柔度、y = 渐变）
}

// TerrainInstances 一批实例：单件几何 + 实例矩阵 + 运动五件套 + 当前 / 换之后两份实例色。
type TerrainInstances struct {
	Unit       TerrainUnit
	Count      int
	Matrices   []float32 // 16 × 实例（列主序，同 three Matrix4.toArray）
	Motion     []float32 // 5 × 实例（leanX/leanZ/phase/amp/rate）
	ColorsNow  []float32 // 6 × 实例（colorA 3 + colorB 3）
	ColorsNext []float32 // 同 ColorsNow（换季前同色）
}

// bladeShade 单件假光照（TS kit/light 的默认 tri = makeShading(0.64, 0.42)）。
func bladeUnitShade(a, b, c [3]float64, bias float64, hint [3]float64) [3]float64 {
	var positions, colors []float32
	positions, colors = fakeTri(0.64, 0.42, positions, colors, a, b, c, [3]float64{1, 1, 1}, bias, &hint)
	return [3]float64{float64(colors[0]), float64(colors[1]), float64(colors[2])}
}

type bladeUnitVertex struct {
	x, y, z float64
	shade   [3]float64
	flex    float64
	blend   float64
}

func packUnitGeometry(vertices []bladeUnitVertex, triangles [][3]int) TerrainUnit {
	unit := TerrainUnit{}
	for _, tri := range triangles {
		for _, index := range tri {
			v := vertices[index]
			unit.Positions = append(unit.Positions, float32(v.x), float32(v.y), float32(v.z))
			unit.Colors = append(unit.Colors, float32(v.shade[0]), float32(v.shade[1]), float32(v.shade[2]))
			unit.Mix = append(unit.Mix, float32(v.flex), float32(v.blend))
		}
	}
	return unit
}

// BuildBladeGeometry 草叶单件：根对 → 腰点 → 尖的两片，直立在原点、沿 +x 倒。
func BuildBladeGeometry() TerrainUnit {
	l0 := [3]float64{-0.5, 0, 0}
	r0 := [3]float64{0.5, 0, 0}
	r1 := [3]float64{0.3, 0.55, 0}
	p2 := [3]float64{0, 1, 0}
	shadeA := bladeUnitShade(l0, r0, r1, 1.16, [3]float64{0, 1, 0})
	shadeB := bladeUnitShade(l0, r1, p2, 1.16, [3]float64{0, 1, 0})
	return packUnitGeometry([]bladeUnitVertex{
		{x: l0[0], y: l0[1], z: l0[2], shade: shadeA, flex: 0, blend: 0},
		{x: r0[0], y: r0[1], z: r0[2], shade: shadeA, flex: 0, blend: 0},
		{x: r1[0], y: r1[1], z: r1[2], shade: shadeB, flex: 0.55, blend: 0.55},
		{x: p2[0], y: p2[1], z: p2[2], shade: shadeB, flex: 1, blend: 1},
	}, [][3]int{{0, 1, 2}, {0, 2, 3}})
}

// BuildFlowerHeadGeometry 花头单件：五瓣摊开的小圆盘 + 花心小五边，落在原点。
func BuildFlowerHeadGeometry() TerrainUnit {
	var vertices []bladeUnitVertex
	var triangles [][3]int
	radius := 0.032
	center := [3]float64{0, 0.006, 0}
	petalShade := bladeUnitShade(center, [3]float64{radius, 0.013, 0}, [3]float64{radius * 0.31, 0.013, radius * 0.95}, 1, [3]float64{0, 1, 0})
	coreShade := bladeUnitShade(center, [3]float64{0.01, 0.012, 0}, [3]float64{0.003, 0.012, 0.01}, 1.12, [3]float64{0, 1, 0})
	for index := 0; index < 5; index++ {
		angle := float64(index) / 5 * math.Pi * 2
		next := float64(index+1) / 5 * math.Pi * 2
		tip := [3]float64{math.Cos(angle) * radius, 0.013, math.Sin(angle) * radius}
		tipNext := [3]float64{math.Cos(next) * radius, 0.013, math.Sin(next) * radius}
		inner := [3]float64{math.Cos(angle) * radius * 0.32, 0.012, math.Sin(angle) * radius * 0.32}
		innerNext := [3]float64{math.Cos(next) * radius * 0.32, 0.012, math.Sin(next) * radius * 0.32}
		base := len(vertices)
		vertices = append(vertices,
			bladeUnitVertex{x: center[0], y: center[1], z: center[2], shade: petalShade, flex: 1, blend: 0},
			bladeUnitVertex{x: tipNext[0], y: tipNext[1], z: tipNext[2], shade: petalShade, flex: 1, blend: 0},
			bladeUnitVertex{x: tip[0], y: tip[1], z: tip[2], shade: petalShade, flex: 1, blend: 0},
			bladeUnitVertex{x: center[0], y: center[1], z: center[2], shade: coreShade, flex: 1, blend: 1},
			bladeUnitVertex{x: innerNext[0], y: innerNext[1], z: innerNext[2], shade: coreShade, flex: 1, blend: 1},
			bladeUnitVertex{x: inner[0], y: inner[1], z: inner[2], shade: coreShade, flex: 1, blend: 1},
		)
		triangles = append(triangles, [3]int{base, base + 1, base + 2}, [3]int{base + 3, base + 4, base + 5})
	}
	return packUnitGeometry(vertices, triangles)
}

// instanceMatrix yaw 旋转 + 缩放 + 平移的 4×4（列主序 16 元，three Matrix4.compose 同构）。
func instanceMatrix(x, y, z, yaw float64, sx, sy, sz float64) [16]float32 {
	c, s := math.Cos(yaw), math.Sin(yaw)
	return [16]float32{
		float32(c * sx), 0, float32(-s * sx), 0,
		0, float32(sy), 0, 0,
		float32(s * sz), 0, float32(c * sz), 0,
		float32(x), float32(y), float32(z), 1,
	}
}

// PackBlades 一批草叶（含花茎）：同一份单件几何画 N 遍。
func PackBlades(blades []BladeInstance) TerrainInstances {
	return packInstances(BuildBladeGeometry(), blades, func(b BladeInstance) instancePlace {
		return instancePlace{
			x: b.X, y: b.Y, z: b.Z, yaw: b.Yaw,
			sx: b.Width, sy: b.Height, sz: 1,
			leanX: math.Cos(b.Yaw) * b.Lean, leanZ: math.Sin(b.Yaw) * b.Lean,
			phase: b.Phase, amp: b.Amp, rate: b.Rate,
			colorA: b.Root, colorB: b.Tip,
		}
	})
}

// PackHeads 一批花头：同一份花头几何画 N 遍。
func PackHeads(heads []HeadInstance) TerrainInstances {
	return packInstances(BuildFlowerHeadGeometry(), heads, func(h HeadInstance) instancePlace {
		return instancePlace{
			x: h.X, y: h.Y, z: h.Z, yaw: h.Yaw,
			sx: h.Size, sy: h.Size, sz: h.Size,
			leanX: 0, leanZ: 0,
			phase: h.Phase, amp: h.Amp, rate: h.Rate,
			colorA: h.Petal, colorB: h.Core,
		}
	})
}

type instancePlace struct {
	x, y, z, yaw     float64
	sx, sy, sz       float64
	leanX, leanZ     float64
	phase, amp, rate float64
	colorA, colorB   [3]float64
}

func packInstances[T any](unit TerrainUnit, items []T, placeOf func(T) instancePlace) TerrainInstances {
	count := len(items)
	out := TerrainInstances{
		Unit:       unit,
		Count:      count,
		Matrices:   make([]float32, count*16),
		Motion:     make([]float32, count*5),
		ColorsNow:  make([]float32, count*6),
		ColorsNext: make([]float32, count*6),
	}
	for i, item := range items {
		place := placeOf(item)
		m := instanceMatrix(place.x, place.y, place.z, place.yaw, place.sx, place.sy, place.sz)
		copy(out.Matrices[i*16:], m[:])
		copy(out.Motion[i*5:], []float32{
			float32(place.leanX), float32(place.leanZ),
			float32(place.phase), float32(place.amp), float32(place.rate),
		})
		rgb := []float32{
			float32(place.colorA[0]), float32(place.colorA[1]), float32(place.colorA[2]),
			float32(place.colorB[0]), float32(place.colorB[1]), float32(place.colorB[2]),
		}
		copy(out.ColorsNow[i*6:], rgb)
		copy(out.ColorsNext[i*6:], rgb) // 「换之后」先与当前同色：换季时才填新值
	}
	return out
}
