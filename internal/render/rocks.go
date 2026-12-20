package render

// rocks.go：石头批次（P4.3）——TS models/nature/rockModel.ts 的移植。
//
// 石头 = 细分一次的二十面体（42 顶点 / 80 面，模板与常量在 nature.json 的 rock 段）：
// 原十二面体的角大幅扰动定轮廓、棱中点小幅扰动凿出小面；底部压平嵌进地面、
// 约一半削出平顶；朝上的面提亮。明暗按三角形法线做一次假光照烘进顶点色。
// 一块石头 + 脚边 1 颗碎石；整片石滩合成两张几何：石头 + 阴影，各一个 draw。
// 对拍：testdata/golden/models/rocks.json（rocks_test.go）。

import (
	"math"

	"tiny-town-go/internal/assets"
	"tiny-town-go/internal/sim"
)

// 假光照共用参数（TS kit/light.ts）：定向光与半球渐变全族共用，
// 环境光 / 直射强度按族给一档（石 0.7/0.4、路 0.74/0.36、树走 nature.json）。
var (
	// modelLight 是假光照的定向光（TS MODEL_LIGHT = (-0.45, 0.85, -0.3).normalize()）。
	modelLight = func() [3]float64 {
		length := math.Sqrt(0.45*0.45 + 0.85*0.85 + 0.3*0.3)
		return [3]float64{-0.45 / length, 0.85 / length, -0.3 / length}
	}()
	// skyLift / groundDrop 是半球渐变（天光亮偏冷白 / 地反暗偏暖）。
	skyLift    = struct{ gain, cool float64 }{0.05, 0.035}
	groundDrop = struct{ gain, warm float64 }{0.04, 0.035}
)

// fakeTri 是 kit/light.ts makeShading 的 tri：按三角形法线算一次明暗，
// 三个顶点写同一个颜色（base × shade × gain × (warm, 1, cool)，全在颜色空间乘）。
// hint 给出外法线朝向，省得每个面都抠绕序。
func fakeTri(ambient, diffuse float64, positions, colors []float32, a, b, c [3]float64, base [3]float64, bias float64, hint *[3]float64, unlit ...bool) ([]float32, []float32) {
	e1x, e1y, e1z := b[0]-a[0], b[1]-a[1], b[2]-a[2]
	e2x, e2y, e2z := c[0]-a[0], c[1]-a[1], c[2]-a[2]
	nx := e1y*e2z - e1z*e2y
	ny := e1z*e2x - e1x*e2z
	nz := e1x*e2y - e1y*e2x
	// TS 是 Math.hypot(nx, ny, nz) || 1；这里按平方和开方（最后一位 ulp 级差异）
	length := math.Sqrt(nx*nx + ny*ny + nz*nz)
	if length == 0 {
		length = 1
	}
	nx, ny, nz = nx/length, ny/length, nz/length
	// hint 翻法线：法线与 hint 反向才翻。理论垂直（dot = 0）不翻——但竖直面的点积
	// 在 ±1e-16 尺度上是浮点噪声（TS Math.hypot 与 Go 开方的归一 ulp 差会让符号分岔），
	// 噪声级负值钉为不翻（P9.3 ③ 对拍差异的根因：quad 竖直面翻转分支分岔）。
	if hint != nil && nx*hint[0]+ny*hint[1]+nz*hint[2] < -1e-12 {
		nx, ny, nz = -nx, -ny, -nz
	}
	light := math.Max(0, nx*modelLight[0]+ny*modelLight[1]+nz*modelLight[2])
	up := math.Max(0, ny)
	down := math.Max(0, -ny)
	gain := 1 + skyLift.gain*up - groundDrop.gain*down
	warm := 1 + groundDrop.warm*down - skyLift.cool*up
	cool := 1 + skyLift.cool*up - groundDrop.warm*down
	shade := (ambient + diffuse*light) * bias
	if len(unlit) > 0 && unlit[0] {
		shade = bias
	}
	positions = append(positions,
		float32(a[0]), float32(a[1]), float32(a[2]),
		float32(b[0]), float32(b[1]), float32(b[2]),
		float32(c[0]), float32(c[1]), float32(c[2]))
	for vertex := 0; vertex < 3; vertex++ {
		colors = append(colors,
			float32(base[0]*shade*gain*warm),
			float32(base[1]*shade*gain),
			float32(base[2]*shade*gain*cool))
	}
	return positions, colors
}

// rockBatch 是一片石滩合成的几何（石头 + 影）。
type rockBatch struct {
	Positions []float32
	Colors    []float32
	Shadow    []float32
}

// pushShadowDisc 是一层贴地阴影圆盘（TS kit/shadow.ts；朝上的扇面）。
func pushShadowDisc(positions []float32, cx, cz, y, radius float64, segments int) []float32 {
	tau := 2 * math.Pi
	for index := 0; index < segments; index++ {
		a0 := (float64(index) / float64(segments)) * tau
		a1 := (float64(index+1) / float64(segments)) * tau
		positions = append(positions, float32(cx), float32(y), float32(cz))
		positions = append(positions, float32(cx+math.Cos(a1)*radius), float32(y), float32(cz+math.Sin(a1)*radius))
		positions = append(positions, float32(cx+math.Cos(a0)*radius), float32(y), float32(cz+math.Sin(a0)*radius))
	}
	return positions
}

// buildRockBatch 按摆放参数合成石滩（TS pushRock + pushRockShadow）。
func (n *natureAssets) buildRockBatch(items []sim.RockPlacement) *rockBatch {
	return n.buildRockBatchWithSnow(items, nil)
}

// buildRockBatchWithSnow 同 buildRockBatch，逐项给雪盖强度（0/1）；nil = 全无雪。
func (n *natureAssets) buildRockBatchWithSnow(items []sim.RockPlacement, snows []float64) *rockBatch {
	batch := &rockBatch{}
	rock := n.rock
	for index, item := range items {
		snow := 0.0
		if index < len(snows) {
			snow = snows[index]
		}
		// 色档已经由 sim.BuildRocks 夹在 0~3，这里直接取
		base := rock.Constants.Colors[item.ColorIndex].RGB
		batch.Positions, batch.Colors = pushTintedRock(rock, batch.Positions, batch.Colors, tintedRock{
			x: item.X, z: item.Z, scale: item.Scale, yaw: item.Yaw, variant: item.Variant,
		}, base, snow, rockKindStone, n.snow)
		// 石头脚下的软阴影（TS pushRockShadow）：树冠影大一圈、偏光向偏一点 + 接触影
		batch.Shadow = pushRockShadow(batch.Shadow, item.X, item.Z, rock.Constants.Shadow.Y, item.Scale)
	}
	return batch
}

// boulderShape 是一块石头的摆放与形变参数（TS RockShape）。
type boulderShape struct {
	x, z, scale, yaw float64
	seed             uint32
	flatTop          bool
}

// 碎石（pushPebble）走 TS kit/primitives 的 tri/quadSide（light.ts 导出的建筑档 0.64/0.42）；
// 主石的岩石档在 rock.Constants.Shading。
const (
	cShadingAmbient = 0.64
	cShadingDiffuse = 0.42
)

// wobble 一枚确定性抖动的随机数（TS kit/geometry wobble：几何要可复现）。
func wobble(index, seed float64) float64 {
	value := math.Sin(index*12.9898+seed*78.233) * 43758.5453
	return value - math.Floor(value)
}

// pushPebble 一块扁圆碎石（TS kit/primitives pushPebble）：6 边三层环 + 尖顶。
func pushPebble(positions, colors []float32, cx, cz, radius, height float64, base [3]float64, y float64) ([]float32, []float32) {
	const sides = 6
	ring := func(index int, level, r float64) [3]float64 {
		angle := (float64(index) / sides) * 2 * math.Pi
		wob := 0.88 + wobble(float64(index%sides)+level*7, 5)*0.22
		return [3]float64{cx + math.Cos(angle)*r*wob, y + height*level, cz + math.Sin(angle)*r*wob}
	}
	levels := [3]struct {
		level, scale float64
	}{{0, 1}, {0.42, 0.95}, {0.74, 0.68}}
	for l := 0; l < len(levels)-1; l++ {
		lower, upper := levels[l], levels[l+1]
		for index := 0; index < sides; index++ {
			angle := ((float64(index) + 0.5) / sides) * 2 * math.Pi
			hint := [3]float64{math.Cos(angle), 0.6, math.Sin(angle)}
			// quadSide = 两个 tri（b0,t0,t1）(b0,t1,b1)（TS kit/light quadSide）
			b0 := ring(index, lower.level, radius*lower.scale)
			b1 := ring(index+1, lower.level, radius*lower.scale)
			t0 := ring(index, upper.level, radius*upper.scale)
			t1 := ring(index+1, upper.level, radius*upper.scale)
			positions, colors = fakeTri(cShadingAmbient, cShadingDiffuse, positions, colors, b0, t0, t1, base, 1, &hint)
			positions, colors = fakeTri(cShadingAmbient, cShadingDiffuse, positions, colors, b0, t1, b1, base, 1, &hint)
		}
	}
	top := levels[len(levels)-1]
	apex := [3]float64{cx, y + height, cz}
	up := [3]float64{0, 1, 0}
	for index := 0; index < sides; index++ {
		positions, colors = fakeTri(cShadingAmbient, cShadingDiffuse,
			positions, colors, ring(index, top.level, radius*top.scale), ring(index+1, top.level, radius*top.scale), apex,
			base, 1.06, &up)
	}
	return positions, colors
}

// pushRockShadow 石头脚下的软阴影（TS pushRockShadow）：树冠影（12 边、半径 0.8、
// 偏光向 0.06/0.04）+ 接触影（8 边、半径 0.61）。
func pushRockShadow(positions []float32, ox, oz, y, scale float64) []float32 {
	positions = pushShadowDisc(positions, ox+0.06*scale, oz+0.04*scale, y, scale*0.8, 12)
	return pushShadowDisc(positions, ox, oz, y, scale*0.61, 8)
}

// rockKind 是石头的用途档：stone 带地衣与两颗碎石、ore（矿点）不带地衣一颗碎石。
type rockKind int

const (
	rockKindStone rockKind = iota
	rockKindOre
)

// pushBoulder 一块低多边形石头（TS rockModel pushBoulder，v0.4.16）：细分二十面体
// 沿断口削平、斜顶压平嵌进地面，朝上面提亮、朝下面压暗；flatTop 且 kind=stone 时
// 斜面上贴三片地衣。
func pushBoulder(rock assets.RockConfig, positions, colors []float32, shape boulderShape, base [3]float64, snow float64, lichen bool, snowColor [3]float64) ([]float32, []float32) {
	c := rock.Constants
	rng := sim.Mulberry32(shape.seed)
	sx := shape.scale * (0.58 + rng()*0.1)
	sy := shape.scale * (0.3 + rng()*0.29)
	sz := shape.scale * (0.46 + rng()*0.13)
	// 二十面体的角大幅扰动定轮廓，棱中点小幅扰动凿出小面
	jitter := make([]float64, len(rock.Template.Vertices))
	for index := range jitter {
		if index < rock.Template.CornerCount {
			jitter[index] = 0.9 + rng()*0.18
		} else {
			jitter[index] = 0.92 + rng()*0.09
		}
	}
	lean := [2]float64{(rng() - 0.5) * 0.25, (rng() - 0.5) * 0.25}
	floorY := -sy * 0.55
	roofY := sy
	if shape.flatTop {
		roofY = sy * 0.6
	}
	roofAt := func(x float64) float64 { return roofY + x*0.13 }
	cos, sin := math.Cos(shape.yaw), math.Sin(shape.yaw)
	place := func(x, y, z float64) [3]float64 {
		h := y - floorY
		lx := x + lean[0]*h
		lz := z + lean[1]*h
		k := math.Min(1, shape.scale*0.65/math.Max(1e-6, math.Hypot(lx, lz)))
		return [3]float64{
			shape.x + (lx*k)*cos - (lz*k)*sin,
			c.BaseY + h,
			shape.z + (lx*k)*sin + (lz*k)*cos,
		}
	}
	vertices := make([][3]float64, len(rock.Template.Vertices))
	for index, vertex := range rock.Template.Vertices {
		// 一侧沿断口削平（x 上限随高度收），上缘留一点斜度（roofAt）
		x := math.Min(vertex[0]*jitter[index], 0.69-vertex[1]*0.17) * sx
		y := math.Min(roofAt(x), math.Max(floorY, vertex[1]*jitter[index]*sy))
		z := vertex[2] * jitter[index] * sz
		vertices[index] = place(x, y, z)
	}

	top := c.BaseY + roofY - floorY
	foot := c.Foot.RGB
	topTint := c.TopTint.RGB
	for _, face := range rock.Template.Faces {
		va, vb, vc := vertices[face[0]], vertices[face[1]], vertices[face[2]]
		height := math.Max(0, math.Min(1,
			((va[1]+vb[1]+vc[1])/3-c.BaseY)/math.Max(1e-4, top-c.BaseY)))
		// 石脚深灰 → 本色 → 顶面浅灰；雪盖越靠顶盖得越满
		shaded := lerp3(foot, base, math.Min(1, height*1.7))
		shaded = lerp3(shaded, topTint, height*height*height*0.4)
		if snow > 0 {
			shaded = lerp3(shaded, snowColor, height*height*0.8*snow)
		}
		// 每个面一点确定性的明暗抖动，背光的几个面也能分出棱
		facet := (rng() - 0.5) * 0.1
		positions, colors = fakeTri(c.Shading.Ambient, c.Shading.Diffuse,
			positions, colors, va, vb, vc, shaded, 0.77+height*0.28+facet, nil)
	}
	if shape.flatTop && lichen {
		// 地衣贴着削平的斜面，一大两小聚在石肩上。
		moss := lerp3(c.Lichen.RGB, snowColor, snow*0.86)
		surface := func(u, v float64) [3]float64 { return place(u*sx, roofAt(u*sx)+0.002, v*sz) }
		for _, spot := range [3][3]float64{{-0.27, 0.15, 0.19}, {-0.09, 0.37, 0.095}, {0.04, 0.16, 0.06}} {
			u, v, size := spot[0], spot[1], spot[2]
			center := surface(u, v)
			edge := func(i float64) [3]float64 {
				return surface(u+math.Cos(i*math.Pi/3)*size, v+math.Sin(i*math.Pi/3)*size*0.85)
			}
			up := [3]float64{0, 1, 0}
			for i := 0; i < 6; i++ {
				positions, colors = fakeTri(c.Shading.Ambient, c.Shading.Diffuse,
					positions, colors, center, edge(float64(i)), edge(float64(i+1)), moss, 1-size, &up)
			}
		}
	}
	return positions, colors
}

// tintedRock 是一块指定颜色的石头（TS pushTintedRock 的入参；矿点模型复用）。
type tintedRock struct {
	x, z, scale, yaw float64
	variant          int
}

// pushTintedRock 一块指定颜色的石头 + 脚边碎石（TS pushTintedRock，v0.4.16）：
// 碎片落在主石短轴一侧，stone 两颗（第二颗更小更亮）、ore 一颗。
func pushTintedRock(rock assets.RockConfig, positions, colors []float32, item tintedRock, color [3]float64, snow float64, kind rockKind, snowColor [3]float64) ([]float32, []float32) {
	c := rock.Constants
	rng := sim.Mulberry32(uint32(item.variant) ^ 0x5bd1e995)
	flatTop := rng() < 0.5
	positions, colors = pushBoulder(rock, positions, colors, boulderShape{
		x: item.x, z: item.z, scale: item.scale, yaw: item.yaw,
		seed: uint32(item.variant), flatTop: flatTop,
	}, color, snow, kind == rockKindStone, snowColor)

	bearing := item.yaw + math.Pi/2
	if rng() < 0.5 {
		// TS: `bearing = yaw + π/2 + (rng() < 0.5 ? 0 : π)`
	} else {
		bearing += math.Pi
	}
	pebbles := 1
	if kind == rockKindStone {
		pebbles = 2
	}
	for index := 0; index < pebbles; index++ {
		angle := bearing + float64(index)*0.42 + rng()*0.1
		radius := item.scale * 0.075
		if index == 0 {
			radius = item.scale * 0.125
		}
		distance := item.scale*0.65 - radius*1.1
		chip := lerp3(color, c.TopTint.RGB, float64(index)*0.35)
		chip = lerp3(chip, snowColor, snow*0.55)
		x := item.x + math.Cos(angle)*distance
		z := item.z + math.Sin(angle)*distance
		positions, colors = pushPebble(positions, colors, x, z, radius, radius*0.95, chip, c.BaseY)
	}
	return positions, colors
}
