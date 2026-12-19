package sim

import (
	"strings"
	"testing"
)

// 镜像 TS test/core/resources.test.ts（rev 5b450ca）。

func TestResourceStockOfDefaultAndOverride(t *testing.T) {
	// TS DEFAULT_RESOURCES（balance 表：wood 65 / food 120，其余 0）。
	// TS resourceStockOf(null)；Go 字符串只有空串一态（null / undefined / '' 同路）。
	wantDefault := ResourceStock{Wood: 65, Food: 120}
	if got := ResourceStockOf(""); got != wantDefault {
		t.Fatalf("缺省回落默认表，得到 %+v", got)
	}

	// resource 参数把每项都设成它（键集就是资源种类），0 是合法值
	want1000 := ResourceStock{
		Wood: 1000, Stone: 1000, Food: 1000, Fish: 1000,
		Plank: 1000, SmokedFish: 1000, Coin: 1000,
		Clay: 1000, Brick: 1000, Metal: 1000, Tools: 1000,
	}
	if got := ResourceStockOf("1000"); got != want1000 {
		t.Fatalf("resourceStockOf('1000') = %+v，期望每项 1000", got)
	}
	if got := ResourceStockOf("0"); got != EmptyResources {
		t.Fatalf("resourceStockOf('0') = %+v，期望空表", got)
	}

	// 非法参数回落默认表
	for _, raw := range []string{"", "-5", "1.5", "abc", " 1000", "99999999999999999999"} {
		if got := ResourceStockOf(raw); got != wantDefault {
			t.Fatalf("resourceStockOf(%q) = %+v，期望默认表", raw, got)
		}
	}
}

func TestCanAffordAndSpendResources(t *testing.T) {
	cost := []ResourceCost{{Kind: "wood", Amount: 80}, {Kind: "stone", Amount: 20}}
	rich := ResourceStock{Wood: 80, Stone: 20}
	if !CanAfford(rich, cost) {
		t.Fatal("正好付得起")
	}
	short := ResourceStock{Wood: 80, Stone: 19}
	if CanAfford(short, cost) {
		t.Fatal("石头 19 不够")
	}
	short = ResourceStock{Wood: 79, Stone: 20}
	if CanAfford(short, cost) {
		t.Fatal("木头 79 不够")
	}
	if !CanAfford(EmptyResources, nil) {
		t.Fatal("空费用付得起")
	}

	// 先扣营地那份，缺的再从仓库补：营地 30 木全扣，仓库再扣 50 木 + 20 石
	camp := ResourceStock{Wood: 30}
	warehouse := ResourceStock{Wood: 100, Stone: 25}
	paid, ok := SpendResources([]ResourceStock{camp, warehouse}, cost)
	if !ok || len(paid) != 2 {
		t.Fatalf("spendResources 交回 %d 份，ok=%v", len(paid), ok)
	}
	if paid[0] != EmptyResources {
		t.Fatalf("营地应扣空，得到 %+v", paid[0])
	}
	if paid[1] != (ResourceStock{Wood: 50, Stone: 5}) {
		t.Fatalf("仓库应剩 {wood 50, stone 5}，得到 %+v", paid[1])
	}

	// 合计不够：交回 null（Go nil,false），两份库存都不动
	if got, ok := SpendResources([]ResourceStock{camp, {Wood: 49, Stone: 25}}, cost); ok || got != nil {
		t.Fatal("合计不够应交回 null")
	}
	if camp != (ResourceStock{Wood: 30}) {
		t.Fatalf("输入的营地被动了：%+v", camp)
	}
	if warehouse != (ResourceStock{Wood: 100, Stone: 25}) {
		t.Fatalf("输入的仓库被动了：%+v", warehouse)
	}
}

func TestStorageTotalAndAddStockWithNewKinds(t *testing.T) {
	held := ResourceStock{Wood: 100, Food: 100, Plank: 5, SmokedFish: 3, Coin: 2}
	if got := StorageTotal(held); got != 208 {
		t.Fatalf("storageTotal = %v，期望 208", got)
	}
	if got := StorageTotal(ResourceStock{Coin: 100}); got != 0 {
		t.Fatalf("金币不计仓储，得到 %v", got)
	}
	if got := StorageTotal(ResourceStock{Wood: 100, Food: 100}); got != 200 {
		t.Fatalf("storageTotal = %v，期望 200", got)
	}
	want := held
	want.Coin = 10
	if got := AddStock(held, ResourceStock{Coin: 8}); got != want {
		t.Fatalf("addStock = %+v，期望 %+v", got, want)
	}
}

func TestStoreResourceCapacityClamp(t *testing.T) {
	stock := ResourceStock{Wood: 100, Food: 100}
	if got := StorageTotal(stock); got != 200 {
		t.Fatalf("storageTotal = %v，期望 200", got)
	}

	normal := StoreResource(stock, "wood", 20, 2000)
	if normal.Stock.Wood != 120 || normal.Accepted != 20 {
		t.Fatalf("正常放入 = {%v %v}，期望 {120 20}", normal.Stock.Wood, normal.Accepted)
	}
	// 别的种类不动
	if normal.Stock.Stone != 0 || normal.Stock.Food != 100 {
		t.Fatalf("别的种类被动了：%+v", normal.Stock)
	}

	// 只剩 5 格：只放 5，交回 5
	tight := StoreResource(stock, "wood", 20, 205)
	if tight.Stock.Wood != 105 || tight.Accepted != 5 {
		t.Fatalf("撞容量 = {%v %v}，期望 {105 5}", tight.Stock.Wood, tight.Accepted)
	}

	// 一点都放不进去：同一份 stock，不用写回世界
	// TS 以引用恒等断言「没写回」；Go 值语义降级为值相等
	full := StoreResource(stock, "wood", 20, 200)
	if full.Stock != stock || full.Accepted != 0 {
		t.Fatalf("放不进 = {%+v %v}，期望原样 + 0", full.Stock, full.Accepted)
	}

	// 非正数不当增加
	// TS 以引用恒等断言「没写回」；Go 值语义降级为值相等
	if got := StoreResource(stock, "wood", 0, 2000); got.Stock != stock {
		t.Fatalf("0 不放，得到 %+v", got.Stock)
	}
	if got := StoreResource(stock, "wood", -5, 2000); got.Accepted != 0 {
		t.Fatalf("负数不放，accepted=%v", got.Accepted)
	}

	// 金币不占容量，也不从仓储货物入口进
	if got := StoreResource(ResourceStock{Coin: 500}, "wood", 20, 200); got.Accepted != 20 {
		t.Fatalf("金币不算占用，accepted=%v，期望 20", got.Accepted)
	}
	if got := StoreResource(ResourceStock{Coin: 500}, "coin", 10, 200); got.Accepted != 0 {
		t.Fatalf("金币不入口，accepted=%v，期望 0", got.Accepted)
	}
}

func TestTrendFromRateDeadband(t *testing.T) {
	band := 0.3
	got := map[string]ResourceTrend{
		"at":        TrendFromRate(band, band),
		"above":     TrendFromRate(band+0.01, band),
		"below":     TrendFromRate(band-0.01, band),
		"middle":    TrendFromRate(0, band),
		"downAt":    TrendFromRate(-band, band),
		"downBelow": TrendFromRate(-band-0.01, band),
		"coinAt":    TrendFromRate(COIN_TREND_DEADBAND, COIN_TREND_DEADBAND),
		"coinBelow": TrendFromRate(COIN_TREND_DEADBAND-0.001, COIN_TREND_DEADBAND),
	}
	want := map[string]ResourceTrend{
		"at": "up", "above": "up", "below": "flat", "middle": "flat",
		"downAt": "down", "downBelow": "down", "coinAt": "up", "coinBelow": "flat",
	}
	for key, wantVal := range want {
		if got[key] != wantVal {
			t.Errorf("%s = %q, want %q", key, got[key], wantVal)
		}
	}
}

func TestFormatResourceThousandsAndLength(t *testing.T) {
	cases := []struct {
		value float64
		want  string
	}{
		{20, "20"},
		{99.333, "99"},
		{0.04, "0"},
		{1000, "1000"},
		{1200, "1.20K"},
		{12000, "12.0K"},
		{120000, "120K"},
		{9999, "10.0K"},
		{999999, "1.00M"},
	}
	for _, c := range cases {
		if got := FormatResource(c.value); got != c.want {
			t.Fatalf("formatResource(%v) = %q，期望 %q", c.value, got, c.want)
		}
	}

	// 任意合法输入：不超过 5 个字符、小数点最多一个
	samples := []float64{
		0, 0.04, 99.333, 999.96, 1001, 9999, 99950, 999499, 999949, 999999,
		999999999, 999999999999, 9007199254740991, // 末项 = Number.MAX_SAFE_INTEGER
	}
	for _, value := range samples {
		text := FormatResource(value)
		if len(text) > 5 {
			t.Fatalf("formatResource(%v) = %q 超过 5 个字符", value, text)
		}
		if strings.Count(text, ".") > 1 {
			t.Fatalf("formatResource(%v) = %q 小数点超过一个", value, text)
		}
	}
}

func TestResourceRowsOf(t *testing.T) {
	// 资源栏分档：AGE I / II 统一两行（开局即 AGE II 口径），AGE III 三行（v0.4.16）
	want := [][][]string{
		{{"wood", "stone", "food", "fish"}, {"plank", "smoked-fish", "coin"}},
		{{"wood", "stone", "food", "fish"}, {"plank", "smoked-fish", "coin"}},
		{{"wood", "stone", "food", "fish"}, {"plank", "smoked-fish", "clay", "brick"}, {"metal", "tools", "coin"}},
	}
	for age := 1; age <= 3; age++ {
		got := ResourceRowsOf(age)
		if len(got) != len(want[age-1]) {
			t.Fatalf("age %d rows = %v", age, got)
		}
		for i := range got {
			if !equalStrings(got[i], want[age-1][i]) {
				t.Fatalf("age %d row %d = %v want %v", age, i, got[i], want[age-1][i])
			}
		}
	}
}

// TestResourceCardRowsOf 镜像 TS resourceCardRowsOf（v0.4.16）：左栏去金币，
// AGE I/II 一行 3 个拆两行，AGE III 末行折进 extra。
func TestResourceCardRowsOf(t *testing.T) {
	rows1, extra1 := ResourceCardRowsOf(1)
	if !equalStrings(extra1, []string{}) || len(rows1) != 2 || !equalStrings(rows1[0], []string{"wood", "stone", "food"}) ||
		!equalStrings(rows1[1], []string{"fish", "plank", "smoked-fish"}) {
		t.Fatalf("age 1 card = %v extra %v", rows1, extra1)
	}
	rows2, extra2 := ResourceCardRowsOf(2)
	if !equalStrings(extra2, []string{}) || len(rows2) != 2 || !equalStrings(rows2[0], rows1[0]) || !equalStrings(rows2[1], rows1[1]) {
		t.Fatalf("age 2 card = %v extra %v", rows2, extra2)
	}
	rows3, extra3 := ResourceCardRowsOf(3)
	if !equalStrings(extra3, []string{"metal", "tools"}) || len(rows3) != 2 ||
		!equalStrings(rows3[0], []string{"wood", "stone", "food", "fish"}) ||
		!equalStrings(rows3[1], []string{"plank", "smoked-fish", "clay", "brick"}) {
		t.Fatalf("age 3 card = %v extra %v", rows3, extra3)
	}
}
