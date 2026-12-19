package render

// deposits.go：新土地矿点批次（TS models/nature/depositModel.ts 的移植，v0.4.16）——
// 黏土是滩面 / 湿泥 / 水蚀断面土丘（分层断面 + 裂口 + 水光 + 草簇），铁矿是
// 错开的断面沿同一方向倾斜（铁锈带嵌在岩体中间）+ 脚边矿石。
// 与普通石头同一套假光照（0.6/0.46 岩石档）；对拍 testdata/golden/models/deposits.json。

import (
	"math"

	"tiny-town-go/internal/sim"
)

// depositBaseY 是矿点层高（TS BASE_Y = SHADOW_LAYER_Y(0.006) + 0.002）。
const depositBaseY = 0.008

// depositPatchY 是滩面层高（TS kit/palette PATCH_Y：院子泥地那一层）。
const depositPatchY = 0.004

// 矿点色表（TS depositModel 硬编码同值）。
var (
	clayColors   = [4][3]float64{hexLinear("#c1703f"), hexLinear("#d2844c"), hexLinear("#db9759"), hexLinear("#e7ad72")}
	clayWet      = hexLinear("#9a603f")
	clayTop      = hexLinear("#f0c084")
	clayCrack    = hexLinear("#6b4430")
	siltColor    = hexLinear("#84a89a")
	glintColor   = hexLinear("#d8ddbe")
	ironColors   = [4][3]float64{hexLinear("#6b7480"), hexLinear("#b04f28"), hexLinear("#7a8490"), hexLinear("#cf6a34")}
	hostColor    = hexLinear("#434c5c")
	steelColor   = hexLinear("#9fb0bd")
	oxideColor   = hexLinear("#f09a4c")
	sproutDark   = hexLinear("#7da642")
	cropColor    = hexLinear("#6a9b44")
	depositShade = struct{ ambient, diffuse float64 }{0.6, 0.46}
)

// pushDepositTri 矿点的一枚三角形（岩石档假光照）。
func pushDepositTri(positions, colors []float32, a, b, c [3]float64, base [3]float64, bias float64, hint *[3]float64) ([]float32, []float32) {
	return fakeTri(depositShade.ambient, depositShade.diffuse, positions, colors, a, b, c, base, bias, hint)
}

// pushDepositQuad 矿点的一枚四边（TS quadSide：(b0,b1,t1,t0) 拆对角线）。
func pushDepositQuad(positions, colors []float32, b0, b1, t1, t0 [3]float64, base [3]float64, bias float64, hint *[3]float64) ([]float32, []float32) {
	positions, colors = pushDepositTri(positions, colors, b0, t0, t1, base, bias, hint)
	return pushDepositTri(positions, colors, b0, t1, b1, base, bias, hint)
}

// pushStrata 相邻两根棱之间的分层断面，从底向上逐层相接（TS pushStrata）。
func pushStrata(positions, colors []float32, a, b [][3]float64, inks [][3]float64, cx, cz float64) ([]float32, []float32) {
	x, z := a[0][0], a[0][2]
	hint := [3]float64{x - cx, 0, z - cz}
	for j, ink := range inks {
		positions, colors = pushDepositQuad(positions, colors, a[j], b[j], b[j+1], a[j+1], ink, 1, &hint)
	}
	return positions, colors
}

// pushClay 滩面、湿泥与洼地各自闭合，边界上的两个扇面共用同一个起伏点（TS pushClay）。
func pushClay(positions, colors []float32, deposit sim.DepositPlacement) ([]float32, []float32) {
	x, z, scale, yaw := deposit.X, deposit.Z, deposit.Scale, deposit.Yaw
	rng := sim.Mulberry32(uint32(deposit.Variant))
	cos, sin := math.Cos(yaw), math.Sin(yaw)
	frame := func(lx, lz float64) (float64, float64) {
		return x + lx*cos - lz*sin, z + lx*sin + lz*cos
	}
	at := func(u, v, y float64) [3]float64 {
		px, pz := frame(u*scale, v*scale)
		return [3]float64{px, y, pz}
	}
	up := [3]float64{0, 1, 0}
	patch := func(u, v, rx, rz, y float64, tone [3]float64) {
		center := at(u, v, y)
		rim := [][3]float64{}
		for i := 0; i < 14; i++ {
			a := 2 * math.Pi * float64(i) / 14
			r := 0.79 + rng()*0.23
			rim = append(rim, at(u+math.Cos(a)*rx*r, v+math.Sin(a)*rz*r, y))
		}
		for i := 0; i < len(rim); i++ {
			positions, colors = pushDepositTri(positions, colors, center, rim[i], rim[(i+1)%len(rim)], tone, 0.97, &up)
		}
	}
	patch(0, 0, 1.57, 1.34, depositPatchY, clayColors[1])
	patch(0.04, 0.03, 1.24, 1.08, depositPatchY+0.001, clayWet)
	patch(0.61, 0.22, 0.48, 0.36, depositBaseY, siltColor)
	for _, spot := range [2][3]float64{{0.6, 0.36, 0.24}, {0.82, 0.22, 0.16}} {
		u, v, w := spot[0], spot[1], spot[2]
		y := depositBaseY + 0.001
		positions, colors = pushDepositTri(positions, colors,
			at(u-w/2, v, y), at(u, v-0.035, y), at(u+w/2, v, y), glintColor, 1, &up)
	}

	// 裂口只留在干岸，三个尖头从同一个折点向外变细。
	for _, a := range []float64{1.46, 2.72, 4.78, 5.76} {
		y := depositBaseY - 0.001
		point := func(angle, r float64) [3]float64 {
			return at(math.Cos(angle)*r, math.Sin(angle)*r*0.85, y)
		}
		l := point(a-0.023, 1.13)
		r := point(a+0.023, 1.13)
		for _, tip := range [][3]float64{point(a-0.1, 0.83), point(a-0.06, 1.38), point(a+0.16, 1.22)} {
			positions, colors = pushDepositTri(positions, colors, l, r, tip, clayCrack, 1, &up)
		}
	}

	// 水蚀的断面：暗湿的底脚、浅色夹层和晒干的平顶。
	mound := func(u, v, radius, height float64, tone [3]float64) {
		top := at(u, v, depositBaseY+height*scale)
		ribs := [][][3]float64{}
		for i := 0; i < 8; i++ {
			a := float64(i) * 2 * math.Pi / 8
			r := radius * (0.78 + rng()*0.31)
			h := height * scale * (0.68 + 0.24*rng())
			p := func(s, t float64) [3]float64 {
				return at(u+s*r*math.Cos(a), v+s*r*math.Sin(a), depositBaseY+t*h)
			}
			layer := 0.43 + 0.16*math.Cos(a)
			ribs = append(ribs, [][3]float64{p(1, 0), p(0.82, layer), p(0.78, layer+rng()*0.13), p(0.51, 1)})
		}
		strata := [][3]float64{clayColors[0], clayTop, tone}
		for i := 0; i < len(ribs); i++ {
			a, b := ribs[i], ribs[(i+1)%len(ribs)]
			positions, colors = pushStrata(positions, colors, a, b, strata, top[0], top[2])
			positions, colors = pushDepositTri(positions, colors, a[3], b[3], top, tone, 1.08, &up)
		}
	}
	mound(-0.38, -0.1, 0.72, 0.55, clayColors[2])
	mound(0.24, -0.52, 0.44, 0.31, clayColors[1])
	mound(-0.13, 0.47, 0.41, 0.25, clayColors[3])
	for _, spot := range [4][3]float64{{-1, 0.36, 0.16}, {-0.84, 0.58, 0.09}, {0.49, 0.75, 0.12}, {0.73, -0.57, 0.16}} {
		u, v, r := spot[0], spot[1], spot[2]
		spot := at(u, v, depositBaseY)
		positions, colors = pushPebble(positions, colors, spot[0], spot[2], r*scale, r*scale*0.76, clayColors[1], spot[1])
	}
	for _, spot := range [2][2]float64{{0.97, -0.1}, {0.24, 0.74}} {
		u, v := spot[0], spot[1]
		for i := 0; i < 5; i++ {
			a := float64(i) * 2.4
			dx, dz := math.Cos(a), math.Sin(a)
			tip := at(u+dx*0.16, v+dz*0.16, depositBaseY+scale*(0.15+rng()*0.18))
			left := at(u-dz*0.06, v+dx*0.06, depositBaseY)
			right := at(u+dz*0.06, v-dx*0.06, depositBaseY)
			tone := cropColor
			if i%2 != 0 {
				tone = sproutDark
			}
			positions, colors = pushDepositTri(positions, colors, left, right, tip, tone, 1, &up)
		}
	}
	return positions, colors
}

// pushIron 铁矿的露头：错开的断面沿同一方向倾斜，铁锈带嵌在岩体中间（TS pushIron）。
func (n *natureAssets) pushIron(positions, colors []float32, deposit sim.DepositPlacement, snow float64) ([]float32, []float32) {
	x, z, scale, yaw := deposit.X, deposit.Z, deposit.Scale, deposit.Yaw
	rng := sim.Mulberry32(uint32(deposit.Variant))
	cos, sin := math.Cos(yaw), math.Sin(yaw)
	frame := func(lx, lz float64) (float64, float64) {
		return x + lx*cos - lz*sin, z + lx*sin + lz*cos
	}
	cap := lerp3(steelColor, n.snow, snow*0.9)
	lip := lerp3(ironColors[2], n.snow, snow*0.55)
	veins := [6][3]float64{oxideColor, ironColors[3], hostColor, hostColor, ironColors[1], oxideColor}
	up := [3]float64{0, 1, 0}
	slab := func(u, v, radius, height float64) {
		cx, cz := frame(u*scale, v*scale)
		phase := rng() * 2 * math.Pi
		ribs := [][][3]float64{}
		for i := 0; i < len(veins); i++ {
			a := phase + float64(i)*2*math.Pi/float64(len(veins))
			r := radius * (0.74 + rng()*0.34)
			h := height * (0.72 + 0.24*math.Cos(a) + rng()*0.22)
			p := func(s, t float64) [3]float64 {
				px, pz := frame((u+r*s*math.Cos(a)+h*t*0.16)*scale, (v+r*s*math.Sin(a))*scale)
				return [3]float64{px, depositBaseY + h*t*scale, pz}
			}
			seam := 0.3 + 0.21*math.Sin(a) + rng()*0.16
			var width float64
			if i%2 == 0 {
				width = 0.16 + rng()*0.19
			} else {
				width = rng() * 0.045
			}
			ribs = append(ribs, [][3]float64{p(1, 0), p(0.88, seam), p(0.86, math.Min(0.78, seam+width)), p(0.69, 0.85), p(0.49, 1)})
		}
		for i := 0; i < len(ribs); i++ {
			a, b := ribs[i], ribs[(i+1)%len(ribs)]
			positions, colors = pushStrata(positions, colors, a, b, [][3]float64{hostColor, veins[i], ironColors[0], lip}, cx, cz)
			if i > 0 && i < len(ribs)-1 {
				positions, colors = pushDepositTri(positions, colors, ribs[0][4], a[4], b[4], cap, 1, &up)
			}
		}
	}
	slab(-0.14, -0.12, 0.4, 0.56)
	slab(0.23, -0.17, 0.32, 0.36)
	slab(0.13, 0.23, 0.34, 0.26)
	slab(-0.31, 0.18, 0.24, 0.19)
	for _, rock := range [4]struct {
		u, v, size float64
		tone       [3]float64
	}{
		{-0.48, -0.23, 0.27, hostColor}, {0.05, -0.47, 0.21, ironColors[1]},
		{0.46, 0.12, 0.26, ironColors[3]}, {-0.19, 0.41, 0.18, ironColors[3]},
	} {
		u, v, size, tone := rock.u, rock.v, rock.size, rock.tone
		px, pz := frame(u*scale, v*scale)
		positions, colors = pushTintedRock(n.rock, positions, colors, tintedRock{
			x: px, z: pz, scale: size * scale, yaw: yaw + rng()*2*math.Pi, variant: int(math.Floor(rng() * 0x7fffffff)),
		}, tone, snow, rockKindOre, n.snow)
	}
	return positions, colors
}

// pushDeposit 一格矿点的本体几何：坐标已是世界坐标；snow 只盖铁矿矿石顶（湿泥不积雪）。
func (n *natureAssets) pushDeposit(positions, colors []float32, deposit sim.DepositPlacement, snow float64) ([]float32, []float32) {
	if deposit.Kind == "clay" {
		return pushClay(positions, colors, deposit)
	}
	return n.pushIron(positions, colors, deposit, snow)
}

// pushDepositShadow 矿点脚下的软阴影（TS pushDepositShadow）：黏土一片偏心盘、铁矿两盘。
func pushDepositShadow(positions []float32, deposit sim.DepositPlacement, y float64) []float32 {
	if deposit.Kind == "clay" {
		cx, cz := localFrameXZ(deposit.X, deposit.Z, deposit.Yaw)(-0.3*deposit.Scale, 0)
		return pushShadowDisc(positions, cx, cz, y, deposit.Scale*0.97, 12)
	}
	positions = pushShadowDisc(positions, deposit.X, deposit.Z, y, deposit.Scale*0.78, 12)
	return pushShadowDisc(positions, deposit.X, deposit.Z, y, deposit.Scale*0.6, 12)
}

// localFrameXZ 平移 + 偏航旋转的局部坐标系（TS kit/geometry localFrame）。
func localFrameXZ(x, z, yaw float64) func(lx, lz float64) (float64, float64) {
	cos, sin := math.Cos(yaw), math.Sin(yaw)
	return func(lx, lz float64) (float64, float64) {
		return x + lx*cos - lz*sin, z + lx*sin + lz*cos
	}
}

type depositBatch struct {
	Positions []float32
	Colors    []float32
	Shadow    []float32
}

func (n *natureAssets) buildDepositBatch(deposits []sim.DepositPlacement, snows []float64) *depositBatch {
	batch := &depositBatch{}
	for index, deposit := range deposits {
		snow := 0.0
		if index < len(snows) && deposit.Kind == "iron-ore" {
			snow = snows[index]
		}
		batch.Positions, batch.Colors = n.pushDeposit(batch.Positions, batch.Colors, deposit, snow)
		batch.Shadow = pushDepositShadow(batch.Shadow, deposit, 0.006)
	}
	return batch
}
