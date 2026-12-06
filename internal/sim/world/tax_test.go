// 镜像 TS test/world/tax.test.ts（rev acb1c08）。
package world

import (
	"slices"
	"testing"

	sim "tiny-town-go/internal/sim"
)

// techTown（TS test/world/tax.test.ts town 1:1）：开一局：营地 + homes-1 座居住营地（每座 4 人），金币按参数给。
func techTown(t *testing.T, homes int, coin float64) *GameWorld {
	t.Helper()
	// TS { ...EMPTY_RESOURCES, wood: 1000, stone: 1000, food: 1000, fish: 1000, coin }
	stock := sim.ResourceStock{Wood: 1000, Stone: 1000, Food: 1000, Fish: 1000, Coin: coin}
	world := CreateGameWorld(GameWorldOptions{
		Frame:        sim.GridFrame,
		StartSeconds: sim.GameSecondsOf(1, "summer", 2, 8),
		Resources:    &stock,
	})
	PlaceCamp(world, nil)
	for index := 1; index < homes; index++ {
		spot, ok := FreeSpot(world.View(), "residence")
		if !ok {
			t.Fatal("找不到能落居住营地的格子")
		}
		world.Input.Place = &sim.PlaceRequest{Building: "residence", Coord: spot}
		world.Tick()
		AdvanceTo(world, world.View().Seconds+sim.TotalGameSecondsOf("residence")+60)
	}
	return world
}

// techBuyAtEleven（TS buyAtEleven 1:1）：第 3 天 11:00 买下 Taxation。
func techBuyAtEleven(world *GameWorld) {
	AdvanceTo(world, sim.GameSecondsOf(1, "summer", 3, 11))
	world.Input.BuyTech = sp("tax")
	world.Tick()
}

// TestTaxChargesCoinAndPaysPerNoon 镜像 it「买下扣 80 金币，之后每天 12:00 按每 5 人 2 金币入账」。
func TestTaxChargesCoinAndPaysPerNoon(t *testing.T) {
	world := techTown(t, 2, 100)
	AdvanceTo(world, sim.GameSecondsOf(1, "summer", 3, 11))
	before := world.View()
	world.Input.BuyTech = sp("tax")
	world.Tick()
	bought := world.View()
	AdvanceTo(world, sim.GameSecondsOf(1, "summer", 3, 12)+60)
	firstNoon := world.View()
	AdvanceTo(world, sim.GameSecondsOf(1, "summer", 3, 20))
	sameDay := world.View()
	AdvanceTo(world, sim.GameSecondsOf(1, "summer", 4, 12)+60)
	nextDay := world.View()
	got := struct {
		People    int
		Spent     float64
		Owned     bool
		FirstNoon float64
		SameDay   float64
		NextDay   float64
	}{
		People:    before.Population.People,
		Spent:     before.Storage.Coin - bought.Storage.Coin,
		Owned:     slices.Contains(bought.Trade.Tech.Owned, "tax"),
		FirstNoon: firstNoon.Storage.Coin - bought.Storage.Coin,
		SameDay:   sameDay.Storage.Coin - bought.Storage.Coin,
		NextDay:   nextDay.Storage.Coin - bought.Storage.Coin,
	}
	want := struct {
		People    int
		Spent     float64
		Owned     bool
		FirstNoon float64
		SameDay   float64
		NextDay   float64
	}{8, 80, true, 2, 2, 4}
	if got != want {
		t.Errorf("got %+v, want %+v", got, want)
	}
}

// TestTaxRequiresCoinsAndChargesOnce 镜像 it「金币不够 80 不扣不解锁；买过再提交不二次扣款」。
func TestTaxRequiresCoinsAndChargesOnce(t *testing.T) {
	poor := techTown(t, 1, 10)
	techBuyAtEleven(poor)
	rich := techTown(t, 1, 100)
	techBuyAtEleven(rich)
	bought := rich.View().Storage.Coin
	rich.Input.BuyTech = sp("tax")
	rich.Tick()
	got := struct {
		PoorCoins   float64
		PoorOwned   bool
		RichCoins   float64
		AfterSecond float64
	}{
		PoorCoins:   poor.View().Storage.Coin,
		PoorOwned:   slices.Contains(poor.View().Trade.Tech.Owned, "tax"),
		RichCoins:   bought,
		AfterSecond: rich.View().Storage.Coin,
	}
	want := struct {
		PoorCoins   float64
		PoorOwned   bool
		RichCoins   float64
		AfterSecond float64
	}{10, false, 20, 20}
	if got != want {
		t.Errorf("got %+v, want %+v", got, want)
	}
}

// TestTaxSkipsRemainderBelowFivePeople 镜像 it「不足 5 人的余数不收：只有营地 4 人时两个正午都不加金币」。
func TestTaxSkipsRemainderBelowFivePeople(t *testing.T) {
	world := techTown(t, 1, 100)
	techBuyAtEleven(world)
	bought := world.View().Storage.Coin
	AdvanceTo(world, sim.GameSecondsOf(1, "summer", 3, 12)+60)
	AdvanceTo(world, sim.GameSecondsOf(1, "summer", 4, 12)+60)
	got := struct {
		Bought float64
		After  float64
	}{bought, world.View().Storage.Coin}
	want := struct {
		Bought float64
		After  float64
	}{20, 20}
	if got != want {
		t.Errorf("got %+v, want %+v", got, want)
	}
}

// TestTaxResumesFromSavedNoonAndReadsLegacyTaxField 镜像 it「读档接着上次的正午算：同一个正午不重复发，下一个正午照发；0.2.10-2 的 tax 字段读成已买」。
func TestTaxResumesFromSavedNoonAndReadsLegacyTaxField(t *testing.T) {
	world := techTown(t, 2, 100)
	techBuyAtEleven(world)
	AdvanceTo(world, sim.GameSecondsOf(1, "summer", 3, 12)+60)
	saved := world.Save()
	if saved.Tech == nil {
		t.Fatal("存档里没有 tech")
	}
	loaded := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &saved})
	AdvanceTo(loaded, saved.Seconds+30*60)
	sameDay := loaded.View().Storage.Coin
	AdvanceTo(loaded, sim.GameSecondsOf(1, "summer", 4, 12)+60)
	// TS { ...saved, tech: undefined, tax: { lastTaxAt: saved.tech!.lastTaxAt } }
	legacy := saved
	legacy.Tech = nil
	legacy.Tax = &sim.TaxSave{LastTaxAt: saved.Tech.LastTaxAt}
	legacyWorld := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Save: &legacy})
	got := struct {
		SavedCoins  float64
		SameDay     float64
		NextDay     float64
		LegacyOwned bool
	}{
		SavedCoins:  saved.Storage.Camp.Coin,
		SameDay:     sameDay,
		NextDay:     loaded.View().Storage.Coin,
		LegacyOwned: slices.Contains(legacyWorld.View().Trade.Tech.Owned, "tax"),
	}
	want := struct {
		SavedCoins  float64
		SameDay     float64
		NextDay     float64
		LegacyOwned bool
	}{22, 22, 24, true}
	if got != want {
		t.Errorf("got %+v, want %+v", got, want)
	}
}
