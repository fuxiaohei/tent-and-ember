package main

// P0.4 spike 的几何：
//   - swayMesh：扩展顶点布局（方案 B）——位置 + 两套顶点色 + 四个风摆参数
//   - 树的两种构造：方案 A 用 render3d.ColoredMesh（标准布局），方案 B 用 swayMesh
//   - 行走的「村民」盒子：用 per-draw model matrix，不重烤顶点
//
// 方案 B 的布局（比 ColoredMesh 更省：unlit 不用法线/UV）：
//
//	@location(0) pos        vec3  12B
//	@location(1) color      vec4  16B   （夏季色）
//	@location(2) color_next vec4  16B   （冬季色，mix 混合）
//	@location(3) flex       f32    4B   （柔度：固定端 0 → 自由端 1）
//	@location(4) phase      f32    4B   （相位：世界坐标 hash 烘入）
//	@location(5) amp        f32    4B   （幅度）
//	@location(6) rate       f32    4B   （角速度）
//	stride 60B
import (
	"encoding/binary"
	"math"

	"github.com/nsgo-dev/game/pkg/math3d"
	"github.com/nsgo-dev/game/pkg/render3d"
)

const swayStride = 60

// swayMesh 是方案 B 的几何容器。
type swayMesh struct {
	Pos       []math3d.Vec3
	Color     []math3d.Vec4 // 夏季
	ColorNext []math3d.Vec4 // 冬季
	Flex      []float32
	Phase     []float32
	Amp       []float32
	Rate      []float32
	Indices   []uint32
}

func (m *swayMesh) Triangles() int { return len(m.Indices) / 3 }

// vertexData 交错打包成 60B/顶点的布局。
func (m *swayMesh) vertexData() []byte {
	out := make([]byte, 0, len(m.Pos)*swayStride)
	put := func(f float32) {
		var b [4]byte
		binary.LittleEndian.PutUint32(b[:], math.Float32bits(f))
		out = append(out, b[:]...)
	}
	for i := range m.Pos {
		put(m.Pos[i].X)
		put(m.Pos[i].Y)
		put(m.Pos[i].Z)
		for _, v := range [4]float32{m.Color[i].X, m.Color[i].Y, m.Color[i].Z, m.Color[i].W} {
			put(v)
		}
		for _, v := range [4]float32{m.ColorNext[i].X, m.ColorNext[i].Y, m.ColorNext[i].Z, m.ColorNext[i].W} {
			put(v)
		}
		put(m.Flex[i])
		put(m.Phase[i])
		put(m.Amp[i])
		put(m.Rate[i])
	}
	return out
}

func (m *swayMesh) indexData() []byte {
	out := make([]byte, 0, len(m.Indices)*4)
	for _, i := range m.Indices {
		var b [4]byte
		binary.LittleEndian.PutUint32(b[:], i)
		out = append(out, b[:]...)
	}
	return out
}

// —— 通用小工具（与 spike/scene 同源，spike 间不共享包）——

func v3(x, y, z float32) math3d.Vec3 { return math3d.Vec3{X: x, Y: y, Z: z} }

func v4(x, y, z, w float32) math3d.Vec4 { return math3d.Vec4{X: x, Y: y, Z: z, W: w} }

func shade(c math3d.Vec4, k float32) math3d.Vec4 {
	return v4(c.X*k, c.Y*k, c.Z*k, c.W)
}

// hash21 与着色器里的同构（烘相位用）。
func hash21(x, z float32) float32 {
	h := math.Sin(float64(x)*127.1+float64(z)*311.7) * 43758.5453
	return float32(h - math.Floor(h))
}

// modelMatrix 平移 + 绕 Y 旋转的模型矩阵（列主序，直接喂 mat4x4<f32> uniform）。
func modelMatrix(x, y, z, yaw float32) [16]float32 {
	c, s := float32(math.Cos(float64(yaw))), float32(math.Sin(float64(yaw)))
	return [16]float32{
		c, 0, -s, 0,
		0, 1, 0, 0,
		s, 0, c, 0,
		x, y, z, 1,
	}
}

// —— 树 ——

type treeDesc struct {
	x, z           float32
	scale          float32
	summer, winter math3d.Vec4
	amp, rate      float32
}

// appendTreeAttrs 把一棵树按方案 B 烘进 swayMesh：
// 柔度按高度（固定端 0 → 自由端 1，同 tiny-town 的烘法），相位取世界坐标 hash。
func appendTreeAttrs(m *swayMesh, d treeDesc) {
	phase := hash21(d.x, d.z) * 2 * math.Pi
	addTrunkAndCone(len(m.Pos), func(x, y, z float32, col math3d.Vec4, light float32) {
		m.Pos = append(m.Pos, v3(d.x+x*d.scale, y*d.scale, d.z+z*d.scale))
		m.Color = append(m.Color, shade(col, light))
		m.ColorNext = append(m.ColorNext, shade(d.winter, light))
		// 柔度 = 高度比（树高 3.0）的平方，仿 treeMaterial 的 flex 烘法
		flex := y / 3.0
		if flex > 1 {
			flex = 1
		}
		m.Flex = append(m.Flex, flex*flex)
		m.Phase = append(m.Phase, phase)
		m.Amp = append(m.Amp, d.amp)
		m.Rate = append(m.Rate, d.rate)
	}, d.summer, &m.Indices)
}

// appendTreePlain 把一棵树按方案 A 烘进标准 ColoredMesh（无风摆属性、单色）。
func appendTreePlain(m *render3d.ColoredMesh, d treeDesc) {
	addTrunkAndCone(len(m.Positions), func(x, y, z float32, col math3d.Vec4, light float32) {
		m.Positions = append(m.Positions, v3(d.x+x*d.scale, y*d.scale, d.z+z*d.scale))
		m.Normals = append(m.Normals, v3(0, 1, 0))
		m.Colors = append(m.Colors, shade(col, light))
	}, d.summer, &m.Indices)
}

// addTrunkAndCone 生成一棵树（方锥树干 + 双层锥形树冠）；base 是容器已有顶点数，
// put 按顺序 push 一个顶点，indices 收全局索引（带 base 偏移）。
func addTrunkAndCone(base int, put func(x, y, z float32, col math3d.Vec4, light float32), crown math3d.Vec4, indices *[]uint32) {
	trunkCol := v4(0.36, 0.26, 0.17, 1)
	vert := base
	push := func(x, y, z float32, col math3d.Vec4, light float32) {
		put(x, y, z, col, light)
		vert++
	}
	idx := func(i int) uint32 { return uint32(base + i) }
	// 树干 8 角点
	t := float32(0.13)
	tc := [8][3]float32{{-t, 0, -t}, {t, 0, -t}, {t, 0.6, -t}, {-t, 0.6, -t}, {-t, 0, t}, {t, 0, t}, {t, 0.6, t}, {-t, 0.6, t}}
	for i, p := range tc {
		push(p[0], p[1], p[2], trunkCol, 0.85+0.15*float32(i%2))
	}
	// 树干侧面
	*indices = append(*indices,
		idx(0), idx(1), idx(2), idx(0), idx(2), idx(3),
		idx(5), idx(4), idx(7), idx(5), idx(7), idx(6),
		idx(4), idx(0), idx(3), idx(4), idx(3), idx(7),
		idx(1), idx(5), idx(6), idx(1), idx(6), idx(2),
	)
	// 树冠两层锥（每层：锥顶 + 6 边环）
	levels := []struct {
		y, r, h float32
		light   float32
	}{{0.55, 1.0, 2.2, 1.0}, {1.45, 0.72, 2.95, 1.12}}
	for _, lv := range levels {
		center := vert
		push(0, lv.h, 0, crown, lv.light*1.15)
		ring := vert
		for k := 0; k < 6; k++ {
			a := float64(k) * math.Pi / 3
			push(float32(math.Cos(a))*lv.r, lv.y, float32(math.Sin(a))*lv.r, crown, lv.light)
		}
		for k := 0; k < 6; k++ {
			*indices = append(*indices, uint32(center), uint32(ring+k), uint32(ring+(k+1)%6))
		}
	}
}

// boxMesh 返回一个 1.2×1.6×1.2 的立柱盒（「村民」），flex=0（不摆动），
// 只为演示 per-draw model matrix：模型变换每帧写 uniform，顶点缓冲不动。
func boxMesh() swayMesh {
	var m swayMesh
	lo, hi := v3(-0.6, 0, -0.6), v3(0.6, 1.6, 0.6)
	c := [8]math3d.Vec3{
		v3(lo.X, lo.Y, lo.Z), v3(hi.X, lo.Y, lo.Z), v3(hi.X, hi.Y, lo.Z), v3(lo.X, hi.Y, lo.Z),
		v3(lo.X, lo.Y, hi.Z), v3(hi.X, lo.Y, hi.Z), v3(hi.X, hi.Y, hi.Z), v3(lo.X, hi.Y, hi.Z),
	}
	faces := [][4]int{{4, 5, 6, 7}, {1, 0, 3, 2}, {5, 1, 2, 6}, {0, 4, 7, 3}, {3, 7, 6, 2}, {0, 1, 5, 4}}
	body := v4(0.36, 0.52, 0.85, 1)
	for _, f := range faces {
		b := len(m.Pos)
		for _, vi := range f {
			m.Pos = append(m.Pos, c[vi])
			m.Color = append(m.Color, body)
			m.ColorNext = append(m.ColorNext, v4(0.85, 0.55, 0.35, 1)) // 冬装色：季节混色也顺带演示
			m.Flex = append(m.Flex, 0)
			m.Phase = append(m.Phase, 0)
			m.Amp = append(m.Amp, 0)
			m.Rate = append(m.Rate, 0)
		}
		m.Indices = append(m.Indices, uint32(b), uint32(b+1), uint32(b+2), uint32(b), uint32(b+2), uint32(b+3))
	}
	return m
}
