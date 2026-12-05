package ecs

import (
	"errors"
	"testing"
)

// 镜像 TS test/ecs/ecs.test.ts（rev 987a513）的两条行为基准，逐条对照。

type posT struct{ X, Y int }

var (
	Position = NewComponent[posT]("Test/Position")
	Health   = NewComponent[int]("Test/Health")
	Mana     = NewResource[int]("Test/Mana")
	Damage   = NewEvent[struct{ Amount int }]("Test/Damage")
)

// TS「缺少资源或服务时 tick 返回 requirement，不执行系统」。
func TestMissingServiceRequirement(t *testing.T) {
	type audioSvc interface{ Play(name string) string }
	Audio := NewService[audioSvc]("Test/Audio")

	ran := false
	needAudio := NewSystem("Test/NeedAudio",
		Spec{Services: map[string]ServiceAccess{"audio": Use(Audio)}},
		func(ctx *SystemContext) error {
			ran = true
			return nil
		},
	)

	r, err := NewRuntime(RuntimeOptions{})
	if err != nil {
		t.Fatal(err)
	}
	_, ferr := r.Tick(NewSchedule(needAudio))
	if ferr == nil {
		t.Fatal("缺服务应返回 requirement 失败")
	}
	if ferr.Kind != FrameErrorRequirement {
		t.Fatalf("Kind = %s, want requirement", ferr.Kind)
	}
	if !contains(ferr.Requirement, "Test/Audio") {
		t.Fatalf("requirement 应含服务 id: %q", ferr.Requirement)
	}
	if ran {
		t.Fatal("requirement 失败时系统不应执行")
	}
}

// TS「系统失败：本系统回滚、前面成功系统的写入保留；rollbackFrame 开启时整帧回滚」。
func TestSystemFailureRollback(t *testing.T) {
	r, err := NewRuntime(RuntimeOptions{Resources: []Entry{EntryOf(Mana, 10)}})
	if err != nil {
		t.Fatal(err)
	}
	entity, err := r.World().Spawn(Of(Position, posT{X: 0, Y: 0}), Of(Health, 10))
	if err != nil {
		t.Fatal(err)
	}

	readValue := -1
	bad := NewSystem("Test/Bad",
		Spec{
			Queries: map[string]*Query{
				"targets": {Selection: map[string]Access{"health": Write(Health)}},
			},
			Resources: map[string]ResourceAccess{"mana": WriteResource(Mana)},
			Events:    map[string]EventAccess{"damage": WriteEvent(Damage)},
			Commands:  CommandPermissions(Spawns(Position)),
		},
		func(ctx *SystemContext) error {
			readValue = ResW[int](ctx.Resources, "mana").Get()
			for m := range ctx.Queries["targets"].All() {
				CellW[int](m.Data, "health").Set(0)
			}
			ResW[int](ctx.Resources, "mana").Set(0)
			EmitAs(ctx.Events["damage"], struct{ Amount int }{Amount: 99})
			ctx.Commands.Spawn(Of(Position, posT{X: 5, Y: 5}))
			return errors.New("boom")
		},
	)

	_, ferr := r.Tick(NewSchedule(bad))
	if ferr == nil {
		t.Fatal("系统失败应返回帧错误")
	}
	if ferr.Kind != FrameErrorSystem || ferr.System != "Test/Bad" || ferr.Err.Error() != "boom" {
		t.Fatalf("帧错误 = %+v", ferr)
	}
	if readValue != 10 {
		t.Fatalf("系统内读到 mana = %d, want 10", readValue)
	}
	if v, _ := GetAs(r.World(), entity, Health); v != 10 {
		t.Fatalf("Health 被回滚到 = %d, want 10", v)
	}
	if v, _ := ResValue(r, Mana); v != 10 {
		t.Fatalf("Mana 被回滚到 = %d, want 10", v)
	}
	if n := r.World().EntityCount(); n != 1 {
		t.Fatalf("失败系统的 spawn 应被丢弃，entityCount = %d, want 1", n)
	}
	if got := Published(r, Damage); len(got) != 0 {
		t.Fatalf("失败系统 emit 的事件不应发布: %v", got)
	}

	// 抛异常（panic）走同一条回滚：前面成功系统的写入保留，本系统的写入撤掉。
	thrown, err := NewRuntime(RuntimeOptions{})
	if err != nil {
		t.Fatal(err)
	}
	target, err := thrown.World().Spawn(Of(Position, posT{X: 0, Y: 0}), Of(Health, 10))
	if err != nil {
		t.Fatal(err)
	}
	good := NewSystem("Test/Good",
		Spec{Queries: map[string]*Query{
			"targets": {Selection: map[string]Access{"position": Write(Position)}},
		}},
		func(ctx *SystemContext) error {
			for m := range ctx.Queries["targets"].All() {
				CellW[posT](m.Data, "position").Set(posT{X: 8, Y: 0})
			}
			return nil
		},
	)
	throw := NewSystem("Test/Throw",
		Spec{Queries: map[string]*Query{
			"targets": {Selection: map[string]Access{"health": Write(Health)}},
		}},
		func(ctx *SystemContext) error {
			for m := range ctx.Queries["targets"].All() {
				CellW[int](m.Data, "health").Set(1)
			}
			panic("unexpected")
		},
	)
	if _, ferr := thrown.Tick(NewSchedule(good, throw)); ferr == nil {
		t.Fatal("panic 应转为帧失败")
	}
	if v, _ := GetAs(thrown.World(), target, Position); v != (posT{X: 8, Y: 0}) {
		t.Fatalf("前面成功系统的写入应保留，Position = %+v", v)
	}
	if v, _ := GetAs(thrown.World(), target, Health); v != 10 {
		t.Fatalf("panic 系统的写入应撤掉，Health = %d, want 10", v)
	}

	// rollbackFrame 开启：后续系统失败回滚前面成功系统的写入。
	frameRT, err := NewRuntime(RuntimeOptions{RollbackFrame: true})
	if err != nil {
		t.Fatal(err)
	}
	frameEntity, err := frameRT.World().Spawn(Of(Position, posT{X: 0, Y: 0}), Of(Health, 10))
	if err != nil {
		t.Fatal(err)
	}
	frameGood := NewSystem("Test/FrameGood", good.Spec, good.Run)
	frameThrow := NewSystem("Test/FrameThrow", throw.Spec, throw.Run)
	if _, ferr := frameRT.Tick(NewSchedule(frameGood, frameThrow)); ferr == nil {
		t.Fatal("panic 应转为帧失败")
	}
	if v, _ := GetAs(frameRT.World(), frameEntity, Position); v != (posT{X: 0, Y: 0}) {
		t.Fatalf("rollbackFrame 应整帧回滚，Position = %+v", v)
	}
	if v, _ := GetAs(frameRT.World(), frameEntity, Health); v != 10 {
		t.Fatalf("rollbackFrame 应整帧回滚，Health = %d, want 10", v)
	}
}

func contains(s, sub string) bool {
	for i := 0; i+len(sub) <= len(s); i++ {
		if s[i:i+len(sub)] == sub {
			return true
		}
	}
	return false
}
