package ecs

import "fmt"

// 数据描述符：组件 / 标签 / 资源 / 事件 / 服务。
// 都以指针参与比较（TS 的描述符对象恒等语义：同 id 不同描述符即错误）。
// 泛型参数是 Go 侧对 TS phantom brand 的对应物；运行时另设类型守卫。

// Component 是组件描述符。NewComponent 捕获 T 做运行时类型检查。
type Component[T any] struct {
	ID    string
	check func(any) bool
}

// NewComponent 声明一个组件描述符（id 全局唯一）。
func NewComponent[T any](id string) *Component[T] {
	return &Component[T]{
		ID: id,
		check: func(v any) bool {
			_, ok := v.(T)
			return ok
		},
	}
}

// Tag 是标签描述符（只有有/没有，无数据）。
type Tag struct{ ID string }

// NewTag 声明一个标签描述符。
func NewTag(id string) *Tag { return &Tag{ID: id} }

// Resource 是资源描述符（全局单例数据）。
type Resource[T any] struct {
	ID    string
	check func(any) bool
}

// NewResource 声明一个资源描述符。
func NewResource[T any](id string) *Resource[T] {
	return &Resource[T]{
		ID: id,
		check: func(v any) bool {
			_, ok := v.(T)
			return ok
		},
	}
}

// Event 是事件描述符。
type Event[T any] struct {
	ID    string
	check func(any) bool
}

// NewEvent 声明一个事件描述符。
func NewEvent[T any](id string) *Event[T] {
	return &Event[T]{
		ID: id,
		check: func(v any) bool {
			_, ok := v.(T)
			return ok
		},
	}
}

// Service 是服务描述符（宿主注入的实现，如音频播放器）。
type Service[T any] struct {
	ID    string
	check func(any) bool
}

// NewService 声明一个服务描述符。
func NewService[T any](id string) *Service[T] {
	return &Service[T]{
		ID: id,
		check: func(v any) bool {
			_, ok := v.(T)
			return ok
		},
	}
}

// —— 内部统一视图（类型擦除） ——

type descKind int

const (
	kindComponent descKind = iota
	kindTag
	kindResource
	kindEvent
	kindService
)

// desc 是所有描述符的内部统一视图。
type desc struct {
	kind  descKind
	id    string
	check func(any) bool // 标签为 nil
	// self 指回外层描述符指针，供恒等比较（TS descriptor !== descriptor）。
	self any
}

func newDesc(kind descKind, id string, check func(any) bool, self any) desc {
	return desc{kind: kind, id: id, check: check, self: self}
}

func (c *Component[T]) toDesc() desc { return newDesc(kindComponent, c.ID, c.check, c) }
func (t *Tag) toDesc() desc          { return newDesc(kindTag, t.ID, nil, t) }
func (r *Resource[T]) toDesc() desc  { return newDesc(kindResource, r.ID, r.check, r) }
func (e *Event[T]) toDesc() desc     { return newDesc(kindEvent, e.ID, e.check, e) }
func (s *Service[T]) toDesc() desc   { return newDesc(kindService, s.ID, s.check, s) }

// Filter 是查询过滤器（组件或标签），对应 TS 的 AnyFilter。
type Filter interface{ toDesc() desc }

var (
	_ Filter = (*Component[any])(nil)
	_ Filter = (*Tag)(nil)
)

func (d desc) checkValue(value any) bool {
	if d.check == nil {
		return true
	}
	return d.check(value)
}

// —— 访问声明（read / write） ——

// Access 是一条组件访问声明（read 或 write）。
type Access struct {
	desc  desc
	write bool
}

// Read 声明只读访问组件。
func Read[T any](c *Component[T]) Access { return Access{desc: c.toDesc()} }

// Write 声明读写访问组件。
func Write[T any](c *Component[T]) Access { return Access{desc: c.toDesc(), write: true} }

// ResourceAccess 是一条资源访问声明。
type ResourceAccess struct {
	desc  desc
	write bool
}

// ReadResource 声明只读访问资源。
func ReadResource[T any](r *Resource[T]) ResourceAccess {
	return ResourceAccess{desc: r.toDesc()}
}

// WriteResource 声明读写访问资源。
func WriteResource[T any](r *Resource[T]) ResourceAccess {
	return ResourceAccess{desc: r.toDesc(), write: true}
}

// EventAccess 是一条事件访问声明。ThisTick=true 表示读本 tick 刚 emit 的事件
// （运行时校验 writer 必须排在当前系统之前）；false 读上一 tick 发布的事件。
type EventAccess struct {
	desc     desc
	write    bool
	thisTick bool
}

// ReadEvent 声明读上一 tick 发布的事件。
func ReadEvent[T any](e *Event[T]) EventAccess { return EventAccess{desc: e.toDesc()} }

// ThisTick 把事件读取标记为「本 tick 内就要读到」。
func ThisTick(a EventAccess) EventAccess {
	a.thisTick = true
	return a
}

// WriteEvent 声明 emit 事件。
func WriteEvent[T any](e *Event[T]) EventAccess {
	return EventAccess{desc: e.toDesc(), write: true}
}

// ServiceAccess 是一条服务访问声明。
type ServiceAccess struct{ desc desc }

// Use 声明使用某服务（对应 TS 的 service(...) 访问声明）。
func Use[T any](s *Service[T]) ServiceAccess { return ServiceAccess{desc: s.toDesc()} }

// —— 命令权限 ——

type permKind int

const (
	permSpawns permKind = iota
	permDespawns
	permInserts
	permRemoves
	permTags
)

// Permission 是一条命令权限（对应 TS 的 commandPermissions 条目）。
type Permission struct {
	kind  permKind
	descs []desc // 组件或标签描述符
}

// Spawns 允许 spawn 这些组件。
func Spawns(components ...Filter) Permission {
	return Permission{kind: permSpawns, descs: filterDescs(components)}
}

// Despawns 允许 despawn（TS 一样不按组件细分）。
func Despawns() Permission { return Permission{kind: permDespawns} }

// Inserts 允许 insert 这些组件。
func Inserts(components ...Filter) Permission {
	return Permission{kind: permInserts, descs: filterDescs(components)}
}

// Removes 允许 remove 这些组件。
func Removes(components ...Filter) Permission {
	return Permission{kind: permRemoves, descs: filterDescs(components)}
}

// Tags 允许增删这些标签（增删共用一条权限）。
func Tags(tags ...Filter) Permission {
	return Permission{kind: permTags, descs: filterDescs(tags)}
}

// CommandPermissions 汇总命令权限（对应 TS commandPermissions(...)）。
func CommandPermissions(permissions ...Permission) []Permission { return permissions }

func filterDescs(filters []Filter) []desc {
	out := make([]desc, len(filters))
	for i, f := range filters {
		out[i] = f.toDesc()
	}
	return out
}

// —— 条目（spawn/insert 的 [描述符, 值]） ——

// Entry 是一次 spawn/insert 的组件条目：[描述符, 值]。
type Entry struct {
	desc  desc
	value any
}

// Of 构造组件条目（值类型在构造时检查）。
func Of[T any](c *Component[T], value T) Entry {
	return EntryOf(c, value)
}

// EntryOf 构造 [描述符, 值] 条目：组件（spawn/insert）、资源与服务（Runtime 初始化）
// 通用；值类型在构造时检查。
func EntryOf[T any](d interface{ toDesc() desc }, value T) Entry {
	dd := d.toDesc()
	if !dd.checkValue(value) {
		panic(fmt.Sprintf("[ecs] 描述符 %q 的值类型不符", dd.id))
	}
	return Entry{desc: dd, value: value}
}
