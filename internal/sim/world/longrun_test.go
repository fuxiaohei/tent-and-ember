package world

import (
	"crypto/sha256"
	"encoding/hex"
	"testing"

	sim "tiny-town-go/internal/sim"
)

// 30 游戏日长跑自测（P2.4 验收）：同场景两次跑出同一状态哈希；
// 且「中途存档 → 重建世界续跑」与「一口气跑完」终态一致（C3 存档连续性）。
// 不是 TS 测试镜像，是迁移验收用的确定性哨兵。

// longRunScenario 跑一局：落营地 → 伐木场 + 采石场，推 days 个游戏日（每天一 tick）。
// 返回终态存档的 sha256（JSON 形状已由 save_test 保证确定性）。
func longRunScenario(t *testing.T, seed uint32, days int, restore *sim.GameSave) string {
	t.Helper()
	var options GameWorldOptions
	if restore != nil {
		options = GameWorldOptions{Frame: sim.GridFrame, Save: restore}
	} else {
		s := seed
		options = GameWorldOptions{Frame: sim.GridFrame, Seed: &s}
	}
	w := CreateGameWorld(options)
	if restore == nil {
		PlaceCamp(w, nil)
		for _, building := range []string{"lumber-camp", "quarry"} {
			spot, ok := FreeSpot(w.View(), building)
			if !ok {
				t.Fatalf("seed %d: 挑不出 %s 落点", seed, building)
			}
			w.Input.Place = &sim.PlaceRequest{Building: building, Coord: spot}
			w.Tick()
			AdvanceBy(w, sim.TotalGameSecondsOf(building))
		}
	}
	for day := 0; day < days; day++ {
		AdvanceBy(w, sim.DayGameSeconds)
	}
	sum := sha256.Sum256([]byte(sim.SerializeSave(w.Save())))
	return hex.EncodeToString(sum[:])
}

func TestLongRunDeterministic(t *testing.T) {
	for _, seed := range []uint32{7, 20261113} {
		first := longRunScenario(t, seed, 30, nil)
		second := longRunScenario(t, seed, 30, nil)
		if first != second {
			t.Fatalf("seed %d: 两次 30 日长跑状态哈希不一致：%s ≠ %s", seed, first, second)
		}
	}
}

func TestLongRunSaveContinuity(t *testing.T) {
	for _, seed := range []uint32{7, 20261113} {
		straight := longRunScenario(t, seed, 30, nil)

		// 中途存档：跑到第 15 天落盘，再重建世界续 15 天
		s := seed
		w := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Seed: &s})
		PlaceCamp(w, nil)
		for _, building := range []string{"lumber-camp", "quarry"} {
			spot, ok := FreeSpot(w.View(), building)
			if !ok {
				t.Fatalf("seed %d: 挑不出 %s 落点", seed, building)
			}
			w.Input.Place = &sim.PlaceRequest{Building: building, Coord: spot}
			w.Tick()
			AdvanceBy(w, sim.TotalGameSecondsOf(building))
		}
		for day := 0; day < 15; day++ {
			AdvanceBy(w, sim.DayGameSeconds)
		}
		save := w.Save()
		resumed := longRunScenario(t, seed, 15, &save)

		if straight != resumed {
			t.Fatalf("seed %d: 存档续跑与直跑终态不一致：%s ≠ %s", seed, straight, resumed)
		}
	}
}
