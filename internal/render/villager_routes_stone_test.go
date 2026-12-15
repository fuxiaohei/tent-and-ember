package render

import (
	"testing"

	"tiny-town-go/internal/sim"
)

func TestEdgeSecondsOfStoneRoads(t *testing.T) {
	s := &Scene{}
	a := sim.TileCoord{Col: 0, Row: 0}
	b := sim.TileCoord{Col: 1, Row: 0}
	c := sim.TileCoord{Col: 0, Row: 1}
	s.roads = []sim.RoadLink{{From: a, To: b}}
	if got := s.edgeSecondsOf(a, b); got != edgeSeconds {
		t.Fatalf("dirt road seconds = %v want %v", got, edgeSeconds)
	}
	s.stoneRoads = true
	if got := s.edgeSecondsOf(a, b); got != edgeSeconds/sim.STONE_ROAD_SPEED {
		t.Fatalf("stone road seconds = %v want %v", got, edgeSeconds/sim.STONE_ROAD_SPEED)
	}
	if got := s.edgeSecondsOf(a, c); got != edgeSeconds {
		t.Fatalf("off-road seconds = %v want %v", got, edgeSeconds)
	}
}
