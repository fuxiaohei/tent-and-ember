package render

import (
	"encoding/json"
	"math"
	"os"
	"path/filepath"
	"testing"
)

// TestVillagerPoses 姿态对拍 TS 骨骼树关节世界坐标（240 case：6 种子 × 10 动作 × 4 秒（v0.4.8 加 clay 挖黏土））。
// 姿态表、欧拉 XYZ 组合、pivot 累积与体型缩放哪一环错都会在这里翻车。
// 基准 = scripts/villager-poses.mjs（TS mountVillager 权威语义）。
func TestVillagerPoses(t *testing.T) {
	assets := loadVillagerTest(t)

	raw, err := os.ReadFile(filepath.Join("..", "..", "testdata", "golden", "render", "villager-poses.json"))
	if err != nil {
		t.Fatalf("读 villager-poses.json：%v", err)
	}
	var golden struct {
		Cases []struct {
			Seed    uint32                `json:"seed"`
			Action  string                `json:"action"`
			Seconds float64               `json:"seconds"`
			Yaw     float64               `json:"yaw"`
			At      [2]float64            `json:"at"`
			Joints  map[string][3]float64 `json:"joints"`
		} `json:"cases"`
	}
	if err := json.Unmarshal(raw, &golden); err != nil {
		t.Fatalf("解析 golden：%v", err)
	}
	if len(golden.Cases) != 240 {
		t.Fatalf("golden case %d，期望 240（10 动作 × 6 种子 × 4 秒）", len(golden.Cases))
	}

	const tol = 1e-5 // 世界单位（TS float64 → float32 烘焙链的 ulp 级误差远小于此）
	worst := 0.0
	for _, entry := range golden.Cases {
		figure, err := assets.assemble(entry.Seed)
		if err != nil {
			t.Fatalf("seed=%d 拼装：%v", entry.Seed, err)
		}
		pose := villagerPoseOf(entry.Action, entry.Seconds)
		xforms := figure.jointWorld(pose, entry.At, entry.Yaw)
		for i, bone := range figure.bones {
			want, ok := entry.Joints[bone.name]
			if !ok {
				t.Fatalf("seed=%d %s %.1fs 缺骨头 %s", entry.Seed, entry.Action, entry.Seconds, bone.name)
			}
			got := xforms[i].t
			for axis := 0; axis < 3; axis++ {
				diff := math.Abs(got[axis] - want[axis])
				if diff > worst {
					worst = diff
				}
				if diff > tol {
					t.Fatalf("seed=%d %s %.1fs 骨 %s 轴 %d：%g，期望 %g（差 %g）",
						entry.Seed, entry.Action, entry.Seconds, bone.name, axis, got[axis], want[axis], diff)
				}
			}
		}
	}
	t.Logf("240 case 逐关节对拍，最大偏差 %.3g 世界单位", worst)
}
