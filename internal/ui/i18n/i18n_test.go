package i18n

import (
	"reflect"
	"strings"
	"testing"
)

// TestDictionariesParity：两本字典逐键齐整（漏字段/漏提示就是 i18n 盲区）。
func TestDictionariesParity(t *testing.T) {
	if reflect.DeepEqual(zhCN, en) {
		t.Fatal("两本字典完全一样：抄漏了")
	}
	// 提示条数要一致
	if len(zhCN.Start.Tips) != len(en.Start.Tips) {
		t.Errorf("提示条数不齐：zh %d / en %d", len(zhCN.Start.Tips), len(en.Start.Tips))
	}
	// 季节名齐整（键 = sim.SeasonKind）
	for _, key := range []string{"spring", "summer", "autumn", "winter"} {
		if zhCN.Season.Name[key] == "" || en.Season.Name[key] == "" {
			t.Errorf("季节 %s 缺名字", key)
		}
	}
	// 空字段扫描：String 字段不许为空（值本身可能是空串的没有——文案都要有值）
	for lang, dict := range map[string]Strings{"zh-CN": zhCN, "en": en} {
		v := reflect.ValueOf(dict.Start)
		for i := 0; i < v.NumField(); i++ {
			if v.Field(i).Kind() == reflect.String && v.Field(i).String() == "" {
				t.Errorf("%s 的 start.%s 是空的", lang, v.Type().Field(i).Name)
			}
		}
		v = reflect.ValueOf(dict.Save)
		for i := 0; i < v.NumField(); i++ {
			if v.Field(i).Kind() == reflect.String && v.Field(i).String() == "" {
				t.Errorf("%s 的 save.%s 是空的", lang, v.Type().Field(i).Name)
			}
		}
	}
}

// TestCalendarValue：两语种的日历读数格式（TS calendarValue 逐字）。
func TestCalendarValue(t *testing.T) {
	got := zhCN.CalendarValue("冬", 2, 5, 20)
	if got != "冬 第2/5天 · 第20年" {
		t.Errorf("zh 日历读数：%q", got)
	}
	got = en.CalendarValue("Winter", 2, 5, 20)
	if got != "Winter D2/5 · Y20" {
		t.Errorf("en 日历读数：%q", got)
	}
}

// TestClockValue：补零到两位。
func TestClockValue(t *testing.T) {
	if got := ClockValue(8, 5); got != "08:05" {
		t.Errorf("ClockValue(8,5) = %q", got)
	}
	if got := ClockValue(23, 59); got != "23:59" {
		t.Errorf("ClockValue(23,59) = %q", got)
	}
}

// TestParseDefaultLang：只认表里的值；缺省按偏好表找。
func TestParseDefaultLang(t *testing.T) {
	if lang, ok := ParseLang("zh-CN"); !ok || lang != LangZhCN {
		t.Errorf("ParseLang(zh-CN) = %q, %v", lang, ok)
	}
	if _, ok := ParseLang("fr"); ok {
		t.Error("ParseLang 不该认 fr")
	}
	if got := DefaultLang([]string{"zh-Hans-CN", "en-US"}); got != LangZhCN {
		t.Errorf("DefaultLang zh 优先 = %q", got)
	}
	if got := DefaultLang([]string{"fr", "en"}); got != LangEN {
		t.Errorf("DefaultLang en = %q", got)
	}
	if got := DefaultLang(nil); got != LangEN {
		t.Errorf("DefaultLang 空表 = %q", got)
	}
}

// TestSwitch：SetLang 后 T() 跟着换（未 Bind 的纯字典路径）。
func TestSwitch(t *testing.T) {
	defer SetLang(LangZhCN)
	SetLang(LangEN)
	if T().Start.NewGame != "New Game" {
		t.Errorf("切英文没生效：%q", T().Start.NewGame)
	}
	SetLang(LangZhCN)
	if T().Start.NewGame != "新游戏" {
		t.Errorf("切中文没生效：%q", T().Start.NewGame)
	}
	// 空串不该被截断的键检查（TS rename 的对照面在 start/state 测试）
	if strings.TrimSpace(T().Start.Start) == "" {
		t.Error("开始按钮文案是空的")
	}
}

// TestBuildStringsCoverage 钉建造文案的键覆盖（TS 的 satisfies Record 在 Go 侧
// 用测试补：菜单九座 / 落位 17 因 / 建筑 15 座，两本字典同查）。
func TestBuildStringsCoverage(t *testing.T) {
	menu := []string{
		"lumber-camp", "quarry", "iron-mine", "clay-pit", "fishery", "plantation",
		"warehouse", "residence", "sawmill", "market", "smokehouse", "brick-kiln",
		"workshop", "migrant-camp",
	}
	blocked := []string{
		"outside", "water", "trees", "stones", "deposits", "occupied", "adjacent",
		"no-trees", "no-stones", "no-iron-ore", "no-clay", "no-migrant-camp",
		"not-lake", "no-shore", "no-lumber-camp", "market-only", "new-land-only",
		"one-per-parcel", "no-road", "unreachable", "resources", "field", "no-fields", "upgrade-only",
	}
	buildings := []string{
		"base-camp", "grand-camp", "great-camp", "lumber-camp", "timber-camp",
		"sawmill", "warehouse", "market", "caravan-post", "migrant-camp", "festival-center",
		"quarry", "stone-yard", "clay-pit", "brick-kiln", "workshop", "stone-residence",
		"iron-mine", "fishery", "smokehouse", "plantation", "residence", "tavern",
	}
	for lang, dict := range map[string]Strings{"zh": zhCN, "en": en} {
		for _, id := range menu {
			if dict.Build.Menu.Blurb[id] == "" {
				t.Errorf("[%s] 菜单简介缺 %q", lang, id)
			}
			if dict.Assets.Buildings[id] == "" {
				t.Errorf("[%s] 建筑名缺 %q", lang, id)
			}
		}
		for _, key := range blocked {
			if dict.Build.Blocked[key] == "" {
				t.Errorf("[%s] 落位原因缺 %q", lang, key)
			}
		}
		for _, id := range buildings {
			if dict.Assets.Buildings[id] == "" {
				t.Errorf("[%s] 建筑名缺 %q", lang, id)
			}
		}
		for _, tab := range []string{"gathering", "food", "production", "home"} {
			if dict.Build.Menu.Tab[tab] == "" {
				t.Errorf("[%s] 分页名缺 %q", lang, tab)
			}
		}
		if dict.Tile.Crop == "" || dict.Tile.CropType["berry"] == "" || dict.Tile.CropType["corn"] == "" ||
			dict.Tile.CropType["cabbage"] == "" || dict.Tile.CropType["wheat"] == "" {
			t.Errorf("[%s] 作物文案不全", lang)
		}
		for _, kind := range []string{"wood", "stone", "food", "fish", "plank", "smoked-fish", "coin", "clay", "brick", "metal", "tools"} {
			if dict.Resources.Name[kind] == "" {
				t.Errorf("[%s] 资源名缺 %q", lang, kind)
			}
		}
		for _, id := range []string{"cabbage-head", "wheat-ear", "stone-residence", "bricks", "dig-stone", "tool-forge", "machinery", "stone-roads", "land1", "tree-planting", "corn", "tax"} {
			if dict.Trade.Tech.Name[id] == "" {
				t.Errorf("[%s] 科技名缺 %q", lang, id)
			}
		}
	}
}
