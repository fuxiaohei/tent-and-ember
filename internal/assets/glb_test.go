package assets

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/nsgo-dev/game/pkg/gltf"
	"github.com/nsgo-dev/game/pkg/loaderr"
)

// 模型语料目录（相对本包目录）：只读，绝不写。
const modelsDir = "../../cmd/tiny-town/resources/models"

// TestLoaderCapabilities 是计划 §10 Day 2–3 补验的实证：框架自带的
// pkg/gltf 加载器能不能吃 P3 烘焙约定的产物——非索引图元、自定义语义
// （_FLAGFLEX 等）、无材质。P0 从未经过 glTF 加载器，这是路线 B 的底层假设。
func TestLoaderCapabilities(t *testing.T) {
	data, err := os.ReadFile(filepath.Join(modelsDir, "building.base-camp.finished.glb"))
	if err != nil {
		t.Fatal(err)
	}
	doc, err := gltf.Load(data, nil)
	if err != nil {
		t.Fatalf("pkg/gltf 应能加载烘焙 GLB: %v", err)
	}
	if len(doc.Nodes) == 0 || len(doc.Meshes) == 0 {
		t.Fatal("没有节点/网格")
	}
	var sawCustom, sawColor3, sawColor4, sawNoColor bool
	for i := range doc.Nodes {
		node := &doc.Nodes[i]
		if node.Mesh < 0 {
			t.Fatalf("节点 %s 没有网格", node.Name)
		}
		prim := doc.Meshes[node.Mesh].Primitives[0]
		if len(prim.Indices) != 0 {
			t.Errorf("能力①失败：节点 %s 是索引图元（烘焙约定是非索引）", node.Name)
		}
		if prim.Material != -1 {
			t.Errorf("能力③失败：节点 %s 有材质 %d（烘焙约定是无材质）", node.Name, prim.Material)
		}
		for semantic, accIdx := range prim.Attributes {
			if !strings.HasPrefix(semantic, "_") {
				continue
			}
			acc := &doc.Accessors[accIdx]
			switch acc.Type {
			case gltf.AccessorScalar:
				vs, err := doc.ReadScalar(accIdx)
				if err != nil || len(vs) != acc.Count {
					t.Fatalf("能力②失败：自定义语义 %s 读不出: %v", semantic, err)
				}
			case gltf.AccessorVec3:
				if _, err := doc.ReadVec3(accIdx); err != nil {
					t.Fatalf("能力②失败：自定义语义 %s 读不出: %v", semantic, err)
				}
			case gltf.AccessorVec4:
				if _, err := doc.ReadVec4(accIdx); err != nil {
					t.Fatalf("能力②失败：自定义语义 %s 读不出: %v", semantic, err)
				}
			default:
				t.Fatalf("自定义语义 %s 类型 %s 未预期", semantic, acc.Type)
			}
			sawCustom = true
		}
		switch prim.Colors0 {
		case nil:
			sawNoColor = true
		default:
			acc := doc.Accessors[prim.Attributes["COLOR_0"]]
			switch acc.Type {
			case gltf.AccessorVec3:
				sawColor3 = true
			case gltf.AccessorVec4:
				sawColor4 = true
			}
		}
	}
	if !sawCustom {
		t.Error("能力②失败：没见到自定义语义")
	}
	if !sawColor3 || !sawColor4 {
		t.Errorf("顶点色覆盖不足：COLOR_0 VEC3=%v VEC4=%v（glow 是 VEC4）", sawColor3, sawColor4)
	}
	if !sawNoColor {
		t.Error("没见到无顶点色的部件（shadow 应只有 POSITION）")
	}
	t.Logf("能力实证通过：%d 节点 / %d 网格，非索引 + 自定义语义 + 无材质全部接受",
		len(doc.Nodes), len(doc.Meshes))
}

// loadManifests 从语料目录装载四份清单。
func loadManifests(t *testing.T) *Models {
	t.Helper()
	names := [5]string{"building.json", "field.json", "nature.json", "villager.json", "build-skeletons.json"}
	var paths [5]string
	var data [5][]byte
	for i, name := range names {
		paths[i] = "models/" + name
		b, err := os.ReadFile(filepath.Join(modelsDir, name))
		if err != nil {
			t.Fatal(err)
		}
		data[i] = b
	}
	m, err := DecodeModels(paths, data)
	if err != nil {
		t.Fatalf("清单应能严格解码: %v", err)
	}
	return m
}

// TestModelsCorpus 全语料对账：清单里每份 GLB 都要能加载，且
// 顶点数/三角面数/属性表/包围盒/bytes/sha256 与清单逐项一致。
func TestModelsCorpus(t *testing.T) {
	m := loadManifests(t)
	files := m.Files()
	if len(files) == 0 {
		t.Fatal("清单里没有文件记录")
	}
	totalNodes, totalTris := 0, 0
	for _, rec := range files {
		data, err := os.ReadFile(filepath.Join(modelsDir, rec.File))
		if err != nil {
			t.Errorf("%s: %v", rec.Field, err)
			continue
		}
		glb, err := LoadGLB("models/"+rec.File, data, rec)
		if err != nil {
			t.Errorf("%s: 加载/对账失败: %v", rec.Field, err)
			continue
		}
		for _, mesh := range glb.Nodes {
			totalNodes++
			totalTris += mesh.Triangles
		}
	}
	if t.Failed() {
		t.FailNow()
	}
	// 语料基线（有意变动资产时同步更新，防止悄悄缩水）：
	// 159 条记录 = 134 个 GLB 文件（v0.4.16；building.foundation.glb 等被多条记录共享）。
	// v0.4.0 换代：+great-camp（三阶段）/ festival-center（建成态）——P4B.4 漏烘后补。
	// P9.2 骨架换代：+build-skeletons.json（22 座施工骨架，每座一份 GLB：骨的部件各一个节点）；
	// 树套件 v0.4.16 换代（细分枝叶）三角形数 +84。
	if len(files) != 159 || totalNodes != 1678 || totalTris != 405490 {
		t.Errorf("语料规模变了：records=%d nodes=%d triangles=%d（基线 159/1678/405490）",
			len(files), totalNodes, totalTris)
	}
	// 施工骨架必须齐：22 座动画 + 建筑映射（buildSkeletons.ts 的 BUILD_SKELETONS 全表）。
	if len(m.Skeletons.Skeletons) != 22 {
		t.Errorf("骨架 = %d 座，期望 22（BUILD_SKELETONS 全表）", len(m.Skeletons.Skeletons))
	}
	for building, animation := range m.Skeletons.Animations {
		if _, ok := m.Skeletons.Skeletons[animation]; !ok {
			t.Errorf("建筑 %s 映射的骨架 %s 不在清单里", building, animation)
		}
	}
	// v0.4.0 新建筑必须在清单里：建镇 / 节庆中心的模型缺一份，P5.9 一渲染就整层失败。
	for _, want := range []string{"great-camp", "festival-center"} {
		if _, ok := m.Buildings.Buildings[want]; !ok {
			t.Errorf("建筑清单缺 %s（v0.4.0 新增，重烘 tools/export-gltf/export.mjs）", want)
		}
	}
	// 大帐三格：建镇的场地形状变了会连带渲染摆位错，钉住。
	if got := len(m.Buildings.Buildings["great-camp"].Tiles); got != 3 {
		t.Errorf("great-camp 占格 = %d，期望 3", got)
	}
	t.Logf("全语料通过：%d 份 GLB / %d 节点 / %d 三角面，逐项对账一致",
		len(files), totalNodes, totalTris)
}

// TestGLBErrorDiagnostics 是「失败可诊断」：每类坏输入都要报出
// *loaderr.Error（带文件名、清单字段路径、期望值、fix），而不是裸 error。
func TestGLBErrorDiagnostics(t *testing.T) {
	m := loadManifests(t)
	recs := m.Files()
	var target *FileRef
	for i := range recs {
		if recs[i].File == "building.base-camp.finished.glb" {
			target = &recs[i]
			break
		}
	}
	if target == nil {
		t.Fatal("找不到 base-camp finished 记录")
	}
	// 期望字段路径与实现同样经 loaderr.Path 构造（部件键带 . 等字符时两边同口径）。
	bodyField := loaderr.Path("buildings", "base-camp", "stages", "finished", "parts", "body")
	ghostField := loaderr.Path("buildings", "base-camp", "stages", "finished", "parts", "ghost")
	data, err := os.ReadFile(filepath.Join(modelsDir, target.File))
	if err != nil {
		t.Fatal(err)
	}

	check := func(name string, data []byte, rec FileRef, wantField string, wantProblem string) {
		t.Helper()
		_, err := LoadGLB("models/"+rec.File, data, rec)
		le, ok := loaderr.As(err)
		if !ok {
			t.Fatalf("%s: 错误应为 *loaderr.Error，得到 %T: %v", name, err, err)
		}
		if le.File != "models/"+rec.File {
			t.Errorf("%s: File = %q", name, le.File)
		}
		if wantField != "" && le.Field != wantField {
			t.Errorf("%s: Field = %q，期望 %q", name, le.Field, wantField)
		}
		if wantProblem != "" && !strings.Contains(le.Problem, wantProblem) {
			t.Errorf("%s: Problem = %q，期望含 %q", name, le.Problem, wantProblem)
		}
		if le.Fix == "" {
			t.Errorf("%s: 必须带 fix", name)
		}
		t.Logf("%s → %v", name, err)
	}

	// 坏 GLB（截断）——无清单记录，走纯解析路径。
	check("截断GLB", data[:100], FileRef{File: target.File}, "", "")

	// sha256 不符。
	bad := *target
	badRec := *target.Rec
	badRec.SHA256 = strings.Repeat("0", 64)
	bad.Rec = &badRec
	check("坏sha256", data, bad, target.Field, "sha256")

	// bytes 不符。
	bad = *target
	badRec = *target.Rec
	badRec.Bytes = 1
	bad.Rec = &badRec
	check("坏bytes", data, bad, target.Field, "大小")

	// 顶点数不符。
	bad = *target
	bad.Nodes = append([]NodeRecord{}, target.Nodes...)
	for i, nr := range bad.Nodes {
		if nr.Part.Node == "body" {
			p := nr.Part
			p.Vertices = 1
			bad.Nodes[i] = NodeRecord{Field: nr.Field, Part: p}
		}
	}
	check("坏顶点数", data, bad, bodyField, "顶点数")

	// 缺节点（清单多记一个）。
	bad = *target
	bad.Nodes = append(append([]NodeRecord{}, target.Nodes...),
		NodeRecord{Field: target.Field + ".parts.ghost", Part: MeshPart{Node: "ghost", Name: "ghost"}})
	check("清单多记节点", data, bad, ghostField, "不在 GLB")

	// 多出节点（清单少记一个）。
	bad = *target
	bad.Nodes = append([]NodeRecord{}, target.Nodes[:len(target.Nodes)-1]...)
	check("清单少记节点", data, bad, target.Field, "有清单没有的节点")

	// 清单节点名重复。
	bad = *target
	bad.Nodes = append(append([]NodeRecord{}, target.Nodes...), target.Nodes[0])
	check("清单节点重复", data, bad, target.Nodes[0].Field, "重复")

	// 网格名不符。
	bad = *target
	bad.Nodes = append([]NodeRecord{}, target.Nodes...)
	for i, nr := range bad.Nodes {
		if nr.Part.Node == "body" {
			p := nr.Part
			p.Name = "not-body"
			bad.Nodes[i] = NodeRecord{Field: nr.Field, Part: p}
		}
	}
	check("坏网格名", data, bad, bodyField, "网格名")

	// 三角面数不符。
	bad = *target
	bad.Nodes = append([]NodeRecord{}, target.Nodes...)
	for i, nr := range bad.Nodes {
		if nr.Part.Node == "body" {
			p := nr.Part
			p.Triangles = 1
			bad.Nodes[i] = NodeRecord{Field: nr.Field, Part: p}
		}
	}
	check("坏三角面数", data, bad, bodyField, "三角面数")

	// 属性类型不符。
	bad = *target
	bad.Nodes = append([]NodeRecord{}, target.Nodes...)
	for i, nr := range bad.Nodes {
		if nr.Part.Node == "body" {
			p := nr.Part
			p.Attributes = map[string]string{"POSITION": "VEC3", "COLOR_0": "VEC4", "_FLAGFLEX": "SCALAR"}
			bad.Nodes[i] = NodeRecord{Field: nr.Field, Part: p}
		}
	}
	check("坏属性类型", data, bad, bodyField, "类型")

	// 属性表不符（多记属性）。
	bad = *target
	bad.Nodes = append([]NodeRecord{}, target.Nodes...)
	for i, nr := range bad.Nodes {
		if nr.Part.Node == "body" {
			p := nr.Part
			p.Attributes = map[string]string{"POSITION": "VEC3", "COLOR_0": "VEC3", "_FLAGFLEX": "SCALAR", "_NOPE": "SCALAR"}
			bad.Nodes[i] = NodeRecord{Field: nr.Field, Part: p}
		}
	}
	check("清单多记属性", data, bad, bodyField, "缺属性")

	// 包围盒不符。
	bad = *target
	bad.Nodes = append([]NodeRecord{}, target.Nodes...)
	for i, nr := range bad.Nodes {
		if nr.Part.Node == "body" {
			p := nr.Part
			p.BBox.Min[0] -= 1
			bad.Nodes[i] = NodeRecord{Field: nr.Field, Part: p}
		}
	}
	check("坏包围盒", data, bad, bodyField, "包围盒")
}
