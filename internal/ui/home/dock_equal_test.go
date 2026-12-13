package home

// dock_equal_test.go：TradeDockState.Equal / TownDockState.Equal 的字段覆盖测试
// （手写比较防"新加字段忘了比"；与 sim/farm_equal_test.go 同款反射变异器）。

import (
	"reflect"
	"testing"

	"tiny-town-go/internal/sim"
	"tiny-town-go/internal/sim/world"
)

func mutateOne(v reflect.Value) bool {
	switch v.Kind() {
	case reflect.Pointer:
		if v.IsNil() {
			v.Set(reflect.New(v.Type().Elem()))
			return true
		}
		return mutateOne(v.Elem())
	case reflect.Struct:
		for i := 0; i < v.NumField(); i++ {
			if mutateOne(v.Field(i)) {
				return true
			}
		}
		return false
	case reflect.Slice:
		v.Set(reflect.Append(v, reflect.Zero(v.Type().Elem())))
		return true
	case reflect.String:
		v.SetString(v.String() + "x")
		return true
	case reflect.Bool:
		v.SetBool(!v.Bool())
		return true
	case reflect.Int, reflect.Int8, reflect.Int16, reflect.Int32, reflect.Int64:
		v.SetInt(v.Int() + 1)
		return true
	case reflect.Float32, reflect.Float64:
		v.SetFloat(v.Float() + 1)
		return true
	}
	return false
}

func makeTrade() *TradeDockState {
	return &TradeDockState{
		Reason:    "",
		Offer:     []world.TradeOfferView{{Kind: "wood", Lot: 5, Price: 12, Max: 3}},
		Orders:    []world.TradeOrderView{{Items: []sim.OrderItem{{Kind: "wood", Units: 10}}, Coins: 50, Done: false}},
		Buy:       []sim.BuyOffer{{Kind: "stone", Lot: 5, Price: 18}},
		FreeSpace: 40,
		MarketDay: true,
		Stock:     sim.ResourceStock{Wood: 100, Stone: 20, Coin: 300},
		Tech:      world.TechView{Owned: []string{"bricks"}},
	}
}

func makeTown() *TownDockState {
	serial := 3
	result := "grand"
	return &TownDockState{
		Choices:  []string{"berry", "corn"},
		Stock:    sim.ResourceStock{Wood: 100, Food: 50},
		Town:     world.TownView{Daily: sim.DailyConsumption{Meals: 12, Wood: 3}, WinterDays: 4, Winter: sim.DailyConsumption{Wood: 8}},
		Festival: world.FestivalView{ID: "summer-1", At: 9000, Confirmed: true, Open: true, Result: &result, Holding: true},
		Omen:     world.OmenView{ID: "cold-spring", Season: "spring", Active: true},
		People:   9,
		Homes:    []world.HomeOccupancy{{Coord: sim.TileCoord{Col: 1, Row: 2}, Building: "residence", Serial: &serial, Residents: 2, Capacity: 3}},
		Stores:   []world.StoreView{{Coord: sim.TileCoord{Col: 4, Row: 5}, Building: "warehouse", Stock: sim.ResourceStock{Wood: 30}, Capacity: 100, Total: 30}},
	}
}

func TestTradeDockStateEqualCoversAllFields(t *testing.T) {
	typ := reflect.TypeOf(TradeDockState{})
	for i := 0; i < typ.NumField(); i++ {
		a, b := makeTrade(), makeTrade()
		if !mutateOne(reflect.ValueOf(b).Elem().Field(i)) {
			t.Fatalf("字段 %s 无法变异（测试器缺口）", typ.Field(i).Name)
		}
		if a.Equal(b) {
			t.Errorf("TradeDockState.%s 变了但 Equal 判相等（漏比较）", typ.Field(i).Name)
		}
	}
	if !makeTrade().Equal(makeTrade()) {
		t.Fatal("相同的两份判为不等")
	}
	if !(*TradeDockState)(nil).Equal(nil) {
		t.Fatal("nil 与 nil 应相等")
	}
	if (*TradeDockState)(nil).Equal(makeTrade()) || makeTrade().Equal(nil) {
		t.Fatal("nil 与非 nil 应不等")
	}
}

func TestTownDockStateEqualCoversAllFields(t *testing.T) {
	typ := reflect.TypeOf(TownDockState{})
	for i := 0; i < typ.NumField(); i++ {
		a, b := makeTown(), makeTown()
		if !mutateOne(reflect.ValueOf(b).Elem().Field(i)) {
			t.Fatalf("字段 %s 无法变异（测试器缺口）", typ.Field(i).Name)
		}
		if a.Equal(b) {
			t.Errorf("TownDockState.%s 变了但 Equal 判相等（漏比较）", typ.Field(i).Name)
		}
	}
	if !makeTown().Equal(makeTown()) {
		t.Fatal("相同的两份判为不等")
	}
}
