package sim

// consumption_people_test.go（TS test/core/consumption.test.ts 新增段 1:1 翻译）：
// v0.4.0 的逐人缺额（people）与「第几个人是哪个村民」置换（mealPeopleOf）。

import "testing"

func TestConsumeCyclePeopleMisses(t *testing.T) {
	sum := func(people []PersonMiss, key func(PersonMiss) float64) float64 {
		total := 0.0
		for _, miss := range people {
			total += key(miss)
		}
		return total
	}
	// 空仓、冬天：三个人都没吃上、没柴烧；粮足就一齐为 0
	starved := ConsumeCycle(EmptyResources, 3, true, MealRng(7, 1), 1.0/12, 1.0/8, MealKinds, 1)
	full := ConsumeCycle(ResourceStock{Food: 10, Wood: 10}, 3, true, MealRng(7, 1), 1.0/12, 1.0/8, MealKinds, 1)
	if len(starved.People) != 3 {
		t.Fatalf("逐人缺额 %d 条 ≠ 3", len(starved.People))
	}
	if sum(starved.People, func(m PersonMiss) float64 { return m.Unfed }) != starved.Tally.Unfed {
		t.Error("unfed 合计该恒等于 tally")
	}
	if sum(starved.People, func(m PersonMiss) float64 { return m.Cold }) != starved.Tally.Cold {
		t.Error("cold 合计该恒等于 tally")
	}
	misses := sum(full.People, func(m PersonMiss) float64 { return m.Unfed + m.Cold })
	if misses != 0 {
		t.Errorf("粮足不该有缺额：%v", misses)
	}
}

func TestMealPeopleOf(t *testing.T) {
	// 同一局同一餐随机序列可复现
	first := MealRng(123, 7)
	second := MealRng(123, 7)
	for i := 0; i < 3; i++ {
		if first() != second() {
			t.Fatal("同局同餐随机序列该可复现")
		}
	}
	// 置换：同餐同结果，且是名单的一个排列
	ids := []int{4, 1, 3, 2}
	order := MealPeopleOf(7, 5, ids)
	again := MealPeopleOf(7, 5, ids)
	if len(order) != len(ids) {
		t.Fatalf("置换长度 %d ≠ %d", len(order), len(ids))
	}
	for i := range order {
		if order[i] != again[i] {
			t.Fatal("同餐置换该同结果")
		}
	}
	seen := map[int]bool{}
	for _, id := range order {
		seen[id] = true
	}
	for _, id := range ids {
		if !seen[id] {
			t.Errorf("置换漏了 id %d：%v", id, order)
		}
	}
}
