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
