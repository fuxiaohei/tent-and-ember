package home

import (
	"testing"

	"tiny-town-go/internal/sim"
	"tiny-town-go/internal/sim/world"
	"tiny-town-go/internal/ui/i18n"
)

func TestV048GoalAriaBilingual(t *testing.T) {
	prev := i18n.Current()
	defer i18n.SetLang(prev)
	d := GoalBarData{
		Goal: world.GoalView{
			Kind: "milestone", ID: "brick-stock", XP: 120,
			Progress: &sim.MilestoneProgress{Current: 80, Target: 160},
		},
	}
	i18n.SetLang(i18n.LangZhCN)
	if got, want := goalAria(i18n.T(), d), "目标：囤够石砖, 80 / 160, +120 经验"; got != want {
		t.Errorf("zh goalAria = %q，应 %q", got, want)
	}
	i18n.SetLang(i18n.LangEN)
	if got, want := goalAria(i18n.T(), d), "Goal: Stockpile bricks, 80 / 160, +120 experience"; got != want {
		t.Errorf("en goalAria = %q，应 %q", got, want)
	}
}
