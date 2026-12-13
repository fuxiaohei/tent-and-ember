package home

// headmarkers.go：场地头顶的小图标（TS HeadMarkers 64 行 + .home_full 样式族）。
//
// 满仓 / 暂停 / 采空（缺哪种资源定图标）/ 商队可交易 / 有人想走 / 有愿望 / 门外来客
// ——七种一小泡，位置由编排层（sitemarkers.go）每帧按格子重投影后推信号，本文件
// 只管画。TS 里 trade 换白底金字、paused 换素色，其余用基础红泡；depleted 再压
// 一道 45° 斜杠。
//
// 有意偏差：TS role="img"——NSGo Role 枚举无 img 档，留 Label（读屏名照给）。

import (
	"github.com/nsgo-dev/nsgo/core"

	"tiny-town-go/internal/sim"
	"tiny-town-go/internal/ui/i18n"
	"tiny-town-go/internal/ui/icons"
	"tiny-town-go/internal/ui/tokens"
)

// 头顶图标种类（TS HeadMarker['kind']）。
const (
	HeadFull     = "full"     // 满仓（harvest.full / farm.full）
	HeadPaused   = "paused"   // 暂停
	HeadTrade    = "trade"    // 商队可交易（市场头顶）
	HeadLeaving  = "leaving"  // 有人想走（住处头顶）
	HeadWish     = "wish"     // 有愿望（提的人住处头顶）
	HeadGuest    = "guest"    // 门外来客（中心头顶）
	HeadDepleted = "depleted" // 采空（缺哪种资源定图标）
)

// headSize/headLift 是小泡几何（.home_full 26×26 + translate(-50%,-100%) translateY(-6)）。
const (
	headSize = 26
	headLift = 6
)

// HeadMarker 是一枚头顶小图标（TS HeadMarker 判别联合；Resource 只有 depleted 带）。
type HeadMarker struct {
	Coord    sim.TileCoord
	X, Y     float64
	Kind     string
	Resource string
}

// headMarkerSet 包一层：信号要求 comparable，切片不满足（指针可以）。
type headMarkerSet struct{ list []HeadMarker }

// SetHeadMarkers 推头顶图标：内容没变就不写信号（TS headsSame 同款去抖）。
func (h *Hud) SetHeadMarkers(list []HeadMarker) {
	prev := h.heads.GetUntracked()
	if prev != nil && sameHeadMarkers(prev.list, list) {
		return
	}
	h.heads.Set(&headMarkerSet{list: list})
}

// sameHeadMarkers 逐项比（HeadMarker 可比较，整片 == 即可）。
func sameHeadMarkers(a, b []HeadMarker) bool {
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		if a[i] != b[i] {
			return false
		}
	}
	return true
}

// headMarkersNode 是头顶图标层：全屏不接指针的盒子，每枚一小泡。
func (h *Hud) headMarkersNode() core.Node {
	return core.Dynamic(func(*core.Scope) core.Node {
		set := h.heads.Get()
		if set == nil || len(set.list) == 0 {
			return core.View{}
		}
		children := make([]core.Node, 0, len(set.list))
		for _, m := range set.list {
			children = append(children, headMarkerNode(m))
		}
		return core.View{
			Style: core.Style{
				Position:      core.Absolute,
				Left:          core.Pt(0),
				Top:           core.Pt(0),
				Right:         core.Pt(0),
				Bottom:        core.Pt(0),
				PointerEvents: core.PointerEventsNone,
			},
			Children: children,
		}
	})
}

// headMarkerNode 画一枚（TS <span class="home_full …">：图标 + depleted 的斜杠）。
func headMarkerNode(m HeadMarker) core.Node {
	kids := []core.Node{headMarkerIcon(m)}
	if m.Kind == HeadDepleted {
		// 斜杠（.home_full-depleted::after：16×2 条 rotate(-45deg) 压在图标上）
		kids = append(kids, core.View{
			Style: core.Style{
				Position:     core.Absolute,
				Left:         core.Pt((headSize - 16) / 2),
				Top:          core.Pt((headSize - 2) / 2),
				Width:        core.Pt(16),
				Height:       core.Pt(2),
				CornerRadius: 1,
				Background:   core.RGB(tokens.Danger), // 斜杠：depleted 恒红泡，随泡色
				Transforms:   mustTileTransform("rotate(-45deg)"),
			},
		})
	}
	return core.View{
		TestID:   "hud-head-" + m.Kind,
		Label:    headMarkerAria(m),
		Style:    headMarkerStyle(m),
		Children: kids,
	}
}

// headMarkerIcon 是小泡里的图标（TS headMarkerIcon）。
func headMarkerIcon(m HeadMarker) core.Node {
	switch m.Kind {
	case HeadTrade:
		return icons.Icon("Coin", 15)
	case HeadPaused:
		return icons.Icon("PauseMark", 15)
	case HeadLeaving:
		return icons.Icon("ArrowLeft", 15)
	case HeadWish, HeadGuest: // guest 与 wish 同图标（TS 同款）
		return icons.Icon("Wish", 15)
	case HeadDepleted:
		return core.Icon{SVG: icons.ResourceSVG(m.Resource), Style: core.Style{Width: core.Pt(14), Height: core.Pt(14)}}
	default: // HeadFull：满仓也用 Alert（TS default 分支同款）
		return icons.Icon("Alert", 15)
	}
}

// headMarkerAria 是小泡的读屏名（TS headMarkerAria）。
func headMarkerAria(m HeadMarker) string {
	t := i18n.T()
	switch m.Kind {
	case HeadTrade:
		return t.Trade.Aria
	case HeadPaused:
		return t.Build.PausedAria
	case HeadLeaving:
		return t.Mood.LeavingAria
	case HeadWish:
		return t.Petition.BubbleAria
	case HeadGuest:
		return t.Guests.BubbleAria
	case HeadDepleted:
		return t.Harvest.DepletedAria
	default:
		return t.Harvest.FullAria
	}
}

// headMarkerStyle 是小泡外壳：显式盒锚 (x,y)（translate(-50%,-100%) -6 的显式化，
// BuildProgress 同款手法）+ 三档配色。
func headMarkerStyle(m HeadMarker) core.Style {
	s := core.Style{
		Position:       core.Absolute,
		Left:           core.Pt(core.Points(m.X) - headSize/2),
		Top:            core.Pt(core.Points(m.Y) - headSize - headLift),
		Width:          core.Pt(headSize),
		Height:         core.Pt(headSize),
		CornerRadius:   tokens.RadiusPill,
		BorderWidth:    1,
		BorderColor:    core.RGB(tokens.DangerSoft), // #fecaca
		Background:     core.RGBA(0xfff7f7, 0.96),
		Color:          core.RGB(tokens.Danger), // #b91c1c
		Shadows:        tokens.ShadowPanel,
		AlignItems:     core.AlignCenter,
		JustifyContent: core.JustifyCenter,
		PointerEvents:  core.PointerEventsNone,
	}
	switch m.Kind {
	case HeadPaused: // 素色（.home_full-paused）
		s.BorderColor = core.RGB(tokens.Border)
		s.Background = core.RGBA(0xfafafa, 0.96)
		s.Color = core.RGB(tokens.TextMuted)
	case HeadTrade: // 白底金字（.home_trade）
		s.BorderColor = core.RGB(tokens.Border)
		s.Background = core.RGBA(0xffffff, 0.96)
		s.Color = core.RGB(tokens.WarnDeep) // #a16207
	}
	return s
}
