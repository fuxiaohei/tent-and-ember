package ecs

import (
	"fmt"
	"slices"
)

// —— 调度 ——

// Step 是调度一步：系统或 ApplyDeferred。
type Step interface{ isStep() }

// ApplyDeferredStep 显式冲刷命令：在此之后前面系统 spawn 的实体才能被查询到。
type ApplyDeferredStep struct{}

func (ApplyDeferredStep) isStep() {}

// ApplyDeferred 构造一步命令冲刷。
func ApplyDeferred() ApplyDeferredStep { return ApplyDeferredStep{} }

func (s *System) isStep() {}

// Schedule 是有序调度（TS schedule(...)）。
type Schedule struct{ steps []Step }

// NewSchedule 组装调度。
func NewSchedule(steps ...Step) *Schedule { return &Schedule{steps: steps} }

// —— 资源 / 服务 / 事件存储 ——

// valueSlot 是资源/服务的槽（TS ResourceSlot/ServiceSlot 同形）。
type valueSlot struct {
	desc  desc
	value any
}

type resourceSlot = valueSlot
type serviceSlot = valueSlot

type eventBatch struct {
	desc   desc
	values []any
}

type eventMap = map[string]*eventBatch

// —— 回滚日志 ——

type journalEntry struct {
	store    *componentStore
	entity   Entity
	previous any
	had      bool
}

type journalResourceEntry struct {
	slot     *resourceSlot
	previous any
}

// journal 记录一个系统内的组件/资源写入，失败按逆序回滚（TS Journal）。
type journal struct {
	components []journalEntry
	resources  []journalResourceEntry
}

func (j *journal) recordComponent(store *componentStore, entity Entity) {
	previous, had := store.data[entity]
	j.components = append(j.components, journalEntry{store: store, entity: entity, previous: previous, had: had})
}

func (j *journal) recordResource(slot *resourceSlot) {
	j.resources = append(j.resources, journalResourceEntry{slot: slot, previous: slot.value})
}

func (j *journal) rollback(world *World) {
	for i := len(j.components) - 1; i >= 0; i-- {
		e := j.components[i]
		if e.had {
			e.store.data[e.entity] = e.previous
		} else {
			delete(e.store.data, e.entity)
		}
	}
	for i := len(j.resources) - 1; i >= 0; i-- {
		e := j.resources[i]
		e.slot.value = e.previous
	}
	j.components = nil
	j.resources = nil
	world.markChanged()
}

// journalBinder 是系统运行时的单元格绑定：每次写入先记 journal（TS runtime binder）。
type journalBinder struct {
	world   *World
	journal *journal
}

func (b journalBinder) read(store *componentStore, entity Entity) Cell {
	return Cell{
		get: func() any { return store.data[entity] },
		id:  store.desc.id,
	}
}

func (b journalBinder) write(store *componentStore, entity Entity) Cell {
	return Cell{
		get: func() any { return store.data[entity] },
		set: func(value any) {
			if !store.desc.checkValue(value) {
				panic(fmt.Sprintf("[ecs] 组件 %q 的值类型不符", store.desc.id))
			}
			b.journal.recordComponent(store, entity)
			store.data[entity] = value
			b.world.markChanged()
		},
		id: store.desc.id,
	}
}

// —— 帧结果 ——

// FrameErrorKind 是帧失败类别。
type FrameErrorKind string

const (
	// FrameErrorSystem 系统返回失败或抛异常（Go：返回 error 或 panic）。
	FrameErrorSystem FrameErrorKind = "system"
	// FrameErrorRequirement 缺资源/服务、事件声明冲突等预检失败。
	FrameErrorRequirement FrameErrorKind = "requirement"
	// FrameErrorCommands 命令真正落库时发现的问题。
	FrameErrorCommands FrameErrorKind = "commands"
)

// FrameError 是一帧的失败（TS FrameFailure）。
type FrameError struct {
	Kind        FrameErrorKind
	System      string
	Requirement string
	Err         error
}

func (e *FrameError) Error() string {
	switch e.Kind {
	case FrameErrorRequirement:
		return fmt.Sprintf("[ecs] 系统 %s 缺少 %s", e.System, e.Requirement)
	case FrameErrorCommands:
		return fmt.Sprintf("[ecs] 命令落库失败: %v", e.Err)
	default:
		return fmt.Sprintf("[ecs] 系统 %s 失败: %v", e.System, e.Err)
	}
}

// FrameSummary 是一帧成功的摘要（TS FrameSummary）。
type FrameSummary struct {
	Tick            int
	Systems         int
	SkippedCommands int
}

// —— Runtime —--

// RuntimeOptions 是运行时配置（TS RuntimeOptions）。
type RuntimeOptions struct {
	// Resources 是 [描述符, 初始值] 列表。
	Resources []Entry
	// Services 是 [描述符, 实现] 列表。
	Services []Entry
	// RollbackFrame 开启后，tick 内某系统失败时回滚前面成功系统的组件/资源写入。
	// 注意：已 applyDeferred 落库的命令不回滚（同 TS 注释）。
	RollbackFrame bool
}

// Runtime 持有资源/服务/事件并执行 tick 调度（TS Runtime 1:1）。
type Runtime struct {
	world         *World
	resources     map[string]*resourceSlot
	services      map[string]*serviceSlot
	rollbackFrame bool
	lastEvents    eventMap
	// pendingEvents 是失败帧已 emit、尚未发布的事件：下一个成功的帧一并发布。
	pendingEvents eventMap
	tickIndex     int
}

// NewRuntime 创建运行时。
func NewRuntime(options RuntimeOptions) (*Runtime, error) {
	r := &Runtime{
		world:         NewWorld(),
		resources:     map[string]*resourceSlot{},
		services:      map[string]*serviceSlot{},
		rollbackFrame: options.RollbackFrame,
		lastEvents:    eventMap{},
		pendingEvents: eventMap{},
	}
	for _, entry := range options.Resources {
		if err := r.addSlot(r.resources, entry, "资源"); err != nil {
			return nil, err
		}
	}
	for _, entry := range options.Services {
		if err := r.addSlot(r.services, entry, "服务"); err != nil {
			return nil, err
		}
	}
	return r, nil
}

func (r *Runtime) addSlot(slots map[string]*resourceSlot, entry Entry, what string) error {
	// 服务槽结构不同，但都是 desc+value；统一走 resourceSlot 形状。
	existing, ok := slots[entry.desc.id]
	if ok {
		if existing.desc.self != entry.desc.self {
			return fmt.Errorf("[ecs] %s id %q 被两个不同描述符使用", what, entry.desc.id)
		}
	}
	slots[entry.desc.id] = &resourceSlot{desc: entry.desc, value: entry.value}
	return nil
}

// World 返回底层世界（只读约定见 Spec.World）。
func (r *Runtime) World() *World { return r.world }

// ResValue 读取资源当前值。
func ResValue[T any](r *Runtime, resource *Resource[T]) (T, bool) {
	slot := r.resources[resource.ID]
	if slot == nil || slot.desc.self != resource.toDesc().self {
		var zero T
		return zero, false
	}
	v, ok := slot.value.(T)
	return v, ok
}

// Published 是宿主读本帧输出：上一 tick 发布的事件值（失败帧 emit 的不在这里，
// 它们顺延到下一个成功的帧才发布）。
func Published[T any](r *Runtime, event *Event[T]) []T {
	batch := r.lastEvents[event.ID]
	if batch == nil || batch.desc.self != event.toDesc().self {
		return nil
	}
	out := make([]T, len(batch.values))
	for i, v := range batch.values {
		out[i] = v.(T)
	}
	return out
}

// Tick 执行一帧调度（TS runtime.tick 1:1）：系统独立 journal；失败/panic 回滚
// 本系统的写入并丢弃其命令；rollbackFrame 开启时整帧回滚；已 emit 的事件在
// 失败帧顺延到下一个成功的帧发布。
func (r *Runtime) Tick(schedule *Schedule) (FrameSummary, *FrameError) {
	r.tickIndex++
	globalCommands := NewCommandBuffer(r.world)
	tickEvents := eventMap{}
	// 上一帧失败攒下的事件先补进来：本帧 thisTick 读者与帧末发布都能看见。
	mergeEvents(tickEvents, r.pendingEvents)
	r.pendingEvents = eventMap{}
	writtenThisTick := map[string]bool{}
	var frameJournals []*journal
	summary := FrameSummary{Tick: r.tickIndex}

	rollbackFrameJournals := func() {
		if !r.rollbackFrame {
			return
		}
		for i := len(frameJournals) - 1; i >= 0; i-- {
			frameJournals[i].rollback(r.world)
		}
		frameJournals = nil
	}

	abort := func(ferr *FrameError) (FrameSummary, *FrameError) {
		rollbackFrameJournals()
		globalCommands.Discard()
		// 命令已落库的事实无法撤销，驱动它的事件也不能丢：顺延到下一个成功的帧。
		mergeEvents(r.pendingEvents, tickEvents)
		return summary, ferr
	}

	flushCommands := func() *FrameError {
		report, err := globalCommands.Flush()
		if err != nil {
			// TS 语义：flush 抛错时本次计数不入账（语句未完成）。
			globalCommands.Discard()
			return &FrameError{Kind: FrameErrorCommands, Err: err}
		}
		summary.SkippedCommands += report.Skipped
		return nil
	}

	for _, step := range schedule.steps {
		if _, ok := step.(ApplyDeferredStep); ok {
			if ferr := flushCommands(); ferr != nil {
				return abort(ferr)
			}
			continue
		}

		system := step.(*System)
		if requirement, ok := r.checkRequirements(system, writtenThisTick); !ok {
			return abort(&FrameError{Kind: FrameErrorRequirement, System: system.ID, Requirement: requirement})
		}

		sysJournal := &journal{}
		localCommands := NewCommandBuffer(r.world)
		localEvents := eventMap{}

		err := r.runSystem(system, sysJournal, localCommands, localEvents, tickEvents)
		if err != nil {
			sysJournal.rollback(r.world)
			localCommands.Discard()
			return abort(&FrameError{Kind: FrameErrorSystem, System: system.ID, Err: err})
		}

		globalCommands.Absorb(localCommands)
		mergeEvents(tickEvents, localEvents)
		for _, access := range system.Spec.Events {
			if access.write {
				writtenThisTick[access.desc.id] = true
			}
		}
		if r.rollbackFrame {
			frameJournals = append(frameJournals, sysJournal)
		}
		summary.Systems++
	}

	if ferr := flushCommands(); ferr != nil {
		return abort(ferr)
	}

	r.lastEvents = tickEvents
	return summary, nil
}

// runSystem 执行系统体，把 panic 收敛成 error（TS 的 try/catch 语义）。
func (r *Runtime) runSystem(
	system *System,
	sysJournal *journal,
	localCommands *CommandBuffer,
	localEvents eventMap,
	tickEvents eventMap,
) (err error) {
	defer func() {
		if rec := recover(); rec != nil {
			err = fmt.Errorf("panic: %v", rec)
		}
	}()
	ctx := r.buildContext(system, sysJournal, localCommands, localEvents, tickEvents)
	return system.Run(ctx)
}

// checkRequirements 预检：缺资源/服务、事件读写冲突、thisTick 读者先于写者。
// 返回 (缺什么, false) 表示不能运行（TS checkRequirements 1:1，文案相同）。
// 声明是 Go map（序不定）：按 id 排序后取首个违规，报错文案确定（TS 是
// Object.entries 插入序——同时违多条时「报哪条」与 TS 可能不同，仅文案差异）。
func (r *Runtime) checkRequirements(system *System, writtenThisTick map[string]bool) (string, bool) {
	spec := system.Spec

	for _, id := range sortedAccessKeys(spec.Resources) {
		access := spec.Resources[id]
		slot := r.resources[access.desc.id]
		if slot == nil {
			return fmt.Sprintf("resource %q", access.desc.id), false
		}
		if slot.desc.self != access.desc.self {
			return fmt.Sprintf("resource id collision %q", access.desc.id), false
		}
	}

	for _, id := range sortedAccessKeys(spec.Services) {
		access := spec.Services[id]
		slot := r.services[access.desc.id]
		if slot == nil {
			return fmt.Sprintf("service %q (runtime 未提供)", access.desc.id), false
		}
		if slot.desc.self != access.desc.self {
			return fmt.Sprintf("service id collision %q", access.desc.id), false
		}
	}

	readIDs := map[string]bool{}
	for _, access := range spec.Events {
		if !access.write {
			readIDs[access.desc.id] = true
		}
	}
	for _, id := range sortedAccessKeys(spec.Events) {
		access := spec.Events[id]
		if access.write && readIDs[access.desc.id] {
			return fmt.Sprintf("event %q 不能在同一系统里既读又写", access.desc.id), false
		}
	}
	for _, id := range sortedAccessKeys(spec.Events) {
		access := spec.Events[id]
		if !access.write && access.thisTick && !writtenThisTick[access.desc.id] {
			return fmt.Sprintf("event %q from this tick：writer 必须排在当前系统之前（检查 schedule 顺序）", access.desc.id), false
		}
	}

	return "", true
}

// sortedAccessKeys 把声明 map 的键排成确定序（报错路径用）。
func sortedAccessKeys[T any](m map[string]T) []string {
	keys := make([]string, 0, len(m))
	for k := range m {
		keys = append(keys, k)
	}
	slices.Sort(keys)
	return keys
}

// buildContext 组装系统上下文（TS buildContext 1:1）。
func (r *Runtime) buildContext(
	system *System,
	sysJournal *journal,
	localCommands *CommandBuffer,
	localEvents eventMap,
	tickEvents eventMap,
) *SystemContext {
	spec := system.Spec
	binder := journalBinder{world: r.world, journal: sysJournal}

	queries := map[string]*QueryHandle{}
	for key, def := range spec.Queries {
		queries[key] = r.world.Query(def).WithBinder(binder)
	}

	resources := map[string]Cell{}
	for key, access := range spec.Resources {
		slot := r.resources[access.desc.id]
		if access.write {
			resources[key] = Cell{
				get: func() any { return slot.value },
				set: func(value any) {
					if !slot.desc.checkValue(value) {
						panic(fmt.Sprintf("[ecs] 资源 %q 的值类型不符", slot.desc.id))
					}
					sysJournal.recordResource(slot)
					slot.value = value
				},
				id: slot.desc.id,
			}
		} else {
			resources[key] = Cell{
				get: func() any { return slot.value },
				id:  slot.desc.id,
			}
		}
	}

	events := map[string]EventIO{}
	for key, access := range spec.Events {
		if access.write {
			events[key] = eventWriter{emit: func(value any) {
				if !access.desc.checkValue(value) {
					panic(fmt.Sprintf("[ecs] 事件 %q 的值类型不符", access.desc.id))
				}
				batch := localEvents[access.desc.id]
				if batch != nil {
					batch.values = append(batch.values, value)
					return
				}
				localEvents[access.desc.id] = &eventBatch{desc: access.desc, values: []any{value}}
			}}
		} else {
			source := tickEvents
			if !access.thisTick {
				source = r.lastEvents
			}
			id := access.desc.id
			events[key] = eventReader{values: func() []any {
				if batch := source[id]; batch != nil {
					return append([]any(nil), batch.values...)
				}
				return nil
			}}
		}
	}

	services := map[string]any{}
	for key, access := range spec.Services {
		services[key] = r.services[access.desc.id].value
	}

	return &SystemContext{
		World:     r.world,
		Queries:   queries,
		Resources: resources,
		Events:    events,
		Services:  services,
		Commands:  &CommandHandle{buffer: localCommands, permissions: spec.Commands},
	}
}

// mergeEvents 合并事件批（TS mergeEvents；id 冲突与 TS 一样直接抛出）。
func mergeEvents(target eventMap, source eventMap) {
	for id, batch := range source {
		existing := target[id]
		if existing == nil {
			target[id] = &eventBatch{desc: batch.desc, values: append([]any(nil), batch.values...)}
			continue
		}
		if existing.desc.self != batch.desc.self {
			panic(fmt.Sprintf("[ecs] 事件 id %q 被两个不同描述符使用", id))
		}
		existing.values = append(existing.values, batch.values...)
	}
}
