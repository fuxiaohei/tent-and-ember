package start

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"

	"tiny-town-go/internal/ui/i18n"
)

func TestV048StartBrandPage(t *testing.T) {
	app := nsgotest.Start(t, func(cx *core.Scope) core.Node {
		i18n.Bind(cx)
		return core.View{
			Style: core.Style{FlexGrow: 1, Position: core.Relative, Background: core.RGB(0xeaeaea)},
			Children: []core.Node{Page(cx, nil, Hooks{
				Build:   func(*core.Scope, Round, GameHooks) core.Node { return core.View{} },
				Settled: func() bool { return true },
			})},
		}
	}, nsgotest.Size(1440, 900))
	app.Settle()
	all := strings.Join(app.Texts(), "|")
	tr := i18n.T()
	for _, need := range []string{tr.Start.Subtitle, tr.Start.Tagline, tr.Start.Copyright} {
		if !strings.Contains(all, need) {
			t.Errorf("启动页缺品牌文案 %q：%s", need, all)
		}
	}
	if strings.Contains(all, "Tiny Town") {
		t.Errorf("启动页仍出现旧展示名：%s", all)
	}
	if app.Find("id:start-subtitle").Text != "帐篷与篝火" {
		t.Errorf("副标题 = %q（应固定中文）", app.Find("id:start-subtitle").Text)
	}
	// 背景资源文件是 v0.4.16 夜晚实景（297KB 级；v0.4.8 黄昏 74KB 已换）
	bg, err := os.ReadFile(filepath.Join("..", "..", "..", "cmd", "tiny-town", "resources", "start-bg.webp"))
	if err != nil || len(bg) == 0 || len(bg) < 200_000 || len(bg) > 500_000 {
		t.Errorf("start-bg.webp 不是新实景：err=%v size=%d", err, len(bg))
	}
	// Logo 文案与品牌色（SVG 烘焙产物）
	logo, err := os.ReadFile(filepath.Join("logo.svg"))
	if err != nil {
		t.Fatalf("读 logo.svg：%v", err)
	}
	logoText := string(logo)
	for _, need := range []string{"Tent &amp; Ember", `aria-label="Tent &amp; Ember"`, "#cad89f", "#bf563c", "#d1a547", "#3f4a36"} {
		if !strings.Contains(logoText, need) {
			t.Errorf("logo.svg 缺 %q", need)
		}
	}
	if strings.Contains(logoText, "Tiny Town") || strings.Contains(logoText, "var(--brand-") {
		t.Errorf("logo.svg 残留旧名或未解析 CSS 变量：%s", logoText[:min(len(logoText), 200)])
	}
}
