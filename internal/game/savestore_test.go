package game

import (
	"os"
	"testing"

	"tiny-town-go/internal/sim"
)

// TestSaveStoreRoundtrip：写 → 读回原值；空槽 / 坏档都当没有。
func TestSaveStoreRoundtrip(t *testing.T) {
	t.Setenv("TINY_TOWN_SAVE_DIR", t.TempDir())

	if _, ok := ReadSave(SlotManual); ok {
		t.Fatal("空目录不该读出存档")
	}

	terrain := sim.TerrainKind("lake")
	want := sim.GameSave{
		Version: 1,
		Seed:    42,
		Name:    "Test Hollow",
		Terrain: &terrain,
		Seconds: 1234.5,
	}
	if !WriteSave(SlotManual, want) {
		t.Fatal("写手动槽失败")
	}
	got, ok := ReadSave(SlotManual)
	if !ok {
		t.Fatal("写完读不回")
	}
	if got.Seed != want.Seed || got.Name != want.Name || got.Seconds != want.Seconds {
		t.Errorf("读回不一致：%+v", got)
	}
	if got.Terrain == nil || *got.Terrain != "lake" {
		t.Errorf("地形档没读回：%v", got.Terrain)
	}

	// 坏档当空槽
	if err := os.WriteFile(savePath(SlotAuto), []byte("{broken"), 0o644); err != nil {
		t.Fatal(err)
	}
	if _, ok := ReadSave(SlotAuto); ok {
		t.Error("坏档不该读出存档")
	}

	// 两槽互不干扰
	if _, ok := ReadSave(SlotManual); !ok {
		t.Error("自动槽坏了不该影响手动槽")
	}
}

// TestManualSlotFor 是归槽五分支（TS core/save manualSlotFor 1:1）：
// 同 seed 覆盖同槽 → 无同 seed 补空槽 → 都占着覆盖时刻更早的。
func TestManualSlotFor(t *testing.T) {
	save := func(seed uint32, seconds float64) *sim.GameSave {
		return &sim.GameSave{Version: 1, Seed: seed, Seconds: seconds}
	}
	cases := []struct {
		name            string
		cur, manual, m2 *sim.GameSave
		want            SaveSlot
	}{
		{"同 seed 覆盖 manual", save(1, 100), save(1, 50), save(2, 50), SlotManual},
		{"同 seed 覆盖 manual2", save(2, 100), save(1, 50), save(2, 50), SlotManual2},
		{"manual 空补 manual", save(3, 100), nil, save(2, 50), SlotManual},
		{"manual2 空补 manual2", save(3, 100), save(1, 50), nil, SlotManual2},
		{"都占着覆盖更早：manual 早", save(3, 100), save(1, 50), save(2, 80), SlotManual},
		{"都占着覆盖更早：manual2 早", save(3, 100), save(1, 80), save(2, 50), SlotManual2},
	}
	for _, c := range cases {
		if got := ManualSlotFor(*c.cur, c.manual, c.m2); got != c.want {
			t.Errorf("%s：归槽 %s，期望 %s", c.name, got, c.want)
		}
	}
}

// TestWriteManualSaveRoundtrip：归槽写 → 三槽读回（写 manual2 场景）。
func TestWriteManualSaveRoundtrip(t *testing.T) {
	t.Setenv("TINY_TOWN_SAVE_DIR", t.TempDir())
	// 先占 manual（seed 1）
	if slot, ok := WriteManualSave(sim.GameSave{Version: 1, Seed: 1, Seconds: 10}); !ok || slot != SlotManual {
		t.Fatalf("首存归槽 %s ok=%v", slot, ok)
	}
	// 不同 seed 补 manual2
	if slot, ok := WriteManualSave(sim.GameSave{Version: 1, Seed: 2, Seconds: 20}); !ok || slot != SlotManual2 {
		t.Fatalf("次存归槽 %s ok=%v", slot, ok)
	}
	saves := ReadSaves()
	if saves[SlotManual] == nil || saves[SlotManual].Seed != 1 || saves[SlotManual2] == nil || saves[SlotManual2].Seed != 2 {
		t.Fatalf("三槽读回不符：%+v", saves)
	}
	// 同 seed 覆盖原槽（seed 2 仍回 manual2）
	if slot, _ := WriteManualSave(sim.GameSave{Version: 1, Seed: 2, Seconds: 30}); slot != SlotManual2 {
		t.Fatalf("同 seed 应覆盖 manual2，得到 %s", slot)
	}
}
