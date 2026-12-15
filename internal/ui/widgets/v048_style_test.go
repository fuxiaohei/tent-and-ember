package widgets

import (
	"testing"

	"github.com/nsgo-dev/nsgo/core"

	"tiny-town-go/internal/ui/i18n"
)

func TestV048SaveSlotZhPadding(t *testing.T) {
	before := i18n.Current()
	defer i18n.SetLang(before)
	i18n.SetLang(i18n.LangEN)
	en := SaveSlotBtn("x", func() string { return "Load" }, "", true, false, func() {}).(core.View).StyleFunc()
	i18n.SetLang(i18n.LangZhCN)
	zh := SaveSlotBtn("x", func() string { return "载入" }, "", true, false, func() {}).(core.View).StyleFunc()
	if en.Padding.Top != 6 || en.Padding.Bottom != 6 {
		t.Errorf("英文槽按钮内距 = %+v", en.Padding)
	}
	if zh.Padding.Top != 8 || zh.Padding.Bottom != 4 || zh.Padding.Left != 14 || zh.Padding.Right != 14 {
		t.Errorf("中文槽按钮内距 = %+v", zh.Padding)
	}
}
