package render

// scenefestival.go：节庆中心装饰（TS sceneFestival 110 行）：礼物塔、灯串与烟花架
// 的摊场，盛办再放烟花；简办只有摊场。摆位按 setFestival 的现值画，读档落在当晚
// 照常。摊场随建筑批进出（sitesDirty 重拼，批重建便宜）。
//
// 有意偏差：TS 开席 / 散场有 1.2s 长出 / 缩回的 Group 缩放动画——批渲染无逐件
// 变换，这里开席 / 散场即显隐；烟花（盛办每 2s 一发）与夜色加光照常。

import (
	"log"
	"math"

	"tiny-town-go/internal/game"
	"tiny-town-go/internal/sim"
)

const (
	// festivalFireworkEvery 是烟花几秒一发（现实秒，TS FIREWORK_EVERY）。
	festivalFireworkEvery = 2.0
	// festivalFireworkHeight 是烟花炸开高度（世界单位，TS FIREWORK_HEIGHT）。
	festivalFireworkHeight = 2.6
)

// festivalState 是节庆摊场（TS createFestivalDecor 的中心状态）。
type festivalState struct {
	center        *sim.TileCoord // 摊场中心；nil = 没开
	grand         bool           // 盛办：放烟花
	fireworkTimer float64
}

// SetFestival 开席 / 散场（TS sceneFestival.setFestival）：摊场随建筑批进出。
// spots 是本场站位表（driver 按 FestivalSpotsOf 算好，渲染层零世界依赖）。
func (s *Scene) SetFestival(at *sim.TileCoord, grand bool, spots []sim.FestivalSpot) {
	if at == nil {
		if s.festival.center != nil {
			log.Printf("tiny-town/render: 节庆散场")
		}
		s.festival.center = nil
		s.festival.grand = false
		s.festival.fireworkTimer = 0
		s.festivalSpots = nil
		s.festivalAssign = map[int]sim.FestivalSpot{}
		s.sitesDirty = true
		return
	}
	changed := s.festival.center == nil || *s.festival.center != *at || s.festival.grand != grand
	s.festival.center = at
	s.festival.grand = grand
	s.festivalSpots = spots
	if changed {
		s.festival.fireworkTimer = 0
		s.sitesDirty = true
		log.Printf("tiny-town/render: 节庆开席 (%d,%d) grand=%v 站位 %d", at.Col, at.Row, grand, len(spots))
	}
}

// stepFestival 推进烟花（Advance 调）：盛办每 festivalFireworkEvery 一发。
func (s *Scene) stepFestival(realSeconds float64) {
	if s.festival.center == nil || !s.festival.grand || s.confetti == nil {
		return
	}
	s.festival.fireworkTimer += realSeconds
	if s.festival.fireworkTimer < festivalFireworkEvery {
		return
	}
	s.festival.fireworkTimer = 0
	c := sim.TileCenter(s.festival.center.Col, s.festival.center.Row)
	s.confetti.burst(c.X, festivalFireworkHeight, c.Z, "firework")
}

// festivalSite 是摊场在建筑批里的那一份（sitesDirty 重拼时并入）。
func (s *Scene) festivalSite() []game.SiteOnIsland {
	if s.festival.center == nil {
		return nil
	}
	return []game.SiteOnIsland{{
		Coord:    *s.festival.center,
		Building: "festival-center",
		Stage:    "finished",
	}}
}

// festivalSmoothstep 是 TS smoothstep（长出 / 缩回缓动；显隐偏差下留作对照）。
func festivalSmoothstep(t float64) float64 {
	t = math.Max(0, math.Min(1, t))
	return t * t * (3 - 2*t)
}
