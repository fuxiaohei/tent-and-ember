package render

// nature.go：树 / 石 / 贴地影的运行时数据（P4.3 物件层）——
// nature.json（trees/rock/shadowDiscs 三段）+ 树套件 GLB（单位树的顶点色 / 风摆 / 裙边）
// + 影圆盘 GLB。装载走 `internal/assets`（清单对账 + 可诊断错误，ADR-006），
// 批次算法见 trees.go（spike/season 1:1）、rocks.go / roads.go（TS models/nature 移植）。

import (
	"fmt"
	"strings"

	"tiny-town-go/internal/assets"
)

// treeKit 是一棵单位树：模型坐标（y 从 0 起）+ 四季顶点色 + 风摆柔度 + 裙边标记。
type treeKit struct {
	variant, tone int
	model         []float32 // POSITION
	flex          []float32 // _SWAYFLEX（每顶点一个）
	bough         []float32 // _BOUGH（裙边标记 0/1）
	colors        [][]float32
	snowColors    [][]float32 // _COLOR_<季>_SNOW：雪盖顶点色
}

// natureAssets 是物件层的全部静态数据。
type natureAssets struct {
	seasons []string // nature.Trees.Seasons（春/夏/秋/冬序）
	baseY   float64
	topY    float64
	shading assets.TreeShading
	shadow  assets.TreeShadow
	kits    map[[2]int]*treeKit
	discs   map[int][]float32 // 影圆盘（单位半径、y = 0；键 = 边数：树冠影 Trees.Shadow.Segments + 接触影 8）
	rock    assets.RockConfig
	snow    [3]float64 // 积雪色（线性 RGB，TS PALETTE.snow）
}

// buildNatureAssets 从清单 + 已装载的 GLB 组装物件层数据（装载器与测试共用）。
// glbs 以文件名为键（nature.Trees.Kits[].File / ShadowDiscs[].File）。
func buildNatureAssets(n *assets.NatureIndex, glbs map[string]*assets.GLB) (*natureAssets, error) {
	out := &natureAssets{
		seasons: append([]string(nil), n.Trees.Seasons...),
		baseY:   n.Trees.BaseY,
		topY:    n.Trees.TopY,
		shading: n.Trees.Shading,
		shadow:  n.Trees.Shadow,
		kits:    make(map[[2]int]*treeKit, len(n.Trees.Kits)),
		rock:    n.Rock,
		snow:    n.Snow.RGB,
	}
	if out.snow == [3]float64{} {
		out.snow = hexLinear("#e8eef2")
	}
	for _, entry := range n.Trees.Kits {
		glb, ok := glbs[entry.File]
		if !ok {
			return nil, fmt.Errorf("render: 树套件 %s 未装载", entry.File)
		}
		node := glb.Nodes["tree"]
		if node == nil {
			return nil, fmt.Errorf("render: %s 没有 tree 节点", entry.File)
		}
		attr := func(name string) ([]float32, error) {
			a, ok := node.Attributes[name]
			if !ok {
				return nil, fmt.Errorf("render: %s 缺 %s", entry.File, name)
			}
			return a.Values, nil
		}
		kit := &treeKit{variant: entry.Variant, tone: entry.Tone}
		var err error
		if kit.model, err = attr("POSITION"); err != nil {
			return nil, err
		}
		if kit.flex, err = attr("_SWAYFLEX"); err != nil {
			return nil, err
		}
		if kit.bough, err = attr("_BOUGH"); err != nil {
			return nil, err
		}
		for _, season := range out.seasons {
			colors, err := attr("_COLOR_" + strings.ToUpper(season))
			if err != nil {
				return nil, err
			}
			kit.colors = append(kit.colors, colors)
		}
		for _, season := range out.seasons {
			snowColors, err := attr("_COLOR_" + strings.ToUpper(season) + "_SNOW")
			if err != nil {
				snowColors = kit.colors[len(kit.snowColors)]
			}
			kit.snowColors = append(kit.snowColors, snowColors)
		}
		if len(kit.model) != len(kit.flex)*3 || len(kit.model) != len(kit.bough)*3 {
			return nil, fmt.Errorf("render: %s 属性顶点数不齐", entry.File)
		}
		out.kits[[2]int{entry.Variant, entry.Tone}] = kit
	}

	// 影圆盘两片（TS pushTreeShadow）：树冠影（Trees.Shadow.Segments 边、半径 Trees.Shadow.Radius、
	// 偏 Trees.Shadow.Offset）+ 接触影（8 边、半径 0.19，贴住树根）；键 = 边数。
	out.discs = map[int][]float32{}
	for _, segments := range []int{n.Trees.Shadow.Segments, 8} {
		discEntry, ok := n.ShadowDiscs[fmt.Sprintf("%d", segments)]
		if !ok {
			return nil, fmt.Errorf("render: nature.json 没有 %d 边的影圆盘", segments)
		}
		discGlb, ok := glbs[discEntry.File]
		if !ok {
			return nil, fmt.Errorf("render: 影圆盘 %s 未装载", discEntry.File)
		}
		disc := discGlb.Nodes["disc"]
		if disc == nil {
			return nil, fmt.Errorf("render: %s 没有 disc 节点", discEntry.File)
		}
		out.discs[segments] = disc.Attributes["POSITION"].Values
	}
	return out, nil
}
