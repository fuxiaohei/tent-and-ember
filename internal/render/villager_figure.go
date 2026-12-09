// 村民拼装（P4.5-1，ADR-003）：按配方挑套件块、换色、按体型缩放、挂骨架。
//
// 参考实现 = tools/export-gltf/villagers.mjs 的 assemble（导出器自检就跑它，
// 与 TS buildVillagerGeometry 对拍 5.96e-8）。口径：
//   - 逐块挑 options 全匹配的部件（值可以是允许值数组，如髋骨 pack:["none","basket"]；
//     匹配值与烘焙值分开——背篓用「没有随身件」那块髋骨）；
//   - 顶点 x/z × girth、y × height，关节 pivot 同比；
//   - 顶点色 (_SLOT == 0 ? _BASE : 色板[recipe[field]]) × _SHADE（帽色板按 recipe.hat 取）；
//   - 影用 shadows[build]（烘焙时已按 girth 缩过，不二次缩放）；
//   - 一件几何可挂多骨（shin/leg/arm 一件双骨，L/R 同几何不镜像——TS 的
//     绑定姿态四肢横截面对称，整只对拍成立）。
package render

import (
	"fmt"
	"math"
	"strconv"

	"tiny-town-go/internal/sim"

	"tiny-town-go/internal/assets"
)

// villagerBone 拼装后的一根骨头：名字、父骨下标（-1 为根）、关节位置（已按体型缩放）。
type villagerBone struct {
	name   string
	parent int
	pivot  [3]float32
}

// villagerPart 一根骨头上的几何：骨头局部坐标（已缩放）+ 线性顶点色。
type villagerPart struct {
	pos   []float32
	color []float32
}

// villagerFigure 一只拼装好的村民。
type villagerFigure struct {
	bones  []villagerBone
	parts  map[string]villagerPart // 骨名 → 几何
	shadow []float32               // 贴地影（POSITION，世界系，y=0）
}

// villagerPieceGLB 一块套件的解包几何（烘焙原样，未缩放未换色）。
type villagerPieceGLB struct {
	pos   []float32
	base  []float32
	shade []float32
	slot  []float32
}

// villagerAssets 村民层的一次性装载产物：套件 + 影 + 工具 + 车 + 驴。
type villagerAssets struct {
	kit     *assets.VillagerIndex
	pieces  map[string]villagerPieceGLB // 文件名 → 几何
	shadows map[string][]float32        // 体型 → 影顶点
	tools   map[string]villagerToolGLB  // 动作 → 工具几何（挂 foreArmR）
	cart    villagerToolGLB             // 推车（挂根，+z 朝前）

	// 驮驴（P4.5-3c）：整只烘的（固定种子，颜色已进 COLOR_0），共用 villagerFigure 形状
	donkeyBones  []villagerBone          // 驴骨架（14 骨，父骨先于子骨）
	donkeyHalter assets.Halter           // 笼头挂点与啿草转角（牵绳对位用）
	donkeys      map[int]*villagerFigure // 驴种子 → 整只驴
	ropeRest     villagerPart            // 牵绳（歇脚垂落 / 走动绷直两份）
	ropeWalk     villagerPart
	campSite     campSiteParts // 营地建成件（帐篷 + 火堆 + 光晕 + 门光）
}

// campSiteParts 商队营地的五个部件（P4.6；flameAt 是 TS CAMP_FIRE 常量，没进烘表）。
type campSiteParts struct {
	body, shadow, doorGlow, glow, flame *buildingPart
	flameAt                             [3]float64
}

// buildingPartOf 从 GLB 解一个建筑格式的部件（属性口径与 buildings.go 同款）。
func buildingPartOf(glb *assets.GLB, rec assets.ModelFile, name string) *buildingPart {
	mesh, ok := partMesh(glb, rec, name)
	if !ok {
		return nil
	}
	part := &buildingPart{pos: mesh.Attributes["POSITION"].Values}
	if attr, ok := mesh.Attributes["COLOR_0"]; ok {
		if attr.Type == "VEC4" {
			part.colors4 = attr.Values
		} else {
			part.colors = attr.Values
		}
	}
	if attr, ok := mesh.Attributes["_FLAGFLEX"]; ok {
		part.flex = attr.Values
	}
	if attr, ok := mesh.Attributes["_FLAMEH"]; ok {
		part.flameH = attr.Values
	}
	if attr, ok := mesh.Attributes["_FLAMECORE"]; ok {
		part.flameCore = attr.Values
	}
	return part
}

// villagerToolGLB 一件手持工具的解包几何（假光照已烘在 COLOR_0 里）。
type villagerToolGLB struct {
	pos   []float32
	color []float32
}

// buildVillagerAssets 解包套件 GLB 流（装载器已对账过清单）。
func buildVillagerAssets(kit *assets.VillagerIndex, glbs map[string]*assets.GLB) (*villagerAssets, error) {
	out := &villagerAssets{
		kit:     kit,
		pieces:  map[string]villagerPieceGLB{},
		shadows: map[string][]float32{},
		tools:   map[string]villagerToolGLB{},
		donkeys: map[int]*villagerFigure{},
	}
	for _, piece := range kit.Pieces {
		glb, ok := glbs[piece.File]
		if !ok {
			return nil, fmt.Errorf("村民套件缺 %s", piece.File)
		}
		mesh := firstMesh(glb)
		out.pieces[piece.File] = villagerPieceGLB{
			pos:   mesh.Attributes["POSITION"].Values,
			base:  mesh.Attributes["_BASE"].Values,
			shade: mesh.Attributes["_SHADE"].Values,
			slot:  mesh.Attributes["_SLOT"].Values,
		}
	}
	for build, ref := range kit.Shadows {
		glb, ok := glbs[ref.File]
		if !ok {
			return nil, fmt.Errorf("村民影缺 %s", ref.File)
		}
		out.shadows[build] = firstMesh(glb).Attributes["POSITION"].Values
	}
	for action, item := range kit.Tools.Items {
		glb, ok := glbs[item.File]
		if !ok {
			return nil, fmt.Errorf("村民工具缺 %s", item.File)
		}
		mesh := firstMesh(glb)
		out.tools[action] = villagerToolGLB{pos: mesh.Attributes["POSITION"].Values, color: mesh.Attributes["COLOR_0"].Values}
	}
	if glb, ok := glbs[kit.Cart.File]; ok {
		mesh, found := partMesh(glb, kit.Cart, "body") // 车影是另一个节点，不能拿错
		if !found {
			return nil, fmt.Errorf("推车缺 body 部件")
		}
		out.cart = villagerToolGLB{pos: mesh.Attributes["POSITION"].Values, color: mesh.Attributes["COLOR_0"].Values}
	}
	// 驮驴（P4.5-3c）：骨架 + 笼头 + 整只图（一节点一骨，颜色已烘）
	index := map[string]int{}
	for i, bone := range kit.Donkeys.Skeleton {
		parent := -1
		if bone.Parent != nil {
			parent = index[*bone.Parent]
		}
		index[bone.Name] = i
		out.donkeyBones = append(out.donkeyBones, villagerBone{
			name:   bone.Name,
			parent: parent,
			pivot:  [3]float32{float32(bone.Pivot[0]), float32(bone.Pivot[1]), float32(bone.Pivot[2])},
		})
	}
	out.donkeyHalter = kit.Donkeys.Halter
	for key, one := range kit.Donkeys.Figures {
		seed, err := strconv.Atoi(key)
		if err != nil {
			return nil, fmt.Errorf("驮驴种子 %q 不是数字", key)
		}
		glb, ok := glbs[one.File]
		if !ok {
			return nil, fmt.Errorf("驮驴缺 %s", one.File)
		}
		figure := &villagerFigure{bones: out.donkeyBones, parts: map[string]villagerPart{}}
		for partName, rec := range one.Parts {
			mesh, ok := glb.Nodes[rec.Node]
			if !ok {
				return nil, fmt.Errorf("驮驴 %s 缺节点 %s", one.File, rec.Node)
			}
			if partName == "shadow" {
				figure.shadow = mesh.Attributes["POSITION"].Values
				continue
			}
			figure.parts[partName] = villagerPart{
				pos:   mesh.Attributes["POSITION"].Values,
				color: mesh.Attributes["COLOR_0"].Values,
			}
		}
		out.donkeys[seed] = figure
	}
	// 牵绳两份（歇脚 / 走动），静态件挂纯根跟整组走
	ropeRest, ok := caravanPartFromGLB(glbs[kit.Caravan.Rest.Rope.File], kit.Caravan.Rest.Rope, "rope")
	if !ok {
		return nil, fmt.Errorf("商队牵绳缺 %s", kit.Caravan.Rest.Rope.File)
	}
	ropeWalk, ok := caravanPartFromGLB(glbs[kit.Caravan.Walk.Rope.File], kit.Caravan.Walk.Rope, "rope")
	if !ok {
		return nil, fmt.Errorf("商队牵绳缺 %s", kit.Caravan.Walk.Rope.File)
	}
	out.ropeRest, out.ropeWalk = ropeRest, ropeWalk
	// 营地建成件（P4.6）：帐篷 / 影 / 门光 / 光池 / 火苗，flameAt 是 TS CAMP_FIRE 常量
	camp := kit.Caravan.Camp.Site
	campGlb := glbs[camp.File]
	if campGlb != nil {
		out.campSite = campSiteParts{
			body:     buildingPartOf(campGlb, camp, "body"),
			shadow:   buildingPartOf(campGlb, camp, "shadow"),
			doorGlow: buildingPartOf(campGlb, camp, "doorGlow"),
			glow:     buildingPartOf(campGlb, camp, "glow"),
			flame:    buildingPartOf(campGlb, camp, "flame"),
			flameAt:  [3]float64{0, 0.06, 0.24}, // TS CAMP_FIRE {x: 0, z: 0.24, baseY: 0.06}
		}
	}
	return out, nil
}

// firstMesh 取 GLB 的第一个节点（烘焙约定一节点一图元；多节点记录（如推车的 body+shadow）
// 必须按部件名取，Go map 遍历序不稳定，撞运气会拿到车影）。
func firstMesh(glb *assets.GLB) *assets.Mesh {
	for _, mesh := range glb.Nodes {
		return mesh
	}
	return nil
}

// partMesh 按部件名取节点（多节点记录必须点名拿）。
func partMesh(glb *assets.GLB, rec assets.ModelFile, partName string) (*assets.Mesh, bool) {
	part, ok := rec.Parts[partName]
	if !ok {
		return nil, false
	}
	mesh, ok := glb.Nodes[part.Node]
	return mesh, ok
}

// matches 报告部件选项是否全匹配配方（值可以是允许值数组）。
func (a *villagerAssets) matches(options map[string]assets.OptionValue, recipe VillagerRecipe) bool {
	for key, opt := range options {
		want := recipeField(recipe, key)
		if opt.IsList() {
			found := false
			for _, value := range opt.Many {
				if value == want {
					found = true
					break
				}
			}
			if !found {
				return false
			}
		} else if opt.One != want {
			return false
		}
	}
	return true
}

// recipeField 按选项键取配方的字符串字段（head 是 hair/hat、chest 是 coat/pack……）。
func recipeField(recipe VillagerRecipe, key string) string {
	switch key {
	case "hair":
		return recipe.Hair
	case "hat":
		return recipe.Hat
	case "coat":
		return recipe.Coat
	case "pack":
		return recipe.Pack
	case "foot":
		return recipe.Foot
	}
	return ""
}

// slotColor 槽位 → 线性色板色（slots[].field 给配方下标；帽色板按 recipe.hat 取）。
func (a *villagerAssets) slotColor(recipe VillagerRecipe, slot int) [3]float64 {
	entry := a.kit.Slots[slot-1]
	index := 0
	switch entry.Field {
	case "skin":
		index = recipe.Skin
	case "hairColor":
		index = recipe.HairColor
	case "hatColor":
		index = recipe.HatColor
	case "shirt":
		index = recipe.Shirt
	case "pants":
		index = recipe.Pants
	case "shoe":
		index = recipe.Shoe
	}
	switch entry.Name {
	case "skin":
		return a.kit.Palettes.Skin[index].RGB
	case "hair":
		return a.kit.Palettes.Hair[index].RGB
	case "hat":
		return a.kit.Palettes.Hat[recipe.Hat][index].RGB
	case "shirt":
		return a.kit.Palettes.Shirt[index].RGB
	case "pants":
		return a.kit.Palettes.Pants[index].RGB
	}
	return a.kit.Palettes.Shoe[index].RGB
}

// assemble 按配方拼一只村民（挑块 → 换色 → 缩放 → 挂骨架）。
func (a *villagerAssets) assemble(seed uint32) (*villagerFigure, error) {
	recipe := villagerRecipeOf(seed)
	shape := a.kit.Skeleton.Builds[recipe.Build]

	// 骨架：pivot 按体型同比缩放，父骨下标回查
	bones := make([]villagerBone, len(a.kit.Skeleton.Bones))
	boneIndex := map[string]int{}
	for i, spec := range a.kit.Skeleton.Bones {
		parent := -1
		if spec.Parent != nil {
			parent = boneIndex[*spec.Parent]
		}
		bones[i] = villagerBone{
			name:   spec.Name,
			parent: parent,
			pivot:  [3]float32{float32(spec.Pivot[0] * shape.Girth), float32(spec.Pivot[1] * shape.Height), float32(spec.Pivot[2] * shape.Girth)},
		}
		boneIndex[spec.Name] = i
	}

	// 挑块：options 全匹配的部件，每根骨头恰一块
	parts := map[string]villagerPart{}
	for _, piece := range a.kit.Pieces {
		if !a.matches(piece.Options, recipe) {
			continue
		}
		pieceGLB, ok := a.pieces[piece.File]
		if !ok {
			return nil, fmt.Errorf("村民套件缺 %s", piece.File)
		}
		pos := make([]float32, len(pieceGLB.pos))
		color := make([]float32, len(pieceGLB.pos))
		for vertex := 0; vertex < len(pieceGLB.slot); vertex++ { // slot 是每顶点 1 个（曾误写 vertex*3 < len(slot)：只拼 1/3 顶点，帽子/补丁全丢）
			pos[vertex*3] = pieceGLB.pos[vertex*3] * float32(shape.Girth)
			pos[vertex*3+1] = pieceGLB.pos[vertex*3+1] * float32(shape.Height)
			pos[vertex*3+2] = pieceGLB.pos[vertex*3+2] * float32(shape.Girth)
			slot := int(pieceGLB.slot[vertex])
			for channel := 0; channel < 3; channel++ {
				baseValue := pieceGLB.base[vertex*3+channel]
				if slot != 0 {
					baseValue = float32(a.slotColor(recipe, slot)[channel])
				}
				color[vertex*3+channel] = baseValue * pieceGLB.shade[vertex*3+channel]
			}
		}
		for _, bone := range piece.Bones {
			if _, dup := parts[bone]; dup {
				return nil, fmt.Errorf("套件 %s 同时匹配到两块（seed %d）", bone, seed)
			}
			parts[bone] = villagerPart{pos: pos, color: color}
		}
	}
	for _, bone := range bones {
		if _, ok := parts[bone.name]; !ok {
			return nil, fmt.Errorf("套件缺骨头 %s（seed %d）", bone.name, seed)
		}
	}

	return &villagerFigure{
		bones:  bones,
		parts:  parts,
		shadow: a.shadows[recipe.Build],
	}, nil
}

// —— 姿态 → 世界变换（jointWorld 供骨矩阵与 golden 对拍，bakeVillager 供静态截图）。——

// mat3 是 3×3 旋转（行主序，作用列向量）。
type mat3 [3][3]float64

func mat3Mul(a, b mat3) mat3 {
	var out mat3
	for i := 0; i < 3; i++ {
		for j := 0; j < 3; j++ {
			out[i][j] = a[i][0]*b[0][j] + a[i][1]*b[1][j] + a[i][2]*b[2][j]
		}
	}
	return out
}

// eulerXYZ 欧拉角（XYZ 序，three 默认）→ 旋转：R = Rx·Ry·Rz。
func eulerXYZ(x, y, z float64) mat3 {
	cx, sx := math.Cos(x), math.Sin(x)
	cy, sy := math.Cos(y), math.Sin(y)
	cz, sz := math.Cos(z), math.Sin(z)
	rx := mat3{{1, 0, 0}, {0, cx, -sx}, {0, sx, cx}}
	ry := mat3{{cy, 0, sy}, {0, 1, 0}, {-sy, 0, cy}}
	rz := mat3{{cz, -sz, 0}, {sz, cz, 0}, {0, 0, 1}}
	return mat3Mul(rx, mat3Mul(ry, rz))
}

// boneXform 一根骨头的世界变换（旋转 + 平移）。
type boneXform struct {
	rot mat3
	t   [3]float64
}

// jointWorld 逐骨世界矩阵（骨局部 = T(pivot)·R，根上再叠 T(at)·Ry(yaw)）。
// 平移即关节世界坐标（姿态 golden 对拍用）。
func (f *villagerFigure) jointWorld(pose villagerPose, at [2]float64, yaw float64) []boneXform {
	rootRot := eulerXYZ(0, yaw, 0)
	xforms := make([]boneXform, len(f.bones))
	for i, bone := range f.bones {
		rot := eulerXYZ(pose.rot[bone.name][0], pose.rot[bone.name][1], pose.rot[bone.name][2])
		pivot := [3]float64{float64(bone.pivot[0]), float64(bone.pivot[1]), float64(bone.pivot[2])}
		if bone.name == "hips" {
			pivot[1] += pose.hipsY
		}
		if bone.parent < 0 {
			// 根骨：局部 = T(pivot)·R，再套根节点 T(at)·Ry(yaw)
			xforms[i] = boneXform{rot: mat3Mul(rootRot, rot), t: [3]float64{
				at[0] + rootRot[0][0]*pivot[0] + rootRot[0][1]*pivot[1] + rootRot[0][2]*pivot[2],
				rootRot[1][0]*pivot[0] + rootRot[1][1]*pivot[1] + rootRot[1][2]*pivot[2],
				at[1] + rootRot[2][0]*pivot[0] + rootRot[2][1]*pivot[1] + rootRot[2][2]*pivot[2],
			}}
			continue
		}
		parent := xforms[bone.parent]
		xforms[i] = boneXform{
			rot: mat3Mul(parent.rot, rot),
			t: [3]float64{
				parent.t[0] + parent.rot[0][0]*pivot[0] + parent.rot[0][1]*pivot[1] + parent.rot[0][2]*pivot[2],
				parent.t[1] + parent.rot[1][0]*pivot[0] + parent.rot[1][1]*pivot[1] + parent.rot[1][2]*pivot[2],
				parent.t[2] + parent.rot[2][0]*pivot[0] + parent.rot[2][1]*pivot[1] + parent.rot[2][2]*pivot[2],
			},
		}
	}
	return xforms
}

// bakeVillager 把一只村民按姿态烘焙成世界坐标三角形汤（绑定姿 + 欧拉旋转逐骨叠加）。
// at 是脚下格位、yaw 是朝向（弧度）；shadow 为 true 时输出贴地影（y = 0，只平移转向）。
func (f *villagerFigure) bakeVillager(pose villagerPose, at [2]float64, yaw float64, shadow bool) ([]float32, []float32) {
	rootRot := eulerXYZ(0, yaw, 0)
	xforms := f.jointWorld(pose, at, yaw)

	if shadow {
		// 影是贴地的（y=0 世界系），只跟根节点的平移转向
		pos := make([]float32, 0, len(f.shadow))
		for v := 0; v < len(f.shadow); v += 3 {
			x := float64(f.shadow[v])
			y := float64(f.shadow[v+1])
			z := float64(f.shadow[v+2])
			pos = append(pos,
				float32(at[0]+rootRot[0][0]*x+rootRot[0][2]*z), float32(y),
				float32(at[1]+rootRot[2][0]*x+rootRot[2][2]*z))
		}
		return pos, nil
	}

	var pos, colors []float32
	for i, bone := range f.bones {
		part, ok := f.parts[bone.name]
		if !ok {
			continue
		}
		xform := xforms[i]
		for v := 0; v < len(part.pos); v += 3 {
			x := float64(part.pos[v])
			y := float64(part.pos[v+1])
			z := float64(part.pos[v+2])
			pos = append(pos,
				float32(xform.rot[0][0]*x+xform.rot[0][1]*y+xform.rot[0][2]*z+xform.t[0]),
				float32(xform.rot[1][0]*x+xform.rot[1][1]*y+xform.rot[1][2]*z+xform.t[1]),
				float32(xform.rot[2][0]*x+xform.rot[2][1]*y+xform.rot[2][2]*z+xform.t[2]))
			colors = append(colors, part.color[v], part.color[v+1], part.color[v+2])
		}
	}
	return pos, colors
}

// —— 站位与批量（P4.5-1）：住址旁的站位圈 + 全员合并批。——

// 站位圈常量（TS core/villagers.ts：SLOT_* / VILLAGER_SPOT_RADIUS）。
const (
	villagerSpotRadius = 0.4
	slotStartAngle     = math.Pi / 4
	slotAngleStep      = math.Pi / 2
	slotTurnSalt       = 3319
	slotRadiusSalt     = 4423
	slotYawSalt        = 5527
)

// villagerSlotOffset 站位圈上的一点：45° 起步四等分 + 逐人抖动（TS slotOffset）。
func villagerSlotOffset(slot int, seed uint32) (x, z, yaw float64) {
	turn := (sim.HashUnit(seed, slotTurnSalt) - 0.5) * 0.5
	angle := slotStartAngle + float64(slot)*slotAngleStep + turn
	radius := villagerSpotRadius * (0.86 + sim.HashUnit(seed, slotRadiusSalt)*0.28)
	return math.Cos(angle) * radius, math.Sin(angle) * radius, sim.HashUnit(seed, slotYawSalt) * math.Pi * 2
}

// buildVillagerAnim 把全员的骨局部几何合并进一份批次（P4.5-2 刚性蒙皮）：
// 逐顶点带骨号（0..10 骨 / 11 = 根，影挂根上），每人一段（本体段 + 影段），
// 世界位移 / 朝向 / 姿态全在逐村民的骨矩阵 uniform 里（每帧写）。
func (a *villagerAssets) buildVillagerAnim(walkers []*villagerWalker) (pos, colors, bone []float32, ranges []villagerRange) {
	for _, walker := range walkers {
		figure := walker.figure
		// 本体与影必须是两段连续区间：一根骨的顶点绝不能劈到两个 section 里
		// （跨节会让 pos 骨号下标错位——实机「部分肢体错位」的根源）。
		rangeOne := villagerRange{bodyFirst: uint32(len(pos) / 3)}
		for boneIndex, spec := range figure.bones {
			part, ok := figure.parts[spec.name]
			if !ok {
				continue
			}
			pos = append(pos, part.pos...)
			colors = append(colors, part.color...)
			for vertex := 0; vertex < len(part.pos)/3; vertex++ {
				bone = append(bone, float32(boneIndex))
			}
		}
		rangeOne.bodyCount = uint32(len(pos)/3) - rangeOne.bodyFirst
		// 手里的家伙（P4.5-2）：工具挂前臂骨（foreArmR），跟手臂抬落；推车挂根（脚下，+z 朝前）
		appendAtBone := func(pos2, color2 []float32, boneName string) {
			boneIndex := 0
			if boneName == "__root" {
				boneIndex = 11
			} else {
				for i, spec := range figure.bones {
					if spec.name == boneName {
						boneIndex = i
						break
					}
				}
			}
			end := len(pos)
			pos = append(pos, pos2...)
			colors = append(colors, color2...)
			for vertex := end / 3; vertex < len(pos)/3; vertex++ {
				bone = append(bone, float32(boneIndex))
			}
		}
		if walker.tool != "" {
			if tool, ok := a.tools[walker.tool]; ok {
				appendAtBone(tool.pos, tool.color, "foreArmR")
			}
		}
		if walker.cart {
			appendAtBone(a.cart.pos, a.cart.color, "__root")
		}
		rangeOne.bodyCount = uint32(len(pos)/3) - rangeOne.bodyFirst
		// 贴地影：脚下局部系，挂根（bone 11）；颜色不走顶点（tint 出），补零对齐流长。
		// 影段紧跟本体段（shadowFirst = 本体结束处），两段连续不劈骨。
		rangeOne.shadowFirst = uint32(len(pos) / 3)
		pos = append(pos, figure.shadow...)
		for vertex := 0; vertex < len(figure.shadow)/3; vertex++ {
			bone = append(bone, 11)
			colors = append(colors, 0, 0, 0)
		}
		rangeOne.shadowCount = uint32(len(pos)/3) - rangeOne.shadowFirst
		ranges = append(ranges, rangeOne)
	}
	return pos, colors, bone, ranges
}
