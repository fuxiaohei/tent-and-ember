package assets

// skeletons_test.go：骨架骨表的内容级对拍（P9.2 review 补）——
// `build-skeletons.json` 的骨表（时间窗 / 旗锚点 / 树）由 tools/export-gltf/skeletons.mjs
// 序列化 TS `BUILD_SKELETONS` 的输出，golden 是同一份 TS 输出的另一路序列化：
// 两边逐骨 DeepEqual，序列化丢字段 / 键名错位在这里就红。GLB 几何另有 sha256 对账。

import (
	"os"
	"path/filepath"
	"reflect"
	"testing"
)

func TestBuildSkeletonsMatchGolden(t *testing.T) {
	goldenPath := filepath.Join("..", "..", "testdata", "golden", "models", "build-skeletons-bones.json")
	data, err := os.ReadFile(goldenPath)
	if err != nil {
		t.Fatalf("读 golden：%v", err)
	}
	var golden struct {
		Version    int               `json:"version"`
		Generator  string            `json:"generator"`
		TSRev      string            `json:"tsRev"`
		Animations map[string]string `json:"animations"`
		Skeletons  map[string]struct {
			Bones []BuildBoneRecord `json:"bones"`
		} `json:"skeletons"`
	}
	if err := DecodeJSON("build-skeletons-bones.json", data, &golden); err != nil {
		t.Fatalf("解 golden：%v", err)
	}
	indexData, err := os.ReadFile(filepath.Join(modelsDir, "build-skeletons.json"))
	if err != nil {
		t.Fatalf("读骨架清单：%v", err)
	}
	index, err := DecodeBuildSkeletons("models/build-skeletons.json", indexData)
	if err != nil {
		t.Fatalf("解骨架清单：%v", err)
	}
	if !reflect.DeepEqual(index.Animations, golden.Animations) {
		t.Errorf("建筑→动画映射与 golden 不一致：got %v want %v", index.Animations, golden.Animations)
	}
	if len(index.Skeletons) != len(golden.Skeletons) {
		t.Fatalf("骨架座数 = %d，golden %d", len(index.Skeletons), len(golden.Skeletons))
	}
	for id, want := range golden.Skeletons {
		got, ok := index.Skeletons[id]
		if !ok {
			t.Errorf("缺骨架 %s", id)
			continue
		}
		if !reflect.DeepEqual(got.Bones, want.Bones) {
			t.Errorf("骨架 %s 骨表与 golden 不一致（%d vs %d 骨）", id, len(got.Bones), len(want.Bones))
			for i := range got.Bones {
				if i >= len(want.Bones) || !reflect.DeepEqual(got.Bones[i], want.Bones[i]) {
					t.Errorf("  首个不一致骨 #%d：\n    got  %+v\n    want %+v", i, got.Bones[i], want.Bones[min(i, len(want.Bones)-1)])
					break
				}
			}
		}
	}
}
