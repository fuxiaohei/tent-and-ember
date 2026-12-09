package render

// 商队 / 驮驴的合批建流与骨矩阵（P4.5-3c②）。
//
// 两套骨数的蒙皮批共用一套流程（figureWGSL(n)）：
//   - 商队人走村民管线（12 槽：0~10 骨 + 11 纯根，影与牵绳挂 11 跟着整组走）；
//   - 驴走 15 槽（0 纯根 + 1~14 骨；影挂 0——趴着的驴 body 起伏，影不能跟着颠）。
//
// 段的规矩与村民批同款：本体 / 影两段连续，一根骨的顶点不劈段（流对齐教训）。

import (
	"tiny-town-go/internal/assets"
)

// donkeyBoneSlots 驴的 uniform 槽数：0 纯根（影用）+ 14 骨。
const donkeyBoneSlots = 15

// donkeyUniformSize 一头驴的骨矩阵 uniform 字节数：15 mat4 + tint vec4。
const donkeyUniformSize = donkeyBoneSlots*64 + 16

// caravanPartFromGLB 从商队静态件（牵绳）解出顶点流（POSITION + COLOR_0）。
func caravanPartFromGLB(glb *assets.GLB, rec assets.ModelFile, partName string) (villagerPart, bool) {
	mesh, ok := partMesh(glb, rec, partName)
	if !ok {
		return villagerPart{}, false
	}
	return villagerPart{pos: mesh.Attributes["POSITION"].Values, color: mesh.Attributes["COLOR_0"].Values}, true
}

// buildCaravanAnim 商队人的合并批 + 牵绳（静态件挂纯根，跟着整组走）。
// 人 12 槽与村民同管线；影挂根（slot 11），与 buildVillagerAnim 同款。
func buildCaravanAnim(people []*caravanPerson, rope villagerPart) (pos, colors, bone []float32, ranges []villagerRange) {
	for _, person := range people {
		figure := person.figure
		if figure == nil {
			continue
		}
		one := villagerRange{bodyFirst: uint32(len(pos) / 3)}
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
		// 影：脚下局部系挂纯根（11），颜色走 tint，补零对齐
		one.shadowFirst = uint32(len(pos) / 3)
		pos = append(pos, figure.shadow...)
		for vertex := 0; vertex < len(figure.shadow)/3; vertex++ {
			bone = append(bone, 11)
			colors = append(colors, 0, 0, 0)
		}
		one.shadowCount = uint32(len(pos)/3) - one.shadowFirst
		one.bodyCount = one.shadowFirst - one.bodyFirst
		ranges = append(ranges, one)
	}
	// 牵绳：整段挂纯根（11），整组的位姿带着它走
	if len(rope.pos) > 0 {
		one := villagerRange{bodyFirst: uint32(len(pos) / 3)}
		pos = append(pos, rope.pos...)
		colors = append(colors, rope.color...)
		for vertex := 0; vertex < len(rope.pos)/3; vertex++ {
			bone = append(bone, 11)
		}
		one.bodyCount = uint32(len(pos)/3) - one.bodyFirst
		ranges = append(ranges, one)
	}
	return pos, colors, bone, ranges
}

// buildDonkeyAnim 驴的合并批：逐骨几何（骨号 = 1+骨架下标，按 scale 缩放）+ 影（挂纯根 0）。
func buildDonkeyAnim(donkeys []*caravanDonkey) (pos, colors, bone []float32, ranges []villagerRange) {
	for _, donkey := range donkeys {
		figure := donkey.figure
		if figure == nil {
			continue
		}
		scale := donkey.scale
		if scale <= 0 {
			scale = 1
		}
		one := villagerRange{bodyFirst: uint32(len(pos) / 3)}
		for boneIndex, spec := range figure.bones {
			part, ok := figure.parts[spec.name]
			if !ok {
				continue
			}
			pos = append(pos, scaledVerts(part.pos, scale)...)
			colors = append(colors, part.color...)
			for vertex := 0; vertex < len(part.pos)/3; vertex++ {
				bone = append(bone, float32(boneIndex+1)) // 0 留给纯根
			}
		}
		one.shadowFirst = uint32(len(pos) / 3)
		pos = append(pos, scaledVerts(figure.shadow, scale)...)
		for vertex := 0; vertex < len(figure.shadow)/3; vertex++ {
			bone = append(bone, 0)
			colors = append(colors, 0, 0, 0)
		}
		one.shadowCount = uint32(len(pos)/3) - one.shadowFirst
		one.bodyCount = one.shadowFirst - one.bodyFirst
		ranges = append(ranges, one)
	}
	return pos, colors, bone, ranges
}

// scaledVerts 顶点流按系数缩放（营地驴小一号，TS root.scale 同口径）。
func scaledVerts(in []float32, scale float64) []float32 {
	if scale == 1 {
		return in
	}
	out := make([]float32, len(in))
	for i, v := range in {
		out[i] = float32(float64(v) * scale)
	}
	return out
}

// figureBoneMatrices 商队人的 12 骨矩阵（列主序 mat4x4；slot 11 = 纯根，影 / 绳用）。
func figureBoneMatrices(figure *villagerFigure, pose villagerPose, at [2]float64, yaw float64) [12][16]float32 {
	xforms := figure.jointWorld(pose, at, yaw)
	var out [12][16]float32
	for i, xform := range xforms {
		out[i] = mat4Of(xform)
	}
	out[11] = mat4Of(boneXform{rot: eulerXYZ(0, yaw, 0), t: [3]float64{at[0], 0, at[1]}})
	return out
}

// donkeyBoneMatrices 驴的 15 槽矩阵：0 = 纯根（at+yaw，影与整组件用），1~14 = 骨。
// scale 缩放枢轴（营地驴 0.8，TS root.scale 同口径；几何在建流时已缩）。
func donkeyBoneMatrices(figure *villagerFigure, pose donkeyPose, at [2]float64, yaw float64, scale float64) [15][16]float32 {
	scaled := donkeyPose{rot: pose.rot, bodyY: pose.bodyY}
	xforms := figure.donkeyJointWorld(scaled, at, yaw, scale)
	var out [15][16]float32
	out[0] = mat4Of(boneXform{rot: eulerXYZ(0, yaw, 0), t: [3]float64{at[0], 0, at[1]}})
	for i, xform := range xforms {
		out[i+1] = mat4Of(xform)
	}
	return out
}

// appendCaravanCamp 商队营地（帐篷 + 火堆 + 光晕 + 门光）：本地几何摆到扎营格心
// （yaw 0，TS place 对 camped 的口径），追加进建筑批的各通道——火光走同一套管线。
func appendCaravanCamp(batch *buildingBatch, campX, campZ float64, site campSiteParts) {
	place := newSiteTransform(campX, campZ, 0)
	if site.body != nil {
		place.append(&batch.bodyPos, &batch.bodyColors, &batch.bodyFlex, site.body)
		appendYaw(&batch.bodyYaw, 0, site.body)
	}
	if site.shadow != nil {
		place.append(&batch.shadowPos, nil, nil, site.shadow)
	}
	if site.doorGlow != nil {
		place.append(&batch.doorPos, &batch.doorColors, nil, site.doorGlow)
	}
	if site.glow != nil {
		place.append(&batch.glowPos, nil, nil, site.glow)
		batch.glowColors4 = append(batch.glowColors4, site.glow.colors4...)
	}
	// 火苗：部件在原点，落点锚（CAMP_FIRE）先平移再进组变换；火根 = 锚摆到世界
	if site.flame != nil {
		off := newSiteTransform(site.flameAt[0], site.flameAt[2], 0)
		moved := off.applyPart(site.flame)
		place.append(&batch.flamePos, nil, nil, &moved)
		batch.flameH = append(batch.flameH, site.flame.flameH...)
		batch.flameCore = append(batch.flameCore, site.flame.flameCore...)
		baseX := campX + site.flameAt[0]
		baseY := site.flameAt[1]
		baseZ := campZ + site.flameAt[2]
		for vertex := 0; vertex < len(site.flame.pos)/3; vertex++ {
			batch.flameBase = append(batch.flameBase, float32(baseX), float32(baseY), float32(baseZ))
		}
		appendYaw(&batch.flameYaw, 0, site.flame)
	}
}
