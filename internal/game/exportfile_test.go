package game

import "testing"

// TestExportFileName 对齐 TS saveFile.ts downloadSave 的文件名口径（P9.0 D1=A）。
func TestExportFileName(t *testing.T) {
	cases := []struct {
		slot SaveSlot
		name string
		want string
	}{
		{SlotManual, "启程之谷", "tent-and-ember-manual-启程之谷.json"},               // 中文名原样保留
		{SlotManual2, "Wind / Mill", "tent-and-ember-manual2-Wind-Mill.json"}, // 分隔串 → 单个 '-'
		{SlotAuto, "a  b", "tent-and-ember-auto-a-b.json"},                    // 连续空白并成一个 '-'
		{SlotManual, "/x", "tent-and-ember-manual--x.json"},                   // trim 后首字符分隔符照 TS 留 '-'
		{SlotManual, "  ", "tent-and-ember-manual-save.json"},                 // 空/纯空白回 'save'
		{SlotManual, "a\\b:c*d?e\"f<g>h|i", "tent-and-ember-manual-a-b-c-d-e-f-g-h-i.json"},
		{SlotAuto, "\ufeffname\ufeff", "tent-and-ember-auto-name.json"}, // JS \s 含 \ufeff
	}
	for _, c := range cases {
		if got := ExportFileName(c.slot, c.name); got != c.want {
			t.Errorf("ExportFileName(%q, %q) = %q，want %q", c.slot, c.name, got, c.want)
		}
	}
}
