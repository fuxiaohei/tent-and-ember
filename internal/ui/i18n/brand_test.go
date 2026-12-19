package i18n

import "testing"

// TestV048BrandStrings 钉 v0.4.8 Tent & Ember 展示层文案与存储/仓库边界。
func TestV048BrandStrings(t *testing.T) {
	for lang, d := range map[string]Strings{"zh": zhCN, "en": en} {
		if d.Start.LogoAria != "Tent & Ember" {
			t.Errorf("[%s] logoAria = %q", lang, d.Start.LogoAria)
		}
		if d.Start.Subtitle != "帐篷与篝火" {
			t.Errorf("[%s] subtitle = %q（品牌固定件两语同值）", lang, d.Start.Subtitle)
		}
		if d.Start.Copyright != "© 2026 Tent & Ember" {
			t.Errorf("[%s] copyright = %q", lang, d.Start.Copyright)
		}
		// D1（P9.0）：上游 0.4.15 起项目标识统一 tent-and-ember，仓库地址随改（与 TS strings 对齐）。
		if d.Start.Github != "fuxiaohei/tent-and-ember" || d.Start.GithubURL != "https://github.com/fuxiaohei/tent-and-ember" {
			t.Errorf("[%s] 仓库地址被改：%q / %q", lang, d.Start.Github, d.Start.GithubURL)
		}
		if d.Start.GithubAria == "Tiny Town on GitHub" || d.Start.GithubAria == "Tiny Town 的 GitHub" || d.Assets.Back == "回到 Tiny Town" || d.Assets.Back == "Back to Tiny Town" {
			t.Errorf("[%s] 仍残留旧展示名：githubAria=%q assets.back=%q", lang, d.Start.GithubAria, d.Assets.Back)
		}
	}
	if zhCN.Start.Tagline != "从一顶帐篷，到一座灯塔。" {
		t.Errorf("zh tagline = %q", zhCN.Start.Tagline)
	}
	if en.Start.Tagline != "From one tent to a lighthouse." {
		t.Errorf("en tagline = %q", en.Start.Tagline)
	}
	if zhCN.Start.GithubAria != "Tent & Ember 的 GitHub" || en.Start.GithubAria != "Tent & Ember on GitHub" {
		t.Errorf("githubAria = %q / %q", zhCN.Start.GithubAria, en.Start.GithubAria)
	}
}
