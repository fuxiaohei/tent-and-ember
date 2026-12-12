package home

// tradedock.go：底部的贸易坞（TS TradeDock 497 行，5.4-3）。
//
// AGE II 才出现（Build 右侧），默认锁着——点了给一句缺什么的提示；商队驻扎时
// 解锁，点开面板分「卖出 / 买入」两页，各按整步选资源、一次确认。买入整单
// 放不下就拒绝下单并提示「仓库满了」。卖单下方是订单区（一口价收购单）与
// 科技区（三张卡，买下的移除）。
//
// 状态口径：面板开合 = Hud.openDock（「trade」，与 Build/Town 互斥）；页签 /
// 整单选择 / 提示是坞自己的局部状态，挂长命 scope（重建不丢）。数据走
// TradeDockState 信号（真变了才 Set），壳逐帧从世界快照推。
//
// 联排口径（.home_bottom-split）：商队钮与 Build 行共边拼成一条（margin -1、
// 内侧方角）——Build 行右侧方角由 joinRight 收，商队钮右侧 12 圆角。
// 有意偏差：TS 提示挂着时「点别处 / Esc 都收起」——点别处走外点捕获层（closeAll
// 顺带收），Esc 归 5.6 输入映射。

import (
	"fmt"
	"math"
	"strconv"

	"github.com/nsgo-dev/nsgo/core"

	"tiny-town-go/internal/sim"
	"tiny-town-go/internal/sim/world"
	"tiny-town-go/internal/ui/i18n"
	"tiny-town-go/internal/ui/icons"
	"tiny-town-go/internal/ui/tokens"
)

// TradeDockState 是贸易坞的读数（TS TradeDockProps 的数据半边）。
type TradeDockState struct {
	Reason    string // 锁因："" ⇔ TS null = 可成交
	Offer     []world.TradeOfferView
	Orders    []world.TradeOrderView
	Buy       []sim.BuyOffer
	FreeSpace float64
	MarketDay bool
	Stock     sim.ResourceStock
	Tech      world.TechView
}

// TradeDockActions 是贸易坞回调（TS TradeDockProps 的 on*）。
type TradeDockActions struct {
	Open         func(open bool)
	Trade        func(lots map[string]float64) // 卖出整单
	Buy          func(lots map[string]float64) // 买入整单
	DeliverOrder func(index int)               // 交割第几张订单
	BuyTech      func(id string)               // 买科技
}

// tradeLotsSet 是整单选择：每种资源几个整步（TS lots 信号；切片/映射不满足
// comparable，指针包一层）。
type tradeLotsSet struct{ m map[string]float64 }

// tradeLotsGet 读某资源的已选步数。
func tradeLotsGet(s *tradeLotsSet, kind string) float64 {
	if s == nil {
		return 0
	}
	return s.m[kind]
}

// tradeLotsWith 返回改了一项的新选择（不动旧映射：信号要新引用）。
func tradeLotsWith(s *tradeLotsSet, kind string, count float64) *tradeLotsSet {
	m := map[string]float64{}
	if s != nil {
		for k, v := range s.m {
			m[k] = v
		}
	}
	if count > 0 {
		m[kind] = count
	} else {
		delete(m, kind)
	}
	return &tradeLotsSet{m: m}
}

// tradeEmpty 是清空的选择。
func tradeEmpty() *tradeLotsSet { return &tradeLotsSet{m: map[string]float64{}} }

// tradeLotsMap 是选择的命令载荷副本（TS `{ lots }`）。
func tradeLotsMap(s *tradeLotsSet) map[string]float64 {
	m := map[string]float64{}
	if s != nil {
		for k, v := range s.m {
			m[k] = v
		}
	}
	return m
}

// TradeDock 建贸易坞。AGE II 才出现（TS Show when age≥2）；state 是读数信号；
// tab/lots/buyLots/hint 是坞局部状态（Hud 持有，挂长命 scope）。
func TradeDock(dockState *core.Signal[DockState], state *core.Signal[*TradeDockState], openDock, tab *core.Signal[string],
	lots, buyLots *core.Signal[*tradeLotsSet], hint *core.Signal[string], a TradeDockActions) core.Node {
	return core.Dynamic(func(*core.Scope) core.Node {
		t := i18n.T()
		if dockState.Get().Age < 2 {
			return core.View{} // AGE II 才有贸易坞
		}
		s := state.Get()
		open := openDock.Get() == "trade"
		page := tab.Get()
		sell := lots.Get()
		buySel := buyLots.Get()
		h := hint.Get()

		var popups []core.Node
		if h != "" {
			popups = append(popups, tradeHintNode(h))
		}
		if open && s != nil {
			popups = append(popups, tradeMenu(t, s, open, page, tab, sell, buySel, lots, buyLots, hint, a))
		}
		button := tradeButton(t, s, open, hint, a)
		return core.View{
			TestID: "hud-tradedock",
			Style: core.Style{
				Direction:     core.Column,
				AlignItems:    core.AlignCenter,
				Gap:           buildPopupGap,
				PointerEvents: core.PointerEventsNone,
			},
			Children: append(popups, button),
		}
	})
}

// tradeHintNode 是锁因 / 放不下的提示胶囊（.home_build-hint 同款；点掉提前收）。
func tradeHintNode(text string) core.Node {
	return core.View{
		TestID:  "hud-trade-hint",
		Style:   buildHintStyle(),
		OnPress: func(core.PressEvent) {}, // 占位：点击由外点捕获层收（见文件头）
		Children: []core.Node{core.Text{
			Content: text,
			Style:   hintTextStyle(),
		}},
	}
}

// tradeButton 是「交易」钮（.home_build-toolbar）：锁着给锁图标 + 提示，
// 解锁给金币图标 + 开合面板。联排时左侧共边方角（joinLeft）。
func tradeButton(t i18n.Strings, s *TradeDockState, open bool, hint *core.Signal[string], a TradeDockActions) core.Node {
	locked := s == nil || s.Reason != ""
	label := t.Trade.Title
	aria := t.Trade.Title
	if !locked {
		aria = t.Trade.Aria
	}
	return core.View{
		TestID: "hud-trade-toggle",
		Style: func() core.Style {
			st := buildToolbarStyle(open)
			// 联排（.home_bottom-split .home_trade-block > .home_build-toolbar）：
			// 左侧共边方角，右端 12 圆角
			st.CornerRadii = core.Corners{TopRight: tokens.Radius12, BottomRight: tokens.Radius12}
			st.Margin = core.Edges{Left: -1}
			return st
		}(),
		Label: aria,
		OnPress: func(core.PressEvent) {
			if locked {
				hint.Set(s.Reason)
				a.Open(false)
				return
			}
			hint.Set("")
			a.Open(!open)
		},
		Children: []core.Node{
			iconNode(locked, t),
			core.Text{Content: label, Style: buildLabel(buildOnDark(open, tokens.TextStrong))},
		},
	}
}

// iconNode 锁着给锁图标、解锁给金币图标（TS Show fallback）。
func iconNode(locked bool, t i18n.Strings) core.Node {
	if locked {
		return icons.Icon("Lock", 16)
	}
	return icons.Icon("Coin", 16)
}

// tradeMenu 是展开面板（.home_trade-menu 600px：页签 + 卖/买页 + 订单 + 科技）。
func tradeMenu(t i18n.Strings, s *TradeDockState, open bool, page string, tab *core.Signal[string],
	sell, buySel *tradeLotsSet, lots, buyLots *core.Signal[*tradeLotsSet], hint *core.Signal[string], a TradeDockActions) core.Node {
	children := []core.Node{
		core.View{
			Style:    core.Style{Direction: core.Row, Gap: buildTabsGap},
			Children: []core.Node{tradeTab(t, "sell", page, tab), tradeTab(t, "buy", page, tab)},
		},
	}
	if page == "sell" {
		children = append(children, tradeSellPage(t, s, sell, lots, a))
	} else {
		children = append(children, tradeBuyPage(t, s, buySel, buyLots, hint, a))
	}
	if len(s.Orders) > 0 {
		children = append(children, tradeOrders(t, s, a))
	}
	if techs := tradeShownTechs(s); len(techs) > 0 {
		children = append(children, tradeTech(t, s, techs, a))
	}
	return core.View{
		TestID: "hud-trade-menu",
		Style: func() core.Style {
			st := buildPanel(0.94)
			st.Width = core.Pt(600)
			st.Padding = core.Symmetric(6, 6)
			st.Direction = core.Column
			st.Gap = 2
			st.Shadows = tokens.ShadowFloat
			return st
		}(),
		Children: children,
	}
}

// tradeTab 是页签键（.home_build-tab 同款）。
func tradeTab(t i18n.Strings, id, current string, tab *core.Signal[string]) core.Node {
	label := t.Trade.Sell
	if id == "buy" {
		label = t.Trade.Buy
	}
	return core.View{
		TestID: "hud-trade-tab-" + id,
		Style: func() core.Style {
			s := buildTabStyle(current == id)
			s.FlexGrow = 1
			return s
		}(),
		OnPress: func(core.PressEvent) { tab.Set(id) },
		Children: []core.Node{
			core.Text{Content: label, Style: buildLabel(buildOnDark(current == id, tokens.TextMuted))},
		},
	}
}

// tradeSellPage 是卖出页：赶集标 + 各行（库存 / 步进 / 单价 / 增减）+ 合计 + 确认。
func tradeSellPage(t i18n.Strings, s *TradeDockState, sel *tradeLotsSet, lots *core.Signal[*tradeLotsSet], a TradeDockActions) core.Node {
	children := []core.Node{}
	if s.MarketDay {
		children = append(children, core.Text{Content: t.Festival.Market, Style: tradeMarketText()})
	}
	total := 0.0
	for _, row := range s.Offer {
		row := row
		count := tradeLotsGet(sel, row.Kind)
		total += count * row.Price
		children = append(children, tradeRow(t, s.Stock, row.Kind, row.Lot, row.Price, count,
			count <= 0, count >= row.Max,
			func() { lots.Set(tradeLotsWith(sel, row.Kind, count-1)) },
			func() { lots.Set(tradeLotsWith(sel, row.Kind, count+1)) }))
	}
	children = append(children, tradeTotalRow(t, fmt.Sprintf(t.Trade.TotalFmt, tradeNum(total)), total > 0, func() {
		if total <= 0 {
			return
		}
		a.Trade(tradeLotsMap(sel))
		lots.Set(tradeEmpty()) // 清空选择（TS confirm 同款）
	}))
	return core.View{
		Style:    core.Style{Direction: core.Column, Gap: 1},
		Children: children,
	}
}

// tradeBuyPage 是买入页：各行 + 合计 + 确认（金币不够钮禁用；放不下弹提示）。
func tradeBuyPage(t i18n.Strings, s *TradeDockState, sel *tradeLotsSet, buyLots *core.Signal[*tradeLotsSet], hint *core.Signal[string], a TradeDockActions) core.Node {
	// 先算整单合计：行的加号禁用条件看的是整单口径（TS buyTotal() 同款）
	buyTotal := 0.0
	buyUnits := 0.0
	for _, row := range s.Buy {
		count := tradeLotsGet(sel, row.Kind)
		buyTotal += count * row.Price
		buyUnits += count * row.Lot
	}
	children := []core.Node{}
	for _, row := range s.Buy {
		row := row
		count := tradeLotsGet(sel, row.Kind)
		children = append(children, tradeRow(t, s.Stock, row.Kind, row.Lot, row.Price, count,
			count <= 0, buyTotal+row.Price > s.Stock.At("coin"),
			func() { buyLots.Set(tradeLotsWith(sel, row.Kind, count-1)) },
			func() { buyLots.Set(tradeLotsWith(sel, row.Kind, count+1)) }))
	}
	coin := s.Stock.At("coin")
	disabled := buyTotal <= 0 || buyTotal > coin
	children = append(children, tradeTotalRow(t, fmt.Sprintf(t.Trade.BuyTotalFmt, tradeNum(buyTotal)), buyTotal > 0, func() {
		if disabled {
			return
		}
		if buyUnits > s.FreeSpace {
			// 买入整单放不下：拒绝下单并提示（TS confirmBuy）
			hint.Set("full")
			return
		}
		a.Buy(tradeLotsMap(sel))
		buyLots.Set(tradeEmpty())
	}))
	return core.View{
		Style:    core.Style{Direction: core.Column, Gap: 1},
		Children: children,
	}
}

// tradeRow 是一页里的资源行（.home_trade-item：图标 / 名 / 库存 / 步进 / 单价 / 增减）。
func tradeRow(t i18n.Strings, stock sim.ResourceStock, kind string, lot, price, count float64,
	minusDisabled, plusDisabled bool, onMinus, onPlus func()) core.Node {
	delta := []core.Node{}
	if count > 0 {
		delta = append(delta,
			core.View{
				Style:    tradeDeltaCountStyle(),
				Children: []core.Node{resIcon16(kind), core.Text{Content: tradeNum(-count * lot), Style: tradeNumText(false)}},
			},
			core.View{
				Style:    tradeGainStyle(),
				Children: []core.Node{icons.Icon("Coin", 16), core.Text{Content: "+" + tradeNum(count*price), Style: tradeNumText(true)}},
			})
	}
	return core.View{
		Style: tradeItemStyle(),
		Children: []core.Node{
			resIcon16(kind),
			core.Text{Content: t.Resources.Name[kind], Style: tradeNameText()},
			core.Text{Content: sim.FormatResource(stock.At(kind)), Style: tradeStockText()},
			tradeStep(count, minusDisabled, plusDisabled, onMinus, onPlus),
			core.Text{Content: fmt.Sprintf(t.Trade.RateFmt, tradeNum(lot), tradeNum(price)), Style: tradeRateText()},
			core.View{Style: tradeDeltaStyle(), Children: delta},
		},
	}
}

// tradeStep 是步进（− 计数 +）：禁用态由调用方按各自页的口径给。
func tradeStep(count float64, minusDisabled, plusDisabled bool, onMinus, onPlus func()) core.Node {
	return core.View{
		Style: core.Style{Direction: core.Row, AlignItems: core.AlignCenter, Gap: 4},
		Children: []core.Node{
			tradeStepButton("−", minusDisabled, onMinus),
			core.View{
				Style: core.Style{Width: core.Pt(28), Direction: core.Row, JustifyContent: core.JustifyCenter},
				Children: []core.Node{
					core.Text{Content: tradeNum(count), Style: tradeNumText(false)},
				},
			},
			tradeStepButton("+", plusDisabled, onPlus),
		},
	}
}

// tradeStepButton 是 − / + 钮（.home_trade-step button 26×26）。
func tradeStepButton(label string, disabled bool, onPress func()) core.Node {
	return core.View{
		Style: core.Style{
			Width:          core.Pt(26),
			Height:         core.Pt(26),
			BorderWidth:    1,
			BorderColor:    core.RGB(tokens.Border),
			CornerRadius:   8,
			Background:     core.RGB(0xffffff),
			Direction:      core.Row,
			AlignItems:     core.AlignCenter,
			JustifyContent: core.JustifyCenter,
			PointerEvents:  core.PointerEventsOn,
		},
		Children: []core.Node{core.Text{Content: label, Style: func() core.Style {
			s := tradeNumText(false)
			if disabled {
				s.Opacity = core.Alpha(0.35)
			}
			return s
		}()}},
		OnPress: func(core.PressEvent) {
			if !disabled {
				onPress()
			}
		},
	}
}

// tradeTotalRow 是合计行：左侧金币合计 + 右侧确认钮（.home_trade-total）。
func tradeTotalRow(t i18n.Strings, totalText string, hasTotal bool, onConfirm func()) core.Node {
	total := []core.Node{}
	if hasTotal {
		total = append(total, icons.Icon("Coin", 16), core.Text{Content: totalText, Style: tradeNumText(true)})
	}
	return core.View{
		Style: core.Style{
			Direction:   core.Row,
			AlignItems:  core.AlignCenter,
			Gap:         8,
			Margin:      core.Edges{Top: 2},
			Padding:     core.Edges{Top: 4, Bottom: 2, Left: 6, Right: 6},
			BorderWidth: 1,
			BorderColor: core.RGB(tokens.BorderSoft),
		},
		Children: []core.Node{
			core.View{Style: tradeGainStyle(), Children: total},
			tradeConfirmButton(t.Trade.Sell, hasTotal, onConfirm),
		},
	}
}

// tradeConfirmButton 是卖出 / 买入确认钮（.home_trade-confirm 深底白字 28 高）。
func tradeConfirmButton(label string, disabled bool, onPress func()) core.Node {
	return core.View{
		Style: core.Style{
			Height:         core.Pt(28),
			Padding:        core.Edges{Left: 12, Right: 12},
			BorderWidth:    1,
			BorderColor:    core.RGB(tokens.Border),
			CornerRadius:   8,
			Background:     core.RGB(0x3f3f46),
			Direction:      core.Row,
			AlignItems:     core.AlignCenter,
			JustifyContent: core.JustifyCenter,
			PointerEvents:  core.PointerEventsOn,
		},
		Children: []core.Node{core.Text{Content: label, Style: tradeNumText(true)}},
		OnPress: func(core.PressEvent) {
			if !disabled {
				onPress()
			}
		},
	}
}

// tradeOrders 是订单区（.home_trade-orders：组货一口价收购单）。
func tradeOrders(t i18n.Strings, s *TradeDockState, a TradeDockActions) core.Node {
	rows := []core.Node{}
	for index, order := range s.Orders {
		order := order
		chips := []core.Node{}
		canDeliver := !order.Done
		for _, item := range order.Items {
			if s.Stock.At(item.Kind) < item.Units {
				canDeliver = false
			}
			chips = append(chips, core.View{
				Style: tradeChipStyle(),
				Children: []core.Node{
					resIcon16(item.Kind),
					core.Text{Content: fmt.Sprintf(t.Trade.Order.ItemFmt, t.Resources.Name[item.Kind], tradeNum(item.Units)), Style: tradeNumText(false)},
				},
			})
		}
		submitLabel := t.Trade.Order.Submit
		if order.Done {
			submitLabel = t.Trade.Order.Done
		}
		rows = append(rows, core.View{
			Style: core.Style{Direction: core.Row, AlignItems: core.AlignCenter, Gap: 10, Padding: core.Symmetric(6, 6)},
			Children: []core.Node{
				core.View{Style: core.Style{Direction: core.Row, AlignItems: core.AlignCenter, Gap: 6, FlexGrow: 1}, Children: chips},
				core.View{
					Style:    tradeGainStyle(),
					Children: []core.Node{icons.Icon("Coin", 16), core.Text{Content: tradeNum(order.Coins), Style: tradeNumText(true)}},
				},
				tradeConfirmButton(submitLabel, !canDeliver, func() { a.DeliverOrder(index) }),
			},
		})
	}
	return core.View{
		Style: core.Style{Direction: core.Column, Gap: 1, Margin: core.Edges{Top: 2}},
		Children: append([]core.Node{core.View{
			Style: core.Style{Direction: core.Row, AlignItems: core.AlignCenter, Gap: 8, Padding: core.Edges{Left: 6, Right: 6}},
			Children: []core.Node{
				core.Text{Content: t.Trade.Order.Label, Style: tradeHeadText()},
				core.View{Style: core.Style{FlexGrow: 1, BorderWidth: 1, BorderColor: core.RGB(tokens.BorderSoft)}},
			},
		}}, rows...),
	}
}

// tradeShownTechs 还没买的科技卡（买下的移除；顺序即展示顺序）。
func tradeShownTechs(s *TradeDockState) []sim.TechSpec {
	shown := []sim.TechSpec{}
	for _, spec := range sim.TechSpecs {
		owned := false
		for _, id := range s.Tech.Owned {
			if id == spec.ID {
				owned = true
				break
			}
		}
		if !owned {
			shown = append(shown, spec)
		}
	}
	return shown
}

// tradeTech 是科技区（.home_trade-tech：几张卡横排，买下的移除）。
func tradeTech(t i18n.Strings, s *TradeDockState, techs []sim.TechSpec, a TradeDockActions) core.Node {
	items := []core.Node{}
	for _, spec := range techs {
		spec := spec
		items = append(items, tradeTechCard(t, s, spec, a))
	}
	itemsStyle := core.Style{Direction: core.Row, AlignItems: core.AlignStretch, Gap: 4}
	if len(items) == 1 {
		// 只剩一张时居中且限宽（.home_trade-tech-items-single）
		itemsStyle.JustifyContent = core.JustifyCenter
	}
	return core.View{
		Style: core.Style{
			Direction:   core.Column,
			Margin:      core.Edges{Top: 2},
			Padding:     core.Edges{Top: 4},
			BorderWidth: 1,
			BorderColor: core.RGB(tokens.BorderSoft),
		},
		Children: []core.Node{
			core.View{
				Style:    core.Style{Padding: core.Edges{Left: 6, Right: 6, Bottom: 3}},
				Children: []core.Node{core.Text{Content: t.Trade.Tech.Label, Style: tradeHeadText()}},
			},
			core.View{Style: itemsStyle, Children: items},
		},
	}
}

// tradeTechCard 是一张科技卡（图标 + 名 + 一句话 + 费用 + 购买）。
func tradeTechCard(t i18n.Strings, s *TradeDockState, spec sim.TechSpec, a TradeDockActions) core.Node {
	icon := "Sapling"
	switch spec.ID {
	case "corn":
		icon = "Corn"
	case "tax":
		icon = "Coin"
	}
	// 一句话：带数字的两张从数值表插值（TS blurbOf）
	blurb := t.Trade.Tech.Blurb[spec.ID]
	switch spec.ID {
	case "corn":
		blurb = fmt.Sprintf(t.Trade.Tech.CornBlurbFmt, int(math.Round((sim.CornMultiplier-1)*100)))
	case "tax":
		blurb = fmt.Sprintf(t.Trade.Tech.TaxBlurbFmt, sim.TaxPeoplePerGroup, sim.TaxCoinsPerGroup)
	}
	costs := []core.Node{core.Text{Content: t.Trade.Tech.Buy, Style: tradeBuyLabelText()}}
	costLabel := ""
	for _, cost := range spec.Cost {
		label := fmt.Sprintf(t.Build.CostFmt, t.Resources.Name[cost.Kind], tradeNum(cost.Amount))
		if costLabel != "" {
			costLabel += " + "
		}
		costLabel += label
		costs = append(costs, core.View{
			Style: tradeCostChipStyle(),
			Children: []core.Node{
				resIcon16(cost.Kind),
				core.Text{Content: tradeNum(cost.Amount), Style: tradeNumText(false)},
			},
		})
	}
	affordable := sim.CanAfford(s.Stock, spec.Cost)
	return core.View{
		TestID: "hud-trade-tech-" + spec.ID,
		Style: func() core.Style {
			st := tradeTechItemStyle()
			if len(sim.TechSpecs)-len(s.Tech.Owned) == 1 {
				st.FlexBasis = core.Pt(200) // 只剩一张限宽
			}
			return st
		}(),
		Label: fmt.Sprintf(t.Trade.Tech.BuyAriaFmt, t.Trade.Tech.Name[spec.ID], costLabel),
		OnPress: func(core.PressEvent) {
			if affordable {
				a.BuyTech(spec.ID)
			}
		},
		Children: []core.Node{
			core.View{
				Style: core.Style{
					Width: core.Pt(64), Height: core.Pt(64), Padding: core.Symmetric(9, 9),
					Background: core.RGB(0xffffff), CornerRadius: 12,
					BorderWidth: 1, BorderColor: core.RGB(tokens.Border),
				},
				Children: []core.Node{icons.Icon(icon, 44)},
			},
			core.Text{Content: t.Trade.Tech.Name[spec.ID], Style: buildNameText()},
			core.Text{Content: blurb, Style: buildBlurbText()},
			core.View{
				Style:    tradeCostsStyle(),
				Children: costs,
			},
		},
	}
}

// —— 小件 ——

// resIcon16 是资源图标 16px（行内多处用）。
func resIcon16(kind string) core.Node {
	return core.SVGView{SVG: icons.ResourceSVG(kind), Style: core.Style{Width: core.Pt(16), Height: core.Pt(16)}}
}

// tradeNum 是 JS 风格的数字读数（整数不带小数点）。
func tradeNum(v float64) string {
	return strconv.FormatFloat(v, 'f', -1, 64)
}

// —— 样式（.home_trade 一族；数值照抄 app.css）——

// tradeItemStyle 是资源行（.home_trade-item）。
func tradeItemStyle() core.Style {
	return core.Style{
		Direction:     core.Row,
		AlignItems:    core.AlignCenter,
		Gap:           8,
		Padding:       core.Symmetric(2, 6),
		Color:         core.RGB(tokens.TextStrong),
		PointerEvents: core.PointerEventsNone,
	}
}

// tradeNameText 是资源名（.home_trade-name flex:1）。
func tradeNameText() core.Style {
	s := tokens.TextStyle(tokens.SizeBody, tokens.WeightRegular, core.RGB(tokens.TextStrong))
	s.FlexGrow = 1
	return s
}

// tradeStockText 是库存读数（#71717a tabular）。
func tradeStockText() core.Style {
	s := tokens.TextStyle(tokens.SizeBody, tokens.WeightRegular, core.RGB(tokens.TextMuted))
	s.FontVariant = core.FontTabularNums
	return s
}

// tradeRateText 是单价（64px 右对齐 #71717a）。
func tradeRateText() core.Style {
	s := tokens.TextStyle(tokens.SizeBody, tokens.WeightRegular, core.RGB(tokens.TextMuted))
	s.FontVariant = core.FontTabularNums
	s.TextAlign = core.TextAlignEnd
	s.Width = core.Pt(64)
	return s
}

// tradeDeltaStyle 是增减区（136px 右对齐）。
func tradeDeltaStyle() core.Style {
	return core.Style{Direction: core.Row, AlignItems: core.AlignCenter, JustifyContent: core.JustifyEnd, Gap: 8, Width: core.Pt(136)}
}

// tradeDeltaCountStyle 是减量项（66px）。
func tradeDeltaCountStyle() core.Style {
	return core.Style{Direction: core.Row, AlignItems: core.AlignCenter, JustifyContent: core.JustifyEnd, Gap: 4, Width: core.Pt(66)}
}

// tradeGainStyle 是金币项（#a16207 tabular，min 56）。
func tradeGainStyle() core.Style {
	return core.Style{Direction: core.Row, AlignItems: core.AlignCenter, JustifyContent: core.JustifyEnd, Gap: 4, MinWidth: core.Pt(56)}
}

// tradeNumText 是数字文字（tabular；gain 用 #a16207、中性用 #71717a）。
func tradeNumText(gain bool) core.Style {
	color := uint32(tokens.TextMuted)
	if gain {
		color = 0xa16207
	}
	s := tokens.TextStyle(tokens.SizeBody, tokens.WeightRegular, core.RGB(color))
	s.FontVariant = core.FontTabularNums
	return s
}

// tradeMarketText 是赶集标（#b45309）。
func tradeMarketText() core.Style {
	s := tokens.TextStyle(tokens.SizeBody, tokens.WeightRegular, core.RGB(0xb45309))
	s.Padding = core.Edges{Left: 6, Right: 6}
	return s
}

// tradeHeadText 是区块标题（15/600 #3f3f46）。
func tradeHeadText() core.Style {
	return tokens.TextStyle(tokens.SizeBody, tokens.WeightSemiBold, core.RGB(tokens.TextStrong))
}

// tradeChipStyle 是订单项胶囊（.home_trade-order-chip）。
func tradeChipStyle() core.Style {
	return core.Style{
		Direction:    core.Row,
		AlignItems:   core.AlignCenter,
		Gap:          5,
		Padding:      core.Symmetric(3, 12),
		BorderWidth:  1,
		BorderColor:  core.RGB(tokens.BorderSoft),
		CornerRadius: 8,
		Background:   core.RGB(0xfafafa),
	}
}

// tradeCostChipStyle 是科技费用项（.home_build-cost 同款）。
func tradeCostChipStyle() core.Style {
	return core.Style{Direction: core.Row, AlignItems: core.AlignCenter, Gap: 4}
}

// tradeCostsStyle 是费用行（wrap 居中）。
func tradeCostsStyle() core.Style {
	return core.Style{
		Direction:      core.Row,
		Wrap:           core.Wrap,
		AlignItems:     core.AlignCenter,
		JustifyContent: core.JustifyCenter,
		Gap:            6,
		MinHeight:      core.Pt(16),
		Margin:         core.Edges{Top: 2},
	}
}

// tradeBuyLabelText 是「购买」字样（15/600 #3f3f46）。
func tradeBuyLabelText() core.Style {
	s := tokens.TextStyle(tokens.SizeBody, tokens.WeightSemiBold, core.RGB(tokens.TextStrong))
	s.LineHeightMultiple = 1
	return s
}

// tradeTechItemStyle 是科技卡（.home_trade-tech-item：列 + 居中 + 12 圆角）。
func tradeTechItemStyle() core.Style {
	return core.Style{
		FlexGrow:      1,
		FlexBasis:     core.Pt(0),
		Direction:     core.Column,
		AlignItems:    core.AlignCenter,
		Gap:           6,
		Padding:       core.Edges{Top: 10, Bottom: 12, Left: 12, Right: 12},
		CornerRadius:  12,
		PointerEvents: core.PointerEventsOn,
	}
}
