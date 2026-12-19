package render

// trees.go：树批次（P4.3）——套件 + 实例参数 → 一份几何（位置 / 四季顶点色 / 风摆四件套 / 贴地影）。
// 算法是 spike/season/trees.go 的 1:1（`tools/export-gltf/nature.mjs` recomposeTrees 的直译）：
// 裙边顶点先在模型空间里跟着 yaw 转一次 → 弯 → 转 → 缩 → 平移；
// 假光照按三角形法线各算一次明暗，取「实例 ÷ 套件」的比值乘到烘好的四季色上
// （kit/light.ts 的颜色是 base × shade × gain × (warm, 1, cool)，全是乘法，所以比值与季节无关）。
// 对拍：testdata/golden/models/trees.json（trees_test.go）。

import (
	"fmt"
	"math"

	"tiny-town-go/internal/assets"
	"tiny-town-go/internal/sim"
)

// treeBatch 是一批树合成出来的几何（森林一个 batch：全部实例进同一份缓冲）。
type treeBatch struct {
	Positions []float32
	Colors    [][]float32 // 与 natureAssets.seasons 同序，每季 rgb 三元组
	Flex      []float32
	Phase     []float32
	Amp       []float32
	Rate      []float32
	Shadow    []float32
}

// Vertices 是这批树的顶点数。
func (b *treeBatch) Vertices() int { return len(b.Positions) / 3 }

// buildTreeBatch 按实例摆放套件并重算光照。
func (n *natureAssets) buildTreeBatch(items []sim.TreePlacement) (*treeBatch, error) {
	shading := n.shading
	shadow := n.shadow
	batch := &treeBatch{Colors: make([][]float32, len(n.seasons))}
	for _, item := range items {
		// tone 决定树冠色阶起点：0 密林深、1 疏林浅（TS 是 clamp(round(tone), 0, 1)）
		tone := item.Tone
		if tone < 0 {
			tone = 0
		}
		if tone > 1 {
			tone = 1
		}
		kit, ok := n.kits[[2]int{item.Variant, tone}]
		if !ok {
			// 缺套件 = 装配数据错配：静默跳过会让画面「缺树」且无痕，这里 fail fast。
			return nil, fmt.Errorf("render: 没有树套件 variant=%d tone=%d", item.Variant, tone)
		}
		cos, sin := math.Cos(item.Yaw), math.Sin(item.Yaw)
		count := len(kit.model) / 3
		world := make([][3]float64, count)
		for vertex := 0; vertex < count; vertex++ {
			x := float64(kit.model[vertex*3])
			y := float64(kit.model[vertex*3+1])
			z := float64(kit.model[vertex*3+2])
			if kit.bough[vertex] == 1 {
				x, z = x*cos-z*sin, x*sin+z*cos
			}
			bx := x + item.BendX*y
			bz := z + item.BendZ*y
			world[vertex] = [3]float64{
				item.X + (bx*cos-bz*sin)*item.Scale,
				n.baseY + y*item.Scale,
				item.Z + (bx*sin+bz*cos)*item.Scale,
			}
			batch.Positions = append(batch.Positions, float32(world[vertex][0]), float32(world[vertex][1]), float32(world[vertex][2]))
			// 柔度按模型高度归一，与缩放无关（套件里烘的就是它）
			batch.Flex = append(batch.Flex, kit.flex[vertex])
			batch.Phase = append(batch.Phase, float32(item.SwayPhase))
			batch.Amp = append(batch.Amp, float32(item.SwayAmp*item.Scale))
			batch.Rate = append(batch.Rate, float32(item.SwayRate))
		}
		cover := item.Snow
		if cover < 0 {
			cover = 0
		}
		if cover > 1 {
			cover = 1
		}
		for first := 0; first < count; first += 3 {
			hint, hintOK := treeHintOf(item.Variant, first/3)
			now := treeShadingOf(shading, world[first], world[first+1], world[first+2], treeFlipOf(world[first], world[first+1], world[first+2], hint, hintOK))
			was := treeShadingOf(shading, kitPoint(kit, first), kitPoint(kit, first+1), kitPoint(kit, first+2), treeFlipOf(kitPoint(kit, first), kitPoint(kit, first+1), kitPoint(kit, first+2), hint, hintOK))
			for corner := 0; corner < 3; corner++ {
				vertex := first + corner
				for channel := 0; channel < 3; channel++ {
					ratio := now[channel] / was[channel]
					for season := range batch.Colors {
						base := float64(kit.colors[season][vertex*3+channel])
						if cover > 0 && len(kit.snowColors) > season {
							snowBase := float64(kit.snowColors[season][vertex*3+channel])
							base = base + (snowBase-base)*cover
						}
						batch.Colors[season] = append(batch.Colors[season], float32(base*ratio))
					}
				}
			}
		}
		// 贴地影（TS pushTreeShadow）：树冠影（偏光向偏一点、比最下层枝叶大一圈）+ 接触影
		for _, disc := range []struct {
			vertices            []float32
			offsetX, offsetZ, r float64
		}{
			{n.discs[shadow.Segments], shadow.Offset[0], shadow.Offset[1], shadow.Radius},
			{n.discs[8], 0, 0, 0.19},
		} {
			centerX := item.X + disc.offsetX*item.Scale
			centerZ := item.Z + disc.offsetZ*item.Scale
			radius := disc.r * item.Scale
			for index := 0; index < len(disc.vertices); index += 3 {
				batch.Shadow = append(batch.Shadow,
					float32(centerX+float64(disc.vertices[index])*radius),
					float32(shadow.Y+float64(disc.vertices[index+1])),
					float32(centerZ+float64(disc.vertices[index+2])*radius),
				)
			}
		}
	}
	return batch, nil
}

// treeColorLayer 是树批次的换季色（seasonFade 的层：换季只重写颜色缓冲）。
type treeColorLayer struct {
	bySeason map[sim.SeasonKind][]float32
	colors   *colorPair
}

func (l *treeColorLayer) colorsOf(season sim.SeasonKind) []float32 {
	if colors, ok := l.bySeason[season]; ok {
		return colors
	}
	return l.bySeason[sim.DefaultSeason]
}

func (l *treeColorLayer) pair() *colorPair { return l.colors }

// swayInterleave 把风摆四件套交错成 swayStride 的顶点流（flex/phase/amp/rate）。
func swayInterleave(flex, phase, amp, rate []float32) []float32 {
	out := make([]float32, 0, len(flex)*4)
	for index := range flex {
		out = append(out, flex[index], phase[index], amp[index], rate[index])
	}
	return out
}

func kitPoint(kit *treeKit, vertex int) [3]float64 {
	return [3]float64{float64(kit.model[vertex*3]), float64(kit.model[vertex*3+1]), float64(kit.model[vertex*3+2])}
}

// boughSides 是 TREE_SHAPES 的 sides 表（treeModel.ts）：裙边三角形的层分段与 hint 极角要用。
// pushBough 的相位 = 层号 × 0.54 + swayPhase × 0.2（kit 是 swayPhase=0 烘的；相位差是已知近似，
// 见 nature.mjs / README「树套件的近似」）。
var boughSides = map[int][]int{0: {12, 10, 8, 8}, 1: {10, 8, 8}, 2: {}}

// treeHintOf 裙边三角形（pushBough）的 hint（模型空间 [cos(a), 0.6, sin(a)]）；非裙边（树干/
// 圆冠）返回 false。tri = 三角形序（0 起）；松树树干 pushTapered(6 边)=12 三角形在最前。
func treeHintOf(variant, tri int) ([3]float64, bool) {
	sidesTable := boughSides[variant]
	if len(sidesTable) == 0 {
		return [3]float64{}, false
	}
	trunkTris := 12
	j := tri - trunkTris
	if j < 0 {
		return [3]float64{}, false
	}
	for layer, sides := range sidesTable {
		layerTris := sides * 3
		if j < layerTris {
			step := 2 * math.Pi / float64(sides)
			i := 2 * (j / 6)
			side := -1.0
			if (j/3)%2 != 0 {
				side = 1
			}
			// swayPhase=0：pushBough 相位 = 层号 × 0.54
			a := float64(layer)*0.54 + (float64(i)+side*0.5)*step
			return [3]float64{math.Cos(a), 0.6, math.Sin(a)}, true
		}
		j -= layerTris
	}
	return [3]float64{}, false
}

// treeFlipOf 按「法线 · hint < 0」判翻转（TS tri 的 hint 翻法线）。
func treeFlipOf(a, b, c [3]float64, hint [3]float64, ok bool) bool {
	if !ok {
		return false
	}
	e1x, e1y, e1z := b[0]-a[0], b[1]-a[1], b[2]-a[2]
	e2x, e2y, e2z := c[0]-a[0], c[1]-a[1], c[2]-a[2]
	nx := e1y*e2z - e1z*e2y
	ny := e1z*e2x - e1x*e2z
	nz := e1x*e2y - e1y*e2x
	return nx*hint[0]+ny*hint[1]+nz*hint[2] < 0
}

// treeShadingOf 是树那一档假光照的 RGB 乘子（kit/light.ts makeShading 的树档）。
// flip = TS `tri` 的 hint 翻法线（翻到枝条侧）；实例姿态与规范姿态**各自判定**
// （hint 不随姿态变换：世界法线 · 模型 hint），与 nature.mjs 同口径。
func treeShadingOf(s assets.TreeShading, a, b, c [3]float64, flip bool) [3]float64 {
	e1x, e1y, e1z := b[0]-a[0], b[1]-a[1], b[2]-a[2]
	e2x, e2y, e2z := c[0]-a[0], c[1]-a[1], c[2]-a[2]
	nx := e1y*e2z - e1z*e2y
	ny := e1z*e2x - e1x*e2z
	nz := e1x*e2y - e1y*e2x
	// TS 是 Math.hypot(nx, ny, nz)；这里按平方和开方（差在最后一位 ulp，比值再落 float32 后看不出来）
	length := math.Sqrt(nx*nx + ny*ny + nz*nz)
	if length == 0 {
		length = 1
	}
	nx, ny, nz = nx/length, ny/length, nz/length
	if flip {
		nx, ny, nz = -nx, -ny, -nz
	}
	light := math.Max(0, nx*s.Light[0]+ny*s.Light[1]+nz*s.Light[2])
	up := math.Max(0, ny)
	down := math.Max(0, -ny)
	shade := s.Ambient + s.Diffuse*light
	gain := 1 + s.Sky.Gain*up - s.Ground.Gain*down
	return [3]float64{
		shade * gain * (1 + s.Ground.Warm*down - s.Sky.Cool*up),
		shade * gain,
		shade * gain * (1 + s.Sky.Cool*up - s.Ground.Warm*down),
	}
}
