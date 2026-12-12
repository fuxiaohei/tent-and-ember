package widgets

import (
	"github.com/nsgo-dev/nsgo/core"

	"tiny-town-go/internal/ui/i18n"
)

// 语种下拉（TS ui/LangSelect 33 行）：时间栏（compact）与启动页（.start_lang
// 加宽变体）共用。选项是语种自称（不翻译），切换即生效（持久化归 P6.3）。
//
// TS 只是 Dropdown 的薄包装（固定 Globe 图标 + 语种自称；label = strings.lang.label），
// Go 同款：调用方给 Open/OnToggle/变体样式，Options 与回调在这里定死。

// LangSelect 是语种下拉：Compact 是时间栏图标态；ToggleStyle/ListStyle 是
// 启动页 .start_lang 变体（按钮撑卡片同宽、列表撑满）。
func LangSelect(d DropdownData) core.Node {
	options := make([]Option, 0, len(i18n.Langs))
	for _, lang := range i18n.Langs {
		lang := lang
		options = append(options, Option{
			Key:   string(lang),
			Icon:  "Globe",
			Title: func() string { return i18n.LangNames[lang] },
		})
	}
	d.Options = options
	d.Current = func() string { return string(i18n.Current()) }
	if d.Label == nil {
		d.Label = func() string { return i18n.T().Lang.Label }
	}
	return Dropdown(d, func(key string) { i18n.SetLang(i18n.Lang(key)) })
}
