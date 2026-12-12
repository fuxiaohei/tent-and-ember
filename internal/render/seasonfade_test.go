package render

// seasonfade_test.go：换季状态机（原型 spike/season 的 TestSeasonFadeStateMachine，
// 这里用确定性假色层把状态机语义钉死：落定 / 中途换季 / 冰封 / 湖面两档色）。

import (
	"testing"

	"tiny-town-go/internal/sim"
)

// fakeFill 是一层假色：每个季节一份固定色（长度 3，逐顶点同色）。
func fakeFill(colors map[sim.SeasonKind][]float32) *fillLayer {
	layer := &fillLayer{}
	layer.fill = func(season sim.SeasonKind) []float32 { return colors[season] }
	layer.colors = newColorPair(colors[sim.DefaultSeason])
	return layer
}

func TestSeasonFadeStateMachine(t *testing.T) {
	seasons := map[sim.SeasonKind][]float32{
		"spring": {0.1, 0.1, 0.1},
		"summer": {0.2, 0.2, 0.2},
		"winter": {0.9, 0.9, 0.9},
	}
	ground := fakeFill(seasons)
	lake := fakeFill(seasons)
	lakePair := func(season sim.SeasonKind) [3]float64 {
		switch season {
		case "winter":
			return [3]float64{1, 1, 1}
		}
		return [3]float64{0.5, 0.5, 0.5}
	}
	fade := newSeasonFade([]seasonLayer{ground, lake}, lakePair, sim.IsFrozenSeason, 1.0, sim.DefaultSeason)

	if fade.blend != 0 || fade.fading || fade.frozen != 0 {
		t.Fatalf("初始状态不对：blend=%v fading=%v frozen=%v", fade.blend, fade.fading, fade.frozen)
	}

	// 春 → 冬：只写 next，blend 按现实秒走
	fade.setSeason("winter")
	if !fade.fading || fade.blend != 0 {
		t.Fatalf("换季后：fading=%v blend=%v", fade.fading, fade.blend)
	}
	if ground.colors.now[0] != 0.1 || ground.colors.next[0] != 0.9 {
		t.Errorf("只写 next：now=%v next=%v", ground.colors.now[0], ground.colors.next[0])
	}
	fade.advance(0.5)
	if fade.blend != 0.5 || fade.frozen != 0.5 {
		t.Errorf("半程：blend=%v frozen=%v（应各 0.5）", fade.blend, fade.frozen)
	}

	// 中途换季（冬 → 夏）：先落定在当前画面（now 混到 0.5），再开新的一段
	fade.setSeason("summer")
	if ground.colors.now[0] != 0.5 {
		t.Errorf("中途换季应停在当前画面：now=%v（应 0.5）", ground.colors.now[0])
	}
	if fade.pairFrom != [3]float64{0.75, 0.75, 0.75} {
		t.Errorf("湖面两档色之和应落在中途：%v", fade.pairFrom)
	}
	if fade.frozenFrom != 0.5 {
		t.Errorf("冰封程度应落在中途：%v", fade.frozenFrom)
	}

	// 走完：now 整份换成夏季色，冰封归 0
	fade.advance(1.0)
	if fade.fading || fade.blend != 0 {
		t.Fatalf("走完后应落定：fading=%v blend=%v", fade.fading, fade.blend)
	}
	if ground.colors.now[0] != 0.2 {
		t.Errorf("落定后 now 不是夏季色：%v", ground.colors.now[0])
	}
	if fade.frozen != 0 || fade.pairFrom != [3]float64{0.5, 0.5, 0.5} {
		t.Errorf("夏季不该结冰：%v / %v", fade.frozen, fade.pairFrom)
	}

	// 夏 → 冬：冰封 0 → 1；湖面两档色换成冰面那一对
	fade.setSeason("winter")
	fade.advance(1.0)
	if fade.frozen != 1 {
		t.Errorf("冬季冰封程度 %v ≠ 1", fade.frozen)
	}
	if fade.pairFrom != [3]float64{1, 1, 1} {
		t.Error("湖面两档色之和没换成冰面那一对")
	}

	// show()（截图用）与状态机走到 t 的画面等价
	fade.show("spring", "winter", 0.5)
	displayed := mix32(ground.colors.now, ground.colors.next, fade.blend)
	if diff := maxAbsDiff32(displayed, mix32(seasons["spring"], seasons["winter"], 0.5)); diff > 1e-6 {
		t.Errorf("show 的画面与状态机不一致：%g", diff)
	}
}

func mix32(from, to []float32, t float64) []float32 {
	out := make([]float32, len(from))
	for index := range from {
		out[index] = float32(float64(from[index]) + (float64(to[index])-float64(from[index]))*t)
	}
	return out
}

func maxAbsDiff32(got, want []float32) float64 {
	if len(got) != len(want) {
		return 1e300
	}
	worst := 0.0
	for index := range got {
		diff := absFloat(float64(got[index]) - float64(want[index]))
		if diff > worst {
			worst = diff
		}
	}
	return worst
}

// TestSeasonFadeAttachMidFadeJoinsRamp：树批次晚于色板到货时（启动即秋天的实况），
// attach 必须跟着在跑的过渡走，不许 settle 整场——settle 会把草地钉死在半绿（P5.x 实测坑）。
func TestSeasonFadeAttachMidFadeJoinsRamp(t *testing.T) {
	seasons := map[sim.SeasonKind][]float32{
		"spring": {0.1, 0.1, 0.1},
		"autumn": {0.9, 0.9, 0.9},
	}
	ground := fakeFill(seasons)
	lakePair := func(sim.SeasonKind) [3]float64 { return [3]float64{0.5, 0.5, 0.5} }
	fade := newSeasonFade([]seasonLayer{ground}, lakePair, sim.IsFrozenSeason, 1.0, sim.DefaultSeason)

	// 首帧：世界已经是秋天 → 换季启动（春 → 秋，1 秒）
	fade.setSeason("autumn")
	// 树还在加载（200ms 后才到货）
	fade.advance(0.2)
	trees := fakeFill(seasons)
	fade.attach(trees)

	if !fade.fading {
		t.Fatal("attach 把在跑的过渡 settle 掉了（草地就会钉死在半绿）")
	}
	if trees.colors.now[0] != 0.1 || trees.colors.next[0] != 0.9 {
		t.Errorf("新批次没跟上过渡：now=%v next=%v（want 春→秋）", trees.colors.now[0], trees.colors.next[0])
	}
	// 走完：地面与树都到秋天
	fade.advance(1.0)
	if ground.colors.now[0] != 0.9 {
		t.Errorf("草地没到秋天：%v（半途钉死就是启动即秋的 bug）", ground.colors.now[0])
	}
	if trees.colors.now[0] != 0.9 {
		t.Errorf("树没到秋天：%v", trees.colors.now[0])
	}
}

// TestSeasonFadeAttachSettledIsInstant：不在过渡时 attach 直接摆当前季（TS 批次重建语义）。
func TestSeasonFadeAttachSettledIsInstant(t *testing.T) {
	seasons := map[sim.SeasonKind][]float32{
		"spring": {0.1, 0.1, 0.1},
		"autumn": {0.9, 0.9, 0.9},
	}
	ground := fakeFill(seasons)
	lakePair := func(sim.SeasonKind) [3]float64 { return [3]float64{0.5, 0.5, 0.5} }
	fade := newSeasonFade([]seasonLayer{ground}, lakePair, sim.IsFrozenSeason, 1.0, sim.DefaultSeason)
	fade.setSeason("autumn")
	fade.advance(1.0) // 落定
	trees := fakeFill(seasons)
	fade.attach(trees)
	if trees.colors.now[0] != 0.9 || trees.colors.next[0] != 0.9 {
		t.Errorf("落定后 attach 应直接铺秋天：now=%v next=%v", trees.colors.now[0], trees.colors.next[0])
	}
}
