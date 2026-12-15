package sim

import "testing"

func TestHomeSupplyBonusDecayFill(t *testing.T) {
	home := TileCoord{Col: 4, Row: 5}
	rack := func(plank, brick, tools int) HomeSupply {
		return HomeSupply{Coord: home, Plank: plank, Brick: brick, Tools: tools}
	}
	if SupplyBonusOf(nil) != 1 || SupplyBonusOf(homeSupplyPtr(EmptyHomeSupply(home))) != 1 ||
		SupplyBonusOf(homeSupplyPtr(rack(2, 0, 0))) != 1.05 ||
		SupplyBonusOf(homeSupplyPtr(rack(1, 1, 0))) != 1.10 ||
		SupplyBonusOf(homeSupplyPtr(rack(1, 1, 1))) != 1.15 ||
		SupplyBonusOf(homeSupplyPtr(rack(0, 0, 3))) != 1.05 {
		t.Fatal("bonus mismatch")
	}
	if HomeSupplyBonusOf([]HomeSupply{rack(1, 0, 1)}, home) != 1.10 || HomeSupplyBonusOf(nil, home) != 1 {
		t.Fatal("lookup bonus mismatch")
	}
	start := rack(1, 1, 1)
	first := DecayHomeSupply(start, 77, 3)
	if HomeSupplyTotal(first) != 1 || DecayHomeSupply(start, 77, 3) != first {
		t.Fatalf("decay deterministic: %+v", first)
	}
	for _, seed := range []uint32{1, 2, 3, 4, 5, 77} {
		if HomeSupplyTotal(DecayHomeSupply(rack(1, 1, 0), seed, 3)) != 0 ||
			HomeSupplyTotal(DecayHomeSupply(rack(0, 0, 1), seed, 3)) != 0 {
			t.Fatalf("small rack should empty seed=%d", seed)
		}
	}
	empty := EmptyHomeSupply(home)
	if DecayHomeSupply(empty, 77, 3) != empty {
		t.Fatal("empty rack unchanged")
	}
	fresh, taken := FillHomeSupply(empty, SupplyCounts{Plank: 5, Brick: 5, Tools: 5})
	if fresh != rack(1, 1, 1) || taken != (SupplyCounts{Plank: 1, Brick: 1, Tools: 1}) {
		t.Fatalf("fresh fill = %+v %+v", fresh, taken)
	}
	onlyPlank, taken := FillHomeSupply(empty, SupplyCounts{Plank: 5})
	if onlyPlank != rack(3, 0, 0) || taken != (SupplyCounts{Plank: 3}) {
		t.Fatalf("only plank = %+v %+v", onlyPlank, taken)
	}
	partial, taken := FillHomeSupply(rack(1, 0, 0), SupplyCounts{Plank: 2, Tools: 1})
	if partial != rack(2, 0, 1) || taken != (SupplyCounts{Plank: 1, Tools: 1}) || HomeSupplyTotal(partial) != HomeSupplyCapacity {
		t.Fatalf("partial = %+v %+v", partial, taken)
	}
	full := rack(1, 1, 1)
	same, taken := FillHomeSupply(full, SupplyCounts{Plank: 9, Brick: 9, Tools: 9})
	if same != full || taken != (SupplyCounts{}) {
		t.Fatalf("full = %+v %+v", same, taken)
	}
}

func homeSupplyPtr(v HomeSupply) *HomeSupply { return &v }

func TestSupplyRadiusCartTrip(t *testing.T) {
	origin := TileCoord{Col: 0, Row: 0}
	if !WithinDeliveryRadius(origin, origin) ||
		!WithinDeliveryRadius(origin, TileCoord{Col: 28, Row: 39}) ||
		WithinDeliveryRadius(origin, TileCoord{Col: 29, Row: 39}) {
		t.Fatal("radius boundary mismatch")
	}
	warehouse := TileCoord{Col: 1, Row: 1}
	stopA := TileCoord{Col: 2, Row: 1}
	stopB := TileCoord{Col: 3, Row: 2}
	departAt := 10000.0
	trip := ScheduleHomeCartTrip(warehouse, []HomeCartLegInput{
		{Coord: stopA, Edges: 2}, {Coord: stopB, Edges: 3},
	}, 4, departAt, nil)
	travelA := CartTravelSeconds(2)
	travelB := CartTravelSeconds(3)
	travelBack := CartTravelSeconds(4)
	if len(trip.Stops) != 2 ||
		trip.Stops[0].ArriveAt != departAt+travelA ||
		trip.Stops[0].LeaveAt != departAt+travelA+WarehouseDeliveryStopGameSeconds ||
		trip.Stops[1].ArriveAt != departAt+travelA+WarehouseDeliveryStopGameSeconds+travelB ||
		trip.Stops[1].LeaveAt != departAt+travelA+WarehouseDeliveryStopGameSeconds+travelB+WarehouseDeliveryStopGameSeconds ||
		trip.BackAt != departAt+travelA+travelB+2*WarehouseDeliveryStopGameSeconds+travelBack {
		t.Fatalf("trip schedule = %+v", trip)
	}
	if _, ok := HomeCartProgressAt(trip, departAt-1); ok {
		t.Fatal("before depart should be absent")
	}
	if _, ok := HomeCartProgressAt(trip, trip.BackAt); ok {
		t.Fatal("after back should be absent")
	}
	p, _ := HomeCartProgressAt(trip, departAt)
	if p != (HomeCartProgress{From: warehouse, To: stopA, Phase: 0, Waiting: false}) {
		t.Fatalf("depart progress = %+v", p)
	}
	p, _ = HomeCartProgressAt(trip, departAt+travelA/2)
	if p.Phase != 0.5 || p.Waiting {
		t.Fatalf("mid travel = %+v", p)
	}
	p, _ = HomeCartProgressAt(trip, trip.Stops[0].ArriveAt+1)
	if p != (HomeCartProgress{From: stopA, To: stopA, Phase: 1, Waiting: true}) {
		t.Fatalf("waiting = %+v", p)
	}
	p, _ = HomeCartProgressAt(trip, trip.Stops[1].LeaveAt+travelBack/2)
	if p.From != stopB || p.To != warehouse || p.Phase != 0.5 || p.Waiting {
		t.Fatalf("back progress = %+v", p)
	}
	explicitTravel := 300.0
	explicit := ScheduleHomeCartTrip(warehouse, []HomeCartLegInput{{Coord: stopA, Edges: 2, TravelSeconds: &explicitTravel}}, 4, 1000, func() *float64 { v := 500.0; return &v }())
	if explicit.Stops[0].ArriveAt != 1300 || explicit.Stops[0].LeaveAt != 1300+WarehouseDeliveryStopGameSeconds || explicit.BackAt != 1300+WarehouseDeliveryStopGameSeconds+500 {
		t.Fatalf("explicit travel = %+v", explicit)
	}
}
