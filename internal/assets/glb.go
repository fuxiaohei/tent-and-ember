package assets

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"maps"
	"math"
	"slices"

	"github.com/nsgo-dev/game/pkg/gltf"
	"github.com/nsgo-dev/game/pkg/loaderr"
	"github.com/nsgo-dev/game/pkg/math3d"
	"github.com/nsgo-dev/nsgo/core"
)

// 本文件是烘焙 GLB 的 Go 加载器（P3.5）：按 ADR-002 烘焙约定解析，
// 并与清单记录逐节点对账（顶点数/三角面数/属性表/包围盒/bytes/sha256）。
// 解析走框架自带的纯 Go 加载器 pkg/gltf（P3.5 已实证吃我们的产物：
// 非索引图元、自定义语义 _FLAGFLEX/_COLOR_* 等、无材质均正常），
// 本文件只补烘焙约定检查与清单对账；所有错误都是 *loaderr.Error。

// GLB 是一份烘焙 GLB 解析后的形态：节点名 → 网格（烘焙约定一节点一图元）。
type GLB struct {
	Nodes map[string]*Mesh
}

// Mesh 是一个节点的网格数据（非索引三角形汤）。
// 注意：glTF accessor 的 Min/Max 本包不采信（从未对账）；BBox 由 POSITION 现算，
// P4 若想用 accessor Min/Max（如视锥剔除）需先补对账。
type Mesh struct {
	Node       string
	Name       string // 网格名（清单 MeshPart.Name）
	Vertices   int
	Triangles  int
	BBox       BBox // 由顶点算出的包围盒（float32 → float64 精确换算）
	Attributes map[string]Attr
}

// Attr 是一份顶点属性：Type 为 glTF 语义类型（SCALAR/VEC2/VEC3/VEC4），
// Values 紧密排列，长度 = 顶点数 × 分量数（GPU 上传直接用）。
type Attr struct {
	Type   string
	Values []float32
}

// 烘焙约定（ADR-002）：非索引 float32 三角形汤、属性紧密排列非归一化、
// 无材质、节点单位变换、一节点一图元。对账容差见 bboxTol。
const (
	fixBake    = "按 ADR-002 烘焙约定重新烘焙该 GLB（tools/export-gltf）；resources/ 下产物不手改"
	fixSync    = "重烘该 GLB 或修正清单字段，两边必须一致；resources/ 下产物不手改"
	fixRebake  = "重新烘焙该文件使 bytes/sha256 与实际内容一致；resources/ 下产物不手改"
	bboxTolRel = 1e-6 // 包围盒对账容差（相对）：float32 打印往返的理论误差远小于此
)

// LoadGLB 解析并校验一份烘焙 GLB。
//
// path 是资源路径（报错定位用）；rec 给出清单对账依据，其 Rec 为 nil 时
// 跳过 bytes/sha256 对账、Nodes 为 nil 时跳过逐节点对账（只做烘焙约定检查）。
func LoadGLB(path string, data []byte, rec FileRef) (*GLB, error) {
	if rec.Rec != nil {
		if err := verifyFileBytes(data, rec); err != nil {
			return nil, loaderr.WithFile(err, path)
		}
	}
	doc, err := gltf.Load(data, nil)
	if err != nil {
		return nil, loaderr.WithFile(err, path)
	}
	out, err := decodeGLB(doc)
	if err != nil {
		return nil, loaderr.WithFile(err, path)
	}
	if rec.Nodes != nil {
		if err := crossCheck(out, rec); err != nil {
			return nil, loaderr.WithFile(err, path)
		}
	}
	return out, nil
}

// LoadGLBAsset 经 core.Scope 装载 resources/ 下的 GLB 并校验（运行时入口）。
// done 恰好被调用一次，err 为 *loaderr.Error（loaderr.As 可取）。
func LoadGLBAsset(cx *core.Scope, rec FileRef, done func(*GLB, error)) {
	path := "models/" + rec.File
	cx.ReadAsset("asset:"+path, func(data []byte, err error) {
		if err != nil {
			done(nil, readError(path, err))
			return
		}
		done(LoadGLB(path, data, rec))
	})
}

func verifyFileBytes(data []byte, rec FileRef) error {
	return verifyBytes(data, rec.Field, rec.File, rec.Rec.Bytes, rec.Rec.SHA256)
}

// verifyBytes 对账文件大小与 sha256（清单记录 ↔ 实际字节）。
func verifyBytes(data []byte, field, file string, wantBytes int, wantSHA string) error {
	if len(data) != wantBytes {
		return loaderr.Errorf(field, fixRebake,
			"%s 大小 %d 字节与清单 %d 不符", file, len(data), wantBytes)
	}
	sum := sha256.Sum256(data)
	got := hex.EncodeToString(sum[:])
	if got != wantSHA {
		return loaderr.Errorf(field, fixRebake,
			"%s 的 sha256 %s 与清单 %s 不符", file, got, wantSHA)
	}
	return nil
}

// decodeGLB 按烘焙约定解析全部节点。
func decodeGLB(doc *gltf.Document) (*GLB, error) {
	if len(doc.ExtensionsUsed) != 0 {
		return nil, loaderr.Errorf("", fixBake,
			"GLB 声明了扩展 %v（烘焙约定：无材质无压缩、不带扩展）", doc.ExtensionsUsed)
	}
	out := &GLB{Nodes: make(map[string]*Mesh, len(doc.Nodes))}
	for i := range doc.Nodes {
		node := &doc.Nodes[i]
		at := loaderr.Path("nodes", i)
		if node.Name == "" {
			return nil, loaderr.Errorf(at, fixBake, "节点没有名字（清单按节点名对账）")
		}
		if _, dup := out.Nodes[node.Name]; dup {
			return nil, loaderr.Errorf(at, fixBake, "节点名 %q 重复", node.Name)
		}
		if err := identityNode(node); err != nil {
			return nil, loaderr.Errorf(at, fixBake, "节点 %q %s", node.Name, err)
		}
		if node.Mesh < 0 {
			return nil, loaderr.Errorf(at, fixBake, "节点 %q 没有网格", node.Name)
		}
		mesh := &doc.Meshes[node.Mesh]
		if len(mesh.Primitives) != 1 {
			return nil, loaderr.Errorf(loaderr.Path("meshes", node.Mesh), fixBake,
				"节点 %q 有 %d 个图元（烘焙约定一节点一图元）", node.Name, len(mesh.Primitives))
		}
		prim := mesh.Primitives[0]
		if prim.Mode != gltf.ModeTriangles {
			return nil, loaderr.Errorf(loaderr.Path("meshes", node.Mesh, "primitives", 0), fixBake,
				"节点 %q 图元不是三角形汤（mode %d）", node.Name, prim.Mode)
		}
		if len(prim.Indices) != 0 {
			return nil, loaderr.Errorf(loaderr.Path("meshes", node.Mesh, "primitives", 0), fixBake,
				"节点 %q 带索引（烘焙约定是非索引三角形汤）", node.Name)
		}
		if prim.Material != -1 {
			return nil, loaderr.Errorf(loaderr.Path("meshes", node.Mesh, "primitives", 0), fixBake,
				"节点 %q 带材质 %d（烘焙约定是无材质）", node.Name, prim.Material)
		}
		m := &Mesh{
			Node:       node.Name,
			Name:       mesh.Name,
			Attributes: make(map[string]Attr, len(prim.Attributes)),
		}
		for _, semantic := range sortedSemantics(prim.Attributes) {
			accIdx := prim.Attributes[semantic]
			at := loaderr.Path("accessors", accIdx)
			acc := &doc.Accessors[accIdx]
			if acc.ComponentType != gltf.ComponentFloat || acc.Normalized {
				return nil, loaderr.Errorf(at, fixBake,
					"节点 %q 的 %s 不是 float32 非归一化", node.Name, semantic)
			}
			values, err := readAttr(doc, accIdx, acc.Type)
			if err != nil {
				return nil, loaderr.Errorf(at, fixBake,
					"节点 %q 的 %s 读不出：%v", node.Name, semantic, err)
			}
			if err := finiteAttr(at, node.Name, semantic, values); err != nil {
				return nil, err
			}
			m.Attributes[semantic] = Attr{Type: string(acc.Type), Values: values}
		}
		pos, ok := m.Attributes["POSITION"]
		if !ok {
			return nil, loaderr.Errorf(loaderr.Path("meshes", node.Mesh, "primitives", 0, "attributes"),
				fixBake, "节点 %q 没有 POSITION", node.Name)
		}
		if pos.Type != string(gltf.AccessorVec3) {
			return nil, loaderr.Errorf(loaderr.Path("accessors", prim.Attributes["POSITION"]), fixBake,
				"节点 %q 的 POSITION 是 %s（期望 VEC3）", node.Name, pos.Type)
		}
		if len(pos.Values)%3 != 0 {
			return nil, loaderr.Errorf(loaderr.Path("accessors", prim.Attributes["POSITION"]), fixBake,
				"节点 %q 的 POSITION 长度 %d 不是 3 的倍数", node.Name, len(pos.Values))
		}
		m.Vertices = len(pos.Values) / 3
		if m.Vertices == 0 {
			return nil, loaderr.Errorf(loaderr.Path("accessors", prim.Attributes["POSITION"]), fixBake,
				"节点 %q 是 0 顶点空几何（烘焙约定：空几何不写节点）", node.Name)
		}
		if m.Vertices%3 != 0 {
			return nil, loaderr.Errorf(loaderr.Path("accessors", prim.Attributes["POSITION"]), fixBake,
				"节点 %q 顶点数 %d 不是 3 的倍数（非索引三角形汤）", node.Name, m.Vertices)
		}
		m.Triangles = m.Vertices / 3
		m.BBox = computeBBox(pos.Values)
		out.Nodes[node.Name] = m
	}
	return out, nil
}

// identityNode 检查节点变换是单位变换（烘焙约定：变换恒单位阵，锚点进清单）。
func identityNode(node *gltf.Node) error {
	if node.HasMatrix {
		// 严格口径：烘焙约定恒单位阵且根本不写 matrix，写了就报（显式单位矩阵也拒）。
		return fmt.Errorf("带 matrix 变换（烘焙约定不写 matrix）")
	}
	if node.Translation != (math3d.Vec3{}) {
		return fmt.Errorf("带平移 %v", node.Translation)
	}
	if node.Rotation != math3d.QuatIdentity() {
		return fmt.Errorf("带旋转 %v", node.Rotation)
	}
	if node.Scale != math3d.Vec3One() {
		return fmt.Errorf("带缩放 %v", node.Scale)
	}
	return nil
}

// readAttr 按 accessor 类型读一份属性并摊平成 []float32。
func readAttr(doc *gltf.Document, accIdx int, accType gltf.AccessorType) ([]float32, error) {
	switch accType {
	case gltf.AccessorScalar:
		vs, err := doc.ReadScalar(accIdx)
		return vs, err
	case gltf.AccessorVec2:
		vs, err := doc.ReadVec2(accIdx)
		if err != nil {
			return nil, err
		}
		out := make([]float32, 0, len(vs)*2)
		for _, v := range vs {
			out = append(out, v.X, v.Y)
		}
		return out, nil
	case gltf.AccessorVec3:
		vs, err := doc.ReadVec3(accIdx)
		if err != nil {
			return nil, err
		}
		out := make([]float32, 0, len(vs)*3)
		for _, v := range vs {
			out = append(out, v.X, v.Y, v.Z)
		}
		return out, nil
	case gltf.AccessorVec4:
		vs, err := doc.ReadVec4(accIdx)
		if err != nil {
			return nil, err
		}
		out := make([]float32, 0, len(vs)*4)
		for _, v := range vs {
			out = append(out, v.X, v.Y, v.Z, v.W)
		}
		return out, nil
	}
	return nil, fmt.Errorf("属性类型 %s 不在烘焙约定内（SCALAR/VEC2/VEC3/VEC4）", accType)
}

// finiteAttr 检查属性值全为有限数：pkg/gltf 的 validatePrimitive 只查标准属性，
// 自定义语义（_FLAGFLEX 等）的 NaN/Inf 会直达 GPU 缓冲，这里补上。
func finiteAttr(at, node, semantic string, values []float32) error {
	for i, v := range values {
		if math.IsNaN(float64(v)) || math.IsInf(float64(v), 0) {
			return loaderr.Errorf(at, fixBake,
				"节点 %q 的 %s[%d] 不是有限数（%v）", node, semantic, i, v)
		}
	}
	return nil
}

func sortedSemantics(attrs map[string]int) []string {
	return slices.Sorted(maps.Keys(attrs))
}

func computeBBox(pos []float32) BBox {
	var bb BBox
	for i := 0; i < len(pos); i += 3 {
		for c := 0; c < 3; c++ {
			v := float64(pos[i+c])
			if i == 0 || v < bb.Min[c] {
				bb.Min[c] = v
			}
			if i == 0 || v > bb.Max[c] {
				bb.Max[c] = v
			}
		}
	}
	return bb
}

// crossCheck 把解析结果与清单记录逐节点对账（按节点名排序，报错顺序确定）。
func crossCheck(glb *GLB, rec FileRef) error {
	byNode := make(map[string]NodeRecord, len(rec.Nodes))
	for _, nr := range rec.Nodes {
		if _, dup := byNode[nr.Part.Node]; dup {
			return loaderr.Errorf(nr.Field, fixSync, "清单节点名 %q 重复", nr.Part.Node)
		}
		byNode[nr.Part.Node] = nr
	}
	for _, name := range slices.Sorted(maps.Keys(glb.Nodes)) {
		nr, ok := byNode[name]
		if !ok {
			return loaderr.Errorf(rec.Field, fixSync,
				"GLB 有清单没有的节点 %q", name)
		}
		if err := crossCheckMesh(glb.Nodes[name], nr); err != nil {
			return err
		}
	}
	for _, nr := range rec.Nodes {
		if _, ok := glb.Nodes[nr.Part.Node]; !ok {
			return loaderr.Errorf(nr.Field, fixSync,
				"清单节点 %q 不在 GLB 里", nr.Part.Node)
		}
	}
	return nil
}

func crossCheckMesh(mesh *Mesh, nr NodeRecord) error {
	part := nr.Part
	if mesh.Name != part.Name {
		return loaderr.Errorf(nr.Field, fixSync,
			"网格名 %q 与清单 %q 不符", mesh.Name, part.Name)
	}
	if mesh.Vertices != part.Vertices {
		return loaderr.Errorf(nr.Field, fixSync,
			"顶点数 %d 与清单 %d 不符", mesh.Vertices, part.Vertices)
	}
	if mesh.Triangles != part.Triangles {
		return loaderr.Errorf(nr.Field, fixSync,
			"三角面数 %d 与清单 %d 不符", mesh.Triangles, part.Triangles)
	}
	for _, semantic := range slices.Sorted(maps.Keys(part.Attributes)) {
		want := part.Attributes[semantic]
		got, ok := mesh.Attributes[semantic]
		if !ok {
			return loaderr.Errorf(nr.Field, fixSync,
				"缺属性 %s（清单记 %s）", semantic, want)
		}
		if got.Type != want {
			return loaderr.Errorf(nr.Field, fixSync,
				"属性 %s 类型 %s 与清单 %s 不符", semantic, got.Type, want)
		}
	}
	for _, semantic := range slices.Sorted(maps.Keys(mesh.Attributes)) {
		if _, ok := part.Attributes[semantic]; !ok {
			return loaderr.Errorf(nr.Field, fixSync,
				"GLB 有清单没有的属性 %s", semantic)
		}
	}
	if !bboxMatch(mesh.BBox, part.BBox) {
		return loaderr.Errorf(nr.Field, fixSync,
			"包围盒 [%v,%v] 与清单 [%v,%v] 不符",
			mesh.BBox.Min, mesh.BBox.Max, part.BBox.Min, part.BBox.Max)
	}
	return nil
}

// bboxMatch 比较包围盒：相对容差 bboxTolRel（float32 打印往返的理论误差远小于此，
// 真实的几何漂移远大于此）。
func bboxMatch(got, want BBox) bool {
	for c := 0; c < 3; c++ {
		if !closeRel(got.Min[c], want.Min[c]) || !closeRel(got.Max[c], want.Max[c]) {
			return false
		}
	}
	return true
}

func closeRel(a, b float64) bool {
	d := a - b
	if d < 0 {
		d = -d
	}
	scale := max(abs64(a), abs64(b), 1)
	return d <= bboxTolRel*scale
}

func abs64(v float64) float64 {
	if v < 0 {
		return -v
	}
	return v
}
