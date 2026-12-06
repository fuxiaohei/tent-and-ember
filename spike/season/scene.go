package main

// 场景与套件装载：scene.json（Go 与 TS 参考页共用）、nature.json + 树套件 GLB、
// 两份对拍基准（树的四季色、地形季节色板）。全部按仓库相对路径读，测试与实机跑同一份。

import (
	_ "embed"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
)

//go:embed scene.json
var sceneJSON []byte

// sceneSpec 是 scene.json：相机、画幅、地面格子。
type sceneSpec struct {
	Seed   uint32 `json:"seed"`
	Size   [2]int `json:"size"`
	Camera struct {
		ElevationDeg float64    `json:"elevationDeg"`
		AzimuthDeg   float64    `json:"azimuthDeg"`
		OrthoHeight  float64    `json:"orthoHeight"`
		Target       [3]float64 `json:"target"`
		Distance     float64    `json:"distance"`
		Near         float64    `json:"near"`
		Far          float64    `json:"far"`
	} `json:"camera"`
	Grid struct {
		Cols   [2]int            `json:"cols"`
		Rows   [2]int            `json:"rows"`
		Legend map[string]string `json:"legend"`
		Lines  []string          `json:"lines"`
	} `json:"grid"`
	// Shots 是要落的截图：Go 与 TS 参考页读同一份，四季 + 一帧过渡。
	Shots []sceneShot `json:"shots"`
}

// sceneShot 是一张截图：from 季 → to 季、过渡走到 blend；trees 缺省 true，false = 只画地面。
type sceneShot struct {
	Name  string  `json:"name"`
	From  string  `json:"from"`
	To    string  `json:"to"`
	Blend float64 `json:"blend"`
	Trees *bool   `json:"trees"`
}

// showTrees 报这张图要不要画树。
func (s sceneShot) showTrees() bool { return s.Trees == nil || *s.Trees }

// sceneCell 是地面上的一格。
type sceneCell struct {
	Col     int
	Row     int
	Terrain string
}

// loadScene 解析 scene.json 并展开地面格子。
func loadScene() (*sceneSpec, []sceneCell, error) {
	var spec sceneSpec
	if err := json.Unmarshal(sceneJSON, &spec); err != nil {
		return nil, nil, fmt.Errorf("scene.json: %w", err)
	}
	rows := spec.Grid.Rows[1] - spec.Grid.Rows[0] + 1
	if len(spec.Grid.Lines) != rows {
		return nil, nil, fmt.Errorf("scene.json: %d 行地形字符 ≠ %d 行格子", len(spec.Grid.Lines), rows)
	}
	cells := make([]sceneCell, 0, rows*(spec.Grid.Cols[1]-spec.Grid.Cols[0]+1))
	for index, line := range spec.Grid.Lines {
		row := spec.Grid.Rows[0] + index
		for offset := 0; offset < len(line); offset++ {
			terrain, ok := spec.Grid.Legend[string(line[offset])]
			if !ok {
				return nil, nil, fmt.Errorf("scene.json: 第 %d 行有没登记的地形字符 %q", index, line[offset])
			}
			cells = append(cells, sceneCell{Col: spec.Grid.Cols[0] + offset, Row: row, Terrain: terrain})
		}
	}
	return &spec, cells, nil
}

// repoRoot 向上找 go.work：测试的 cwd 是包目录，实机是仓库根或 spike 目录。
func repoRoot() (string, error) {
	dir, err := os.Getwd()
	if err != nil {
		return "", err
	}
	for {
		if _, err := os.Stat(filepath.Join(dir, "go.work")); err == nil {
			return dir, nil
		}
		parent := filepath.Dir(dir)
		if parent == dir {
			return "", fmt.Errorf("找不到仓库根（go.work）")
		}
		dir = parent
	}
}

func readJSON(path string, into any) error {
	raw, err := os.ReadFile(path)
	if err != nil {
		return err
	}
	if err := json.Unmarshal(raw, into); err != nil {
		return fmt.Errorf("%s: %w", path, err)
	}
	return nil
}

// natureIndex 是 nature.json 里树与影圆盘那两段（其余字段 spike 用不上）。
type natureIndex struct {
	Trees struct {
		BaseY   float64  `json:"baseY"`
		TopY    float64  `json:"topY"`
		Seasons []string `json:"seasons"`
		Kits    []struct {
			Variant int    `json:"variant"`
			Tone    int    `json:"tone"`
			File    string `json:"file"`
		} `json:"kits"`
		Shading shadingSpec `json:"shading"`
		Shadow  struct {
			Color    string     `json:"color"`
			Opacity  float64    `json:"opacity"`
			Offset   [2]float64 `json:"offset"`
			Radius   float64    `json:"radius"`
			Segments int        `json:"segments"`
			Y        float64    `json:"y"`
		} `json:"shadow"`
	} `json:"trees"`
	ShadowDiscs map[string]struct {
		File string `json:"file"`
	} `json:"shadowDiscs"`
}

// shadingSpec 是一档假光照的参数（`kit/light.ts` 的 makeShading + 半球渐变）。
type shadingSpec struct {
	Ambient float64    `json:"ambient"`
	Diffuse float64    `json:"diffuse"`
	Light   [3]float64 `json:"light"`
	Sky     struct {
		Gain float64 `json:"gain"`
		Cool float64 `json:"cool"`
	} `json:"sky"`
	Ground struct {
		Gain float64 `json:"gain"`
		Warm float64 `json:"warm"`
	} `json:"ground"`
}

// treeKit 是一棵单位树：模型坐标（y 从 0 起）+ 四季顶点色 + 风摆柔度 + 裙边标记。
type treeKit struct {
	variant, tone int
	model         []float32
	flex          []float32
	bough         []float32
	colors        [][]float32 // 按 nature.Trees.Seasons 的顺序，每季 rgb 三元组
}

// treeItem 是一棵树的摆位与表现参数（golden 的 items）。
type treeItem struct {
	X         float64 `json:"x"`
	Z         float64 `json:"z"`
	Scale     float64 `json:"scale"`
	Yaw       float64 `json:"yaw"`
	Tone      float64 `json:"tone"`
	Variant   int     `json:"variant"`
	BendX     float64 `json:"bendX"`
	BendZ     float64 `json:"bendZ"`
	SwayPhase float64 `json:"swayPhase"`
	SwayAmp   float64 `json:"swayAmp"`
	SwayRate  float64 `json:"swayRate"`
}

// treeGolden 是 testdata/golden/models/trees.json。
type treeGolden struct {
	Seasons         []string             `json:"seasons"`
	Items           []treeItem           `json:"items"`
	Positions       []float32            `json:"positions"`
	ColorsBySeason  map[string][]float32 `json:"colorsBySeason"`
	SwayFlex        []float32            `json:"swayFlex"`
	SwayPhase       []float32            `json:"swayPhase"`
	SwayAmp         []float32            `json:"swayAmp"`
	SwayRate        []float32            `json:"swayRate"`
	ShadowPositions []float32            `json:"shadowPositions"`
}

// assets 是 spike 装载的全部数据。
type assets struct {
	root    string
	spec    *sceneSpec
	cells   []sceneCell
	nature  *natureIndex
	kits    map[[2]int]*treeKit
	disc    []float32 // 树影圆盘（单位半径、y = 0）
	trees   *treeGolden
	terrain *terrainGolden
}

// loadAssets 读场景、套件与两份对拍基准。
func loadAssets() (*assets, error) {
	root, err := repoRoot()
	if err != nil {
		return nil, err
	}
	spec, cells, err := loadScene()
	if err != nil {
		return nil, err
	}
	models := filepath.Join(root, "cmd", "tiny-town", "resources", "models")

	nature := &natureIndex{}
	if err := readJSON(filepath.Join(models, "nature.json"), nature); err != nil {
		return nil, err
	}
	kits := make(map[[2]int]*treeKit, len(nature.Trees.Kits))
	for _, entry := range nature.Trees.Kits {
		nodes, err := readGlb(filepath.Join(models, entry.File))
		if err != nil {
			return nil, err
		}
		node := nodes["tree"]
		if node == nil {
			return nil, fmt.Errorf("%s: 没有 tree 节点", entry.File)
		}
		kit := &treeKit{
			variant: entry.Variant,
			tone:    entry.Tone,
			model:   node.Attributes["POSITION"],
			flex:    node.Attributes["_SWAYFLEX"],
			bough:   node.Attributes["_BOUGH"],
		}
		for _, season := range nature.Trees.Seasons {
			colors, ok := node.Attributes["_COLOR_"+upper(season)]
			if !ok {
				return nil, fmt.Errorf("%s: 缺 _COLOR_%s", entry.File, upper(season))
			}
			kit.colors = append(kit.colors, colors)
		}
		if len(kit.model) != len(kit.flex)*3 || len(kit.model) != len(kit.bough)*3 {
			return nil, fmt.Errorf("%s: 属性顶点数不齐", entry.File)
		}
		kits[[2]int{entry.Variant, entry.Tone}] = kit
	}

	discEntry, ok := nature.ShadowDiscs[fmt.Sprintf("%d", nature.Trees.Shadow.Segments)]
	if !ok {
		return nil, fmt.Errorf("nature.json: 没有 %d 边的影圆盘", nature.Trees.Shadow.Segments)
	}
	discNodes, err := readGlb(filepath.Join(models, discEntry.File))
	if err != nil {
		return nil, err
	}
	disc := discNodes["disc"]
	if disc == nil {
		return nil, fmt.Errorf("%s: 没有 disc 节点", discEntry.File)
	}

	trees := &treeGolden{}
	if err := readJSON(filepath.Join(root, "testdata", "golden", "models", "trees.json"), trees); err != nil {
		return nil, err
	}
	terrain := &terrainGolden{}
	if err := readJSON(filepath.Join(root, "testdata", "golden", "render", "terrain-seasons.json"), terrain); err != nil {
		return nil, err
	}
	return &assets{root: root, spec: spec, cells: cells, nature: nature, kits: kits, disc: disc.Attributes["POSITION"], trees: trees, terrain: terrain}, nil
}

func upper(text string) string {
	out := []byte(text)
	for index, char := range out {
		if char >= 'a' && char <= 'z' {
			out[index] = char - 'a' + 'A'
		}
	}
	return string(out)
}
