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
	skyLift    = struct{ gain, cool float64 }{0.05, 0.015}
	groundDrop = struct{ gain, warm float64 }{0.04, 0.015}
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
	if hint != nil && nx*hint[0]+ny*hint[1]+nz*hint[2] < 0 {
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
		rng := sim.Mulberry32(uint32(item.Variant) ^ 0x5bd1e995)
		batch.Positions, batch.Colors = pushBoulder(rock, batch.Positions, batch.Colors, boulderShape{
			x: item.X, z: item.Z, scale: item.Scale, yaw: item.Yaw,
			seed: uint32(item.Variant), flatTop: rng() < 0.5,
		}, base, snow, n.snow)
		// 素材页的石头只带一颗碎石：三角形预算压在原模型的 60%–70%
		const pebbles = 1
		for index := 0; index < pebbles; index++ {
			angle := item.Yaw + (float64(index)/pebbles)*math.Pi*2 + rng()*0.8
			distance := item.Scale * (0.5 + rng()*0.2)
			batch.Positions, batch.Colors = pushBoulder(rock, batch.Positions, batch.Colors, boulderShape{
				x:       item.X + math.Cos(angle)*distance,
				z:       item.Z + math.Sin(angle)*distance,
				scale:   item.Scale * (0.16 + rng()*0.1),
				yaw:     rng() * math.Pi * 2,
				seed:    uint32(math.Floor(rng() * 0x7fffffff)),
				flatTop: false,
			}, base, snow, n.snow)
		}
		// 石头脚下的软阴影：两层同色圆盘叠出渐隐的边（大小随石头缩放）
		for _, radius := range rock.Constants.ShadowRadii {
			batch.Shadow = pushShadowDisc(batch.Shadow, item.X, item.Z, rock.Constants.Shadow.Y, radius*item.Scale, rock.Constants.Shadow.Segments)
		}
	}
	return batch
}

// boulderShape 是一块石头的摆放与形变参数（TS RockShape）。
type boulderShape struct {
	x, z, scale, yaw float64
	seed             uint32
	flatTop          bool
}

// pushBoulder 一块低多边形石头：底部压平嵌进地面，朝上面提亮、朝下面压暗，棱角清楚。
func pushBoulder(rock assets.RockConfig, positions, colors []float32, shape boulderShape, base [3]float64, snow float64, snowColor [3]float64) ([]float32, []float32) {
	c := rock.Constants
	rng := sim.Mulberry32(shape.seed)
	sx := shape.scale * (0.72 + rng()*0.24)
	sy := shape.scale * (0.42 + rng()*0.12)
	sz := shape.scale * (0.72 + rng()*0.24)
	cos, sin := math.Cos(shape.yaw), math.Sin(shape.yaw)
	// 二十面体的角大幅扰动定轮廓，棱中点小幅扰动凿出小面
	jitter := make([]float64, len(rock.Template.Vertices))
	for index := range jitter {
		if index < rock.Template.CornerCount {
			jitter[index] = c.CornerJitter.Base + rng()*c.CornerJitter.Spread
		} else {
			jitter[index] = c.MidJitter.Base + rng()*c.MidJitter.Spread
		}
	}
	lean := [2]float64{(rng() - 0.5) * c.Lean.Spread, (rng() - 0.5) * c.Lean.Spread}
	floorY := -sy * c.FloorFactor
	roofY := math.Inf(1)
	if shape.flatTop {
		roofY = sy * c.RoofFactor
	}
	vertices := make([][3]float64, len(rock.Template.Vertices))
	for index, vertex := range rock.Template.Vertices {
		x := vertex[0] * jitter[index] * sx
		y := math.Min(roofY, math.Max(floorY, vertex[1]*jitter[index]*sy))
		z := vertex[2] * jitter[index] * sz
		// 越高越往一侧歪一点，石头不再正襟危坐
		h := y - floorY
		lx := x + lean[0]*h
		lz := z + lean[1]*h
		vertices[index] = [3]float64{
			shape.x + lx*cos - lz*sin,
			c.BaseY + h,
			shape.z + lx*sin + lz*cos,
		}
	}

	top := c.BaseY + (math.Min(roofY, sy) - floorY)
	topTint := c.TopTint.RGB
	for _, face := range rock.Template.Faces {
		va, vb, vc := vertices[face[0]], vertices[face[1]], vertices[face[2]]
		height := math.Max(0, math.Min(1,
			((va[1]+vb[1]+vc[1])/3-c.BaseY)/math.Max(1e-4, top-c.BaseY)))
		lerp := height * height * 0.32
		shaded := [3]float64{
			base[0] + (topTint[0]-base[0])*lerp,
			base[1] + (topTint[1]-base[1])*lerp,
			base[2] + (topTint[2]-base[2])*lerp,
		}
		if snow > 0 {
			snowLerp := height * height * 0.8 * snow
			for c := 0; c < 3; c++ {
				shaded[c] += (snowColor[c] - shaded[c]) * snowLerp
			}
		}
		// 每个面一点确定性的明暗抖动，背光的几个面也能分出棱
		facet := (rng() - 0.5) * c.Facet.Spread
		positions, colors = fakeTri(c.Shading.Ambient, c.Shading.Diffuse,
			positions, colors, va, vb, vc, shaded, 0.86+height*0.18+facet, nil)
	}
	return positions, colors
}

// tintedRock 是一块指定颜色的石头（TS pushTintedRock 的入参；矿点模型复用）。
type tintedRock struct {
	x, z, scale, yaw float64
	variant          int
}

// pushTintedRock 一块指定颜色的石头 + 脚边 pebbles 颗碎石（TS pushTintedRock）。
func pushTintedRock(rock assets.RockConfig, positions, colors []float32, item tintedRock, color [3]float64, snow float64, pebbles int, snowColor [3]float64) ([]float32, []float32) {
	rng := sim.Mulberry32(uint32(item.variant) ^ 0x5bd1e995)
	positions, colors = pushBoulder(rock, positions, colors, boulderShape{
		x: item.x, z: item.z, scale: item.scale, yaw: item.yaw,
		seed: uint32(item.variant), flatTop: rng() < 0.5,
	}, color, snow, snowColor)
	for index := 0; index < pebbles; index++ {
		angle := item.yaw + (float64(index)/float64(pebbles))*math.Pi*2 + rng()*0.8
		distance := item.scale * (0.5 + rng()*0.2)
		positions, colors = pushBoulder(rock, positions, colors, boulderShape{
			x:       item.x + math.Cos(angle)*distance,
			z:       item.z + math.Sin(angle)*distance,
			scale:   item.scale * (0.16 + rng()*0.1),
			yaw:     rng() * math.Pi * 2,
			seed:    uint32(math.Floor(rng() * 0x7fffffff)),
			flatTop: false,
		}, color, snow, snowColor)
	}
	return positions, colors
}
