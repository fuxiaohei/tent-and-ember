package start

import (
	"github.com/nsgo-dev/nsgo/core"

	"tiny-town-go/internal/ui/widgets"
)

// langSelect 是语种下拉（TS ui/LangSelect + Dropdown）：5.5-1 起走共享
// widgets.LangSelect 的 .start_lang 变体（按钮撑卡片同宽、列表撑满，
// 观感与 TS .start_lang .dropdown-* 对齐）。切换即生效（持久化归 P6.3）。
func langSelect(cx *core.Scope) core.Node {
	open := core.NewSignal[bool](cx, false)
	return widgets.LangSelect(widgets.DropdownData{
		TestID:  "start-lang",
		Variant: widgets.VariantStart,
		Open:    open,
	})
}
