package home

// sitemarkers.go：头顶读数编排（TS siteMarkers.ts 229 行的 createSiteMarkers/syncSites）。
//
// 每帧跑一遍，四件事：
//   ① stalled 气泡——没有工人的工地（stage != finished、有岗位、工人空）地基上方
//      常驻一条红提示，盖掉建造进度环；同条常驻不重播（Bubble 内部去重）。
//   ② 采伐气泡——每跨 4 点（GatherBubblePoints）弹一条「+N」；暂停 / 没工人的场
//      不冒泡但档位记账跟上，恢复后从当前档位接着算；屏上有气泡时不弹。
//   ③ 七种头顶小图标——paused > depleted > full 的优先级、trade / leaving /
//      wish / guest 各一枚（headmarkers.go 画）。
//   ④ 工地进度环——无工人的让位给红提示（siteprogress.go 画）。
//
// 位置每帧按格子重投影（anchorOf），投影失败 fallback 上一帧的坐标（TS
// `at?.x ?? was?.x ?? 0` 同款）。状态 woodShown（每座伐木场上次报到 UI 的档位）
// 挂 Hud 长命，重建不丢（TS createSiteMarkers 闭包同款）。

import (
	"fmt"
	"math"

	"tiny-town-go/internal/game"
	"tiny-town-go/internal/sim"
	"tiny-town-go/internal/sim/world"
	"tiny-town-go/internal/ui/i18n"
)

// anchorFn 是格子 → 屏幕锚点（drv.AnchorOf 的形状）。
type anchorFn func(sim.TileCoord) (game.Anchor, bool)

// SyncSiteMarkers 每帧编排头顶读数（TS syncSites）。anchorOf 投影格子到屏幕。
func (h *Hud) SyncSiteMarkers(view *world.WorldView, anchorOf anchorFn) {
	t := i18n.T()

	// —— ① stalled 气泡：第一个没有工人的工地 ——
	var stalled *world.SiteView
	for i := range view.Sites {
		site := &view.Sites[i]
		if site.Stage != "finished" && sim.JobSlotsOf(site.Building) > 0 && len(site.Workers) == 0 {
			stalled = site
			break
		}
	}
	shown := h.bubble.GetUntracked()
	if stalled != nil {
		x, y := h.markerXY(anchorOf, view, stalled.Coord)
		if shown == nil || shown.Kind != BubbleStalled || shown.Coord != stalled.Coord {
			h.Bubble(BubbleStalled, t.Build.Stalled, t.Build.StalledAria, "", stalled.Coord, x, y, true)
		}
	} else if shown != nil && shown.Kind == BubbleStalled {
		h.bubble.Set(nil) // 工地有人了：收掉红提示
	}

	// —— ② 采伐气泡：每跨 4 点一条「+N」——
	for i := range view.Sites {
		site := &view.Sites[i]
		harvest := site.Harvest
		if harvest == nil {
			continue
		}
		key := sim.TileKey(site.Coord)
		level := int(math.Floor(harvest.Stored / sim.GatherBubblePoints))
		// 暂停 / 没工人的场不再冒采集气泡；档位记账跟上，恢复后从当前档位接着算
		if site.Paused || len(site.Workers) == 0 {
			h.woodShown[key] = level
			continue
		}
		shownLevel, seen := h.woodShown[key]
		h.woodShown[key] = level
		if h.bubble.GetUntracked() != nil || !seen || level <= shownLevel {
			continue
		}
		amount := (level - shownLevel) * sim.GatherBubblePoints
		x, y := h.markerXY(anchorOf, view, site.Coord)
		aria := fmt.Sprintf(t.Harvest.GatheredAriaFmt, t.Resources.Name[harvest.Resource], amount)
		h.Bubble(BubbleGather, fmt.Sprintf("+%d", amount), aria, harvest.Resource, site.Coord, x, y, false)
	}

	// —— ③ 头顶小图标：paused > depleted > full，加 trade / leaving / wish / guest ——
	prev := h.heads.GetUntracked()
	wasByKey := map[string]HeadMarker{}
	if prev != nil {
		for _, m := range prev.list {
			wasByKey[sim.TileKey(m.Coord)] = m
		}
	}
	heads := []HeadMarker{}
	for i := range view.Sites {
		site := &view.Sites[i]
		exhausted := site.Harvest != nil && site.Harvest.Exhausted
		full := (site.Harvest != nil && site.Harvest.Full) || (site.Farm != nil && site.Farm.Full)
		if !site.Paused && !exhausted && !full {
			continue
		}
		x, y := h.markerXY(anchorOf, view, site.Coord)
		m := HeadMarker{Coord: site.Coord, X: x, Y: y, Kind: HeadFull}
		if site.Paused {
			m.Kind = HeadPaused
		} else if exhausted {
			m.Kind = HeadDepleted
			m.Resource = site.Harvest.Resource
		}
		heads = append(heads, m)
	}
	// 商队驻扎在市场边时：市场头顶一枚常驻可交易（去程 / 回程不给）
	if market := findMarket(view); market != nil && view.Caravan != nil &&
		(view.Caravan.Stage == "resting" || view.Caravan.Stage == "camped") {
		x, y := h.markerXY(anchorOf, view, market.Coord)
		heads = append(heads, HeadMarker{Coord: market.Coord, X: x, Y: y, Kind: HeadTrade})
	}
	// 「想走」小泡：想走档的村民住处各一枚（按住处去重）
	for _, home := range leavingHomes(view) {
		x, y := h.markerXY(anchorOf, view, home)
		heads = append(heads, HeadMarker{Coord: home, X: x, Y: y, Kind: HeadLeaving})
	}
	// 愿望小泡：提的人住处一枚（了结就收）
	if info := view.Petition; info != nil && info.Result == nil {
		for _, v := range view.Villagers {
			if v.ID == info.VillagerID {
				x, y := h.markerXY(anchorOf, view, v.Home)
				heads = append(heads, HeadMarker{Coord: v.Home, X: x, Y: y, Kind: HeadWish})
				break
			}
		}
	}
	// 门外新人小泡：人在等答复期间挂在中心
	if g := view.Guests; g != nil && g.Phase == "waiting" {
		x, y := h.markerXY(anchorOf, view, g.Center)
		heads = append(heads, HeadMarker{Coord: g.Center, X: x, Y: y, Kind: HeadGuest})
	}
	h.SetHeadMarkers(heads)

	// —— ④ 工地进度环：无工人的不画（位置让给红提示）——
	rings := []SiteProgress{}
	for i := range view.Sites {
		site := &view.Sites[i]
		if site.Stage == "finished" {
			continue
		}
		if sim.JobSlotsOf(site.Building) > 0 && len(site.Workers) == 0 {
			continue
		}
		x, y := h.markerXY(anchorOf, view, site.Coord)
		rings = append(rings, SiteProgress{
			Key:      sim.TileKey(site.Coord),
			X:        math.Round(x),
			Y:        math.Round(y),
			Progress: math.Round(site.Progress*100) / 100,
		})
	}
	h.SetSiteProgress(rings)
}

// markerXY 是格子的屏幕锚点：投影失败 fallback 上一帧同格坐标（TS `at?.x ?? was?.x ?? 0`）。
func (h *Hud) markerXY(anchorOf anchorFn, view *world.WorldView, coord sim.TileCoord) (float64, float64) {
	if at, ok := anchorOf(coord); ok {
		return at.X, at.Y
	}
	if prev := h.heads.GetUntracked(); prev != nil {
		key := sim.TileKey(coord)
		for _, m := range prev.list {
			if sim.TileKey(m.Coord) == key {
				return m.X, m.Y
			}
		}
	}
	if prev := h.sites.GetUntracked(); prev != nil {
		key := sim.TileKey(coord)
		for _, r := range prev.list {
			if r.Key == key {
				return r.X, r.Y
			}
		}
	}
	return 0, 0
}

// findMarket 是市场那格（TS view.sites.find(building === 'market')）。
func findMarket(view *world.WorldView) *world.SiteView {
	for i := range view.Sites {
		if view.Sites[i].Building == "market" {
			return &view.Sites[i]
		}
	}
	return nil
}

// leavingHomes 是想走档村民的住处（去重、按名册序；TS Map 去重同款）。
func leavingHomes(view *world.WorldView) []sim.TileCoord {
	seen := map[string]bool{}
	homes := []sim.TileCoord{}
	for _, v := range view.Villagers {
		if sim.MoodBandOf(v.Mood) != sim.MoodLeaving {
			continue
		}
		key := sim.TileKey(v.Home)
		if seen[key] {
			continue
		}
		seen[key] = true
		homes = append(homes, v.Home)
	}
	return homes
}
