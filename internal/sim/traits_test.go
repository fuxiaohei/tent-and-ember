package sim

// traits_test.go（TS test/core/villagers.test.ts 新增段 1:1 翻译）：
// 特质摇取 / 找人 pickVillagerAt / 缺人摇号 arrivalCountOf。

import "testing"

// TestTraitOf 同种子同结果，六种都摇得到；对口按建筑查，林场与伐木场同斧手。
func TestTraitOf(t *testing.T) {
	seeds := make([]uint32, 200)
	for i := range seeds {
		seeds[i] = uint32(i)*7919 + 13
	}
	traits := make([]TraitID, len(seeds))
	for i, seed := range seeds {
		traits[i] = TraitOf(seed)
	}
	for i, seed := range seeds {
		if TraitOf(seed) != traits[i] {
			t.Fatalf("seed %d 特质不稳定", seed)
		}
	}
	kinds := map[TraitID]bool{}
	for _, trait := range traits {
		kinds[trait] = true
	}
	for _, want := range []TraitID{"axer", "fisher", "green-thumb", "handy", "mason", "optimist"} {
		if !kinds[want] {
			t.Errorf("200 个种子没摇到 %s", want)
		}
	}
	if !TraitMatches("axer", "lumber-camp") || !TraitMatches("axer", "timber-camp") {
		t.Error("斧手该对口 lumber-camp 与 timber-camp")
	}
	if TraitMatches("axer", "quarry") {
		t.Error("斧手不该对口 quarry")
	}
}

// TestPickVillagerAt 半径内取最近的、看不见的不进候选；边界：超距 / 空候选交否、并列取 id 小。
func TestPickVillagerAt(t *testing.T) {
	candidates := []VillagerPick{
		{ID: 3, X: 10, Y: 10, Visible: true},
		{ID: 7, X: 12, Y: 11, Visible: true},
		{ID: 9, X: 11, Y: 11, Visible: false},
	}
	pick := func(x, y, radius float64) (int, bool) {
		return PickVillagerAt(candidates, x, y, radius)
	}
	if id, ok := pick(11, 11, 18); !ok || id != 7 {
		t.Errorf("命中 %d/%v，期望 7", id, ok)
	}
	// 9 离得最近但不在场，落到次近的 3
	if id, ok := pick(10.5, 10.5, 18); !ok || id != 3 {
		t.Errorf("命中 %d/%v，期望 3", id, ok)
	}
	if _, ok := pick(100, 100, 18); ok {
		t.Error("超距该交否")
	}
	if _, ok := PickVillagerAt(nil, 0, 0, 18); ok {
		t.Error("空候选该交否")
	}
	// 并列取 id 小
	id, ok := PickVillagerAt([]VillagerPick{
		{ID: 5, X: 1, Y: 0, Visible: true},
		{ID: 2, X: -1, Y: 0, Visible: true},
	}, 0, 0, 18)
	if !ok || id != 2 {
		t.Errorf("并列命中 %d/%v，期望 2", id, ok)
	}
}

// TestArrivalCountOf 0 位不来、1 位来 1、2~3 位摇 1~2、≥4 位摇 2~3；同 salt 同结果。
func TestArrivalCountOf(t *testing.T) {
	if got := ArrivalCountOf(0, 1); got != 0 {
		t.Errorf("0 位 = %d ≠ 0", got)
	}
	if got := ArrivalCountOf(1, 1); got != 1 {
		t.Errorf("1 位 = %d ≠ 1", got)
	}
	for salt := uint32(1); salt <= 50; salt++ {
		if count := ArrivalCountOf(2, salt); count < 1 || count > 2 {
			t.Fatalf("2 位 salt=%d 摇出 %d ∉ [1,2]", salt, count)
		}
		if count := ArrivalCountOf(3, salt); count < 1 || count > 2 {
			t.Fatalf("3 位 salt=%d 摇出 %d ∉ [1,2]", salt, count)
		}
		if count := ArrivalCountOf(8, salt); count < 2 || count > 3 {
			t.Fatalf("8 位 salt=%d 摇出 %d ∉ [2,3]", salt, count)
		}
	}
	if ArrivalCountOf(6, 42) != ArrivalCountOf(6, 42) {
		t.Error("同 salt 该同结果")
	}
}
