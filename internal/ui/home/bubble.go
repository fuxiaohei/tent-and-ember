package home

// bubble.go：格子正上方的一条提示（TS TileBubbleView 75 行 + HomeView 的
// showBubble 口径）：落位被拒的原因、「人口 +4」、「木头 +4」、缺粮 / 缺柴。
//
// 同一时间只留一条，点一下提前收；非 sticky 的 1.8 秒自收（BUBBLE_MS）。
// 异常优先：blocked / stalled / shortage 不让普通提示盖掉（ERROR_BUBBLES）；
// 同一条常驻异常（工地无人）不重播、不重设定时器。位置是弹出时刻的屏幕锚点
// 快照（TS anchorOf 同款）：镜头短时间不动，气泡短命，不跟不追。
//
// 归属：更完整的「头顶读数编排」（人口/采集气泡、工地进度挂点）在 5.8
// siteMarkers；这里先把 5.4 流程要用的 blocked 气泡与通用机制落齐。

import (
	"log"
	"time"

	"github.com/nsgo-dev/nsgo/core"

	"tiny-town-go/internal/audio"
	"tiny-town-go/internal/sim"
	"tiny-town-go/internal/ui/icons"
	"tiny-town-go/internal/ui/tokens"
)

// audioCueForNotice 是 TS sfx.cueForNotice 的映射。
func audioCueForNotice(kind string) (string, int) { return audio.CueForNotice(kind) }

// 气泡种类（TS TileBubble['kind']）。
const (
	BubbleBlocked  = "blocked"  // 不能落位的原因
	BubblePeople   = "people"   // 人口 +N
	BubbleGather   = "gather"   // 采到 / 送到资源
	BubbleStalled  = "stalled"  // 工地没有工人
	BubbleShortage = "shortage" // 缺粮 / 缺柴
)

// bubbleKeep 是非 sticky 气泡的停留时长（TS BUBBLE_MS 1800）。
const bubbleKeep = 1800 * time.Millisecond

// bubbleIsError 是不是异常类（TS ERROR_BUBBLES：不让普通提示盖掉）。
func bubbleIsError(kind string) bool {
	return kind == BubbleBlocked || kind == BubbleStalled || kind == BubbleShortage
}

// hudBubble 是屏上那条气泡（TS TileBubble + bubbleId/定时器）。
type hudBubble struct {
	ID       int
	Kind     string
	Text     string
	Aria     string // 读屏名：图标加数字读不成句子（TS aria）
	Resource string // gather 那条拉的是什么资源：决定图标
	Coord    sim.TileCoord
	X, Y     float64
}

// Bubble 在某一格正上方弹一条提示（TS HomeView 的 showBubble；x/y = 锚点）。
// 语义：异常不被普通提示盖掉；sticky 同条不重播；非 sticky 1.8 秒自收。
func (h *Hud) Bubble(kind, text, aria, resource string, coord sim.TileCoord, x, y float64, sticky bool) {
	if open := h.bubble.GetUntracked(); open != nil {
		if !bubbleIsError(kind) && bubbleIsError(open.Kind) {
			log.Printf("tiny-town/ui: 气泡被拦（异常优先）kind=%s", kind)
			return // 异常优先：还挂着的异常提示不让普通提示盖掉
		}
		if sticky && open.Kind == kind && open.Coord == coord {
			return // 同一条常驻异常已经在屏上：不重播、不重设定时器（按格比：镜头移动改 x/y 不重弹）
		}
	}
	h.bubbleID++
	id := h.bubbleID
	h.bubble.Set(&hudBubble{ID: id, Kind: kind, Text: text, Aria: aria, Resource: resource, Coord: coord, X: x, Y: y})
	log.Printf("tiny-town/ui: 气泡弹出 kind=%s 位置=(%.0f,%.0f) %q", kind, x, y, text)
	if sticky {
		return
	}
	h.cx.Run(func() {
		h.cx.AfterFunc(bubbleKeep, func() {
			if open := h.bubble.GetUntracked(); open != nil && open.ID == id {
				h.bubble.Set(nil)
			}
		})
	})
}

// bubbleNode 画气泡（按钮胶囊：点一下提前收，TS onDismiss）。
// 定位口径：显式盒锚在 (x,y)、胶囊流内居中落盒底（toast/下拉同款结构）——
// Absolute + 内容自适应 + Transform 的组合实测不出画（P5.4 排障），不赌。
func (h *Hud) bubbleNode() core.Node {
	return core.Dynamic(func(*core.Scope) core.Node {
		b := h.bubble.Get()
		if b == nil {
			return core.View{}
		}
		if uiTraceOn {
			// 注意：这条在 Dynamic 内部，父级（整棵 HUD）重建时也会重估——
			// 打印次数 ≈ 气泡存活期间的重建次数，不是气泡数量。
			log.Printf("tiny-town/ui: 气泡节点挂树 kind=%s at=(%.0f,%.0f)", b.Kind, b.X, b.Y)
		}
		return core.View{
			TestID: "hud-bubble-" + b.Kind,
			Role:   core.RoleStatus, // TS TileBubbleView role="status"
			Style:  bubbleAnchorStyle(core.Points(b.X), core.Points(b.Y)),
			Children: []core.Node{core.View{
				Style: func() core.Style {
					s := bubbleStyle(b.Kind)
					s.FocusVisible = tokens.FocusRing(tokens.FocusMuted, 2) // :focus-visible #a1a1aa offset 2
					return s
				}(),
				Label: b.Aria, // 读屏名：图标 + 数字/原因读不成句子（TS aria-label）
				OnPress: func(core.PressEvent) {
					log.Printf("tiny-town/ui: 气泡点掉（%s）", b.Kind)
					h.bubble.Set(nil)
				},
				Children: []core.Node{
					bubbleIcon(b),
					core.Text{Content: b.Text, Style: bubbleTextStyle(b.Kind)},
				},
			}},
		}
	})
}

// bubbleIcon 是气泡左边的图标（TS TileBubbleView：异常 Alert / gather 资源 / 人口 People）。
func bubbleIcon(b *hudBubble) core.Node {
	switch b.Kind {
	case BubbleGather:
		return core.Icon{SVG: icons.ResourceSVG(b.Resource), Style: core.Style{Width: core.Pt(bubbleIconSize), Height: core.Pt(bubbleIconSize)}}
	case BubblePeople:
		return icons.Icon("People", bubbleIconSize)
	default:
		return icons.Icon("Alert", bubbleIconSize)
	}
}
