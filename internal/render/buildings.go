package render

// buildings.go：建筑三态的几何与合批（P4.4）——building.json + GLB 的部件
// （body / shadow / doorGlow / flame / glow / smoke / flags）按站点摆位合并成
// 每通道一份几何、一个 draw（TS buildingBatch.ts 的口径：材质通道各合成一块）。
//
// 摆位（TS sceneSites.ts mountSite）：格心 + 朝向角——单格建筑按 facingAt(coord, building)
// 取 0~5 面，双格建筑按附属格方位角 annexYawAt(main, annex)；旗帜在组内还有自己的
// anchor + yaw。院内装饰树（finished.trees）走 worldTreesOf 摆到世界，并进树批次。
// 阶段缺登记时退回夯土台（TS `build?.() ?? buildFoundationGeometry()`，用 foundation 态代）。

import (
	"fmt"
	"math"

	"tiny-town-go/internal/assets"
	"tiny-town-go/internal/game"
	"tiny-town-go/internal/sim"
)

// 建筑影的颜色与透明度（TS kit/palette 的 BUILDING_SHADOW_*，全建筑共用一档）。
const (
	buildingShadowHex     = "#54403a"
	buildingShadowOpacity = 0.16
)

// buildingPart 是建筑一个部件的几何（模型空间，颜色已烘进 COLOR_0）。
type buildingPart struct {
	pos       []float32
	colors    []float32 // COLOR_0（body / doorGlow / smoke；VEC3）
	colors4   []float32 // COLOR_0 VEC4（glow 光池，含 alpha）
	flex      []float32 // _FLAGFLEX（body 门帘 / flag；每顶点一个）
	flameH    []float32 // _FLAMEH（flame）
	flameCore []float32 // _FLAMECORE（flame）
	smokeT    []float32 // _SMOKET（smoke）
}

// buildingFlag 是一面旗：几何（旗杆原点在 (0,0,0)）+ 插旗点与朝向（组内）。
type buildingFlag struct {
	part   buildingPart
	anchor [2]float64
	yaw    float64
}

// buildingStageGeo 是一个建造阶段的全部部件（模型空间；几何按 (建筑, 阶段) 共享）。
type buildingStageGeo struct {
	body, shadow, doorGlow, flame, glow, smoke *buildingPart
	flameAt                                    [3]float64
	smokeAt                                    [3]float64
	flags                                      []buildingFlag
	trees                                      []assets.TreeItem
}

// buildingAssets 是全部建筑 × 阶段的几何库 + 施工骨架（P9.2）。
type buildingAssets struct {
	stages    map[string]map[string]*buildingStageGeo // 建筑 → 阶段 → 几何
	skeletons *skeletonSet                            // 建筑 → 施工骨架（nil = 未装载）
}

// skeletonRigOf 建筑的施工骨架；没登记动画的返回 nil（仍走静态两档）。
func (a *buildingAssets) skeletonRigOf(building string) *skeletonRig {
	if a.skeletons == nil {
		return nil
	}
	return a.skeletons.byBuilding[building]
}

// stage 返回一座建筑某一阶段的几何；没登记的一态退回夯土台（foundation）。
func (a *buildingAssets) stage(building, stage string) (*buildingStageGeo, error) {
	byStage, ok := a.stages[building]
	if !ok {
		return nil, fmt.Errorf("render: 没有建筑 %s", building)
	}
	if geo, ok := byStage[stage]; ok {
		return geo, nil
	}
	if geo, ok := byStage["foundation"]; ok {
		return geo, nil
	}
	return nil, fmt.Errorf("render: 建筑 %s 没有 %s 态也没有地基", building, stage)
}

// buildBuildingAssets 从清单 + 已装载的 GLB 组装建筑几何库（装载器与测试共用）。
func buildBuildingAssets(index *assets.BuildingsIndex, glbs map[string]*assets.GLB) (*buildingAssets, error) {
	out := &buildingAssets{stages: make(map[string]map[string]*buildingStageGeo, len(index.Buildings))}
	for name, building := range index.Buildings {
		byStage := make(map[string]*buildingStageGeo, len(building.Stages))
		for stage, rec := range building.Stages {
			glb, ok := glbs[rec.File]
			if !ok {
				return nil, fmt.Errorf("render: 建筑 %s 的 %s 未装载（%s）", name, stage, rec.File)
			}
			geo := &buildingStageGeo{}
			partOf := func(key string) (*buildingPart, error) {
				spec, ok := rec.Parts[key]
				if !ok {
					return nil, nil
				}
				node := glb.Nodes[spec.Node]
				if node == nil {
					return nil, fmt.Errorf("render: %s 没有 %s 节点", rec.File, spec.Node)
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
			var err error
			if geo.body, err = partOf("body"); err != nil {
				return nil, err
			}
			if geo.shadow, err = partOf("shadow"); err != nil {
				return nil, err
			}
			if geo.doorGlow, err = partOf("doorGlow"); err != nil {
				return nil, err
			}
			if geo.flame, err = partOf("flame"); err != nil {
				return nil, err
			}
			if geo.glow, err = partOf("glow"); err != nil {
				return nil, err
			}
			if geo.smoke, err = partOf("smoke"); err != nil {
				return nil, err
			}
			if spec, ok := rec.Parts["flame"]; ok && spec.At != nil {
				geo.flameAt = [3]float64{spec.At.X, spec.At.Y, spec.At.Z}
			}
			if spec, ok := rec.Parts["smoke"]; ok && spec.At != nil {
				geo.smokeAt = [3]float64{spec.At.X, spec.At.Y, spec.At.Z}
			}
			for _, spec := range rec.Flags {
				node := glb.Nodes[spec.Node]
				if node == nil {
					return nil, fmt.Errorf("render: %s 没有旗帜节点 %s", rec.File, spec.Node)
				}
				flag := buildingFlag{part: buildingPart{
					pos:    node.Attributes["POSITION"].Values,
					colors: node.Attributes["COLOR_0"].Values,
					flex:   node.Attributes["_FLAGFLEX"].Values,
				}}
				if spec.Anchor != nil {
					flag.anchor = [2]float64{spec.Anchor.X, spec.Anchor.Z}
				}
				if spec.Yaw != nil {
					flag.yaw = *spec.Yaw
				}
				geo.flags = append(geo.flags, flag)
			}
			geo.trees = append(geo.trees, rec.Trees...)
			byStage[stage] = geo
		}
		out.stages[name] = byStage
	}
	return out, nil
}

// buildingBatch 是全场建筑按通道合并的几何（每通道一个 draw）。
// buildingBatch 是全场建筑按通道合并的几何（每通道一个 draw）。
// yaw / flameBase 是逐顶点流：合并批次把几何烘成世界坐标，风摆 / 火焰摇曳沿
// 局部轴动，shader 靠 yaw 转回世界、火根当呼吸的缩放中心。
type buildingBatch struct {
	// 成品本体（静态合批）。
	bodyPos, bodyColors []float32
	bodyFlex            []float32 // _FLAGFLEX（帐篷门帘的摆动柔度）
	bodyYaw             []float32
	// 未建成本体（地基 / 骨架）：一抖一抖，逐顶点带站点原点 / 相位（shakeWGSL）。
	shakePos, shakeColors []float32
	shakeFlex             []float32
	shakeYaw              []float32
	shakeCenter           []float32
	shakePhase            []float32
	shadowPos             []float32
	doorPos, doorColors   []float32
	flamePos              []float32
	flameH, flameCore     []float32
	flameBase             []float32 // 火根（呼吸的缩放中心）
	flameYaw              []float32
	glowPos, glowColors4  []float32
	flagPos, flagColors   []float32
	flagFlex              []float32
	flagYaw               []float32
	// 烟柱逐串（每串自己的浓淡 uniform，per-draw）。
	smokeColumns []smokeColumn
}

// smokeColumn 是一串烟：哪座工地的哪一串（火根锚 + 朝向 + 停 / 放）。
type smokeColumn struct {
	Key      string // 站点身份（tileKey）：浓淡运行态按它记
	Building string
	At       [3]float64 // 世界锚（火根）
	Yaw      float64
	Playing  bool
}

// buildSiteBatch 把全部工地的几何摆到世界并按通道合并。
func (a *buildingAssets) buildSiteBatch(sites []game.SiteOnIsland) (*buildingBatch, []sim.TreePlacement, []haloSpot, error) {
	batch := &buildingBatch{}
	var yardTrees []sim.TreePlacement
	var haloSpots []haloSpot
	for _, site := range sites {
		geo, err := a.stage(site.Building, site.Stage)
		if err != nil {
			return nil, nil, nil, err
		}
		center := sim.TileCenter(site.Coord.Col, site.Coord.Row)
		yaw := sim.FacingYaw(sim.FacingAt(site.Coord, site.Building))
		if site.Annex != nil {
			yaw = sim.AnnexYawAt(site.Coord, *site.Annex)
		}
		place := newSiteTransform(center.X, center.Z, yaw)

		if site.Stage == "finished" {
			place.append(&batch.bodyPos, &batch.bodyColors, &batch.bodyFlex, geo.body)
			appendYaw(&batch.bodyYaw, yaw, geo.body)
		} else if rig := a.skeletonRigOf(site.Building); rig != nil && site.Working {
			// 施工骨架（P9.2）：动工后让位给动画，逐骨按进度姿态合批（TS sceneSites rig 路径）；
			// 等人到岗（!Working）仍走下面的静态两档——进度 0 时骨架全隐形，静态地基顶着。
			appendSkeleton(batch, rig, site, place, yaw, &yardTrees, &haloSpots)
		} else {
			// 未建成：合进抖动批次（相位按「格子 + 建筑」定值，不同建筑不同步）
			place.append(&batch.shakePos, &batch.shakeColors, &batch.shakeFlex, geo.body)
			appendYaw(&batch.shakeYaw, yaw, geo.body)
			phase := sim.HashUnit(sim.MixSeed(uint32(site.Coord.Col), uint32(site.Coord.Row)), sim.Fnv1a(site.Building)) * 2 * math.Pi
			for vertex := 0; vertex < len(geo.body.pos)/3; vertex++ {
				batch.shakeCenter = append(batch.shakeCenter, float32(center.X), 0, float32(center.Z))
				batch.shakePhase = append(batch.shakePhase, float32(phase))
			}
		}
		place.append(&batch.shadowPos, nil, nil, geo.shadow)
		place.append(&batch.doorPos, &batch.doorColors, nil, geo.doorGlow)
		place.append(&batch.glowPos, nil, nil, geo.glow)
		// glow 的颜色是 VEC4（含 alpha），单独收
		if geo.glow != nil {
			batch.glowColors4 = append(batch.glowColors4, geo.glow.colors4...)
		}
		// 火苗 / 烟：部件本身在原点，落点锚（flameAt / smokeAt）先平移再进组变换
		if geo.flame != nil {
			off := newSiteTransform(geo.flameAt[0], geo.flameAt[2], 0)
			moved := off.applyPart(geo.flame)
			place.append(&batch.flamePos, nil, nil, &moved)
			batch.flameH = append(batch.flameH, geo.flame.flameH...)
			batch.flameCore = append(batch.flameCore, geo.flame.flameCore...)
			// 火根 = 落点锚摆到世界（呼吸绕它缩放）
			baseX := center.X + rotateX(geo.flameAt[0], geo.flameAt[2], yaw)
			baseY := geo.flameAt[1]
			baseZ := center.Z + rotateZ(geo.flameAt[0], geo.flameAt[2], yaw)
			for vertex := 0; vertex < len(geo.flame.pos)/3; vertex++ {
				batch.flameBase = append(batch.flameBase, float32(baseX), float32(baseY), float32(baseZ))
			}
			appendYaw(&batch.flameYaw, yaw, geo.flame)
			// 光晕贴片（P4.8）：摆在火根上方
			haloSpots = append(haloSpots, haloSpot{x: baseX, y: baseY + haloLift, z: baseZ})
		}
		if geo.smoke != nil {
			batch.smokeColumns = append(batch.smokeColumns, smokeColumn{
				Key:      sim.TileKey(site.Coord),
				Building: site.Building,
				At: [3]float64{
					center.X + rotateX(geo.smokeAt[0], geo.smokeAt[2], yaw),
					geo.smokeAt[1],
					center.Z + rotateZ(geo.smokeAt[0], geo.smokeAt[2], yaw),
				},
				Yaw:     yaw,
				Playing: !site.Paused,
			})
		}
		// 旗帜：组内 anchor + yaw（旋转合成 = 站点角 + 旗角，平移 = 旋转后的 anchor）
		for _, flag := range geo.flags {
			flagYaw := yaw + flag.yaw
			flagPlace := newSiteTransform(
				center.X+rotateX(flag.anchor[0], flag.anchor[1], yaw),
				center.Z+rotateZ(flag.anchor[0], flag.anchor[1], yaw),
				flagYaw)
			flagPlace.append(&batch.flagPos, &batch.flagColors, &batch.flagFlex, &flag.part)
			appendYaw(&batch.flagYaw, flagYaw, &flag.part)
		}
		// 院内装饰树并进树批次（世界坐标，倾斜向量也跟着转）。
		// v0.4.0 treeModel 修正对齐：树的自转是数学向、挂载转角是 three.js 的 rotation.y，
		// 反向叠同一个转角（整体 -yaw 约定；旧公式 +yaw 是 TS 已修的病）。
		for _, tree := range geo.trees {
			yardTrees = append(yardTrees, treeToWorld(tree, center.X, center.Z, yaw))
		}
	}
	return batch, yardTrees, haloSpots, nil
}

// siteTransform 是「绕原点转 yaw、再平移 (x, z)」的世界摆位。
type siteTransform struct {
	x, z float64
	cos  float64
	sin  float64
}

func newSiteTransform(x, z, yaw float64) siteTransform {
	return siteTransform{x: x, z: z, cos: math.Cos(yaw), sin: math.Sin(yaw)}
}

func rotateX(x, z float64, yaw float64) float64 { return x*math.Cos(yaw) - z*math.Sin(yaw) }
func rotateZ(x, z float64, yaw float64) float64 { return x*math.Sin(yaw) + z*math.Cos(yaw) }

// treeToWorld 院树局部 → 世界（TS treeModel v0.4.0 的挂载约定）：
// 位置与倾斜向量按 **-yaw** 转（树的自转是数学向、挂载转角是 three.js 的 rotation.y，
// 反向叠同一个转角），树自转也减挂角。与旗帜的 +yaw 约定相反——
// 这是 TS v0.4.0 修的病（旧公式 +yaw），对齐后别改回去。
func treeToWorld(tree assets.TreeItem, centerX, centerZ, yaw float64) sim.TreePlacement {
	cosY, sinY := math.Cos(yaw), math.Sin(yaw)
	return sim.TreePlacement{
		X:     centerX + tree.X*cosY + tree.Z*sinY,
		Z:     centerZ - tree.X*sinY + tree.Z*cosY,
		Scale: tree.Scale, Yaw: tree.Yaw - yaw,
		Tone: tree.Tone, Variant: tree.Variant,
		BendX:     tree.BendX*cosY + tree.BendZ*sinY,
		BendZ:     -tree.BendX*sinY + tree.BendZ*cosY,
		SwayPhase: tree.SwayPhase, SwayAmp: tree.SwayAmp, SwayRate: tree.SwayRate,
	}
}

// applyPart 把部件顶点摆到世界（颜色不动）。
// applyFloats 把「转 yaw + 平移」应用到一串顶点（骨姿态后的世界摆位）。
func (t siteTransform) applyFloats(verts []float32) []float32 {
	out := make([]float32, len(verts))
	for i := 0; i+2 < len(verts); i += 3 {
		x := t.x + float64(verts[i])*t.cos - float64(verts[i+2])*t.sin
		z := t.z + float64(verts[i])*t.sin + float64(verts[i+2])*t.cos
		out[i] = float32(x)
		out[i+1] = verts[i+1]
		out[i+2] = float32(z)
	}
	return out
}

// applyPoint 把「转 yaw + 平移」应用到一个 x/z 点（flameAt / smokeAt / 树点）。
func (t siteTransform) applyPoint(x, z float64) (float64, float64) {
	return t.x + x*t.cos - z*t.sin, t.z + x*t.sin + z*t.cos
}

func (t siteTransform) applyPart(part *buildingPart) buildingPart {
	moved := buildingPart{
		colors:    part.colors,
		colors4:   part.colors4,
		flex:      part.flex,
		flameH:    part.flameH,
		flameCore: part.flameCore,
		smokeT:    part.smokeT,
	}
	moved.pos = make([]float32, 0, len(part.pos))
	for index := 0; index < len(part.pos); index += 3 {
		x := float64(part.pos[index])
		z := float64(part.pos[index+2])
		moved.pos = append(moved.pos,
			float32(t.x+x*t.cos-z*t.sin),
			part.pos[index+1],
			float32(t.z+x*t.sin+z*t.cos))
	}
	return moved
}

// append 把一个部件摆到世界并追加进通道缓冲（颜色对 now == next 的静态色）。
// flex 不为 nil 时一并收 _FLAGFLEX（门帘 / 旗帜的摆动柔度）。
func (t siteTransform) append(pos, colors, flex *[]float32, part *buildingPart) {
	if part == nil {
		return
	}
	moved := t.applyPart(part)
	*pos = append(*pos, moved.pos...)
	if colors != nil && moved.colors != nil {
		*colors = append(*colors, moved.colors...)
	}
	if flex != nil {
		// 柔度流必须与顶点数等长：缺 _FLAGFLEX 的部件补零（不摆），
		// 短一截会让后面的逐顶点流整体错位（实机「几何花掉」的根源）。
		if moved.flex != nil {
			*flex = append(*flex, moved.flex...)
		} else {
			for vertex := 0; vertex < len(moved.pos)/3; vertex++ {
				*flex = append(*flex, 0)
			}
		}
	}
}

// appendYaw 给一个部件的每个顶点写同一份朝向（风摆 / 火焰摇曳的位移转向用）。
func appendYaw(dst *[]float32, yaw float64, part *buildingPart) {
	if part == nil {
		return
	}
	for vertex := 0; vertex < len(part.pos)/3; vertex++ {
		*dst = append(*dst, float32(yaw))
	}
}
