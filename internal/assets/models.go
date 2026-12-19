package assets

import (
	"encoding/json"
	"fmt"
	"maps"
	"slices"

	"github.com/nsgo-dev/game/pkg/loaderr"
	"github.com/nsgo-dev/nsgo/core"
)

// 本文件是 `cmd/tiny-town/resources/models/` 四份清单（building / field / nature /
// villager.json，tools/export-gltf 的产出）的严格类型与装载入口。
//
// 清单即 manifest（P3.5 决定：不再汇总一份 manifest.json——四份索引已带
// file/bytes/sha256 + 逐部件顶点/三角面/属性/包围盒，再抄一份只会双份漂移；
// 内存侧由 Models 汇总）。每份 GLB 记录经 FileRef 指出清单字段路径，
// 对账失败的 *loaderr.Error 能定位到「哪个文件、哪条清单记录、哪个部件、期望值」。

// ModelFile 是清单里一份 GLB 文件的记录（四种清单共用的文件头）。
type ModelFile struct {
	File   string              `json:"file"`
	Bytes  int                 `json:"bytes"`
	SHA256 string              `json:"sha256"`
	Parts  map[string]MeshPart `json:"parts"`
}

// MeshPart 是清单里一处节点（部件）的记录。At 只有建筑 flame 部件有（火落点锚）；
// Anchor/Yaw 只有旗帜节点有（插旗点与朝向）。
type MeshPart struct {
	Node       string            `json:"node"`
	Name       string            `json:"name"`
	Vertices   int               `json:"vertices"`
	Triangles  int               `json:"triangles"`
	Attributes map[string]string `json:"attributes"`
	BBox       BBox              `json:"bbox"`
	At         *Vec3             `json:"at,omitempty"`
	Anchor     *XZ               `json:"anchor,omitempty"`
	Yaw        *float64          `json:"yaw,omitempty"`
}

// BBox 是轴对齐包围盒（世界单位，Y-up）。
type BBox struct {
	Min [3]float64 `json:"min"`
	Max [3]float64 `json:"max"`
}

// Vec3 是 {x,y,z} 形状的 JSON 向量（锚点等元数据用；几何数据走 glb.go）。
type Vec3 struct {
	X float64 `json:"x"`
	Y float64 `json:"y"`
	Z float64 `json:"z"`
}

// XZ 是 {x,z} 形状的 JSON 向量（插旗点）。
type XZ struct {
	X float64 `json:"x"`
	Z float64 `json:"z"`
}

// NodeRecord 是清单里一处节点记录（parts 的一项或 flags 的一项）连同字段路径。
type NodeRecord struct {
	Field string // 清单字段路径，如 buildings.base-camp.stages.finished.parts.body
	Part  MeshPart
}

// FileRef 指向清单里的一份 GLB 记录，是 LoadGLB 的对账依据。
// Rec 指向 Files() 遍历产生的副本（只读安全；回写不进清单）。
type FileRef struct {
	Field string       // 清单字段路径，如 buildings.base-camp.stages.finished
	File  string       // models/ 下的文件名
	Rec   *ModelFile   // file/bytes/sha256/parts
	Nodes []NodeRecord // 该 GLB 应出现的全部节点（parts 各项 + flags 各项）
}

// ---- building.json ----

// BuildingsIndex 是 models/building.json：13 座建筑按阶段的 GLB 记录。
type BuildingsIndex struct {
	Version   int                 `json:"version"`
	Generator string              `json:"generator"`
	TSRev     string              `json:"tsRev"`
	Buildings map[string]Building `json:"buildings"`
}

// Building 是一座建筑：占地格 + 各建造阶段。
type Building struct {
	Tiles  []Tile                   `json:"tiles"`
	Stages map[string]BuildingStage `json:"stages"`
}

// Tile 是一个占地格（列、行）。
type Tile struct {
	Col int `json:"col"`
	Row int `json:"row"`
}

// BuildingStage 是一个建造阶段的 GLB 记录，附旗帜与竣工树位。
type BuildingStage struct {
	ModelFile
	Flags []MeshPart `json:"flags,omitempty"`
	Trees []TreeItem `json:"trees,omitempty"`
}

// TreeItem 是竣工建筑旁一株装饰树的装配参数（ADR-003 套件实例化）。
type TreeItem struct {
	X         float64 `json:"x"`
	Z         float64 `json:"z"`
	Scale     float64 `json:"scale"`
	Yaw       float64 `json:"yaw"`
	Tone      int     `json:"tone"`
	Variant   int     `json:"variant"`
	BendX     float64 `json:"bendX"`
	BendZ     float64 `json:"bendZ"`
	SwayPhase float64 `json:"swayPhase"`
	SwayAmp   float64 `json:"swayAmp"`
	SwayRate  float64 `json:"swayRate"`
	// Cover 是林下草（TS TreeItem.cover？：只有林地长林下草，院树脚边留给建筑）。
	Cover string `json:"cover,omitempty"`
	// Snow 是雪盖 0/1（TS snow？：世界按雪量逐件打；不给跟色板）。
	Snow *float64 `json:"snow,omitempty"`
	// Young 是幼林标（TS young？：生长中的小树不参与盖雪）。
	Young bool `json:"young,omitempty"`
}

// ---- field.json ----

// FieldsIndex 是 models/field.json：农田按生长阶段的 GLB 记录。
// Fields 用值类型 map（与其余三份清单一致）：JSON null 条目解成零值、不 panic。
type FieldsIndex struct {
	Version   int              `json:"version"`
	Generator string           `json:"generator"`
	TSRev     string           `json:"tsRev"`
	Fields    map[string]Field `json:"fields"`
}

// Field 是一种农田（作物 + 各生长阶段）。
type Field struct {
	Crop   string               `json:"crop"`
	Stages map[string]ModelFile `json:"stages"`
}

// ---- nature.json ----

// NatureIndex 是 models/nature.json：树套件、影盘、石头生成参数（ADR-003）。
type NatureIndex struct {
	Version     int                  `json:"version"`
	Generator   string               `json:"generator"`
	TSRev       string               `json:"tsRev"`
	Snow        HexRGB               `json:"snow"`
	Trees       TreesConfig          `json:"trees"`
	ShadowDiscs map[string]ModelFile `json:"shadowDiscs"`
	Rock        RockConfig           `json:"rock"`
}

// TreesConfig 是树套件配置：套件 GLB + 着色/影子/四季调色板。
type TreesConfig struct {
	Variants []int                  `json:"variants"`
	Tones    []int                  `json:"tones"`
	Kits     []TreeKit              `json:"kits"`
	BaseY    float64                `json:"baseY"`
	TopY     float64                `json:"topY"`
	Seasons  []string               `json:"seasons"`
	Shading  TreeShading            `json:"shading"`
	Shadow   TreeShadow             `json:"shadow"`
	Palettes map[string]TreePalette `json:"palettes"`
}

// TreeKit 是一个树套件（variant × tone）的 GLB 记录。
type TreeKit struct {
	Variant int `json:"variant"`
	Tone    int `json:"tone"`
	ModelFile
}

// TreeShading 是树的假光照常量（TS recomposeTrees 同源）。
type TreeShading struct {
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

// TreeShadow 是树影盘参数。
type TreeShadow struct {
	Color    string     `json:"color"`
	Opacity  float64    `json:"opacity"`
	Offset   [2]float64 `json:"offset"`
	Radius   float64    `json:"radius"`
	Segments int        `json:"segments"`
	Y        float64    `json:"y"`
}

// TreePalette 是一季的树调色板（层色 + 干色 + 梢色）。
type TreePalette struct {
	Tiers []HexRGB `json:"tiers"`
	Trunk HexRGB   `json:"trunk"`
	Tip   HexRGB   `json:"tip"`
}

// HexRGB 是十六进制色 + 线性空间 RGB（顶点色同源，可能 >1，不截断）。
type HexRGB struct {
	Hex string     `json:"hex"`
	RGB [3]float64 `json:"rgb"`
}

// RockConfig 是石头生成参数（Go 侧程序化生成，无 GLB）。
type RockConfig struct {
	Template struct {
		Vertices    [][3]float64 `json:"vertices"`
		Faces       [][3]int     `json:"faces"`
		CornerCount int          `json:"cornerCount"`
	} `json:"template"`
	Constants struct {
		BaseY        float64 `json:"baseY"`
		TopTint      HexRGB  `json:"topTint"`
		Foot         HexRGB  `json:"foot"`
		Lichen       HexRGB  `json:"lichen"`
		CornerJitter struct {
			Base   float64 `json:"base"`
			Spread float64 `json:"spread"`
		} `json:"cornerJitter"`
		MidJitter struct {
			Base   float64 `json:"base"`
			Spread float64 `json:"spread"`
		} `json:"midJitter"`
		Lean        struct{ Spread float64 } `json:"lean"`
		FloorFactor float64                  `json:"floorFactor"`
		RoofFactor  float64                  `json:"roofFactor"`
		Facet       struct{ Spread float64 } `json:"facet"`
		Shading     struct {
			Ambient float64 `json:"ambient"`
			Diffuse float64 `json:"diffuse"`
		} `json:"shading"`
		ShadowRadii    []float64 `json:"shadowRadii"`
		ShadowSegments int       `json:"shadowSegments"`
		Colors         []HexRGB  `json:"colors"`
		Shadow         struct {
			Color    string    `json:"color"`
			Opacity  float64   `json:"opacity"`
			Radii    []float64 `json:"radii"`
			Segments int       `json:"segments"`
			Y        float64   `json:"y"`
		} `json:"shadow"`
	} `json:"constants"`
}

// ---- villager.json ----

// VillagerIndex 是 models/villager.json：村民骨架/部件/调色板与驴、车队（ADR-003）。
type VillagerIndex struct {
	Version   int                  `json:"version"`
	Generator string               `json:"generator"`
	TSRev     string               `json:"tsRev"`
	Skeleton  VillagerSkeleton     `json:"skeleton"`
	Slots     []Slot               `json:"slots"`
	Palettes  VillagerPalettes     `json:"palettes"`
	Swatch    Swatch               `json:"swatch"`
	Pieces    []Piece              `json:"pieces"`
	Shadows   map[string]ModelFile `json:"shadows"`
	Tools     Tools                `json:"tools"`
	Cart      ModelFile            `json:"cart"`
	Donkeys   Donkeys              `json:"donkeys"`
	Caravan   Caravan              `json:"caravan"`
}

// Bone 是一根骨骼：名字、父骨（nil 为根）、枢轴点。
type Bone struct {
	Name   string     `json:"name"`
	Parent *string    `json:"parent"`
	Pivot  [3]float64 `json:"pivot"`
}

// VillagerSkeleton 是村民骨架与体型参数。
type VillagerSkeleton struct {
	Bones  []Bone           `json:"bones"`
	Builds map[string]Build `json:"builds"`
}

// Build 是一种体型的缩放参数。
type Build struct {
	Girth  float64 `json:"girth"`
	Height float64 `json:"height"`
}

// Slot 是村民调色板槽位（皮肤/发色/上衣……）。
type Slot struct {
	ID    int    `json:"id"`
	Name  string `json:"name"`
	Field string `json:"field"`
}

// VillagerPalettes 是村民各槽位的颜色表。
type VillagerPalettes struct {
	Skin  []HexRGB            `json:"skin"`
	Hair  []HexRGB            `json:"hair"`
	Hat   map[string][]HexRGB `json:"hat"`
	Shirt []HexRGB            `json:"shirt"`
	Pants []HexRGB            `json:"pants"`
	Shoe  []HexRGB            `json:"shoe"`
}

// Swatch 是补妆色（描边、腮红）。
type Swatch struct {
	Trim  string `json:"trim"`
	Blush string `json:"blush"`
}

// Piece 是一个村民部件 GLB 记录：骨骼归属 + 选项 + 网格。
type Piece struct {
	Role    string                 `json:"role"`
	Bones   []string               `json:"bones"`
	Options map[string]OptionValue `json:"options"`
	ModelFile
}

// OptionValue 是一个部件选项值：字符串或字符串数组（如 hips 的
// pack:["none","basket"] 表示一件部件覆盖两个选项）。选项键随 role 变
// （head 是 hair/hat、chest 是 coat/pack、shin 是 foot……），是数据而非
// 固定 schema，故开放为 map；值形状在这里收紧（只收 string / []string）。
type OptionValue struct {
	One  string
	Many []string
}

// IsList 报告该选项值是否为数组形态。
func (o OptionValue) IsList() bool { return o.Many != nil }

// UnmarshalJSON 严格解码选项值：只接受字符串或字符串数组，null 也拒
// （json 对 null 解 string 是 no-op 成功，会把坏清单变成空串假数据）。
func (o *OptionValue) UnmarshalJSON(data []byte) error {
	if string(data) == "null" {
		return fmt.Errorf("选项值不接受 null，须为字符串或字符串数组")
	}
	var one string
	if err := json.Unmarshal(data, &one); err == nil {
		*o = OptionValue{One: one}
		return nil
	}
	var many []json.RawMessage
	if err := json.Unmarshal(data, &many); err == nil {
		out := make([]string, len(many))
		for i, raw := range many {
			if string(raw) == "null" {
				return fmt.Errorf("选项值数组元素不接受 null（第 %d 项）", i)
			}
			if err := json.Unmarshal(raw, &out[i]); err != nil {
				return fmt.Errorf("选项值数组元素须为字符串（第 %d 项）: %s", i, raw)
			}
		}
		*o = OptionValue{Many: out}
		return nil
	}
	return fmt.Errorf("选项值须为字符串或字符串数组，得到 %s", data)
}

// Tools 是手持工具部件（挂在小臂骨上）。
type Tools struct {
	Bone  string               `json:"bone"`
	Items map[string]ModelFile `json:"items"`
}

// Donkeys 是驴骨架与两只成品驴。
type Donkeys struct {
	Skeleton []Bone                  `json:"skeleton"`
	Halter   Halter                  `json:"halter"`
	Figures  map[string]DonkeyFigure `json:"figures"`
}

// Halter 是笼头挂点与站/食姿态参数。
type Halter struct {
	Local      [3]float64 `json:"local"`
	GrazeNeckX float64    `json:"grazeNeckX"`
	GrazeHeadX float64    `json:"grazeHeadX"`
	Standing   [3]float64 `json:"standing"`
	Grazing    [3]float64 `json:"grazing"`
}

// DonkeyFigure 是一只成品驴：配方 + GLB 记录。
type DonkeyFigure struct {
	Seed    int          `json:"seed"`
	Recipe  DonkeyRecipe `json:"recipe"`
	Pennant bool         `json:"pennant"`
	ModelFile
}

// DonkeyRecipe 是驴的毛色/驮货配方。
type DonkeyRecipe struct {
	Seed int    `json:"seed"`
	Coat string `json:"coat"`
	Load string `json:"load"`
}

// Caravan 是商队三种状态：驻留、行进、营地。
type Caravan struct {
	Rest CaravanState `json:"rest"`
	Walk CaravanState `json:"walk"`
	Camp CaravanCamp  `json:"camp"`
}

// CaravanState 是驻留/行进状态：人、驴、缰绳 GLB。
type CaravanState struct {
	People  []CaravanPerson `json:"people"`
	Donkeys []CaravanDonkey `json:"donkeys"`
	Rope    ModelFile       `json:"rope"`
}

// CaravanCamp 是营地状态：营地 GLB + 带缩放的驴。
type CaravanCamp struct {
	Site    ModelFile    `json:"site"`
	Donkeys []CampDonkey `json:"donkeys"`
}

// CaravanPerson 是商队里一个村民站位。
type CaravanPerson struct {
	Seed int  `json:"seed"`
	Spot Spot `json:"spot"`
}

// CaravanDonkey 是商队里一头驴的站位。
type CaravanDonkey struct {
	Seed    int          `json:"seed"`
	Recipe  DonkeyRecipe `json:"recipe"`
	Spot    Spot         `json:"spot"`
	Grazing bool         `json:"grazing"`
	Pennant bool         `json:"pennant"`
}

// CampDonkey 是营地里一头驴的站位（比行进队多 scale）。
type CampDonkey struct {
	Seed    int          `json:"seed"`
	Recipe  DonkeyRecipe `json:"recipe"`
	Spot    Spot         `json:"spot"`
	Grazing bool         `json:"grazing"`
	Pennant bool         `json:"pennant"`
	Scale   float64      `json:"scale"`
}

// Spot 是一个站位：平移 + 朝向。
type Spot struct {
	X   float64 `json:"x"`
	Z   float64 `json:"z"`
	Yaw float64 `json:"yaw"`
}

// ---- 装载 ----

// Models 汇总五份模型清单（内存侧的 manifest；落盘不汇总，见文件头说明）。
type Models struct {
	Buildings *BuildingsIndex
	Fields    *FieldsIndex
	Nature    *NatureIndex
	Villager  *VillagerIndex
	Skeletons *BuildSkeletonsIndex
}

// LoadModels 经 core.Scope 依次装载五份模型清单并严格解码。
// 错误都是 *loaderr.Error（loaderr.As 可取），带文件名与出错字段行列。
// done 恰好被调用一次。
func LoadModels(cx *core.Scope, done func(*Models, error)) {
	m := &Models{}
	type job struct {
		path string
		v    any
	}
	jobs := []job{
		{"models/building.json", &m.Buildings},
		{"models/field.json", &m.Fields},
		{"models/nature.json", &m.Nature},
		{"models/villager.json", &m.Villager},
		{"models/build-skeletons.json", &m.Skeletons},
	}
	var load func(int)
	load = func(i int) {
		if i == len(jobs) {
			done(m, nil)
			return
		}
		j := jobs[i]
		LoadJSON(cx, j.path, j.v, func(err error) {
			if err != nil {
				done(nil, err)
				return
			}
			load(i + 1)
		})
	}
	load(0)
}

// DecodeModels 严格解码五份模型清单字节（测试与非异步路径用）。
// paths 与 data 以 building/field/nature/villager/build-skeletons.json 的顺序同槽给出；
// 错误是 *loaderr.Error，File 为对应清单路径。
func DecodeModels(paths [5]string, data [5][]byte) (*Models, error) {
	m := &Models{}
	targets := [5]any{&m.Buildings, &m.Fields, &m.Nature, &m.Villager, &m.Skeletons}
	for i := range data {
		if err := DecodeJSON(paths[i], data[i], targets[i]); err != nil {
			return nil, err
		}
	}
	return m, nil
}

// Files 返回五份清单里全部 GLB 文件记录（统一的审计/装载遍历入口）。
func (m *Models) Files() []FileRef {
	var out []FileRef
	out = append(out, m.Buildings.Files()...)
	out = append(out, m.Fields.Files()...)
	out = append(out, m.Nature.Files()...)
	out = append(out, m.Villager.Files()...)
	out = append(out, m.Skeletons.Files()...)
	return out
}

func ref(prefix []any, file string, rec *ModelFile, nodes []NodeRecord) FileRef {
	return FileRef{Field: loaderr.Path(prefix...), File: file, Rec: rec, Nodes: nodes}
}

// nodeRecords 把 parts map 汇成节点记录（字段路径带部件键）。
func nodeRecords(prefix []any, parts map[string]MeshPart) []NodeRecord {
	out := make([]NodeRecord, 0, len(parts))
	for _, key := range slices.Sorted(maps.Keys(parts)) {
		out = append(out, NodeRecord{
			Field: loaderr.Path(append(append([]any{}, prefix...), "parts", key)...),
			Part:  parts[key],
		})
	}
	return out
}

// Files 返回建筑清单里全部 GLB 记录（含 stage 的 flags 节点）。
func (b *BuildingsIndex) Files() []FileRef {
	var out []FileRef
	for _, id := range slices.Sorted(maps.Keys(b.Buildings)) {
		bld := b.Buildings[id]
		for _, stage := range slices.Sorted(maps.Keys(bld.Stages)) {
			st := bld.Stages[stage]
			prefix := []any{"buildings", id, "stages", stage}
			nodes := nodeRecords(prefix, st.Parts)
			for i, f := range st.Flags {
				nodes = append(nodes, NodeRecord{
					Field: loaderr.Path("buildings", id, "stages", stage, "flags", i),
					Part:  f,
				})
			}
			out = append(out, ref(prefix, st.File, &st.ModelFile, nodes))
		}
	}
	return out
}

// Files 返回农田清单里全部 GLB 记录。
func (f *FieldsIndex) Files() []FileRef {
	var out []FileRef
	for _, id := range slices.Sorted(maps.Keys(f.Fields)) {
		fld := f.Fields[id]
		for _, stage := range slices.Sorted(maps.Keys(fld.Stages)) {
			st := fld.Stages[stage]
			prefix := []any{"fields", id, "stages", stage}
			out = append(out, ref(prefix, st.File, &st, nodeRecords(prefix, st.Parts)))
		}
	}
	return out
}

// Files 返回自然清单里全部 GLB 记录（树套件 + 影盘）。
func (n *NatureIndex) Files() []FileRef {
	var out []FileRef
	for i, kit := range n.Trees.Kits {
		prefix := []any{"trees", "kits", i}
		out = append(out, ref(prefix, kit.File, &kit.ModelFile, nodeRecords(prefix, kit.Parts)))
	}
	for _, name := range slices.Sorted(maps.Keys(n.ShadowDiscs)) {
		sd := n.ShadowDiscs[name]
		prefix := []any{"shadowDiscs", name}
		out = append(out, ref(prefix, sd.File, &sd, nodeRecords(prefix, sd.Parts)))
	}
	return out
}

// Files 返回村民清单里全部 GLB 记录（部件/影/工具/车/驴/商队）。
func (v *VillagerIndex) Files() []FileRef {
	var out []FileRef
	for i, p := range v.Pieces {
		prefix := []any{"pieces", i}
		out = append(out, ref(prefix, p.File, &p.ModelFile, nodeRecords(prefix, p.Parts)))
	}
	for _, name := range slices.Sorted(maps.Keys(v.Shadows)) {
		s := v.Shadows[name]
		prefix := []any{"shadows", name}
		out = append(out, ref(prefix, s.File, &s, nodeRecords(prefix, s.Parts)))
	}
	for _, name := range slices.Sorted(maps.Keys(v.Tools.Items)) {
		t := v.Tools.Items[name]
		prefix := []any{"tools", "items", name}
		out = append(out, ref(prefix, t.File, &t, nodeRecords(prefix, t.Parts)))
	}
	out = append(out, ref([]any{"cart"}, v.Cart.File, &v.Cart, nodeRecords([]any{"cart"}, v.Cart.Parts)))
	for _, name := range slices.Sorted(maps.Keys(v.Donkeys.Figures)) {
		d := v.Donkeys.Figures[name]
		prefix := []any{"donkeys", "figures", name}
		out = append(out, ref(prefix, d.File, &d.ModelFile, nodeRecords(prefix, d.Parts)))
	}
	for _, state := range []struct {
		name string
		st   *CaravanState
	}{{"rest", &v.Caravan.Rest}, {"walk", &v.Caravan.Walk}} {
		prefix := []any{"caravan", state.name, "rope"}
		out = append(out, ref(prefix, state.st.Rope.File, &state.st.Rope, nodeRecords(prefix, state.st.Rope.Parts)))
	}
	prefix := []any{"caravan", "camp", "site"}
	out = append(out, ref(prefix, v.Caravan.Camp.Site.File, &v.Caravan.Camp.Site, nodeRecords(prefix, v.Caravan.Camp.Site.Parts)))
	return out
}
