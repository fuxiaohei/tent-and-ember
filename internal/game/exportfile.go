// exportfile.go（TS src/game/saveFile.ts downloadSave 的文件名/内容形态 1:1）：
// 导出存档 JSON 的文件名 `tent-and-ember-<槽名>-<地图名>.json`，地图名清洗后缀空回 'save'。
// D1（P9.0，2026-12-18 用户拍板 A 跟随上游）：上游 0.4.15 起项目标识统一 tent-and-ember
// （存储键/存档目录/导出文件名同批换代，见 savestore.go；旧 tiny-town/* 标识不再兼容、不做迁移）。
package game

import (
	"bytes"
	"encoding/json"
	"strings"
	"unicode"

	"tiny-town-go/internal/sim"
)

// ExportFileName 是导出存档 JSON 的下载文件名（TS `tent-and-ember-${slot}-${name}.json`）。
func ExportFileName(slot SaveSlot, name string) string {
	return "tent-and-ember-" + string(slot) + "-" + cleanExportName(name) + ".json"
}

// ExportJSON 是导出存档 JSON 的内容形态（TS downloadSave 的 JSON.stringify(save, null, 2)）：
// 在 SerializeSave 紧凑输出上按 token 加两格缩进（键序不变，去空白后与 SerializeSave 逐字节同）。
func ExportJSON(save sim.GameSave) []byte {
	compact := []byte(sim.SerializeSave(save))
	var buf bytes.Buffer
	if err := json.Indent(&buf, compact, "", "  "); err != nil {
		return compact // Indent 只在 compact 非法时失败；SerializeSave 输出恒合法，退紧凑不崩
	}
	return buf.Bytes()
}

// cleanExportName 对齐 JS：`save.name.trim().replace(/[\\/:*?"<>|\s]+/g, '-') || 'save'`。
// 先 trim 再替换（顺序影响结果，如 " /x " → "-x" 而非 "-x-"）；连续分隔串并成一个 '-'；
// 结果为空串回 'save'。JS 的 \s 含 \ufeff，故 jsSpace 补上（Go unicode.IsSpace 不含）。
func cleanExportName(name string) string {
	trimmed := strings.TrimFunc(name, jsSpace)
	var b strings.Builder
	prevSep := false
	for _, r := range trimmed {
		if jsSpace(r) || strings.ContainsRune(`\/:*?"<>|`, r) {
			if !prevSep {
				b.WriteByte('-')
				prevSep = true
			}
			continue
		}
		prevSep = false
		b.WriteRune(r)
	}
	if out := b.String(); out != "" {
		return out
	}
	return "save"
}

// jsSpace 是 JS 正则 \s 与 String.prototype.trim 的空白口径（unicode.IsSpace + \ufeff）。
func jsSpace(r rune) bool { return unicode.IsSpace(r) || r == '\ufeff' }
