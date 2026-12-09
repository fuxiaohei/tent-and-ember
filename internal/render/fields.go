package render

// 田地（P4.6，TS sceneFields.ts 1:1）：一格一床作物，按茬口挂 field.json 的四茬几何。
// 整场田按「本体 / 影子」两道通道各合成一块（田数与 draw call 无关）；
// 本体走 CROP_WIND 风摆（swayWGSL 变体），影子走贴地影管线。

import (
	"fmt"

	"tiny-town-go/internal/assets"
	"tiny-town-go/internal/sim"
)

// cropWind 是作物的风（TS swayMaterial 的 CROP_WIND）。
var cropWind = windShape{rate: 2.1, waves: 1.8, sway: 0.022, ripple: 0.009}

// fieldStage 一茬田的几何（本体 + 贴地影）。
type fieldStage struct {
	body, shadow *buildingPart
}

// fieldsAssets 田地套件：作物 → 四茬几何（field.json + GLB 解包）。
type fieldsAssets struct {
	byCrop map[string]map[string]fieldStage
}

// buildFieldsAssets 解田地清单（crop → stage → 部件）。
func buildFieldsAssets(index *assets.FieldsIndex, glbs map[string]*assets.GLB) (*fieldsAssets, error) {
	out := &fieldsAssets{byCrop: map[string]map[string]fieldStage{}}
	for id, field := range index.Fields {
		stages := map[string]fieldStage{}
		for stage, rec := range field.Stages {
			glb, ok := glbs[rec.File]
			if !ok {
				return nil, fmt.Errorf("田 %s 缺 %s", id, rec.File)
			}
			stages[stage] = fieldStage{
				body:   buildingPartOf(glb, rec, "body"),
				shadow: buildingPartOf(glb, rec, "shadow"),
			}
		}
		out.byCrop[field.Crop] = stages
	}
	return out, nil
}

// fieldStream 一整场田的合并流（本体 sway 四件套 + 影）。
type fieldStream struct {
	pos, colors, flex, yaw []float32
	shadowPos              []float32
}

// buildFieldStream 整场田两道通道合并（placementMatrix(x, z, 0) 同款：只平移）。
func (a *fieldsAssets) buildFieldStream(fields []sim.FarmFieldView) fieldStream {
	var out fieldStream
	for _, field := range fields {
		stages := a.byCrop[field.Crop]
		stage, ok := stages[field.Stage]
		if !ok {
			continue
		}
		center := sim.TileCenter(field.Coord.Col, field.Coord.Row)
		if stage.body != nil {
			place := newSiteTransform(center.X, center.Z, 0)
			place.append(&out.pos, &out.colors, &out.flex, stage.body)
			appendYaw(&out.yaw, 0, stage.body)
		}
		if stage.shadow != nil {
			place := newSiteTransform(center.X, center.Z, 0)
			place.append(&out.shadowPos, nil, nil, stage.shadow)
		}
	}
	return out
}
