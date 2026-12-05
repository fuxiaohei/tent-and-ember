package ecs

import (
	"testing"
)

func mustSpawn(t *testing.T, w *World, entries ...Entry) Entity {
	t.Helper()
	e, err := w.Spawn(entries...)
	if err != nil {
		t.Fatal(err)
	}
	return e
}

// —— 实体生命周期（generation 语义） ——

func TestEntityGenerationReuse(t *testing.T) {
	w := NewWorld()
	e1, err := w.Spawn(Of(Health, 1))
	if err != nil {
		t.Fatal(err)
	}
	if !w.IsAlive(e1) {
		t.Fatal("spawn 后应存活")
	}
	w.Despawn(e1)
	if w.IsAlive(e1) {
		t.Fatal("despawn 后旧句柄应失效")
	}
	if v, _ := GetAs(w, e1, Health); v != 0 {
		t.Fatalf("despawn 后组件应清空，get = %v", v)
	}

	// free 索引 LIFO 复用：新句柄同索引、世代 +1。
	e2, err := w.Spawn(Of(Health, 2))
	if err != nil {
		t.Fatal(err)
	}
	if EntityIndex(e2) != EntityIndex(e1) {
		t.Fatalf("应复用索引: %d vs %d", EntityIndex(e2), EntityIndex(e1))
	}
	if EntityGeneration(e2) != EntityGeneration(e1)+1 {
		t.Fatalf("世代应 +1: %d vs %d", EntityGeneration(e2), EntityGeneration(e1))
	}
	if w.IsAlive(e1) {
		t.Fatal("旧句柄不得复活")
	}
}

func TestReserveCancelInvalidates(t *testing.T) {
	w := NewWorld()
	e1 := w.Reserve()
	w.CancelReserved(e1)
	if w.IsAlive(e1) {
		t.Fatal("未提交的预分配实体不算存活")
	}
	e2 := w.Reserve()
	if e2 == e1 {
		t.Fatal("cancel 后句柄应失效，不能原样复活")
	}
	if EntityIndex(e2) != EntityIndex(e1) {
		t.Fatalf("应复用索引: %d vs %d", EntityIndex(e2), EntityIndex(e1))
	}
}

// —— 版本计数（version vs structureVersion） ——

func TestVersionCounters(t *testing.T) {
	w := NewWorld()
	e, err := w.Spawn(Of(Health, 1))
	if err != nil {
		t.Fatal(err)
	}
	v0, s0 := w.Version, w.StructureVersion

	// 覆盖已有组件：只改值版本。
	if err := w.Set(e, Health, 2); err != nil {
		t.Fatal(err)
	}
	if w.Version != v0+1 || w.StructureVersion != s0 {
		t.Fatalf("覆盖只应 +1 值版本: version=%d structure=%d", w.Version, w.StructureVersion)
	}

	// 新组件：结构版本。
	if err := w.Set(e, Position, posT{X: 1, Y: 1}); err != nil {
		t.Fatal(err)
	}
	if w.StructureVersion != s0+1 {
		t.Fatalf("新组件应 +1 结构版本: %d", w.StructureVersion)
	}

	// 标签：结构版本。
	tag := NewTag("Test/Busy")
	if err := w.AddTag(e, tag); err != nil {
		t.Fatal(err)
	}
	if w.StructureVersion != s0+2 {
		t.Fatalf("加标签应 +1 结构版本: %d", w.StructureVersion)
	}
	if err := w.AddTag(e, tag); err != nil {
		t.Fatal(err)
	}
	if w.StructureVersion != s0+2 {
		t.Fatalf("幂等加标签不应再改版本: %d", w.StructureVersion)
	}

	if !w.Remove(e, Health) || w.StructureVersion != s0+3 {
		t.Fatalf("移除组件应 +1 结构版本: %d", w.StructureVersion)
	}
	if w.RemoveTag(e, tag) != true || w.StructureVersion != s0+4 {
		t.Fatalf("移除标签应 +1 结构版本: %d", w.StructureVersion)
	}
}

// —— 描述符恒等 ——

func TestDescriptorIDCollision(t *testing.T) {
	w := NewWorld()
	e, err := w.Spawn(Of(Health, 1))
	if err != nil {
		t.Fatal(err)
	}
	other := NewComponent[int]("Test/Health") // 同 id 不同描述符
	if err := w.Set(e, other, 2); err == nil {
		t.Fatal("同 id 不同描述符应报错")
	}
	if _, err := NewRuntime(RuntimeOptions{Resources: []Entry{
		EntryOf(Mana, 1), EntryOf(NewResource[int]("Test/Mana"), 2),
	}}); err == nil {
		t.Fatal("资源 id 冲突应报错")
	}
}

// —— 命令缓冲 ——

func TestCommandBufferDeferred(t *testing.T) {
	w := NewWorld()
	buf := NewCommandBuffer(w)

	e := buf.Spawn(Of(Health, 5))
	if w.IsAlive(e) {
		t.Fatal("spawn 命令落库前实体不应可见")
	}
	if n := w.EntityCount(); n != 0 {
		t.Fatalf("entityCount = %d, want 0", n)
	}
	report, err := buf.Flush()
	if err != nil {
		t.Fatal(err)
	}
	if report.Applied != 1 || report.Skipped != 0 {
		t.Fatalf("report = %+v", report)
	}
	if !w.IsAlive(e) || w.EntityCount() != 1 {
		t.Fatal("flush 后实体应可见")
	}
	if v, _ := GetAs(w, e, Health); v != 5 {
		t.Fatalf("Health = %d, want 5", v)
	}
}

func TestCommandBufferValidatesAllFirst(t *testing.T) {
	w := NewWorld()
	buf := NewCommandBuffer(w)
	good := buf.Spawn(Of(Health, 1))
	bad := buf.Spawn(Of(Health, 2), Of(Health, 3)) // 组件重复：校验失败

	if _, err := buf.Flush(); err == nil {
		t.Fatal("重复组件应校验失败")
	}
	// 先全量校验：好命令也不得半批落库。
	if w.IsAlive(good) {
		t.Fatal("校验失败时不得半批落库")
	}
	_ = bad
	buf.Discard()
	if w.EntityCount() != 0 {
		t.Fatalf("discard 后不应有实体: %d", w.EntityCount())
	}
	// discard 使预分配句柄失效。
	if w.IsAlive(good) {
		t.Fatal("discard 后句柄应失效")
	}
}

func TestCommandBufferDespawnReserved(t *testing.T) {
	w := NewWorld()
	buf := NewCommandBuffer(w)
	e := buf.Spawn(Of(Health, 1))
	buf.Despawn(e) // 同批 spawn 又 despawn：按序落库——先 commit 再真删（TS 语义）

	report, err := buf.Flush()
	if err != nil {
		t.Fatal(err)
	}
	if report.Applied != 2 || report.Skipped != 0 {
		t.Fatalf("report = %+v, want applied=2 skipped=0", report)
	}
	if w.IsAlive(e) || w.EntityCount() != 0 {
		t.Fatal("同批 spawn+despawn 应净空")
	}
}

func TestCommandBufferDespawnUncommitted(t *testing.T) {
	w := NewWorld()
	buf := NewCommandBuffer(w)
	e := buf.Spawn(Of(Health, 1))
	// 先 despawn 后 spawn 的顺序：despawn 看到的是未提交的预分配实体——
	// 取消预分配；随后的 spawn 校验因句柄过期而失败（TS 同样行为）。
	ops := buf.ops
	buf.ops = append([]commandOp{{kind: opDespawn, entity: e}}, ops...)
	report, err := buf.Flush()
	if err == nil {
		t.Fatal("cancel 后同批 spawn 应校验失败（过期句柄）")
	}
	_ = report
	buf.Discard()
	if w.IsAlive(e) || w.EntityCount() != 0 {
		t.Fatal("净空")
	}
}

func TestCommandBufferSkipsDeadTargets(t *testing.T) {
	w := NewWorld()
	e, err := w.Spawn(Of(Health, 1))
	if err != nil {
		t.Fatal(err)
	}
	w.Despawn(e)

	buf := NewCommandBuffer(w)
	buf.Insert(e, Of(Health, 9))
	buf.Remove(e, Health)
	buf.AddTag(e, NewTag("Test/X"))
	buf.RemoveTag(e, NewTag("Test/X"))
	report, err := buf.Flush()
	if err != nil {
		t.Fatal(err)
	}
	if report.Applied != 0 || report.Skipped != 4 {
		t.Fatalf("report = %+v, want 0/4", report)
	}
}

func TestCommandBufferAbsorb(t *testing.T) {
	w := NewWorld()
	global := NewCommandBuffer(w)
	local := NewCommandBuffer(w)
	e := local.Spawn(Of(Health, 1))
	global.Absorb(local)
	if local.Size() != 0 {
		t.Fatal("absorb 后 local 应清空")
	}
	report, err := global.Flush()
	if err != nil {
		t.Fatal(err)
	}
	if report.Applied != 1 || !w.IsAlive(e) {
		t.Fatalf("absorb 后的命令应落到 global: %+v", report)
	}
}

// —— 查询 ——

func TestQueryFiltersAndOrder(t *testing.T) {
	w := NewWorld()
	busy := NewTag("Test/Busy")
	a := mustSpawn(t, w, Of(Health, 1), Of(Position, posT{X: 1, Y: 0}))
	b := mustSpawn(t, w, Of(Health, 2), Of(Position, posT{X: 2, Y: 0}))
	c := mustSpawn(t, w, Of(Health, 3), Of(Position, posT{X: 3, Y: 0}))
	w.AddTag(b, busy)
	_, _, _ = a, b, c

	// without：排除带标签的 b。
	q := &Query{Selection: map[string]Access{"health": Read(Health)}, Without: []Filter{busy}}
	var got []int
	for m := range w.Query(q).All() {
		got = append(got, CellR[int](m.Data, "health").Get())
	}
	if len(got) != 2 || got[0] != 1 || got[1] != 3 {
		t.Fatalf("without 过滤 = %v, want [1 3]", got)
	}

	// with：只要带标签的。
	q2 := &Query{Selection: map[string]Access{"health": Read(Health)}, With: []Filter{busy}}
	if n := w.Query(q2).Count(); n != 1 {
		t.Fatalf("with 过滤 count = %d, want 1", n)
	}

	// 索引升序与插入顺序无关：despawn 后复用索引，仍按 index 排。
	w.Despawn(b)
	d := mustSpawn(t, w, Of(Health, 4), Of(Position, posT{X: 4, Y: 0})) // 复用 b 的索引
	if EntityIndex(d) != EntityIndex(b) {
		t.Fatalf("应复用 b 的索引: %d vs %d", EntityIndex(d), EntityIndex(b))
	}
	if err := w.AddTag(d, busy); err != nil {
		t.Fatal(err)
	}
	q3 := &Query{Selection: map[string]Access{"health": Read(Health)}}
	got = got[:0]
	for m := range w.Query(q3).All() {
		got = append(got, CellR[int](m.Data, "health").Get())
	}
	// 索引序：a(0), d(1), c(2)
	if len(got) != 3 || got[0] != 1 || got[1] != 4 || got[2] != 3 {
		t.Fatalf("结果应按实体索引升序: %v", got)
	}

	// Single / First。
	if _, err := w.Query(q3).Single(); err != errMultiple {
		t.Fatalf("多条应报 multiple, got %v", err)
	}
	qOne := &Query{Selection: map[string]Access{"health": Read(Health)}, With: []Filter{busy}}
	if _, err := w.Query(qOne).Single(); err != nil {
		t.Fatalf("唯一匹配应成功: %v", err)
	}
	qNone := &Query{
		Selection: map[string]Access{"position": Read(Position)},
		Without:   []Filter{NewComponent[int]("Test/Health")}, // 有 Health 的全排除
	}
	if _, err := w.Query(qNone).Single(); err != errNone {
		t.Fatalf("0 条应报 none, got %v", err)
	}
}

func TestQueryReadOnlyCell(t *testing.T) {
	w := NewWorld()
	e, _ := w.Spawn(Of(Health, 7))
	q := &Query{Selection: map[string]Access{"health": Read(Health)}}
	m, ok := w.Query(q).First()
	if !ok {
		t.Fatal("应有匹配")
	}
	if v := CellR[int](m.Data, "health").Get(); v != 7 {
		t.Fatalf("get = %d", v)
	}
	defer func() {
		if recover() == nil {
			t.Fatal("只读单元格 Set 应 panic")
		}
	}()
	CellW[int](m.Data, "health").Set(0)
	_ = e
}

func TestQueryWithWithoutConflict(t *testing.T) {
	w := NewWorld()
	q := &Query{
		Selection: map[string]Access{"health": Read(Health)},
		With:      []Filter{Health},
		Without:   []Filter{Health},
	}
	defer func() {
		rec := recover()
		if rec == nil {
			t.Fatal("with/without 冲突应 panic（TS throw）")
		}
	}()
	for range w.Query(q).All() {
	}
}
