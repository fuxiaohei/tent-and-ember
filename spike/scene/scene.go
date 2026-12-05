package main

// P0.3 spike 的程序化几何：一栋手工小屋（顶点色）、32×40 六边形地面、
// 一片合并森林（一个 batch）、500 栋散落建筑（500 mesh 压测）。
//
// 全部输出 render3d.ColoredMesh：世界坐标、逐顶点 linear RGBA（glTF COLOR_0 语义），
// 对应 TS 版「烘焙几何」迁移后的形态。颜色用不透明 DoubleSided 材质，
// 顶点绕序不影响显示（unlit 不用法线）。

import (
	"math"

	"github.com/nsgo-dev/game/pkg/math3d"
	"github.com/nsgo-dev/game/pkg/render3d"
)

// —— 基本图元 ——

func v3(x, y, z float32) math3d.Vec3 { return math3d.Vec3{X: x, Y: y, Z: z} }

func cross(a, b math3d.Vec3) math3d.Vec3 {
	return v3(a.Y*b.Z-a.Z*b.Y, a.Z*b.X-a.X*b.Z, a.X*b.Y-a.Y*b.X)
}

func sub(a, b math3d.Vec3) math3d.Vec3 { return v3(a.X-b.X, a.Y-b.Y, a.Z-b.Z) }

func norm(v math3d.Vec3) math3d.Vec3 {
	l := float32(math.Sqrt(float64(v.X*v.X + v.Y*v.Y + v.Z*v.Z)))
	if l == 0 {
		return v3(0, 1, 0)
	}
	return v3(v.X/l, v.Y/l, v.Z/l)
}

// shade 返回乘过亮度的顶点色（模拟低多边形的面朝向明暗，tiny-town 的平面着色观感）。
func shade(c math3d.Vec4, k float32) math3d.Vec4 {
	return math3d.Vec4{X: c.X * k, Y: c.Y * k, Z: c.Z * k, W: c.W}
}

func addTri(m *render3d.ColoredMesh, a, b, c math3d.Vec3, col math3d.Vec4) {
	n := norm(cross(sub(b, a), sub(c, a)))
	base := uint32(len(m.Positions))
	m.Positions = append(m.Positions, a, b, c)
	m.Normals = append(m.Normals, n, n, n)
	m.Colors = append(m.Colors, col, col, col)
	m.Indices = append(m.Indices, base, base+1, base+2)
}

func addQuad(m *render3d.ColoredMesh, a, b, c, d math3d.Vec3, col math3d.Vec4) {
	addTri(m, a, b, c, col)
	addTri(m, a, c, d, col)
}

// addBox 以对角线两端点画轴对齐盒子，六个面按朝向明暗着色。
func addBox(m *render3d.ColoredMesh, lo, hi math3d.Vec3, col math3d.Vec4) {
	c := [8]math3d.Vec3{
		v3(lo.X, lo.Y, lo.Z), v3(hi.X, lo.Y, lo.Z), v3(hi.X, hi.Y, lo.Z), v3(lo.X, hi.Y, lo.Z),
		v3(lo.X, lo.Y, hi.Z), v3(hi.X, lo.Y, hi.Z), v3(hi.X, hi.Y, hi.Z), v3(lo.X, hi.Y, hi.Z),
	}
	faces := []struct {
		idx   [4]int
		light float32
	}{
		{[4]int{4, 5, 6, 7}, 0.90}, // +Z
		{[4]int{1, 0, 3, 2}, 0.75}, // -Z
		{[4]int{5, 1, 2, 6}, 0.82}, // +X
		{[4]int{0, 4, 7, 3}, 0.70}, // -X
		{[4]int{3, 7, 6, 2}, 1.00}, // +Y 顶
		{[4]int{0, 1, 5, 4}, 0.50}, // -Y 底
	}
	for _, f := range faces {
		addQuad(m, c[f.idx[0]], c[f.idx[1]], c[f.idx[2]], c[f.idx[3]], shade(col, f.light))
	}
}

// —— 场景内容 ——

// buildingMesh 是一栋手工小屋（tiny-town 营地风格的极简版）：
// 石基 + 墙体 + 双坡屋顶 + 门 + 烟囱，全部顶点色。局部原点在地面中心。
func buildingMesh() render3d.ColoredMesh {
	var m render3d.ColoredMesh
	stone := math3d.Vec4{X: 0.52, Y: 0.50, Z: 0.48, W: 1}
	wall := math3d.Vec4{X: 0.85, Y: 0.72, Z: 0.55, W: 1}
	roof := math3d.Vec4{X: 0.72, Y: 0.32, Z: 0.24, W: 1}
	door := math3d.Vec4{X: 0.30, Y: 0.19, Z: 0.11, W: 1}
	brick := math3d.Vec4{X: 0.55, Y: 0.38, Z: 0.32, W: 1}

	addBox(&m, v3(-1.2, 0, -1.2), v3(1.2, 0.25, 1.2), stone)   // 石基
	addBox(&m, v3(-1.0, 0.25, -1.0), v3(1.0, 1.45, 1.0), wall) // 墙体
	// 双坡屋顶：两条坡面 + 两个山墙
	ridge := v3(0, 2.15, 0)
	addQuad(&m, v3(-1.15, 1.45, 1.15), v3(1.15, 1.45, 1.15), v3(1.15, 2.15, 0), v3(-1.15, 2.15, 0), shade(roof, 1.0))
	addQuad(&m, v3(1.15, 1.45, -1.15), v3(-1.15, 1.45, -1.15), v3(-1.15, 2.15, 0), v3(1.15, 2.15, 0), shade(roof, 0.8))
	addTri(&m, v3(1.15, 1.45, 1.15), v3(1.15, 1.45, -1.15), ridge, shade(roof, 0.9))
	addTri(&m, v3(-1.15, 1.45, -1.15), v3(-1.15, 1.45, 1.15), ridge, shade(roof, 0.9))
	addBox(&m, v3(-0.25, 0.25, 1.0), v3(0.25, 1.15, 1.06), door)      // 门
	addBox(&m, v3(0.5, 1.45, -0.3), v3(0.8, 2.45, 0.0), brick)        // 烟囱
	return m
}

// hexGroundMesh 铺 32×40 的平顶六边形地面（tiny-town 的地图尺寸），
// 每格颜色由坐标 hash 决定（绿/黄绿/沙色），复现「整片地形一个 mesh」的形态。
func hexGroundMesh(cols, rows int) render3d.ColoredMesh {
	var m render3d.ColoredMesh
	const r = 1.1
	sq3 := float32(math.Sqrt(3))
	palette := []math3d.Vec4{
		{X: 0.46, Y: 0.62, Z: 0.36, W: 1}, // 草绿
		{X: 0.53, Y: 0.68, Z: 0.40, W: 1}, // 黄绿
		{X: 0.62, Y: 0.70, Z: 0.45, W: 1}, // 浅绿
		{X: 0.72, Y: 0.68, Z: 0.50, W: 1}, // 沙色
	}
	offX := float32(cols-1) * 1.5 * r / 2
	offZ := float32(rows-1) * sq3 * r / 2
	for col := 0; col < cols; col++ {
		for row := 0; row < rows; row++ {
			cx := float32(col)*1.5*r - offX
			cz := (float32(row)+0.5*float32(col&1))*sq3*r - offZ
			h := uint32(col)*73856093 ^ uint32(row)*19349663
			c := palette[h%uint32(len(palette))]
			c = shade(c, 0.92+float32((h>>8)%100)/100*0.16) // 逐格微调亮度
			base := uint32(len(m.Positions))
			m.Positions = append(m.Positions, v3(cx, 0, cz))
			m.Normals = append(m.Normals, v3(0, 1, 0))
			m.Colors = append(m.Colors, c)
			for i := 0; i < 6; i++ {
				a := float64(i) * math.Pi / 3
				m.Positions = append(m.Positions, v3(cx+r*float32(math.Cos(a)), 0, cz+r*float32(math.Sin(a))))
				m.Normals = append(m.Normals, v3(0, 1, 0))
				m.Colors = append(m.Colors, shade(c, 0.96))
			}
			for i := 0; i < 6; i++ {
				m.Indices = append(m.Indices, base, base+1+uint32(i), base+1+uint32((i+1)%6))
			}
		}
	}
	return m
}

// forestMesh 把 n 棵树合并成一个 mesh（tiny-town 的「整片树一个 draw call」形态）。
func forestMesh(n int) render3d.ColoredMesh {
	var m render3d.ColoredMesh
	greens := []math3d.Vec4{
		{X: 0.24, Y: 0.45, Z: 0.26, W: 1},
		{X: 0.30, Y: 0.52, Z: 0.30, W: 1},
		{X: 0.19, Y: 0.40, Z: 0.24, W: 1},
	}
	for i := 0; i < n; i++ {
		h := uint32(i) * 2654435761
		a := float64(h%360) * math.Pi / 180
		rad := 8 + float32((h>>8)%220)/10 // 环形林带：8 ~ 30
		x := float32(math.Cos(a)) * rad * 1.6
		z := float32(math.Sin(a)) * rad
		s := 0.8 + float32((h>>16)%60)/100 // 树高缩放
		g := greens[(h>>24)%uint32(len(greens))]
		addBox(&m, v3(x-0.12*s, 0, z-0.12*s), v3(x+0.12*s, 0.5*s, z+0.12*s), math3d.Vec4{X: 0.36, Y: 0.26, Z: 0.17, W: 1})
		// 树冠：6 边锥
		apex := v3(x, 2.3*s, z)
		base := uint32(len(m.Positions))
		m.Positions = append(m.Positions, v3(x, 0.35*s, z))
		m.Normals = append(m.Normals, v3(0, 1, 0))
		m.Colors = append(m.Colors, shade(g, 0.85))
		for k := 0; k < 6; k++ {
			ang := float64(k) * math.Pi / 3
			m.Positions = append(m.Positions, v3(x+0.95*s*float32(math.Cos(ang)), 0.35*s, z+0.95*s*float32(math.Sin(ang))))
			m.Normals = append(m.Normals, v3(0, 1, 0))
			m.Colors = append(m.Colors, g)
		}
		for k := 0; k < 6; k++ {
			m.Indices = append(m.Indices, base, base+1+uint32(k), base+1+uint32((k+1)%6))
		}
		// 锥面
		ring := uint32(len(m.Positions))
		for k := 0; k < 6; k++ {
			ang := float64(k) * math.Pi / 3
			m.Positions = append(m.Positions, v3(x+0.95*s*float32(math.Cos(ang)), 0.35*s, z+0.95*s*float32(math.Sin(ang))))
			m.Normals = append(m.Normals, v3(0, 1, 0))
			m.Colors = append(m.Colors, shade(g, 1.1))
		}
		for k := 0; k < 6; k++ {
			m.Indices = append(m.Indices, ring+uint32(k), ring+uint32((k+1)%6), uint32(len(m.Positions)))
			m.Positions = append(m.Positions, apex)
			m.Normals = append(m.Normals, v3(0, 1, 0))
			m.Colors = append(m.Colors, shade(g, 1.15))
		}
	}
	return m
}

// bakeAt 把局部网格烤到世界坐标 pos，并乘以色调 tint（模拟逐实例顶点色变化）。
func bakeAt(m render3d.ColoredMesh, pos math3d.Vec3, tint float32) render3d.ColoredMesh {
	out := render3d.ColoredMesh{
		Positions: make([]math3d.Vec3, len(m.Positions)),
		Normals:   make([]math3d.Vec3, len(m.Normals)),
		Colors:    make([]math3d.Vec4, len(m.Colors)),
		Indices:   append([]uint32(nil), m.Indices...),
	}
	for i, p := range m.Positions {
		out.Positions[i] = v3(p.X+pos.X, p.Y+pos.Y, p.Z+pos.Z)
		out.Normals[i] = m.Normals[i]
		c := m.Colors[i]
		out.Colors[i] = math3d.Vec4{X: c.X * tint, Y: c.Y * tint, Z: c.Z * tint, W: c.W}
	}
	return out
}

// scatterBuildings 生成 n 栋散布建筑（确定性 hash 抖动），每栋独立 mesh —— 500 mesh 压测主体。
func scatterBuildings(base render3d.ColoredMesh, n int) []render3d.ColoredMesh {
	out := make([]render3d.ColoredMesh, 0, n)
	cols := int(math.Ceil(math.Sqrt(float64(n) * 1.3)))
	spacing := 2.4
	for i := 0; i < n; i++ {
		col := i % cols
		row := i / cols
		h := uint32(i) * 2654435761
		x := (float64(col) - float64(cols)/2) * spacing
		z := (float64(row) - float64(n/cols)/2) * spacing * 0.95
		x += float64(h%100)/100*1.2 - 0.6
		z += float64((h>>8)%100)/100*1.2 - 0.6
		tint := 0.88 + float32((h>>16)%24)/100
		out = append(out, bakeAt(base, v3(float32(x), 0, float32(z)), tint))
	}
	return out
}
