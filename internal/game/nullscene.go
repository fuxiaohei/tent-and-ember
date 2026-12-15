package game

import (
	"tiny-town-go/internal/sim"
	"tiny-town-go/internal/sim/world"
)

// NullScene 是空场景桩（测试用）：Scene 全方法不做任何事。
//
// 动机（docs/p5.5-TestHudFlow出生红排查记录.md）：行为测试要的是 HUD 文本与游戏
// 时序，不需要 3D 像素——而 headless 走软件光栅化，11 万三角形一帧秒级，挂真场景
// 会把测试拖爆。走 NullSceneFactory 后帧成本只剩世界 tick + HUD 提交，毫秒级；
// 场景相关的实机验收归 `nsgo test -target`（真窗口帧很快）与 dev。
type NullScene struct{}

func (NullScene) SetMode(CameraMode)                     {}
func (NullScene) SetSelected(*sim.TileCoord)             {}
func (NullScene) SetSeason(sim.SeasonKind)               {}
func (NullScene) SetWeather(sim.Weather)                 {}
func (NullScene) SetTime(float64)                        {}
func (NullScene) SetProps(*sim.MapProps)                 {}
func (NullScene) SetTiles(*sim.TileMap)                  {}
func (NullScene) SetMap(*sim.MapShape, *sim.TileMap)     {}
func (NullScene) SetReveal(float64)                      {}
func (NullScene) SetRevealOf(func(x, z float64) float64) {}
func (NullScene) SetDayNight(bool)                       {}
func (NullScene) SetSnow(sim.SnowCoverStamp)             {}
func (NullScene) SetSites([]SiteOnIsland)                {}
func (NullScene) SetCaravan(*world.CaravanView)          {}
func (NullScene) SetFields([]sim.FarmFieldView)          {}
func (NullScene) SetRoads([]sim.RoadLink)                {}
func (NullScene) SetStoneRoads(bool)                     {}
func (NullScene) SetVillagers([]sim.Villager, []sim.HomeSpotRing, bool, []world.SiteView) {
}
func (NullScene) SetGuests(*world.GuestView, bool)                     {}
func (NullScene) SetFestival(*sim.TileCoord, bool, []sim.FestivalSpot) {}
func (NullScene) SetBuildMode(*BuildMode)                              {}
func (NullScene) Advance(float64, float64)                             {}
func (NullScene) AnchorOf(sim.TileCoord) Anchor                        { return Anchor{} }
func (NullScene) ResetView()                                           {}
func (NullScene) Dispose()                                             {}

// NullSceneFactory 建空场景：测试给 ui.Config.SceneFactory 用。
func NullSceneFactory(SceneOptions) (Scene, error) { return NullScene{}, nil }
