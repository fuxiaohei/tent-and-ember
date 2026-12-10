package sim

// festival_tile.go（TS core/hex/festivalTile 1:1）：节庆中心落在哪 + 围欢站位。
//
// 节庆中心：营地旁第一块能落脚的空地（走得通、没建筑、没商队旗标）。
// 顺序固定，同一张图永远同一格；都占着就落回营地那一格。
// 围欢站位：中心 1~3 圈能落脚的空格，每格 3 人，先近后远、同圈按方位排。
//
// 站点参数按 Go 现行模型取 Annex 单附属格；TS v0.4.0 的 annexes 数组模型随 4B.5⑧/⑩ 换。

import (
	"math"
	"sort"
)

// FestivalSlotsPerTile 一格站 3 人。
const FestivalSlotsPerTile = 3

// FestivalRingMax 围欢最远站到几圈。
const FestivalRingMax = 3

// FestivalSpot 是围欢站位：哪一格、格内第几个位置。
type FestivalSpot struct {
	Coord TileCoord
	Slot  int
}

// FestivalTileOf 节庆中心落格（TS festivalTileOf）。
func FestivalTileOf(camp TileCoord, tiles *TileMap, sites []BuildSite, post *TileCoord) TileCoord {
	for _, next := range Neighbors(camp.Col, camp.Row) {
		next := next
		tile, ok := tiles.Get(next)
		if !ok || !IsWalkable(tile) {
			continue
		}
		occupied := false
		for _, site := range sites {
			if SameCoord(&site.Coord, &next) {
				occupied = true
				break
			}
		}
		if occupied {
			continue
		}
		if post != nil && SameCoord(&next, post) {
			continue
		}
		return next
	}
	return camp
}

// FestivalSpotsOf 围欢站位表（TS festivalSpotsOf）：中心 1~3 圈的空格
// （不站建筑格含附属格、树石格、水里、商队旗标格），每格 3 人。
func FestivalSpotsOf(center TileCoord, tiles *TileMap, sites []BuildSite, post *TileCoord) []FestivalSpot {
	blocked := func(coord TileCoord) bool {
		for _, site := range sites {
			if SameCoord(&site.Coord, &coord) {
				return true
			}
			if site.FirstAnnex() != nil && SameCoord(site.FirstAnnex(), &coord) {
				return true
			}
		}
		return post != nil && SameCoord(&coord, post)
	}
	spots := []FestivalSpot{}
	from := TileCenter(center.Col, center.Row)
	for distance := 1; distance <= FestivalRingMax; distance++ {
		type ringItem struct {
			coord TileCoord
			angle float64
		}
		ring := []ringItem{}
		for dcol := -distance; dcol <= distance; dcol++ {
			for drow := -distance; drow <= distance; drow++ {
				coord := TileCoord{Col: center.Col + dcol, Row: center.Row + drow}
				if HexDistance(center, coord) != distance {
					continue
				}
				tile, ok := tiles.Get(coord)
				if !ok || !IsWalkable(tile) || blocked(coord) {
					continue
				}
				at := TileCenter(coord.Col, coord.Row)
				ring = append(ring, ringItem{coord: coord, angle: math.Atan2(at.Z-from.Z, at.X-from.X)})
			}
		}
		sort.SliceStable(ring, func(i, j int) bool { return ring[i].angle < ring[j].angle })
		for _, item := range ring {
			for slot := 0; slot < FestivalSlotsPerTile; slot++ {
				spots = append(spots, FestivalSpot{Coord: item.coord, Slot: slot})
			}
		}
	}
	return spots
}
