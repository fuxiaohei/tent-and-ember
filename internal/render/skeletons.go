package render

// skeletons.go（P9.2 渲染接线）：施工骨架的几何组装与姿态合批——
// `build-skeletons.json` 的骨表 + `build.<id>.glb` 的部件（b<i>-<part>）→ 逐骨按
// SiteOnIsland.Progress 的姿态变换进站点批次（TS sceneSites 的 mountBuildRig/poseBuildRig 同构）。
//
// 姿态在骨本地做（poseVertices：锚点缩放 / 倾斜 / 抬升），再走站点摆位（转 yaw + 平移）；
// 揭开线按三角形重心裁（帆布线下 / 骨架线上，TS 是 GPU 裁剪平面——这里三角形粒度）；
// 影通道不抬升不倾斜（贴地摊开）；院树骨的树按姿态的位置 / 缩放并进树批（tilt 忽略，近似）。

import (
	"fmt"
	"math"

	"tiny-town-go/internal/assets"
	"tiny-town-go/internal/game"
	"tiny-town-go/internal/sim"
)

// skeletonPart 骨的部件通道序（buildingPart 同构；索引即通道）。
const (
	boneBody = iota
	boneShadow
	boneDoorGlow
	boneFlame
	boneGlow
	boneSmoke
	bonePartChannels
)

// skeletonBone 是一根施工骨（模型空间几何 + 进场时间窗 + 缩放锚点）。
type skeletonBone struct {
	kind             string // parts / flag / trees
	enter            sim.BuildEnter
	anchorX, anchorZ float64
	parts            [bonePartChannels]*buildingPart
	flameAt          *assets.Vec3
	smokeAt          *assets.Vec3
	flag             *buildingFlag
	trees            []assets.TreeItem
}

// revealAbove 骨被揭开线裁的方向："above" 线上才画（骨架）/ "below" 线下才画（帆布）。
func (b *skeletonBone) revealAbove() (bool, bool) {
	if b.enter.Reveal == nil {
		return false, false
	}
	return *b.enter.Reveal == "above", true
}

// skeletonRig 是一座施工骨架：骨表 + 揭开线推进者（unfurl 骨）与线顶。
type skeletonRig struct {
	bones       []skeletonBone
	revealEnter *sim.BuildEnter
	revealTop   float64
}

// skeletonSet 是全部施工骨架：动画 id → 骨架，建筑 id → 骨架（样张的 animation 映射）。
type skeletonSet struct {
	byBuilding map[string]*skeletonRig
}

// enterOf 把清单的骨时间窗转成 sim.BuildEnter（core/buildMotion 的类型）。
func enterOf(rec assets.BuildEnterRec) sim.BuildEnter {
	return sim.BuildEnter{
		Kind:   sim.BuildEnterKind(rec.Kind),
		At:     rec.At,
		Span:   rec.Span,
		Until:  rec.Until,
		Drop:   rec.Drop,
		Tilt:   rec.Tilt,
		Settle: rec.Settle,
		From:   nil, // 锚点已算进 anchorX/anchorZ
		Reveal: rec.Reveal,
	}
}

// buildSkeletonSet 从清单 + 已装载的 GLB 组装施工骨架库（装载器与测试共用）。
func buildSkeletonSet(index *assets.BuildSkeletonsIndex, glbs map[string]*assets.GLB) (*skeletonSet, error) {
	out := &skeletonSet{byBuilding: make(map[string]*skeletonRig, len(index.Animations))}
	rigs := make(map[string]*skeletonRig, len(index.Skeletons))
	for id, sk := range index.Skeletons {
		glb, ok := glbs[sk.File]
		if !ok {
			return nil, fmt.Errorf("render: 骨架 %s 未装载（%s）", id, sk.File)
		}
		rig := &skeletonRig{}
		partOf := func(nodeName string) (*buildingPart, error) {
			node := glb.Nodes[nodeName]
			if node == nil {
				return nil, fmt.Errorf("render: %s 没有 %s 节点", sk.File, nodeName)
			}
			part := &buildingPart{pos: node.Attributes["POSITION"].Values}
			if attr, ok := node.Attributes["COLOR_0"]; ok {
				if attr.Type == "VEC4" {
					part.colors4 = attr.Values
				} else {
					part.colors = attr.Values
				}
			}
			if attr, ok := node.Attributes["_FLAGFLEX"]; ok {
				part.flex = attr.Values
			}
			if attr, ok := node.Attributes["_FLAMEH"]; ok {
				part.flameH = attr.Values
			}
			if attr, ok := node.Attributes["_FLAMECORE"]; ok {
				part.flameCore = attr.Values
			}
			if attr, ok := node.Attributes["_SMOKET"]; ok {
				part.smokeT = attr.Values
			}
			return part, nil
		}
		for _, bone := range sk.Bones {
			enter := enterOf(bone.Enter)
			entry := skeletonBone{kind: bone.Kind, enter: enter}
			switch bone.Kind {
			case "parts":
				channel := map[string]int{
					"body": boneBody, "shadow": boneShadow, "doorGlow": boneDoorGlow,
					"flame": boneFlame, "glow": boneGlow, "smoke": boneSmoke,
				}
				for key, nodeName := range bone.Parts {
					part, err := partOf(nodeName)
					if err != nil {
						return nil, err
					}
					entry.parts[channel[key]] = part
				}
				entry.flameAt = bone.FlameAt
				entry.smokeAt = bone.SmokeAt
				// 锚点（TS anchorOf）：enter.From 点名了就用它，否则 body 包围盒中心
				if bone.Enter.From != nil {
					entry.anchorX, entry.anchorZ = bone.Enter.From.X, bone.Enter.From.Z
				} else if part := entry.parts[boneBody]; part != nil {
					entry.anchorX, entry.anchorZ = buildBoneAnchor(bone.Enter, partBBox(part))
				}
				if enter.Kind == sim.BuildEnterUnfurl {
					rig.revealEnter = &enter
				}
				if bone.Enter.Reveal != nil && entry.parts[boneBody] != nil {
					top := partBBox(entry.parts[boneBody]).Max[1] * 1.03
					if top > rig.revealTop {
						rig.revealTop = top
					}
				}
			case "flag":
				part, err := partOf(bone.Flag.Node)
				if err != nil {
					return nil, err
				}
				entry.flag = &buildingFlag{
					part:   *part,
					anchor: [2]float64{bone.Flag.Anchor.X, bone.Flag.Anchor.Z},
					yaw:    bone.Flag.Yaw,
				}
			case "trees":
				entry.trees = bone.Trees
			default:
				return nil, fmt.Errorf("render: 骨架 %s 有未知骨种类 %q", id, bone.Kind)
			}
			rig.bones = append(rig.bones, entry)
		}
		rigs[id] = rig
	}
	for building, animation := range index.Animations {
		rig, ok := rigs[animation]
		if !ok {
			return nil, fmt.Errorf("render: 建筑 %s 映射的骨架 %s 没有装载", building, animation)
		}
		out.byBuilding[building] = rig
	}
	return out, nil
}

// partBBox 一份部件的包围盒（从顶点现算；GLB meta 的 BBox 只是记录不采信）。
func partBBox(part *buildingPart) assets.BBox {
	box := assets.BBox{Min: [3]float64{math.Inf(1), math.Inf(1), math.Inf(1)}, Max: [3]float64{math.Inf(-1), math.Inf(-1), math.Inf(-1)}}
	for i := 0; i+2 < len(part.pos); i += 3 {
		for c := 0; c < 3; c++ {
			v := float64(part.pos[i+c])
			if v < box.Min[c] {
				box.Min[c] = v
			}
			if v > box.Max[c] {
				box.Max[c] = v
			}
		}
	}
	return box
}

// appendSkeleton 把一座施工骨架按进度姿态合进站点批次（TS poseBuildRig + mountSite 的 rig 路径）。
// 返回光晕落点（火苗骨的）；院树骨的树并进 yardTrees。
func appendSkeleton(batch *buildingBatch, rig *skeletonRig, site game.SiteOnIsland, place siteTransform, yaw float64, yardTrees *[]sim.TreePlacement, haloSpots *[]haloSpot) {
	// 揭开线高（骨本地）：铺布骨的 reveal 推进 × 线顶
	lineY := 0.0
	if rig.revealEnter != nil {
		lineY = sim.BonePoseAt(*rig.revealEnter, site.Progress).Reveal * rig.revealTop
	}
	// 抖动相位（未建成的一抖一抖，同 buildSiteBatch 的 shake 口径）
	phase := sim.HashUnit(sim.MixSeed(uint32(site.Coord.Col), uint32(site.Coord.Row)), sim.Fnv1a(site.Building)) * 2 * math.Pi
	appendShake := func(posed []float32, colors, flex []float32, worldPos []float32) {
		batch.shakePos = append(batch.shakePos, worldPos...)
		batch.shakeColors = append(batch.shakeColors, colors...)
		batch.shakeFlex = append(batch.shakeFlex, flex...)
		appendYaw(&batch.shakeYaw, yaw, &buildingPart{pos: worldPos})
		center := sim.TileCenter(site.Coord.Col, site.Coord.Row)
		for vertex := 0; vertex < len(worldPos)/3; vertex++ {
			batch.shakeCenter = append(batch.shakeCenter, float32(center.X), 0, float32(center.Z))
			batch.shakePhase = append(batch.shakePhase, float32(phase))
		}
	}
	for _, bone := range rig.bones {
		pose := sim.BonePoseAt(bone.enter, site.Progress)
		if !pose.Visible {
			continue
		}
		switch bone.kind {
		case "parts":
			for channel, part := range bone.parts {
				if part == nil || len(part.pos) == 0 {
					continue
				}
				verts := part.pos
				colors := part.colors
				if above, clipped := bone.revealAbove(); clipped {
					verts = clipRevealVertices(verts, lineY, above)
					if part.colors != nil {
						// 裁掉的三角形颜色同步摘（逐三角形 9 分量 ↔ 9 分量同色）
						colors = clipRevealColors(part.colors, part.pos, lineY, above)
					}
				}
				if len(verts) == 0 {
					continue
				}
				posed := poseVertices(pose, bone.anchorX, bone.anchorZ, verts, channel == boneShadow)
				world := place.applyFloats(posed)
				switch channel {
				case boneBody:
					appendShake(posed, colors, part.flex, world)
				case boneShadow:
					batch.shadowPos = append(batch.shadowPos, world...)
				case boneDoorGlow:
					batch.doorPos = append(batch.doorPos, world...)
					batch.doorColors = append(batch.doorColors, colors...)
				case boneGlow:
					batch.glowPos = append(batch.glowPos, world...)
					batch.glowColors4 = append(batch.glowColors4, part.colors4...)
				case boneFlame:
					batch.flamePos = append(batch.flamePos, world...)
					batch.flameH = append(batch.flameH, part.flameH...)
					batch.flameCore = append(batch.flameCore, part.flameCore...)
					if bone.flameAt != nil {
						p := posePoint(pose, bone.anchorX, bone.anchorZ, bone.flameAt.X, bone.flameAt.Y, bone.flameAt.Z)
						bx, bz := place.applyPoint(p[0], p[2])
						baseY := p[1]
						for vertex := 0; vertex < len(posed)/3; vertex++ {
							batch.flameBase = append(batch.flameBase, float32(bx), float32(baseY), float32(bz))
						}
						appendYaw(&batch.flameYaw, yaw, &buildingPart{pos: world})
						*haloSpots = append(*haloSpots, haloSpot{x: bx, y: baseY + haloLift, z: bz})
					}
				case boneSmoke:
					if bone.smokeAt != nil {
						p := posePoint(pose, bone.anchorX, bone.anchorZ, bone.smokeAt.X, bone.smokeAt.Y, bone.smokeAt.Z)
						sx, sz := place.applyPoint(p[0], p[2])
						batch.smokeColumns = append(batch.smokeColumns, smokeColumn{
							Key:      sim.TileKey(site.Coord),
							Building: site.Building,
							At:       [3]float64{sx, p[1], sz},
							Yaw:      yaw,
							Playing:  !site.Paused,
						})
					}
				}
			}
		case "flag":
			// 旗：组内 anchor + yaw 先摆，再走骨姿态与站点摆位
			local := make([]float32, 0, len(bone.flag.part.pos))
			for i := 0; i+2 < len(bone.flag.part.pos); i += 3 {
				x, z := rotateX(float64(bone.flag.part.pos[i]), float64(bone.flag.part.pos[i+2]), bone.flag.yaw), rotateZ(float64(bone.flag.part.pos[i]), float64(bone.flag.part.pos[i+2]), bone.flag.yaw)
				local = append(local, float32(x+bone.flag.anchor[0]), bone.flag.part.pos[i+1], float32(z+bone.flag.anchor[1]))
			}
			posed := poseVertices(pose, bone.anchorX, bone.anchorZ, local, false)
			world := place.applyFloats(posed)
			batch.flagPos = append(batch.flagPos, world...)
			batch.flagColors = append(batch.flagColors, bone.flag.part.colors...)
			batch.flagFlex = append(batch.flagFlex, bone.flag.part.flex...)
			appendYaw(&batch.flagYaw, yaw, &buildingPart{pos: world})
		case "trees":
			// 院树骨：按姿态的位置 / 缩放并进树批（tilt / lift 的倾斜影响忽略，近似）
			for _, tree := range bone.trees {
				moved := tree
				p := posePoint(pose, bone.anchorX, bone.anchorZ, tree.X, 0, tree.Z)
				moved.X, moved.Z = place.applyPoint(p[0], p[2])
				moved.Scale *= pose.Scale
				*yardTrees = append(*yardTrees, treeToWorld(moved, 0, 0, yaw))
			}
		}
	}
}

// clipRevealColors 按 clipRevealVertices 同步裁颜色（每三角形三顶点同色，9 分量一段）。
func clipRevealColors(colors, verts []float32, lineY float64, above bool) []float32 {
	out := make([]float32, 0, len(colors))
	for i := 0; i+8 < len(verts); i += 9 {
		mid := (float64(verts[i+1]) + float64(verts[i+4]) + float64(verts[i+7])) / 3
		if (mid >= lineY) == above {
			out = append(out, colors[i:i+9]...)
		}
	}
	return out
}
