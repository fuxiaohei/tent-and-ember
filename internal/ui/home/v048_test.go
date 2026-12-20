package home

import (
	"strings"
	"testing"

	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"

	"tiny-town-go/internal/sim"
	"tiny-town-go/internal/sim/world"
	"tiny-town-go/internal/ui/i18n"
)

func TestV048GoalBarAge3Texts(t *testing.T) {
	tr := i18n.T()
	if got := goalLabel(tr, GoalBarData{Founded: true}); got != tr.Goals.Age3Title {
		t.Fatalf("founded label = %q", got)
	}
	if got := goalText(tr, GoalBarData{Founded: true, Age: 3, Goal: world.GoalView{Kind: "founded"}}); got != tr.Goals.Age3Done {
		t.Fatalf("founded text = %q", got)
	}
	if got := goalText(tr, GoalBarData{Age: 3, Goal: world.GoalView{Kind: "age"}}); got != tr.Goals.Age3 {
		t.Fatalf("age3 text = %q", got)
	}
	if got := goalText(tr, GoalBarData{Age: 3, Goal: world.GoalView{Kind: "milestone", ID: "new-land", XP: 4}}); got != tr.Goals.Name["new-land"] {
		t.Fatalf("new-land text = %q", got)
	}
}

func TestV048CityReportPanelRenders(t *testing.T) {
	entries := []world.ChronicleEntryView{
		{ID: "new-land", Age: 3, XP: 4, At: gdPtrFloat(100)},
	}
	// reportShell 需要 scope 绑 Esc；用 nsgotest 建一棵最小树验文案与占位
	app := nsgotest.Start(t, func(cx *core.Scope) core.Node {
		return CityReportPanel(cx, CityReportData{
			Founded:     world.FoundedView{At: 100, Days: 2, Population: 30, Buildings: []sim.BuildingCount{{Building: "base-camp", Count: 1}}, TradeValue: 120, Festivals: 1, Departures: 0},
			CompletedAt: 200,
			Chronicle:   world.ChronicleView{Entries: entries, Events: []sim.ChronicleEvent{}},
			Name:        "Test Town",
		}, func() {}, func() {})
	}, nsgotest.Size(1280, 800))
	app.Settle()
	if app.Find("id:hud-report") == nil {
		t.Fatal("city report shell missing")
	}
	all := strings.Join(app.Texts(), "\n")
	for _, need := range []string{i18n.T().CityReport.Title, i18n.T().CityReport.Continue, i18n.T().CityReport.Placeholder} {
		if !strings.Contains(all, need) {
			t.Errorf("city report text missing %q in %q", need, all)
		}
	}
}

func gdPtrFloat(v float64) *float64 { return &v }

func TestV048ChroniclePanelAge3Column(t *testing.T) {
	entries := []world.ChronicleEntryView{
		{ID: "new-land", Age: 3, XP: 4, At: nil},
		{ID: "bricks", Age: 3, XP: 4, At: nil},
	}
	app := nsgotest.Start(t, func(cx *core.Scope) core.Node {
		return ChroniclePanel(cx, 3, world.GoalView{}, world.ChronicleView{Entries: entries, Events: []sim.ChronicleEvent{}})
	}, nsgotest.Size(1280, 800))
	app.Settle()
	all := strings.Join(app.Texts(), "\n")
	for _, need := range []string{i18n.T().Chronicle.Age3, i18n.T().Goals.Name["new-land"], i18n.T().Goals.Name["bricks"]} {
		if !strings.Contains(all, need) {
			t.Errorf("AGE III chronicle missing %q in %q", need, all)
		}
	}
}
