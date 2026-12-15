package game

import (
	"testing"

	"tiny-town-go/internal/sim"
	"tiny-town-go/internal/sim/world"
)

func TestSelectionSupplyAgeGate(t *testing.T) {
	home := sim.TileCoord{Col: 3, Row: 4}
	view := gdView(gdFlatTiles{}, &sim.MapProps{}, sim.FishMapOf(sim.GridFrame, nil), []world.SiteView{{
		BuildSite: sim.BuildSite{Building: "base-camp", Coord: home, StartedAt: nil, Workers: []sim.BuildWorker{}},
		Stage:     "finished",
	}})
	view.Supplies = []sim.HomeSupply{{Coord: home, Plank: 1, Brick: 1, Tools: 1}}
	view.Experience.Age = 3
	sel := SelectionOf(view, home)
	if sel == nil || sel.Supply == nil ||
		*sel.Supply != (sim.SupplySummary{Plank: 1, Brick: 1, Tools: 1, Bonus: 1.15}) {
		t.Fatalf("age3 supply = %+v", sel)
	}
	view.Experience.Age = 2
	sel = SelectionOf(view, home)
	if sel == nil || sel.Supply != nil {
		t.Fatalf("age2 supply should be absent: %+v", sel)
	}
}
