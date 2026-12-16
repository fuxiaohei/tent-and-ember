package i18n

import "testing"

// TestV048TSStringParity 钉 P8.2 #34 与 TS v0.4.8 逐键 diff 修正过的文案与双语模板，
// 防止回退成旧版/半英文（TS 文案为准）。
func TestV048TSStringParity(t *testing.T) {
	zh, en := zhCN, en
	cases := []struct {
		name string
		got  string
		want string
	}{
		{"zh festival.market", zh.Festival.Market, "赶集 ×1.5"},
		{"en festival.market", en.Festival.Market, "Market day ×1.5"},
		{"zh tip13", zh.Start.Tips[13], "趋势箭头表示生产与消费相抵后的方向。"},
		{"en tip13", en.Start.Tips[13], "Trend arrows show whether production is outpacing consumption."},
		{"zh tech bricks", zh.Trade.Tech.Name["bricks"], "砖头"},
		{"zh tech land1", zh.Trade.Tech.Name["land1"], "开拓土地"},
		{"zh tech stone-residence", zh.Trade.Tech.Name["stone-residence"], "石院居所"},
		{"zh tech tool-forge", zh.Trade.Tech.Name["tool-forge"], "工具厂"},
		{"zh blurb cabbage", zh.Trade.Tech.Blurb["cabbage-head"], "种植园支持包菜田"},
		{"zh blurb wheat", zh.Trade.Tech.Blurb["wheat-ear"], "种植园支持小麦田"},
		{"zh blurb land1", zh.Trade.Tech.Blurb["land1"], "解锁第二片地图"},
		{"zh machinery blurb", zh.Trade.Tech.MachineryBlurbFmt, "所有生产效率提升 %v%%（含采集）"},
		{"zh stone roads blurb", zh.Trade.Tech.StoneRoadsBlurbFmt, "所有道路变成石板路：路面上的行人与推车速度 +%v%%"},
		{"en buyAria", en.Trade.Tech.BuyAriaFmt, "Buy %s for %s"},
		{"en weather countdown", en.Weather.CountdownFmt, "in %s · %s"},
		{"en experience hint", en.Experience.HintFmt, "%s / %s · max %s"},
		{"en experience aria", en.Experience.AriaFmt, "Experience %s of %s, max %s"},
		{"en jobs aria", en.Population.JobsAriaFmt, "Jobs %s of %s"},
		{"en goals prefix", en.Goals.AriaPrefix, "Goal: "},
		{"zh goals prefix", zh.Goals.AriaPrefix, "目标："},
		{"en goals xp", en.Goals.AriaXP, " experience"},
		{"zh goals xp", zh.Goals.AriaXP, " 经验"},
	}
	for _, tc := range cases {
		if tc.got != tc.want {
			t.Errorf("%s = %q，应 %q", tc.name, tc.got, tc.want)
		}
	}
	if got := en.PetitionLeft(1); got != "1 day" {
		t.Errorf("en PetitionLeft(1) = %q", got)
	}
	if got := en.PetitionLeft(2); got != "2 days" {
		t.Errorf("en PetitionLeft(2) = %q", got)
	}
	if got := zh.PetitionLeft(1); got != "1 天" {
		t.Errorf("zh PetitionLeft(1) = %q", got)
	}
}
