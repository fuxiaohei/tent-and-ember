package sim

import (
	"strings"
	"testing"
)

// 镜像 TS test/core/resources.test.ts（rev 5b450ca）。

// trendPtr 把趋势名转成 *string（TrendState.Pending 的测试构造）。
func trendPtr(v string) *string { return &v }

// sameTrendState 是 TrendState 的值相等（含 nil 语义）。
func sameTrendState(a, b TrendState) bool {
	if a.Shown != b.Shown {
		return false
	}
	if a.Pending == nil || b.Pending == nil {
		return a.Pending == nil && b.Pending == nil
	}
	return *a.Pending == *b.Pending
}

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

func TestTrendStepDirectionHysteresis(t *testing.T) {
	if got := TrendStep(FlatTrend, 20, 20.4); !sameTrendState(got, FlatTrend) {
		t.Fatalf("死区内归平，得到 %+v", got)
	}
	up := TrendState{Shown: "up", Pending: nil}
	if got := TrendStep(up, 20, 19.7); !sameTrendState(got, FlatTrend) {
		t.Fatalf("死区内归平，得到 %+v", got)
	}
	// 死区把记着的反向也清了
	upDown := TrendState{Shown: "up", Pending: trendPtr("down")}
	if got := TrendStep(upDown, 20, 20); !sameTrendState(got, FlatTrend) {
		t.Fatalf("死区清反向，得到 %+v", got)
	}

	// 平 → 涨：第一拍记着不动，第二拍才翻
	first := TrendStep(FlatTrend, 20, 22)
	if !sameTrendState(first, TrendState{Shown: "flat", Pending: trendPtr("up")}) {
		t.Fatalf("第一拍记着 = %+v，期望 {flat up}", first)
	}
	if got := TrendStep(first, 22, 24); !sameTrendState(got, TrendState{Shown: "up", Pending: nil}) {
		t.Fatalf("第二拍才翻 = %+v，期望 {up nil}", got)
	}

	// 涨 → 跌：同样先维持一拍再翻
	turn := TrendStep(up, 24, 23)
	if !sameTrendState(turn, TrendState{Shown: "up", Pending: trendPtr("down")}) {
		t.Fatalf("反向第一拍 = %+v，期望 {up down}", turn)
	}
	if got := TrendStep(turn, 23, 22); !sameTrendState(got, TrendState{Shown: "down", Pending: nil}) {
		t.Fatalf("反向第二拍翻转 = %+v，期望 {down nil}", got)
	}

	// 反向只来一拍就回原向：记着的反向作废，再来反向重新数两拍
	wobble := TrendStep(upDown, 22, 23)
	if !sameTrendState(wobble, TrendState{Shown: "up", Pending: nil}) {
		t.Fatalf("回原向 = %+v，期望 {up nil}", wobble)
	}
	if got := TrendStep(wobble, 23, 22); !sameTrendState(got, TrendState{Shown: "up", Pending: trendPtr("down")}) {
		t.Fatalf("重新数两拍 = %+v，期望 {up down}", got)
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
	// 资源栏分档：AGE I 一行，AGE II 两行，AGE III 三行（v0.4.8）
	want := [][][]string{
		{{"wood", "stone", "food", "fish"}},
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
