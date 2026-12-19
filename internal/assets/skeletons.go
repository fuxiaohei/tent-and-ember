package assets

// skeletons.go 是 models/build-skeletons.json（P9.2 施工骨架，tools/export-gltf/skeletons.mjs
// 的产出）的严格类型与装载入口：建筑 → 施工动画骨架（一份 GLB：骨的部件各一个节点；骨表：
// 进场时间窗 / 旗锚点 / 树）。
//
// 骨的时间窗语义在 internal/sim 的 BuildEnter / BonePoseAt（core/buildMotion 1:1）——
// 本包只搬表；EnterRec 与 sim.BuildEnter 的 JSON 形状同构（assets 不依赖 internal 包，
// 渲染层一行转换）。按姿态摆件是渲染层的事。

import (
	"maps"
	"slices"
)

// BuildSkeletonsIndex 是 models/build-skeletons.json。
type BuildSkeletonsIndex struct {
	Version   int    `json:"version"`
	Generator string `json:"generator"`
	TSRev     string `json:"tsRev"`
	// Animations 是建筑 id → 骨架动画 id（TS 样张的 animation 登记；没登记的建筑不接骨架）。
	Animations map[string]string        `json:"animations"`
	Skeletons  map[string]BuildSkeleton `json:"skeletons"`
}

// BuildSkeleton 是一座动画骨架：GLB 文件记录 + 骨表（顺序即进场顺序）。
type BuildSkeleton struct {
	ModelFile
	Bones []BuildBoneRecord `json:"bones"`
}

// BuildBoneRecord 是一根骨（TS BuildBone + BuildEnter）：一件进场的建筑件、一面旗或一片树。
type BuildBoneRecord struct {
	// Kind 是骨的种类：parts / flag / trees。
	Kind  string        `json:"kind"`
	Enter BuildEnterRec `json:"enter"`
	// Parts 是部件通道（body/shadow/doorGlow/flame/glow/smoke）→ GLB 节点名（kind=parts）。
	Parts map[string]string `json:"parts,omitempty"`
	// FlameAt 是火苗落点（骨带 flame 部件时有；TS BuildingParts.flameAt）。
	FlameAt *Vec3 `json:"flameAt,omitempty"`
	// SmokeAt 是烟柱落点（骨带 smoke 部件时有；TS SmokeColumn.at）。
	SmokeAt *Vec3            `json:"smokeAt,omitempty"`
	Flag    *BuildFlagRecord `json:"flag,omitempty"`
	Trees   []TreeItem       `json:"trees,omitempty"`
}

// BuildFlagRecord 是一面旗骨：GLB 节点 + 插旗点与朝向（组内）。
type BuildFlagRecord struct {
	Node   string  `json:"node"`
	Anchor XZ      `json:"anchor"`
	Yaw    float64 `json:"yaw"`
}

// BuildEnterRec 是一根骨的进场时间窗（TS BuildEnter 的 JSON 形状，可选字段只在有值时出现）。
type BuildEnterRec struct {
	// Kind 是进场动作：grow / fall / lift / pop / unfurl。
	Kind string `json:"kind"`
	// At 起步时刻；Span 进场时长（都在施工进度轴 0~1 上）。
	At   float64 `json:"at"`
	Span float64 `json:"span"`
	// Until 退场时刻：被换掉 / 被拆走的件在这之后不画（拆场段的窗在 1 之后）。nil = 不退场。
	Until *float64 `json:"until,omitempty"`
	// Drop 落下的起点高度（世界单位）：fall 用，缺省 0.55。
	Drop *float64 `json:"drop,omitempty"`
	// Tilt 落下时的倾角（弧度）：落地前歪着、落定时摆正。
	Tilt *float64 `json:"tilt,omitempty"`
	// Settle 落地回弹的幅度（0~1，缺省 1）：0 是落地即停不回弹。
	Settle *float64 `json:"settle,omitempty"`
	// From 进场锚点（格心坐标）：铺开从哪儿起、弹出绕哪儿缩；没给就是件自己的中心。
	From *XZ `json:"from,omitempty"`
	// Reveal 被同一条上升的揭开线裁："below" 线下才画（帆布）、"above" 线上才画（骨架）。nil = 不裁。
	Reveal *string `json:"reveal,omitempty"`
}

// DecodeBuildSkeletons 严格解码骨架清单字节（测试与非异步路径用）。
func DecodeBuildSkeletons(path string, data []byte) (*BuildSkeletonsIndex, error) {
	s := &BuildSkeletonsIndex{}
	if err := DecodeJSON(path, data, s); err != nil {
		return nil, err
	}
	return s, nil
}

// Files 返回骨架清单里全部 GLB 记录（骨的部件节点全对账；骨表的通道映射是消费方索引）。
func (s *BuildSkeletonsIndex) Files() []FileRef {
	var out []FileRef
	for _, id := range slices.Sorted(maps.Keys(s.Skeletons)) {
		sk := s.Skeletons[id]
		prefix := []any{"skeletons", id}
		out = append(out, ref(prefix, sk.File, &sk.ModelFile, nodeRecords(prefix, sk.Parts)))
	}
	return out
}
