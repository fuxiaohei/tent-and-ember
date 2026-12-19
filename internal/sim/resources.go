package sim

import (
	"math"
	"regexp"
	"strconv"
)

// 资源（TS core/resources 1:1）：木头 / 石头 / 食物 / 鱼 / 木板 / 熏鱼 / 金币 的存量与趋势。
// 只产出数据，不依赖 three / DOM。

// BasicResourceKinds 是 AGE I 就有的基础资源，资源栏第一行。
var BasicResourceKinds = []string{"wood", "stone", "food", "fish"}

// Age2ResourceKinds 是 AGE II 的资源，资源栏第二行。
var Age2ResourceKinds = []string{"plank", "smoked-fish", "coin"}

// Age3ResourceKinds 是 AGE III 的产物资源。
var Age3ResourceKinds = []string{"clay", "brick", "metal", "tools"}

// Age3Row2Kinds / Age3Row3Kinds 是 AGE III 资源栏第二 / 三行。
var Age3Row2Kinds = []string{"plank", "smoked-fish", "clay", "brick"}
var Age3Row3Kinds = []string{"metal", "tools", "coin"}

// ResourceKinds 是资源种类，资源栏按这个顺序排。
var ResourceKinds = []string{
	"wood", "stone", "food", "fish",
	"plank", "smoked-fish", "coin",
	"clay", "brick", "metal", "tools",
}

// StoredResourceKinds 是占仓储容量的资源：金币是货币，不算仓储货物。
var StoredResourceKinds = []string{"wood", "stone", "food", "fish", "plank", "smoked-fish", "clay", "brick", "metal", "tools"}

// ResourceRowsOf 是资源栏的行：AGE I / II 统一两行（开局即 AGE II 口径，TS v0.4.16 起）、AGE III 三行（TS resourceRowsOf）。
func ResourceRowsOf(age int) [][]string {
	if age >= 3 {
		return [][]string{BASICResourceKindsCopy(), append([]string(nil), Age3Row2Kinds...), append([]string(nil), Age3Row3Kinds...)}
	}
	return [][]string{BASICResourceKindsCopy(), append([]string(nil), Age2ResourceKinds...)}
}

// ResourceCardRowsOf 是资源卡的行（TS resourceCardRowsOf，v0.4.16）：左栏资源行（金币固定右栏，
// 不进资源行）；AGE I/II 一行 3 个拆两行，AGE III 末行默认折叠进 extra。
func ResourceCardRowsOf(age int) (rows [][]string, extra []string) {
	filtered := make([][]string, 0, 3)
	for _, row := range ResourceRowsOf(age) {
		out := []string{}
		for _, kind := range row {
			if kind != "coin" {
				out = append(out, kind)
			}
		}
		filtered = append(filtered, out)
	}
	if age >= 3 {
		return filtered[:len(filtered)-1], filtered[len(filtered)-1]
	}
	kinds := []string{}
	for _, row := range filtered {
		kinds = append(kinds, row...)
	}
	return [][]string{kinds[:3], kinds[3:]}, []string{}
}

func BASICResourceKindsCopy() []string { return append([]string(nil), BasicResourceKinds...) }

// IsStoredResourceKind 是这一种资源是否占仓储容量。
func IsStoredResourceKind(kind string) bool {
	return kind != "coin"
}

// ResourceStock 是一份存量（字段序 = TS RESOURCE_KINDS 序，JSON 键序与 TS 一致）。
type ResourceStock struct {
	Wood       float64 `json:"wood"`
	Stone      float64 `json:"stone"`
	Food       float64 `json:"food"`
	Fish       float64 `json:"fish"`
	Plank      float64 `json:"plank"`
	SmokedFish float64 `json:"smoked-fish"`
	Coin       float64 `json:"coin"`
	Clay       float64 `json:"clay"`
	Brick      float64 `json:"brick"`
	Metal      float64 `json:"metal"`
	Tools      float64 `json:"tools"`
}

// At 动态读一种资源。
func (s ResourceStock) At(kind string) float64 {
	switch kind {
	case "wood":
		return s.Wood
	case "stone":
		return s.Stone
	case "food":
		return s.Food
	case "fish":
		return s.Fish
	case "plank":
		return s.Plank
	case "smoked-fish":
		return s.SmokedFish
	case "coin":
		return s.Coin
	case "clay":
		return s.Clay
	case "brick":
		return s.Brick
	case "metal":
		return s.Metal
	case "tools":
		return s.Tools
	}
	return 0
}

// With 写时复制（TS {...s, [k]: v}）：改一项交回新存量。
func (s ResourceStock) With(kind string, amount float64) ResourceStock {
	switch kind {
	case "wood":
		s.Wood = amount
	case "stone":
		s.Stone = amount
	case "food":
		s.Food = amount
	case "fish":
		s.Fish = amount
	case "plank":
		s.Plank = amount
	case "smoked-fish":
		s.SmokedFish = amount
	case "coin":
		s.Coin = amount
	case "clay":
		s.Clay = amount
	case "brick":
		s.Brick = amount
	case "metal":
		s.Metal = amount
	case "tools":
		s.Tools = amount
	}
	return s
}

// EmptyResources 是空的仓储：新仓库从这里起步。
var EmptyResources = ResourceStock{}

// ResourceTrend 是趋势方向："up" | "down" | "flat"。
type ResourceTrend = string

// TrendState 是一项资源的趋势方向（TS ResourceTrend）："up" | "down" | "flat"。
type TrendState = ResourceTrend

// TrendStates 是全部资源的趋势方向表（字段序同 ResourceStock）。
type TrendStates struct {
	Wood       ResourceTrend `json:"wood"`
	Stone      ResourceTrend `json:"stone"`
	Food       ResourceTrend `json:"food"`
	Fish       ResourceTrend `json:"fish"`
	Plank      ResourceTrend `json:"plank"`
	SmokedFish ResourceTrend `json:"smoked-fish"`
	Coin       ResourceTrend `json:"coin"`
	Clay       ResourceTrend `json:"clay"`
	Brick      ResourceTrend `json:"brick"`
	Metal      ResourceTrend `json:"metal"`
	Tools      ResourceTrend `json:"tools"`
}

// At 动态读一种资源的趋势。
func (t TrendStates) At(kind string) ResourceTrend {
	switch kind {
	case "wood":
		return t.Wood
	case "stone":
		return t.Stone
	case "food":
		return t.Food
	case "fish":
		return t.Fish
	case "plank":
		return t.Plank
	case "smoked-fish":
		return t.SmokedFish
	case "coin":
		return t.Coin
	case "clay":
		return t.Clay
	case "brick":
		return t.Brick
	case "metal":
		return t.Metal
	case "tools":
		return t.Tools
	}
	return ""
}

// With 写时复制（TS {...s, [k]: v}）：改一项交回新表。
func (t TrendStates) With(kind string, v ResourceTrend) TrendStates {
	switch kind {
	case "wood":
		t.Wood = v
	case "stone":
		t.Stone = v
	case "food":
		t.Food = v
	case "fish":
		t.Fish = v
	case "plank":
		t.Plank = v
	case "smoked-fish":
		t.SmokedFish = v
	case "coin":
		t.Coin = v
	case "clay":
		t.Clay = v
	case "brick":
		t.Brick = v
	case "metal":
		t.Metal = v
	case "tools":
		t.Tools = v
	}
	return t
}

// FlatTrend 是平：开局与死区里都是它。
var FlatTrend ResourceTrend = "flat"

// FlatTrends 是全部资源的平趋势。
var FlatTrends = TrendStates{
	Wood: FlatTrend, Stone: FlatTrend, Food: FlatTrend, Fish: FlatTrend,
	Plank: FlatTrend, SmokedFish: FlatTrend, Coin: FlatTrend,
	Clay: FlatTrend, Brick: FlatTrend, Metal: FlatTrend, Tools: FlatTrend,
}

// TrendFromRate 是净速率 → 趋势方向：≥ 死区算上升、≤ 负死区算下降，其余持平。
func TrendFromRate(net, deadband float64) ResourceTrend {
	if net >= deadband {
		return "up"
	}
	if net <= -deadband {
		return "down"
	}
	return "flat"
}

// ResourceStockOf 把 `?resource=` 收成一份存量：非负整数把每项都设成它（0 算合法），
// 空串 / 负数 / 小数 / 其他字符 / 超出安全整数都回落默认表。
func ResourceStockOf(raw string) ResourceStock {
	override, ok := parseResource(raw)
	if !ok {
		return defaultResourceStock()
	}
	stock := EmptyResources
	for _, kind := range ResourceKinds {
		stock = stock.With(kind, override)
	}
	return stock
}

// resourceNumericPattern 是纯数字串：JS `/^\d+$/`。
var resourceNumericPattern = regexp.MustCompile(`^\d+$`)

// parseResource 收非负整数（JS Number 语义 + Number.isSafeInteger 校验），非法交回 false。
func parseResource(raw string) (float64, bool) {
	if !resourceNumericPattern.MatchString(raw) {
		return 0, false
	}
	value, err := strconv.ParseFloat(raw, 64) // = Number(raw)：超范围得 ±Inf
	if err != nil && !math.IsInf(value, 0) {
		return 0, false
	}
	if !jsSafeInteger(value) {
		return 0, false
	}
	return value, true
}

// defaultResourceStock 是开局存量表（TS DEFAULT_RESOURCES）转成一份存量。
func defaultResourceStock() ResourceStock {
	stock := EmptyResources
	for _, kind := range ResourceKinds {
		stock = stock.With(kind, float64(DefaultResources[kind]))
	}
	return stock
}

// StorageTotal 是仓储货物合计：只算占容量的资源（镇上仓储的容量按合计算，金币不算）。
func StorageTotal(stock ResourceStock) float64 {
	total := 0.0
	for _, kind := range StoredResourceKinds {
		total += stock.At(kind)
	}
	return total
}

// AddStock 是两份存量逐项相加。
func AddStock(a, b ResourceStock) ResourceStock {
	stock := EmptyResources
	for _, kind := range ResourceKinds {
		stock = stock.With(kind, a.At(kind)+b.At(kind))
	}
	return stock
}

// CanAfford 是这份库存够不够付这份费用（ResourceCost 在 balance.go）。
func CanAfford(stock ResourceStock, cost []ResourceCost) bool {
	for _, item := range cost {
		if stock.At(item.Kind) < item.Amount {
			return false
		}
	}
	return true
}

// SpendResources 从一组仓储里付一份费用：按传入顺序逐份扣，一项资源可以分在多处扣。
// 合计不够就交回 (nil, false)（TS null），输入的库存不动。
func SpendResources(stocks []ResourceStock, cost []ResourceCost) ([]ResourceStock, bool) {
	if len(cost) == 0 {
		return stocks, true
	}
	total := EmptyResources
	for _, stock := range stocks {
		total = AddStock(total, stock)
	}
	if !CanAfford(total, cost) {
		return nil, false
	}
	left := make([]ResourceCost, len(cost))
	copy(left, cost)
	paid := make([]ResourceStock, 0, len(stocks))
	for _, stock := range stocks {
		next := stock
		for i := range left {
			item := &left[i]
			if item.Amount <= 0 {
				continue
			}
			take := math.Min(item.Amount, next.At(item.Kind))
			if take <= 0 {
				continue
			}
			next = next.With(item.Kind, next.At(item.Kind)-take)
			item.Amount -= take
		}
		paid = append(paid, next)
	}
	return paid, true
}

// StoreResult 是放一份资源进仓储的结果：放进去多少，剩下多少被容量夹掉。
type StoreResult struct {
	Stock    ResourceStock `json:"stock"`
	Accepted float64       `json:"accepted"` // 真正放进去的量：amount 减去被容量夹掉的部分
}

// StoreResource 往仓储里放一份资源：合计容不下就只放剩下的那点，Accepted 交回真正放进去的量。
// 一点都放不进去时交回同一份 stock（世界按引用判断要不要写回）。
func StoreResource(stock ResourceStock, kind string, amount, capacity float64) StoreResult {
	// 金币是货币，不走仓储货物入口
	if !IsStoredResourceKind(kind) {
		return StoreResult{Stock: stock, Accepted: 0}
	}
	if !(amount > 0) {
		return StoreResult{Stock: stock, Accepted: 0}
	}
	free := math.Max(0, capacity-StorageTotal(stock))
	accepted := math.Min(amount, free)
	if !(accepted > 0) {
		return StoreResult{Stock: stock, Accepted: 0}
	}
	return StoreResult{Stock: stock.With(kind, stock.At(kind)+accepted), Accepted: accepted}
}

// FormatUnits 是千进档：K / M / G / T / P，P 收尾 —— 安全整数范围内不会溢出。
var FormatUnits = []string{"K", "M", "G", "T", "P"}

// FormatResource 是资源数值文本：不超过 5 个字符。
// `≤ 1000` 只显示整数（向下取整）；`> 1000` 按千进档、小数点前 1–3 位、不足补零
// （`1200` → `1.20K`）；四舍五入后整数部分满 1000 就换下一档（`999999` → `1.00M`）。
func FormatResource(value float64) string {
	if value <= 1000 {
		floor := math.Floor(value)
		if floor == 0 {
			floor = 0 // JS String(-0) === "0"
		}
		return strconv.FormatFloat(floor, 'f', -1, 64) // String(Math.floor(value))
	}
	scaled := value / 1000
	index := 0
	for scaled >= 1000 && index < len(FormatUnits)-1 {
		scaled /= 1000
		index++
	}
	text := jsFixed(scaled, 2)
	if len(text) > 4 {
		text = jsFixed(scaled, 1)
	}
	if len(text) > 4 {
		text = jsFixed(scaled, 0)
	}
	if text == "1000" && index < len(FormatUnits)-1 {
		text = "1.00"
		index++
	}
	return text + FormatUnits[index]
}
