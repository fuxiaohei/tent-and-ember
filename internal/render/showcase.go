package render

// showcase.go：P4 全要素展示——**装饰摆件，非玩法**：默认地图上把 P4 各层素材
// 全摆出来看效果（建筑三态 / 火光 / 烟 / 旗 / 路网 / 放置虚影）。
//
// ⚠️ P5 接真玩法数据时删掉本文件与 Host.CreateScene 里的开关调用。
//
// 展示数据是独立的一层：rebuildProps 与驱动层状态合并，驱动层每帧灌的
// 空 sites/roads 盖不掉它。摆位确定性（同 seed 同摆）：陆地格从地图中心
// BFS 展开，建筑轮流落位（双格建筑连附属格一起占），路网沿 BFS 骨架串短链。

import (
	"sort"

	"tiny-town-go/internal/game"
	"tiny-town-go/internal/sim"
	"tiny-town-go/internal/sim/world"
)

// showcaseOn 是全要素展示的开关（true = 摆装饰件；P5 删除）。
const showcaseOn = true

// showcaseData 是展示层的摆件数据。
type showcaseData struct {
	sites        []game.SiteOnIsland
	roads        []sim.RoadLink
	ghostMode    *game.BuildMode
	ghostTile    sim.TileCoord
	villagers    []sim.Villager         // 装饰村民（家在展示区，绕家闲逛 / 干活）
	villagerJobs map[uint32]showcaseJob // 种子 → 固定动作 + 家伙（干活人）
	spotRings    []sim.HomeSpotRing     // 装饰人家门口的空位圈（闲人溜达用）
	caravan      *world.CaravanView     // 装饰商队：一块空格上歇脚（2 人 3 驴 + 牵绳）
}

// showcaseJob 一个装饰村民的活计：固定动作（站桩做）+ 手里的家伙。
type showcaseJob struct {
	action string
	tool   string
	cart   bool
}

// showcaseBuildings 是摆件的建筑名单：火光 / 烟 / 旗齐全的排前面（地图中心圈），
// 末尾几个用未建成态展示建造抖动。双格建筑连附属格一起占。
var showcaseBuildings = []struct {
	building string
	stage    string
	double   bool
}{
	{"base-camp", "finished", false},   // 火 + 旗
	{"market", "finished", false},      // 火 + 旗
	{"smokehouse", "finished", false},  // 烟 + 火
	{"residence", "finished", false},   // 火
	{"grand-camp", "finished", true},   // 双格 + 火 + 旗
	{"warehouse", "finished", false},   // 门光
	{"lumber-camp", "finished", false}, // 门光 + 院树
	{"timber-camp", "finished", true},  // 双格
	{"quarry", "finished", false},
	{"sawmill", "finished", false},
	{"fishery", "finished", false},
	{"plantation", "finished", false},
	{"caravan-post", "finished", false}, // 旗
	// 未建成态：地基 / 骨架各两个，看看建造抖动
	{"warehouse", "construction", false},
	{"plantation", "construction", false},
	{"quarry", "foundation", false},
	{"sawmill", "foundation", false},
}

// buildShowcase 在**空地**上摆一摊装饰件（确定性）：
//   - 普通建筑只挑无树无石的格（首选「空心格」：自己与六邻都干净），摆完连邻居圈一起占，
//     建筑与建筑、建筑与素材都不重叠；
//   - 渔场落水里（离展示区最近的水面格）；
//   - 双格建筑的附属格取相邻空格（几何朝它对准）；
//   - 虚影停空地；路网（BFS 骨架小径）只走干净格，不穿树不穿石头。
func buildShowcase(s *Scene) *showcaseData {
	if len(s.landCells) == 0 {
		return nil
	}
	out := &showcaseData{}

	// 素材占用：有树或有石的格子不摆建筑（树 / 石数据来自真实地图 props）
	occupied := map[sim.TileCoord]bool{}
	if s.props != nil {
		for _, tree := range s.props.Trees {
			occupied[tree.TileCoord] = true
		}
		for _, rock := range s.props.Rocks {
			occupied[rock.TileCoord] = true
		}
	}
	land := make(map[sim.TileCoord]bool, len(s.landCells))
	for _, cell := range s.landCells {
		land[cell] = true
	}
	water := make(map[sim.TileCoord]bool, len(s.waterCells))
	for _, cell := range s.waterCells {
		water[cell] = true
	}
	bounds := s.opts.Grid.ShapeBounds()
	center := sim.TileAt(bounds.Center.X, bounds.Center.Z)
	order, parents := bfsLand(center, land, 400)

	used := map[sim.TileCoord]bool{}
	taken := func(cell sim.TileCoord) bool {
		return used[cell] || occupied[cell] || !land[cell]
	}
	// 空心格：自己与六邻都没有素材（建筑整个落在空地上，不压树 / 石）
	pocket := func(cell sim.TileCoord) bool {
		if taken(cell) {
			return false
		}
		for _, n := range sim.Neighbors(cell.Col, cell.Row) {
			if occupied[n] {
				return false
			}
		}
		return true
	}
	markUsed := func(cell sim.TileCoord) {
		used[cell] = true
		for _, n := range sim.Neighbors(cell.Col, cell.Row) {
			used[n] = true // 建筑之间至少隔一格，几何不打架
		}
	}
	// 落位：只摆空心格（自己与六邻都干净）——建筑模型比一格宽，
	// 贴着树 / 石摆就会叠上（实机实证），宁可少摆几座也不叠素材。
	nextSite := func() (sim.TileCoord, bool) {
		for _, cell := range order {
			if used[cell] {
				continue
			}
			if pocket(cell) {
				markUsed(cell)
				return cell, true
			}
		}
		return sim.TileCoord{}, false
	}

	// 渔场落水里：离展示区中心最近的水面格（与相邻空地接壤更好，尽力而为）
	for _, spec := range showcaseBuildings {
		if spec.building == "fishery" {
			continue
		}
		cell, ok := nextSite()
		if !ok {
			break
		}
		site := game.SiteOnIsland{Coord: cell, Building: spec.building, Stage: spec.stage}
		if spec.double {
			// 附属格：取相邻的空格（几何朝它对准）
			for _, n := range sim.Neighbors(cell.Col, cell.Row) {
				if !taken(n) && land[n] {
					used[n] = true
					n := n
					site.Annex = &n
					break
				}
			}
		}
		out.sites = append(out.sites, site)
	}
	if fishery, ok := nearestWater(water, center); ok {
		out.sites = append(out.sites, game.SiteOnIsland{
			Coord: fishery, Building: "fishery", Stage: "finished",
		})
	}

	// 路网：BFS 骨架的父子边串短链，两端都得是干净格（不穿树 / 石）
	for child, parent := range parents {
		if occupied[child] || occupied[parent] {
			continue
		}
		out.roads = append(out.roads, sim.RoadLink{From: parent, To: child})
	}
	sort.Slice(out.roads, func(i, j int) bool {
		if out.roads[i].From != out.roads[j].From {
			return out.roads[i].From.Col < out.roads[j].From.Col ||
				(out.roads[i].From.Col == out.roads[j].From.Col && out.roads[i].From.Row < out.roads[j].From.Row)
		}
		return out.roads[i].To.Col < out.roads[j].To.Col ||
			(out.roads[i].To.Col == out.roads[j].To.Col && out.roads[i].To.Row < out.roads[j].To.Row)
	})

	// 放置虚影：空地上停着市场虚影（绿档）
	if ghost, ok := nextSite(); ok {
		out.ghostTile = ghost
		out.ghostMode = &game.BuildMode{
			Building: "market",
			CanPlace: func(sim.TileCoord) bool { return true },
		}
	}
	// 装饰村民（P4.5-2）：动作广场——找一块自己与六邻都干净的空心格当圆心，
	// 铺一撮连片格（中心 + 六邻 + 二圈），一人一格站在一起（好数人数）；
	// 每人一个活计（抡镐 / 伐木 / 钓鱼 / 采摘 / 敲打 / 推车 / 走路…），手上家伙配上。
	villagerJobs := []showcaseJob{
		{action: "chop", tool: "chop"},
		{action: "quarry", tool: "quarry"},
		{action: "fish", tool: "fish"},
		{action: "harvest", tool: "harvest"},
		{action: "build", tool: "build"},
		{action: "cart", cart: true},
		{action: ""}, // 走路：自己溜达（walk / idle 换着来）
		{action: ""},
		{action: "chop", tool: "chop"},
		{action: "quarry", tool: "quarry"},
	}
	plaza, hasPlaza := sim.TileCoord{}, false
	for _, cell := range order {
		if taken(cell) {
			continue
		}
		clean := true
		for _, n := range sim.Neighbors(cell.Col, cell.Row) {
			if used[n] {
				clean = false
				break
			}
		}
		if clean {
			plaza, hasPlaza = cell, true
			break
		}
	}
	cluster := make([]sim.TileCoord, 0, 10)
	if hasPlaza {
		// 从广场一圈圈往外铺，只避树 / 石（人可以站在建筑旁）；凑满 10 格为止
		seen := map[sim.TileCoord]bool{plaza: true}
		frontier := []sim.TileCoord{plaza}
		cluster = append(cluster, plaza)
		for len(frontier) > 0 && len(cluster) < 10 {
			next := frontier[:0:0]
			for _, cell := range frontier {
				for _, m := range sim.Neighbors(cell.Col, cell.Row) {
					if len(cluster) >= 10 || seen[m] {
						continue
					}
					seen[m] = true
					if occupied[m] || !land[m] {
						continue
					}
					cluster = append(cluster, m)
					next = append(next, m)
				}
			}
			frontier = next
		}
	}
	out.villagerJobs = map[uint32]showcaseJob{}
	for i, home := range cluster {
		if i >= len(villagerJobs) {
			break
		}
		seed := uint32(1000 + i*37)
		out.villagers = append(out.villagers, sim.Villager{
			ID:   1000 + i, // 唯一 id（身份键；真人的 id 是小数字，错开防撞）
			Name: "d",
			Seed: seed,
			Home: home,
		})
		out.villagerJobs[seed] = villagerJobs[i]
		// 家门口的空位圈：六邻里的干净陆地格（闲人溜达有地方去）
		spots := make([]sim.TileCoord, 0, 6)
		for _, n := range sim.Neighbors(home.Col, home.Row) {
			if land[n] && !occupied[n] {
				spots = append(spots, n)
			}
		}
		out.spotRings = append(out.spotRings, sim.HomeSpotRing{Home: home, Spots: spots})
	}

	// 装饰商队（P4.5-3c）：离广场几步外挑一块自己与六邻都干净的空格，歇脚队形摆上去
	for _, cell := range order {
		if occupied[cell] || !land[cell] || containsCoord(cluster, cell) {
			continue
		}
		dist := cell.Col - plaza.Col
		if dist < 0 {
			dist = -dist
		}
		distRow := cell.Row - plaza.Row
		if distRow < 0 {
			distRow = -distRow
		}
		if dist+distRow < 3 {
			continue
		}
		clean := true
		for _, n := range sim.Neighbors(cell.Col, cell.Row) {
			if occupied[n] || !land[n] || containsCoord(cluster, n) {
				clean = false
				break
			}
		}
		if clean {
			out.caravan = &world.CaravanView{
				Stage:    "resting",
				Target:   cell,
				Route:    []sim.TileCoord{cell},
				Progress: 1,
			}
			break
		}
	}

	return out
}

// nearestWater 离目标点最近的水面格。
func nearestWater(water map[sim.TileCoord]bool, target sim.TileCoord) (sim.TileCoord, bool) {
	best := sim.TileCoord{}
	bestDist := 1 << 60
	found := false
	for cell := range water {
		dist := (cell.Col-target.Col)*(cell.Col-target.Col) + (cell.Row-target.Row)*(cell.Row-target.Row)
		if dist < bestDist {
			bestDist, best, found = dist, cell, true
		}
	}
	return best, found
}

// bfsLand 从起点在陆地格上 BFS（六邻），交回访问序与父子边（子 → 父）。
func bfsLand(start sim.TileCoord, land map[sim.TileCoord]bool, max int) ([]sim.TileCoord, map[sim.TileCoord]sim.TileCoord) {
	if !land[start] {
		// 起点不是陆地就找最近的陆地格
		var best sim.TileCoord
		bestDist := 1 << 30
		for cell := range land {
			dist := (cell.Col-start.Col)*(cell.Col-start.Col) + (cell.Row-start.Row)*(cell.Row-start.Row)
			if dist < bestDist {
				bestDist, best = dist, cell
			}
		}
		start = best
	}
	seen := map[sim.TileCoord]bool{start: true}
	parents := map[sim.TileCoord]sim.TileCoord{}
	order := []sim.TileCoord{start}
	for index := 0; index < len(order) && len(order) < max; index++ {
		for _, next := range sim.Neighbors(order[index].Col, order[index].Row) {
			if land[next] && !seen[next] {
				seen[next] = true
				parents[next] = order[index]
				order = append(order, next)
			}
		}
	}
	return order, parents
}

// applyShowcase 把摆件数据挂进场景（展示层，驱动层状态盖不掉）。
func (s *Scene) applyShowcase(data *showcaseData) {
	if data == nil {
		return
	}
	s.showcase = data
	// 展示层混进各节：树 / 建筑 / 路 / 村民都要重挂
	s.natureDirty = true
	s.sitesDirty = true
	s.roadsDirty = true
	s.villagersDirty = true
}
