package render

// deposits.go：新土地矿点批次（TS models/nature/depositModel.ts 的移植）——
// 黏土是低矮暖色土丘，铁矿石是灰 / 铜金属块配少量黑石。
// 与普通石头用同一套假光照和软阴影，但颜色分得开；对拍 testdata/golden/models/deposits.json。

import (
	"math"

	"tiny-town-go/internal/sim"
)

const depositBaseY = 0.024

var (
	clayColorsLinear = [][3]float64{
		hexLinear("#b9784f"), hexLinear("#c98b5e"), hexLinear("#d49a69"), hexLinear("#dfad7f"),
	}
	copperColors = [][3]float64{
		hexLinear("#9f5635"), hexLinear("#b6673f"), hexLinear("#c57a4d"), hexLinear("#8f4c2f"),
	}
	grayMetalColors = [][3]float64{
		hexLinear("#6b7480"), hexLinear("#7a8490"), hexLinear("#89939f"),
	}
	blackStoneColors = [][3]float64{
		hexLinear("#30353b"), hexLinear("#3d434b"),
	}
	clayTop    = hexLinear("#e8bd8d")
	clayGround = hexLinear("#b9835d")
	clayWet    = hexLinear("#936345")
	clayCrack  = hexLinear("#70503b")
	ironColors = [][3]float64{
		grayMetalColors[0], copperColors[0], grayMetalColors[1], copperColors[1],
	}
	ironTop = hexLinear("#e0a374")
)

func lerp3Color(a, b [3]float64, t float64) [3]float64 {
	return [3]float64{
		a[0] + (b[0]-a[0])*t,
		a[1] + (b[1]-a[1])*t,
		a[2] + (b[2]-a[2])*t,
	}
}

func pushClayMound(n *natureAssets, positions, colors []float32, x, z, radius, height float64, color [3]float64, seed uint32) ([]float32, []float32) {
	rng := sim.Mulberry32(seed)
	const segments = 7
	rotation := rng() * 2 * math.Pi
	base := make([][3]float64, segments)
	shoulder := make([][3]float64, segments)
	for index := 0; index < segments; index++ {
		angle := rotation + (float64(index)/segments)*2*math.Pi
		wobble := 0.82 + rng()*0.28
		base[index] = [3]float64{x + math.Cos(angle)*radius*wobble, depositBaseY, z + math.Sin(angle)*radius*wobble}
		shoulder[index] = [3]float64{
			x + math.Cos(angle)*radius*0.55*wobble,
			depositBaseY + height*(0.72+rng()*0.16),
			z + math.Sin(angle)*radius*0.55*wobble,
		}
	}
	top := [3]float64{x, depositBaseY + height, z}
	topColor := lerp3Color(color, clayTop, 0.34)
	up := [3]float64{0, 1, 0}
	for index := 0; index < segments; index++ {
		next := (index + 1) % segments
		angle := rotation + ((float64(index)+0.5)/segments)*2*math.Pi
		outward := [3]float64{math.Cos(angle), 0, math.Sin(angle)}
		positions, colors = fakeTri(0.78, 0.32, positions, colors, base[index], base[next], shoulder[next], color, 0.92, &outward)
		positions, colors = fakeTri(0.78, 0.32, positions, colors, base[index], shoulder[next], shoulder[index], color, 1, &outward)
		positions, colors = fakeTri(0.78, 0.32, positions, colors, shoulder[index], shoulder[next], top, topColor, 1, &up)
	}
	return positions, colors
}

// pushDeposit 一格矿点的本体几何：坐标已是世界坐标；snow 只盖铁矿矿石顶。
func (n *natureAssets) pushDeposit(positions, colors []float32, deposit sim.DepositPlacement, snow float64) ([]float32, []float32) {
	rng := sim.Mulberry32(uint32(deposit.Variant))
	if deposit.Kind == "clay" {
		color := clayColorsLinear[int(math.Floor(rng()*float64(len(clayColorsLinear))))]
		patchRadius := deposit.Scale * (1.5 + rng()*0.16)
		const segments = 10
		up := [3]float64{0, 1, 0}
		for index := 0; index < segments; index++ {
			a0 := (float64(index) / segments) * 2 * math.Pi
			a1 := (float64(index+1) / segments) * 2 * math.Pi
			positions, colors = fakeTri(0.78, 0.32, positions, colors,
				[3]float64{deposit.X, depositBaseY - 0.004, deposit.Z},
				[3]float64{deposit.X + math.Cos(a1)*patchRadius, depositBaseY - 0.004, deposit.Z + math.Sin(a1)*patchRadius},
				[3]float64{deposit.X + math.Cos(a0)*patchRadius, depositBaseY - 0.004, deposit.Z + math.Sin(a0)*patchRadius},
				clayGround, 0.92, &up, true)
		}
		for index := 0; index < segments; index++ {
			a0 := (float64(index) / segments) * 2 * math.Pi
			a1 := (float64(index+1) / segments) * 2 * math.Pi
			inner := patchRadius * (0.66 + rng()*0.05)
			positions, colors = fakeTri(0.78, 0.32, positions, colors,
				[3]float64{deposit.X, depositBaseY - 0.002, deposit.Z},
				[3]float64{deposit.X + math.Cos(a1)*inner, depositBaseY - 0.002, deposit.Z + math.Sin(a1)*inner},
				[3]float64{deposit.X + math.Cos(a0)*inner, depositBaseY - 0.002, deposit.Z + math.Sin(a0)*inner},
				clayWet, 0.95, &up, true)
		}
		for index := 0; index < 4; index++ {
			angle := rng() * 2 * math.Pi
			start := patchRadius * (0.15 + rng()*0.2)
			end := patchRadius * (0.55 + rng()*0.3)
			width := 0.012 + rng()*0.012
			nx := math.Cos(angle+math.Pi/2) * width
			nz := math.Sin(angle+math.Pi/2) * width
			sx := deposit.X + math.Cos(angle)*start
			sz := deposit.Z + math.Sin(angle)*start
			ex := deposit.X + math.Cos(angle)*end
			ez := deposit.Z + math.Sin(angle)*end
			positions, colors = fakeTri(0.78, 0.32, positions, colors,
				[3]float64{sx + nx, depositBaseY - 0.001, sz + nz},
				[3]float64{ex + nx, depositBaseY - 0.001, ez + nz},
				[3]float64{ex - nx, depositBaseY - 0.001, ez - nz},
				clayCrack, 1, &up, true)
			positions, colors = fakeTri(0.78, 0.32, positions, colors,
				[3]float64{sx + nx, depositBaseY - 0.001, sz + nz},
				[3]float64{ex - nx, depositBaseY - 0.001, ez - nz},
				[3]float64{sx - nx, depositBaseY - 0.001, sz - nz},
				clayCrack, 1, &up, true)
		}
		count := 3 + int(math.Floor(rng()*3))
		for index := 0; index < count; index++ {
			angle := rng() * 2 * math.Pi
			distance := 0.0
			if index != 0 {
				distance = deposit.Scale * (0.28 + rng()*0.3)
			}
			radius := deposit.Scale * 0.72
			if index != 0 {
				radius = deposit.Scale * (0.28 + rng()*0.24)
			}
			height := deposit.Scale * (0.28 + rng()*0.18)
			seed := uint32(deposit.Variant) ^ (uint32(index+1) * 0x9e3779b9)
			positions, colors = pushClayMound(n, positions, colors,
				deposit.X+math.Cos(angle)*distance, deposit.Z+math.Sin(angle)*distance,
				radius, height, color, seed)
		}
		for index := 0; index < 3; index++ {
			angle := rng() * 2 * math.Pi
			distance := patchRadius * (0.88 + rng()*0.12)
			positions, colors = pushTintedRock(n.rock, positions, colors, tintedRock{
				x: deposit.X + math.Cos(angle)*distance, z: deposit.Z + math.Sin(angle)*distance,
				scale: deposit.Scale * (0.06 + rng()*0.05), yaw: rng() * 2 * math.Pi,
				variant: int(math.Floor(rng() * 0x7fffffff)),
			}, clayCrack, 0, 0, n.snow)
		}
		return positions, colors
	}
	unit := deposit.Scale
	type piece struct {
		angle, distance, scale float64
		color                  [3]float64
		metal                  bool
	}
	pieces := []piece{}
	for index := 0; index < 2; index++ {
		pieces = append(pieces, piece{
			angle:    deposit.Yaw + 0.8 + float64(index)*2.8 + rng()*0.4,
			distance: unit * (0.38 + rng()*0.12),
			scale:    unit * (0.23 + rng()*0.04),
			color:    blackStoneColors[index%len(blackStoneColors)],
		})
	}
	grayCount := 2 + int(math.Floor(rng()*3))
	for index := 0; index < grayCount; index++ {
		pieces = append(pieces, piece{
			angle:    deposit.Yaw + 0.2 + (float64(index)/float64(grayCount))*2*math.Pi + rng()*0.3,
			distance: unit * (0.34 + rng()*0.14),
			scale:    unit * (0.30 + rng()*0.05),
			color:    grayMetalColors[index%len(grayMetalColors)],
			metal:    true,
		})
	}
	copperCount := 2 + int(math.Floor(rng()*3))
	for index := 0; index < copperCount; index++ {
		pieces = append(pieces, piece{
			angle:    deposit.Yaw + 1.4 + (float64(index)/float64(copperCount))*2*math.Pi + rng()*0.3,
			distance: unit * (0.34 + rng()*0.14),
			scale:    unit * (0.31 + rng()*0.05),
			color:    copperColors[index%len(copperColors)],
			metal:    true,
		})
	}
	for _, part := range pieces {
		color := part.color
		if part.metal {
			color = lerp3Color(part.color, ironTop, 0.18)
		}
		positions, colors = pushTintedRock(n.rock, positions, colors, tintedRock{
			x: deposit.X + math.Cos(part.angle)*part.distance, z: deposit.Z + math.Sin(part.angle)*part.distance,
			scale: part.scale, yaw: part.angle + rng()*0.6, variant: int(math.Floor(rng() * 0x7fffffff)),
		}, color, snow, 0, n.snow)
	}
	return positions, colors
}

// depositBatch 是一片矿点的几何（本体 + 影）。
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
		for _, factor := range []float64{0.42, 0.28} {
			batch.Shadow = pushShadowDisc(batch.Shadow, deposit.X, deposit.Z, 0.006, deposit.Scale*factor, 8)
		}
	}
	return batch
}
