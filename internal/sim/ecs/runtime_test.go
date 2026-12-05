package ecs

import (
	"errors"
	"testing"
)

// —— 事件三态：上 tick 发布 / 本 tick 可读 / 失败帧顺延 ——

func TestEventsPublishedNextTick(t *testing.T) {
	emitOnly := NewSystem("Test/EmitOnly",
		Spec{Events: map[string]EventAccess{"damage": WriteEvent(Damage)}},
		func(ctx *SystemContext) error {
			EmitAs(ctx.Events["damage"], struct{ Amount int }{Amount: 7})
			return nil
		},
	)
	noop := NewSystem("Test/Noop", Spec{}, func(*SystemContext) error { return nil })

	r, err := NewRuntime(RuntimeOptions{})
	if err != nil {
		t.Fatal(err)
	}
	if _, ferr := r.Tick(NewSchedule(emitOnly)); ferr != nil {
		t.Fatal(ferr)
	}
	// 帧末发布：宿主立刻能读到上一 tick 的输出。
	if got := Published(r, Damage); len(got) != 1 || got[0].Amount != 7 {
		t.Fatalf("published = %v", got)
	}
	// 再跑一帧（不 emit）：发布区清空。
	if _, ferr := r.Tick(NewSchedule(noop)); ferr != nil {
		t.Fatal(ferr)
	}
	if got := Published(r, Damage); len(got) != 0 {
		t.Fatalf("未 emit 的帧不应有发布: %v", got)
	}
}

func TestEventsThisTick(t *testing.T) {
	writer := NewSystem("Test/Writer",
		Spec{Events: map[string]EventAccess{"damage": WriteEvent(Damage)}},
		func(ctx *SystemContext) error {
			EmitAs(ctx.Events["damage"], struct{ Amount int }{Amount: 5})
			return nil
		},
	)
	reader := NewSystem("Test/Reader",
		Spec{Events: map[string]EventAccess{"damage": ThisTick(ReadEvent(Damage))}},
		func(ctx *SystemContext) error {
			got := EventsAs[struct{ Amount int }](ctx.Events["damage"])
			if len(got) != 1 || got[0].Amount != 5 {
				t.Errorf("thisTick 读到 = %v", got)
			}
			return nil
		},
	)

	r, _ := NewRuntime(RuntimeOptions{})
	if _, ferr := r.Tick(NewSchedule(writer, reader)); ferr != nil {
		t.Fatal(ferr)
	}

	// 读者排在写者之前：requirement 预检失败，整帧不跑。
	r2, _ := NewRuntime(RuntimeOptions{})
	if _, ferr := r2.Tick(NewSchedule(reader, writer)); ferr == nil {
		t.Fatal("thisTick 读者先于写者应 requirement 失败")
	} else if ferr.Kind != FrameErrorRequirement {
		t.Fatalf("Kind = %s", ferr.Kind)
	}
}

func TestEventsReadWriteSameSystemForbidden(t *testing.T) {
	bad := NewSystem("Test/Both",
		Spec{Events: map[string]EventAccess{
			"damage": WriteEvent(Damage),
			"read":   ReadEvent(Damage),
		}},
		func(*SystemContext) error { return nil },
	)
	r, _ := NewRuntime(RuntimeOptions{})
	_, ferr := r.Tick(NewSchedule(bad))
	if ferr == nil || ferr.Kind != FrameErrorRequirement {
		t.Fatalf("同系统既读又写应 requirement 失败: %+v", ferr)
	}
}

func TestFailedFrameEventsRollForward(t *testing.T) {
	// 语义（TS runtime.ts）：失败系统自己的事件随其写入一起丢弃；
	// 顺延的是同帧**先前成功系统**已 emit 的事件（它们驱动的命令可能已落库），
	// 到下一个成功的帧随 lastEvents 发布。
	goodEmitter := NewSystem("Test/GoodEmitter",
		Spec{Events: map[string]EventAccess{"damage": WriteEvent(Damage)}},
		func(ctx *SystemContext) error {
			EmitAs(ctx.Events["damage"], struct{ Amount int }{Amount: 3})
			return nil
		},
	)
	emitThenFail := NewSystem("Test/EmitThenFail",
		Spec{Events: map[string]EventAccess{"damage": WriteEvent(Damage)}},
		func(ctx *SystemContext) error {
			EmitAs(ctx.Events["damage"], struct{ Amount int }{Amount: 99})
			return errors.New("boom")
		},
	)
	writer := NewSystem("Test/Writer",
		Spec{Events: map[string]EventAccess{"damage": WriteEvent(Damage)}},
		func(ctx *SystemContext) error {
			EmitAs(ctx.Events["damage"], struct{ Amount int }{Amount: 5})
			return nil
		},
	)
	pendingReader := NewSystem("Test/PendingReader",
		Spec{Events: map[string]EventAccess{"damage": ThisTick(ReadEvent(Damage))}},
		func(ctx *SystemContext) error {
			got := EventsAs[struct{ Amount int }](ctx.Events["damage"])
			if len(got) != 2 || got[0].Amount != 3 || got[1].Amount != 5 {
				t.Errorf("thisTick 读者应看到顺延事件(3)+本帧新事件(5): %v", got)
			}
			return nil
		},
	)

	r, _ := NewRuntime(RuntimeOptions{})
	// 帧失败：成功系统的事件(3)顺延，失败系统的事件(99)丢弃。
	if _, ferr := r.Tick(NewSchedule(goodEmitter, emitThenFail)); ferr == nil {
		t.Fatal("应失败")
	}
	if got := Published(r, Damage); len(got) != 0 {
		t.Fatalf("失败帧事件不应发布: %v", got)
	}
	// 预检不豁免：本 tick 无写者时 thisTick 读者仍被拒。
	r2, _ := NewRuntime(RuntimeOptions{})
	if _, ferr := r2.Tick(NewSchedule(pendingReader)); ferr == nil || ferr.Kind != FrameErrorRequirement {
		t.Fatalf("无写者时 thisTick 读者应 requirement 失败: %+v", ferr)
	}
	// 下一个成功的帧（写者在前）：读者见到顺延事件，帧末一并发布。
	if _, ferr := r.Tick(NewSchedule(writer, pendingReader)); ferr != nil {
		t.Fatal(ferr)
	}
	if got := Published(r, Damage); len(got) != 2 || got[0].Amount != 3 || got[1].Amount != 5 {
		t.Fatalf("顺延事件应与新事件一并发布: %v", got)
	}
}

// —— 命令权限运行时兜底（TS CommandHandleImpl） ——

func TestCommandPermissionsEnforced(t *testing.T) {
	// spawn 未声明组件 → panic → 帧失败。
	badSpawn := NewSystem("Test/BadSpawn",
		Spec{Commands: CommandPermissions(Spawns(Position))},
		func(ctx *SystemContext) error {
			ctx.Commands.Spawn(Of(Health, 1))
			return nil
		},
	)
	r, _ := NewRuntime(RuntimeOptions{})
	_, ferr := r.Tick(NewSchedule(badSpawn))
	if ferr == nil || ferr.Kind != FrameErrorSystem {
		t.Fatalf("未声明组件的 spawn 应帧失败: %+v", ferr)
	}

	// despawn 未声明 → 帧失败。
	badDespawn := NewSystem("Test/BadDespawn",
		Spec{Commands: CommandPermissions(Spawns(Position))},
		func(ctx *SystemContext) error {
			ctx.Commands.Despawn(0)
			return nil
		},
	)
	r2, _ := NewRuntime(RuntimeOptions{})
	if _, ferr := r2.Tick(NewSchedule(badDespawn)); ferr == nil {
		t.Fatal("未声明的 despawn 应帧失败")
	}

	// 标签未声明 → 帧失败。
	badTag := NewSystem("Test/BadTag",
		Spec{Commands: CommandPermissions(Spawns(Position))},
		func(ctx *SystemContext) error {
			ctx.Commands.AddTag(0, NewTag("Test/X"))
			return nil
		},
	)
	r3, _ := NewRuntime(RuntimeOptions{})
	if _, ferr := r3.Tick(NewSchedule(badTag)); ferr == nil {
		t.Fatal("未声明的标签应帧失败")
	}

	// 声明齐全 → 正常。注意权限按描述符恒等校验（TS includes 同语义）：
	// 必须复用同一个描述符变量，不能重造同名标签。
	xTag := NewTag("Test/X")
	ok := NewSystem("Test/Ok",
		Spec{Commands: CommandPermissions(Spawns(Position), Despawns(), Tags(xTag))},
		func(ctx *SystemContext) error {
			e := ctx.Commands.Spawn(Of(Position, posT{X: 1, Y: 1}))
			ctx.Commands.AddTag(e, xTag)
			ctx.Commands.RemoveTag(e, xTag)
			ctx.Commands.Despawn(e)
			return nil
		},
	)
	r4, _ := NewRuntime(RuntimeOptions{})
	if _, ferr := r4.Tick(NewSchedule(ok)); ferr != nil {
		t.Fatalf("权限齐全应通过: %v", ferr)
	}
}

// —— 调度：applyDeferred / requirement 预检 ——

func TestApplyDeferredVisibility(t *testing.T) {
	spawner := NewSystem("Test/Spawner",
		Spec{Commands: CommandPermissions(Spawns(Health))},
		func(ctx *SystemContext) error {
			ctx.Commands.Spawn(Of(Health, 42))
			return nil
		},
	)
	counter := NewSystem("Test/Counter",
		Spec{Queries: map[string]*Query{
			"all": {Selection: map[string]Access{"health": Read(Health)}},
		}},
		func(ctx *SystemContext) error {
			if n := ctx.Queries["all"].Count(); n != 1 {
				t.Errorf("applyDeferred 后应可见 1 个实体，得到 %d", n)
			}
			return nil
		},
	)
	before := NewSystem("Test/Before",
		Spec{Queries: map[string]*Query{
			"all": {Selection: map[string]Access{"health": Read(Health)}},
		}},
		func(ctx *SystemContext) error {
			if n := ctx.Queries["all"].Count(); n != 0 {
				t.Errorf("applyDeferred 前应不可见，得到 %d", n)
			}
			return nil
		},
	)

	r, _ := NewRuntime(RuntimeOptions{})
	if _, ferr := r.Tick(NewSchedule(spawner, before, ApplyDeferred(), counter)); ferr != nil {
		t.Fatal(ferr)
	}
}

func TestMissingResourceRequirement(t *testing.T) {
	needMana := NewSystem("Test/NeedMana",
		Spec{Resources: map[string]ResourceAccess{"mana": ReadResource(Mana)}},
		func(*SystemContext) error { return nil },
	)
	r, _ := NewRuntime(RuntimeOptions{})
	_, ferr := r.Tick(NewSchedule(needMana))
	if ferr == nil || ferr.Kind != FrameErrorRequirement {
		t.Fatalf("缺资源应 requirement 失败: %+v", ferr)
	}
}

// —— journal 回滚的边界：资源与组件值 ——

func TestJournalRollbackMultipleWrites(t *testing.T) {
	r, _ := NewRuntime(RuntimeOptions{Resources: []Entry{EntryOf(Mana, 100)}})
	e, _ := r.World().Spawn(Of(Health, 1), Of(Position, posT{X: 0, Y: 0}))

	fail := NewSystem("Test/MultiWriteFail",
		Spec{
			Queries: map[string]*Query{
				"targets": {Selection: map[string]Access{
					"health":   Write(Health),
					"position": Write(Position),
				}},
			},
			Resources: map[string]ResourceAccess{"mana": WriteResource(Mana)},
		},
		func(ctx *SystemContext) error {
			for m := range ctx.Queries["targets"].All() {
				CellW[int](m.Data, "health").Set(2) // 写两次，回滚要回到最初值
				CellW[int](m.Data, "health").Set(3)
				CellW[posT](m.Data, "position").Set(posT{X: 9, Y: 9})
			}
			ResW[int](ctx.Resources, "mana").Update(func(cur int) int { return cur - 1 })
			ResW[int](ctx.Resources, "mana").Update(func(cur int) int { return cur - 1 })
			return errors.New("fail")
		},
	)
	if _, ferr := r.Tick(NewSchedule(fail)); ferr == nil {
		t.Fatal("应失败")
	}
	if v, _ := GetAs(r.World(), e, Health); v != 1 {
		t.Fatalf("Health = %d, want 1（多次写回滚到最初值）", v)
	}
	if v, _ := GetAs(r.World(), e, Position); v != (posT{X: 0, Y: 0}) {
		t.Fatalf("Position = %+v", v)
	}
	if v, _ := ResValue(r, Mana); v != 100 {
		t.Fatalf("Mana = %d, want 100", v)
	}
}
