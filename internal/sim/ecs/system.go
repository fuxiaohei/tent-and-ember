package ecs

// System 是一个系统：id + 访问声明（Spec）+ 运行体（Run）。
// 约定：Run 只通过 ctx 访问声明过的东西（TS 的类型层保证降级为运行时权限检查
// + code review；见包文档）。
type System struct {
	ID   string
	Spec Spec
	Run  func(ctx *SystemContext) error
}

// NewSystem 声明一个系统。
func NewSystem(id string, spec Spec, run func(ctx *SystemContext) error) *System {
	return &System{ID: id, Spec: spec, Run: run}
}

// Spec 是系统访问声明（TS SystemSpec 1:1，world 全量访问也显式声明）。
type Spec struct {
	// World 为 true 表示本系统要只读 World（统一读模型用）。
	World     bool
	Queries   map[string]*Query
	Resources map[string]ResourceAccess
	Events    map[string]EventAccess
	Commands  []Permission
	Services  map[string]ServiceAccess
}

// SystemContext 是系统运行时拿到的全部东西。
type SystemContext struct {
	// World 只读使用，写入仍走单元格 / 命令（约定同 TS）。
	World     *World
	Queries   map[string]*QueryHandle
	Resources map[string]Cell
	Events    map[string]EventIO
	Services  map[string]any
	Commands  *CommandHandle
}

// EventIO 是事件读端或写端（TS EventReader/EventWriter）。
type EventIO interface {
	// All 返回已积累的事件值（写端调用会 panic）。
	All() []any
	// Emit 追加一条事件（读端调用会 panic）。
	Emit(value any)
}

type eventReader struct{ values func() []any }

func (r eventReader) All() []any { return r.values() }
func (r eventReader) Emit(any)   { panic("[ecs] 事件读端不能 emit") }

type eventWriter struct{ emit func(any) }

func (w eventWriter) All() []any     { panic("[ecs] 事件写端不能读") }
func (w eventWriter) Emit(value any) { w.emit(value) }

// EventsAs 取强类型事件读端（declaration 是 read 时）。
func EventsAs[T any](io EventIO) []T {
	all := io.All()
	out := make([]T, len(all))
	for i, v := range all {
		out[i] = v.(T)
	}
	return out
}

// EmitAs 以强类型发一条事件（declaration 是 write 时）。
func EmitAs[T any](io EventIO, value T) { io.Emit(value) }

// CellR 取资源的强类型只读视图（map key 对应 spec.Resources 的名字）。
func ResR[T any](cells map[string]Cell, key string) ReadCell[T] {
	return typedCell[T]{cell: cells[key], key: key}
}

// ResW 取资源的强类型可写视图。
func ResW[T any](cells map[string]Cell, key string) WriteCell[T] {
	return typedCell[T]{cell: cells[key], key: key}
}

// ServiceAs 取强类型服务。
func ServiceAs[T any](services map[string]any, key string) T {
	return services[key].(T)
}

// CommandHandle 是带权限检查的命令入口（TS CommandHandleImpl 1:1：
// 类型层之外的运行时兜底，错误文案与 TS 相同）。
type CommandHandle struct {
	buffer      *CommandBuffer
	permissions []Permission
}

// Spawn 预分配并排入 spawn 命令；组件必须在 Spawns 权限里声明过。
func (h *CommandHandle) Spawn(entries ...Entry) Entity {
	h.assertAllowed(permSpawns, entries)
	return h.buffer.Spawn(entries...)
}

// Despawn 排入销毁命令；必须声明过 Despawns 权限。
func (h *CommandHandle) Despawn(entity Entity) {
	h.assertDespawnAllowed()
	h.buffer.Despawn(entity)
}

// Insert 排入插入命令；组件必须在 Inserts 权限里声明过。
func (h *CommandHandle) Insert(entity Entity, entries ...Entry) {
	h.assertAllowed(permInserts, entries)
	h.buffer.Insert(entity, entries...)
}

// Remove 排入移除命令；组件必须在 Removes 权限里声明过。
func (h *CommandHandle) Remove(entity Entity, components ...Filter) {
	for _, c := range components {
		h.assertFilterAllowed(permRemoves, c.toDesc())
	}
	h.buffer.Remove(entity, components...)
}

// AddTag 排入标签添加；标签必须在 Tags 权限里声明过。
func (h *CommandHandle) AddTag(entity Entity, tags ...Filter) {
	for _, t := range tags {
		h.assertTagAllowed(t.toDesc())
	}
	h.buffer.AddTag(entity, tags...)
}

// RemoveTag 排入标签移除；标签必须在 Tags 权限里声明过。
func (h *CommandHandle) RemoveTag(entity Entity, tags ...Filter) {
	for _, t := range tags {
		h.assertTagAllowed(t.toDesc())
	}
	h.buffer.RemoveTag(entity, tags...)
}

func (h *CommandHandle) assertDespawnAllowed() {
	for _, p := range h.permissions {
		if p.kind == permDespawns {
			return
		}
	}
	panic("[ecs] despawn 未在命令权限中声明：给 commandPermissions(...) 加 despawns(...)")
}

func (h *CommandHandle) assertAllowed(kind permKind, entries []Entry) {
	for _, entry := range entries {
		h.assertFilterAllowed(kind, entry.desc)
	}
}

func (h *CommandHandle) assertFilterAllowed(kind permKind, d desc) {
	kindName := map[permKind]string{permSpawns: "spawns", permInserts: "inserts", permRemoves: "removes"}[kind]
	for _, p := range h.permissions {
		if p.kind != kind {
			continue
		}
		for _, pd := range p.descs {
			if pd.self == d.self {
				return
			}
		}
	}
	panic("[ecs] 组件 \"" + d.id + "\" 未在 " + kindName + " 权限中声明：给 commandPermissions(...) 补上对应权限")
}

func (h *CommandHandle) assertTagAllowed(d desc) {
	for _, p := range h.permissions {
		if p.kind != permTags {
			continue
		}
		for _, pd := range p.descs {
			if pd.self == d.self {
				return
			}
		}
	}
	panic("[ecs] 标签 \"" + d.id + "\" 未在 tags 权限中声明：给 commandPermissions(...) 加 tags(...)")
}
