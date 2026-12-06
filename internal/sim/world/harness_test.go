// 镜像 TS test/world/harness.ts（rev acb1c08）。
// 世界集成测试的公共夹具：推进时间、挑空地、落营地。只收「多个用例都会用到的动作」，不包断言。
// 另含 fp/cp/ip/bp/sp 指针小助手（其他组测试直接用，勿重复定义）。
package world

import (
	"tiny-town-go/internal/sim"
)

// AdvanceTo 把世界推到指定游戏秒；目标应该比现在晚。
func AdvanceTo(w *GameWorld, target float64) {
	w.Input.RealSeconds = (target - w.View().Seconds) / (sim.GameSecondsPerRealSecond * float64(sim.DefaultSpeed))
	w.Tick()
}

// AdvanceBy 按游戏秒往前推一段（TS 私有 advanceBy，Go 测试跨文件用，导出）。
func AdvanceBy(w *GameWorld, seconds float64) {
	w.Input.RealSeconds = seconds / (sim.GameSecondsPerRealSecond * float64(sim.DefaultSpeed))
	w.Tick()
}

// buildSitesOf 是 TS 的结构化子类型：视图的 SiteView[] 传给要 BuildSite[] 的纯函数。
func buildSitesOf(view *WorldView) []sim.BuildSite {
	sites := make([]sim.BuildSite, len(view.Sites))
	for i := range view.Sites {
		sites[i] = view.Sites[i].BuildSite
	}
	return sites
}

// FreeSpot 是能落这座建筑的第一格；能不能落全交给 buildBlock（TS undefined → ok=false）。
func FreeSpot(view *WorldView, building string) (sim.TileCoord, bool) {
	for _, cell := range view.Grid.Cells {
		if sim.BuildBlock(building, cell, view.Tiles, buildSitesOf(view)) == "" {
			return cell, true
		}
	}
	return sim.TileCoord{}, false
}

// OpenCamp 是营地挑周围空地最多的一格：后面种田、摆附属格才排得开。
func OpenCamp(view *WorldView) sim.TileCoord {
	best := view.Grid.Cells[0]
	most := -1
	sites := buildSitesOf(view)
	for _, cell := range view.Grid.Cells {
		if sim.BuildBlock("base-camp", cell, view.Tiles, sites) != "" {
			continue
		}
		free := 0
		for _, next := range sim.Neighbors(cell.Col, cell.Row) {
			if info, ok := view.Tiles.Get(next); ok && sim.IsWalkable(info) {
				free++
			}
		}
		if free > most {
			most = free
			best = cell
		}
	}
	return best
}

// PlaceCamp 落营地并推到建成，交出营地那一格（coord = nil 自动挑）。
func PlaceCamp(w *GameWorld, coord *sim.TileCoord) sim.TileCoord {
	at := sim.TileCoord{}
	if coord != nil {
		at = *coord
	} else {
		at, _ = FreeSpot(w.View(), "base-camp")
	}
	w.Input.Place = &sim.PlaceRequest{Building: "base-camp", Coord: at}
	w.Tick()
	AdvanceBy(w, sim.TotalGameSecondsOf("base-camp"))
	return at
}

// fp 是 float64 指针小助手（可选字段 / 期望值用）。
func fp(v float64) *float64 { return &v }

// cp 是 TileCoord 指针小助手。
func cp(c sim.TileCoord) *sim.TileCoord { return &c }

// ip 是 int 指针小助手（input.speed：0=暂停也是一次请求）。
func ip(v int) *int { return &v }

// bp 是 bool 指针小助手（input.upgradeCamp）。
func bp(v bool) *bool { return &v }

// sp 是 string 指针小助手（input.buyTech）。
func sp(v string) *string { return &v }
