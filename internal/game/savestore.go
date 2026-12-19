// savestore.go（TS src/game/saveStore 1:1 的槽位语义，5.2 最小可用 → 6.2 补全三槽）：
// 存档三个槽 —— 两个手动槽跟着 seed 走（同 seed 覆盖同槽），自动槽只归每日自动存档。
// 解析 / 序列化在 sim.ParseSave / sim.SerializeSave，这里只管读写；
// 没有 / 坏了都当空槽。
//
// 与 TS 的载体差：localStorage 'tent-and-ember/save/<slot>' → 用户配置目录的 JSON 文件
// （`os.UserConfigDir()/tent-and-ember/save-<slot>.json`，TINY_TOWN_SAVE_DIR 覆盖）。
// D1（P9.0，2026-12-18 A 跟随上游）：上游 0.4.15 起项目标识统一 tent-and-ember，
// 旧 `tiny-town/*` 键与目录不再兼容、不做迁移（游戏未发布）。
// 版本化 / 导出语义见 exportfile.go（P6.2 起）。
package game

import (
	"os"
	"path/filepath"

	"tiny-town-go/internal/sim"
)

// SaveSlot 是槽位 id（TS 'manual' | 'manual2' | 'auto'）。
type SaveSlot string

const (
	SlotManual  SaveSlot = "manual"  // 手动存档 1：WriteManualSave 按 seed 归槽
	SlotManual2 SaveSlot = "manual2" // 手动存档 2：同上
	SlotAuto    SaveSlot = "auto"    // 自动存档：只归每日自动存档
)

// SaveSlots 是载入列表的行序（TS SAVE_SLOTS）。
var SaveSlots = []SaveSlot{SlotManual, SlotManual2, SlotAuto}

// saveDir 是存档目录；TINY_TOWN_SAVE_DIR 覆盖（测试）。
func saveDir() string {
	if dir := os.Getenv("TINY_TOWN_SAVE_DIR"); dir != "" {
		return dir
	}
	base, err := os.UserConfigDir()
	if err != nil {
		return "tent-and-ember-save" // 没有用户目录时退当前目录（读写失败当空槽，不崩）
	}
	return filepath.Join(base, "tent-and-ember")
}

func savePath(slot SaveSlot) string {
	return filepath.Join(saveDir(), "save-"+string(slot)+".json")
}

// ReadSave 读槽；没有 / 坏了都返回 false（当空槽）。
func ReadSave(slot SaveSlot) (sim.GameSave, bool) {
	raw, err := os.ReadFile(savePath(slot))
	if err != nil {
		return sim.GameSave{}, false
	}
	return sim.ParseSave(string(raw))
}

// WriteSave 写槽；失败（盘不可用）返回 false。
func WriteSave(slot SaveSlot, save sim.GameSave) bool {
	if err := os.MkdirAll(saveDir(), 0o755); err != nil {
		return false
	}
	return os.WriteFile(savePath(slot), []byte(sim.SerializeSave(save)), 0o644) == nil
}

// ReadSaves 三个槽各读一份（载入列表用，TS readSaves）。
func ReadSaves() map[SaveSlot]*sim.GameSave {
	out := map[SaveSlot]*sim.GameSave{}
	for _, slot := range SaveSlots {
		if save, ok := ReadSave(slot); ok {
			s := save
			out[slot] = &s
		}
	}
	return out
}

// ManualSlotFor 手动存档归哪个槽（TS core/save manualSlotFor 1:1）：
// 槽跟着 seed 走 —— 同 seed 覆盖同槽；没有同 seed 就补空槽；
// 两个手动槽都占着就覆盖游戏时刻更早的那个。
func ManualSlotFor(save sim.GameSave, manual, manual2 *sim.GameSave) SaveSlot {
	if manual != nil && manual.Seed == save.Seed {
		return SlotManual
	}
	if manual2 != nil && manual2.Seed == save.Seed {
		return SlotManual2
	}
	if manual == nil {
		return SlotManual
	}
	if manual2 == nil {
		return SlotManual2
	}
	if manual.Seconds <= manual2.Seconds {
		return SlotManual
	}
	return SlotManual2
}

// WriteManualSave 手动存档：按 seed 归槽写（TS writeManualSave）。
func WriteManualSave(save sim.GameSave) (SaveSlot, bool) {
	saves := ReadSaves()
	slot := ManualSlotFor(save, saves[SlotManual], saves[SlotManual2])
	return slot, WriteSave(slot, save)
}
