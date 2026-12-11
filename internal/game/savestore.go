// savestore.go（TS src/game/saveStore 1:1 的槽位语义，5.2 最小可用）：
// 存档两个槽 —— 手动槽被 Save 随时覆盖，自动槽只归每日自动存档。
// 解析 / 序列化在 sim.ParseSave / sim.SerializeSave，这里只管读写；
// 没有 / 坏了都当空槽。
//
// 与 TS 的载体差：localStorage → 用户配置目录的 JSON 文件
// （`os.UserConfigDir()/tiny-town/save-<slot>.json`，TINY_TOWN_SAVE_DIR 覆盖）。
// 版本化 / 旧档迁移 / 导出语义归 P6.2。
package game

import (
	"os"
	"path/filepath"

	"tiny-town-go/internal/sim"
)

// SaveSlot 是槽位 id（TS 'manual' | 'auto'）。
type SaveSlot string

const (
	SlotManual SaveSlot = "manual" // 手动存档：Save 覆盖
	SlotAuto   SaveSlot = "auto"   // 自动存档：只归每日自动存档
)

// saveDir 是存档目录；TINY_TOWN_SAVE_DIR 覆盖（测试）。
func saveDir() string {
	if dir := os.Getenv("TINY_TOWN_SAVE_DIR"); dir != "" {
		return dir
	}
	base, err := os.UserConfigDir()
	if err != nil {
		return "tiny-town-save" // 没有用户目录时退当前目录（读写失败当空槽，不崩）
	}
	return filepath.Join(base, "tiny-town")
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
