package home

// siteprogress.go：工地头顶的建造进度环（TS siteMarkers 的进度那一档的最小实现）。
//
// 数据来自世界读模型：`view().sites[]` 里 stage != finished 的那些，
// progress 0~1、锚点是格子投影出来的屏幕坐标。壳每帧算一次、**只在与上次
// 不同时**才推信号（坐标取整到像素：镜头不动就零重建）。
//
// 与 HUD 慢状态分家（P5.4 教训）：这层只读自己的信号，资源/人口变不重建它。
// 头顶读数编排（+N 气泡 / 满仓 / 采空 / 愿望 / 来客）在 sitemarkers.go（5.8-3）。

import (
	"github.com/nsgo-dev/nsgo/core"
)

// SiteProgress 是一个工地的进度环读数。
type SiteProgress struct {
	Key      string  // 区分工地（格坐标），供测试与排障
	X, Y     float64 // 屏幕锚点（格子中心）
	Progress float64 // 0~1（两段建造合起来）
}

// siteProgressSet 包一层：信号要求 comparable，切片不满足（指针可以）。
type siteProgressSet struct{ list []SiteProgress }

// SetSiteProgress 推工地进度：内容没变就不写信号（避免每帧重建）。
func (h *Hud) SetSiteProgress(list []SiteProgress) {
	prev := h.sites.GetUntracked()
	if prev != nil && sameSiteProgress(prev.list, list) {
		return
	}
	h.sites.Set(&siteProgressSet{list: list})
}

// sameSiteProgress 逐项比（切片不能直接比较）。
func sameSiteProgress(a, b []SiteProgress) bool {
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

// siteProgressNode 是进度环层：全屏不接指针的盒子，每座工地一枚 44×44 气泡。
func (h *Hud) siteProgressNode() core.Node {
	return core.Dynamic(func(*core.Scope) core.Node {
		set := h.sites.Get()
		if set == nil || len(set.list) == 0 {
			return core.View{}
		}
		list := set.list
		// 每个工地一枚自带小盒的锚（不铺全屏）：Dynamic 重建出的子树里
		// PointerEvents 的继承不会重算（core.updatePointerEvents 只跟 t.pointersMoved），
		// 全屏层会以 Auto 的 native 视图盖住地图，把鼠标事件全吞掉（施工中点 tile
		// 无反应的真凶）。小盒最坏只吃掉气泡自己那 44×44。
		children := make([]core.Node, 0, len(list))
		for _, site := range list {
			children = append(children, core.View{
				TestID: "hud-site-progress",
				Style: core.Style{
					Position:      core.Absolute,
					Left:          core.Pt(core.Points(site.X) - progressSize/2),
					Top:           core.Pt(core.Points(site.Y) - progressSize - 6),
					Width:         core.Pt(progressSize),
					Height:        core.Pt(progressSize),
					PointerEvents: core.PointerEventsNone,
				},
				Children: []core.Node{BuildProgress(site.Progress, h.hammer)},
			})
		}
		return core.View{Children: children}
	})
}
