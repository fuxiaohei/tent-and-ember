package ecs

import (
	"errors"
	"fmt"
	"iter"
	"slices"
)

// 错误口径（对应 TS Result 的 'none'/'multiple' 与运行时抛错）。
var (
	errNone       = errors.New("[ecs] 查询没有匹配")
	errMultiple   = errors.New("[ecs] 查询有多条匹配")
	errDeadEntity = errors.New("[ecs] 操作了一个已失效的实体句柄")
)

// QueryMatch 是一条查询结果：实体 + 各 selection 字段对应的单元格。
type QueryMatch struct {
	Entity Entity
	Data   Cells
}

// Cells 是 selection 字段名 → 单元格。用 CellR/CellW 取强类型视图。
// 裸 map 无序：可做成员判断，禁止 range 出有序输出（有序输出走 ordMap / 切片）。
type Cells map[string]Cell

// Cell 是单元格的类型擦除视图。读写经闭包落盘，运行时 binder 可以拦下
// 每一次写入（journal 回滚依赖它）。只读单元格的 set 为 nil。
type Cell struct {
	get func() any
	set func(any)
	id  string // 组件 id，报错用
}

// Get 读取当前值。
func (c Cell) Get() any { return c.get() }

// Set 写入值。只读单元格（或类型不符）会 panic，等价 TS 只读单元格没有 set。
func (c Cell) Set(value any) {
	if c.set == nil {
		panic(fmt.Sprintf("[ecs] 组件 %q 的单元格是只读的", c.id))
	}
	c.set(value)
}

// Update 读改写一次。
func (c Cell) Update(update func(current any) any) {
	c.Set(update(c.Get()))
}

// CellR 取强类型只读视图。
func CellR[T any](cells Cells, key string) ReadCell[T] {
	return typedCell[T]{cell: cells[key], key: key}
}

// CellW 取强类型可写视图（selection 声明为 write 才有写权限）。
func CellW[T any](cells Cells, key string) WriteCell[T] {
	return typedCell[T]{cell: cells[key], key: key}
}

type typedCell[T any] struct {
	cell Cell
	key  string
}

func (c typedCell[T]) Get() T {
	v, ok := c.cell.Get().(T)
	if !ok {
		panic(fmt.Sprintf("[ecs] 查询字段 %q 的值类型不符", c.key))
	}
	return v
}

func (c typedCell[T]) Set(value T) {
	if c.cell.set == nil {
		panic(fmt.Sprintf("[ecs] 查询字段 %q 的单元格是只读的", c.key))
	}
	c.cell.set(value)
}

func (c typedCell[T]) Update(update func(current T) T) {
	c.Set(update(c.Get()))
}

// —— 查询定义 ——

// Query 是一条查询：selection（字段名 → 组件访问）+ with/without 过滤器。
type Query struct {
	Selection map[string]Access
	With      []Filter
	Without   []Filter
}

// QueryHandle 是绑定 World 的查询句柄。
type QueryHandle struct {
	world  *World
	def    *Query
	binder CellBinder // nil 时用 world.defaultBinder
}

// componentStore 是组件存储（TS ComponentStore）。
type componentStore struct {
	world *World
	desc  desc
	data  map[Entity]any
}

func (s *componentStore) has(e Entity) bool {
	_, ok := s.data[e]
	return ok
}

// tagStore 是标签存储（TS TagStore）。
type tagStore struct {
	desc     desc
	entities map[Entity]struct{}
}

func (s *tagStore) has(e Entity) bool {
	_, ok := s.entities[e]
	return ok
}

// CellBinder 决定单元格如何落盘：直接写（defaultBinder）或带 journal 的写
// （系统运行时）。对应 TS 的 CellBinder。
type CellBinder interface {
	read(store *componentStore, entity Entity) Cell
	write(store *componentStore, entity Entity) Cell
}

// World：实体分配、组件/标签存储、查询执行（TS world.ts 1:1）。
type World struct {
	generations []uint64
	alive       []bool
	freeIndices []uint64
	nextIndex   uint64

	componentStores map[string]*componentStore
	tagStores       map[string]*tagStore

	// Version 任意组件值写入或结构变化都会 +1。
	Version int
	// StructureVersion 只在 spawn/despawn/增删组件/增删标签时 +1；
	// 只缓存「有哪些实体/组件」时用它（值写入不改它）。
	StructureVersion int

	defaultBinder CellBinder
}

// NewWorld 创建空世界。
func NewWorld() *World {
	w := &World{
		componentStores: map[string]*componentStore{},
		tagStores:       map[string]*tagStore{},
	}
	w.defaultBinder = directBinder{world: w}
	return w
}

func (w *World) markChanged() { w.Version++ }

func (w *World) markStructureChanged() {
	w.Version++
	w.StructureVersion++
}

// MarkChanged 标记任意写入（自定义 binder 用）。
func (w *World) MarkChanged() { w.markChanged() }

// MarkStructureChanged 标记结构变化。
func (w *World) MarkStructureChanged() { w.markStructureChanged() }

// directBinder 是「直接写入」单元格（渲染层等外部读写用；TS defaultBinder）。
type directBinder struct{ world *World }

func (b directBinder) read(store *componentStore, entity Entity) Cell {
	return Cell{
		get: func() any { return store.data[entity] },
		id:  store.desc.id,
	}
}

func (b directBinder) write(store *componentStore, entity Entity) Cell {
	return Cell{
		get: func() any { return store.data[entity] },
		set: func(value any) {
			if !store.desc.checkValue(value) {
				panic(fmt.Sprintf("[ecs] 组件 %q 的值类型不符", store.desc.id))
			}
			store.data[entity] = value
			b.world.markChanged()
		},
		id: store.desc.id,
	}
}

// —— 实体 ——

// IsAlive 校验句柄是否指向存活实体。
func (w *World) IsAlive(entity Entity) bool {
	index := EntityIndex(entity)
	return index < w.nextIndex &&
		w.alive[index] &&
		w.generations[index] == EntityGeneration(entity)
}

// Reserve 预分配实体：尚未 alive，命令缓冲在 applyDeferred 前查询不到。
// free 索引 LIFO 复用，与 TS 的 freeIndices.pop() 一致。
func (w *World) Reserve() Entity {
	var index uint64
	if n := len(w.freeIndices); n > 0 {
		index = w.freeIndices[n-1]
		w.freeIndices = w.freeIndices[:n-1]
	} else {
		index = w.nextIndex
		w.nextIndex++
	}
	if index > indexMask {
		panic("[ecs] entity 索引耗尽")
	}
	w.grow(index)
	w.alive[index] = false
	return Entity(w.generations[index]*entityStride + index)
}

func (w *World) grow(index uint64) {
	for uint64(len(w.generations)) <= index {
		w.generations = append(w.generations, 0)
		w.alive = append(w.alive, false)
	}
}

// ValidateSpawn 只校验、不写入：CommandBuffer.Flush 应用整批命令前先跑一遍，
// 避免半批落库（TS validateSpawn 1:1）。
func (w *World) ValidateSpawn(entity Entity, entries []Entry) error {
	index := EntityIndex(entity)
	if index >= w.nextIndex {
		return errors.New("[ecs] commitSpawn 收到未分配的实体")
	}
	if w.generations[index] != EntityGeneration(entity) {
		return errors.New("[ecs] commitSpawn 收到过期实体句柄")
	}
	if w.alive[index] {
		return errors.New("[ecs] commitSpawn 重复提交了同一个实体")
	}
	seen := map[string]bool{}
	for _, entry := range entries {
		id := entry.desc.id
		if seen[id] {
			return fmt.Errorf("[ecs] spawn 时组件 %q 重复出现", id)
		}
		seen[id] = true
	}
	return nil
}

// CommitSpawn 提交预分配实体：写入组件后标记为 alive。
func (w *World) CommitSpawn(entity Entity, entries []Entry) error {
	if err := w.ValidateSpawn(entity, entries); err != nil {
		return err
	}
	for _, entry := range entries {
		if err := w.ensureStore(entry.desc); err != nil {
			return err
		}
	}
	index := EntityIndex(entity)
	for _, entry := range entries {
		w.componentStores[entry.desc.id].data[entity] = entry.value
	}
	w.alive[index] = true
	w.markStructureChanged()
	return nil
}

// ensureStore 校验描述符恒等并建立组件存储（同 id 不同描述符报错）。
func (w *World) ensureStore(d desc) error {
	existing, ok := w.componentStores[d.id]
	if ok {
		if existing.desc.self != d.self {
			return fmt.Errorf("[ecs] 组件 id %q 被两个不同描述符使用：请保证 id 全局唯一", d.id)
		}
		return nil
	}
	w.componentStores[d.id] = &componentStore{world: w, desc: d, data: map[Entity]any{}}
	return nil
}

// CancelReserved 取消一个尚未提交的预分配实体（系统失败回滚 commands 用）。
// 与 TS 一致：世代 +1，让已发出的句柄失效。
func (w *World) CancelReserved(entity Entity) {
	index := EntityIndex(entity)
	if index >= w.nextIndex {
		return
	}
	if w.generations[index] != EntityGeneration(entity) {
		return
	}
	if w.alive[index] {
		return
	}
	w.grow(index)
	w.generations[index]++
	w.freeIndices = append(w.freeIndices, index)
	w.markStructureChanged()
}

// Spawn 直接生成实体（测试/初始化用；系统内请用 Commands.Spawn）。
func (w *World) Spawn(entries ...Entry) (Entity, error) {
	entity := w.Reserve()
	if err := w.CommitSpawn(entity, entries); err != nil {
		return 0, err
	}
	return entity, nil
}

// Despawn 销毁实体并让旧句柄失效（generation+1，索引入 free 表）。
func (w *World) Despawn(entity Entity) bool {
	if !w.IsAlive(entity) {
		return false
	}
	index := EntityIndex(entity)
	for _, store := range w.componentStores {
		delete(store.data, entity)
	}
	for _, store := range w.tagStores {
		delete(store.entities, entity)
	}
	w.alive[index] = false
	w.generations[index]++
	w.freeIndices = append(w.freeIndices, index)
	w.markStructureChanged()
	return true
}

// Entities 按索引升序遍历存活实体。
func (w *World) Entities() iter.Seq[Entity] {
	return func(yield func(Entity) bool) {
		for index := uint64(0); index < w.nextIndex; index++ {
			if w.alive[index] {
				if !yield(Entity(w.generations[index]*entityStride + index)) {
					return
				}
			}
		}
	}
}

// EntityCount 返回存活实体数。
func (w *World) EntityCount() int {
	count := 0
	for index := uint64(0); index < w.nextIndex; index++ {
		if w.alive[index] {
			count++
		}
	}
	return count
}

// —— 组件 ——

// Set 写入组件值（新组件记结构变化，覆盖只记值变化）。
func (w *World) Set(entity Entity, component Filter, value any) error {
	if !w.IsAlive(entity) {
		return errDeadEntity
	}
	d := component.toDesc()
	if !d.checkValue(value) {
		return fmt.Errorf("[ecs] 组件 %q 的值类型不符", d.id)
	}
	if err := w.ensureStore(d); err != nil {
		return err
	}
	store := w.componentStores[d.id]
	_, existed := store.data[entity]
	store.data[entity] = value
	if existed {
		w.markChanged()
	} else {
		w.markStructureChanged()
	}
	return nil
}

// Get 读取组件值（不存在返回 nil）。
func (w *World) Get(entity Entity, component Filter) any {
	store := w.componentStores[component.toDesc().id]
	if store == nil {
		return nil
	}
	return store.data[entity]
}

// GetAs 读取组件值并收窄类型。
func GetAs[T any](w *World, entity Entity, component *Component[T]) (T, bool) {
	v, ok := w.Get(entity, component).(T)
	return v, ok
}

// Has 报告实体是否持有组件。
func (w *World) Has(entity Entity, component Filter) bool {
	store := w.componentStores[component.toDesc().id]
	return store != nil && store.has(entity)
}

// Remove 移除组件。
func (w *World) Remove(entity Entity, component Filter) bool {
	store := w.componentStores[component.toDesc().id]
	if store == nil || !store.has(entity) {
		return false
	}
	delete(store.data, entity)
	w.markStructureChanged()
	return true
}

// —— 标签 ——

func (w *World) tagStoreFor(t desc) *tagStore {
	existing, ok := w.tagStores[t.id]
	if ok {
		if existing.desc.self != t.self {
			panic(fmt.Sprintf("[ecs] 标签 id %q 被两个不同描述符使用：请保证 id 全局唯一", t.id))
		}
		return existing
	}
	store := &tagStore{desc: t, entities: map[Entity]struct{}{}}
	w.tagStores[t.id] = store
	return store
}

// AddTag 给实体加标签（幂等）。
func (w *World) AddTag(entity Entity, tag Filter) error {
	if !w.IsAlive(entity) {
		return errDeadEntity
	}
	store := w.tagStoreFor(tag.toDesc())
	if store.has(entity) {
		return nil
	}
	store.entities[entity] = struct{}{}
	w.markStructureChanged()
	return nil
}

// RemoveTag 移除标签。
func (w *World) RemoveTag(entity Entity, tag Filter) bool {
	store := w.tagStores[tag.toDesc().id]
	if store == nil || !store.has(entity) {
		return false
	}
	delete(store.entities, entity)
	w.markStructureChanged()
	return true
}

// HasTag 报告实体是否持有标签。
func (w *World) HasTag(entity Entity, tag Filter) bool {
	store := w.tagStores[tag.toDesc().id]
	return store != nil && store.has(entity)
}

// —— 查询 ——

// QueryHandle 绑定查询定义（对应 TS world.query）。
func (w *World) Query(def *Query) *QueryHandle {
	return &QueryHandle{world: w, def: def}
}

// WithBinder 换用自定义 binder（系统运行时的 journal binder 用）。
func (h *QueryHandle) WithBinder(binder CellBinder) *QueryHandle {
	return &QueryHandle{world: h.world, def: h.def, binder: binder}
}

// All 惰性遍历匹配结果（按实体索引升序，与插入/删除顺序无关，便于回放）。
func (h *QueryHandle) All() iter.Seq[QueryMatch] {
	return h.world.iterate(h.def, h.binderOrDefault())
}

// Count 统计匹配数。
func (h *QueryHandle) Count() int {
	count := 0
	for range h.All() {
		count++
	}
	return count
}

// First 返回第一条匹配。
func (h *QueryHandle) First() (QueryMatch, bool) {
	for m := range h.All() {
		return m, true
	}
	return QueryMatch{}, false
}

// Single 返回唯一匹配；0 条 / 多条报错（TS single 的 none/multiple）。
func (h *QueryHandle) Single() (QueryMatch, error) {
	next, stop := iter.Pull(h.All())
	defer stop()
	first, ok := next()
	if !ok {
		return QueryMatch{}, errNone
	}
	if _, ok := next(); ok {
		return QueryMatch{}, errMultiple
	}
	return first, nil
}

func (h *QueryHandle) binderOrDefault() CellBinder {
	if h.binder != nil {
		return h.binder
	}
	return h.world.defaultBinder
}

// iterate 是查询执行核心（TS world.iterate 1:1）。
func (w *World) iterate(def *Query, binder CellBinder) iter.Seq[QueryMatch] {
	return func(yield func(QueryMatch) bool) {
		// with/without 冲突：永远不会匹配，直接报错。
		for _, required := range def.With {
			rid := required.toDesc().id
			for _, excluded := range def.Without {
				if rid == excluded.toDesc().id {
					panic(fmt.Sprintf("[ecs] 查询中 %q 同时出现在 with 和 without 里，永远不会匹配", rid))
				}
			}
		}

		// selection 字段名排序遍历仅为候选源的确定性（TS Object.entries 是插入序，
		// 此处不要求同序——候选最终按实体索引排序，与 TS candidates.sort 同口径，
		// 输出顺序不受本处影响）。
		keys := make([]string, 0, len(def.Selection))
		for k := range def.Selection {
			keys = append(keys, k)
		}
		slices.Sort(keys)

		selectionStores := make([]*componentStore, 0, len(keys))
		var source iter.Seq[Entity] = w.Entities()
		sourceSize := int(^uint(0) >> 1) // +Inf
		consider := func(entities iter.Seq[Entity], size int) bool {
			if size == 0 {
				return false
			}
			if size < sourceSize {
				source = entities
				sourceSize = size
			}
			return true
		}

		for _, key := range keys {
			store := w.componentStores[def.Selection[key].desc.id]
			if store == nil || !consider(mapKeys(store.data), len(store.data)) {
				return
			}
			selectionStores = append(selectionStores, store)
		}
		for _, filter := range def.With {
			d := filter.toDesc()
			if d.kind == kindTag {
				store := w.tagStores[d.id]
				if store == nil || !consider(tagKeys(store), len(store.entities)) {
					return
				}
			} else {
				store := w.componentStores[d.id]
				if store == nil || !consider(mapKeys(store.data), len(store.data)) {
					return
				}
			}
		}

		// 候选过滤 + 按实体索引升序。
		var candidates []Entity
		for e := range source {
			if w.matchesFilters(e, selectionStores, def.With, def.Without) {
				candidates = append(candidates, e)
			}
		}
		slices.SortFunc(candidates, func(a, b Entity) int {
			return cmpUint(EntityIndex(a), EntityIndex(b))
		})

		for _, entity := range candidates {
			if !w.IsAlive(entity) {
				continue
			}
			data := Cells{}
			for _, key := range keys {
				access := def.Selection[key]
				store := w.componentStores[access.desc.id]
				if store == nil || !store.has(entity) {
					continue
				}
				if access.write {
					data[key] = binder.write(store, entity)
				} else {
					data[key] = binder.read(store, entity)
				}
			}
			if !yield(QueryMatch{Entity: entity, Data: data}) {
				return
			}
		}
	}
}

func cmpUint(a, b uint64) int {
	switch {
	case a < b:
		return -1
	case a > b:
		return 1
	}
	return 0
}

func mapKeys(m map[Entity]any) iter.Seq[Entity] {
	return func(yield func(Entity) bool) {
		for k := range m {
			if !yield(k) {
				return
			}
		}
	}
}

func tagKeys(s *tagStore) iter.Seq[Entity] {
	return func(yield func(Entity) bool) {
		for k := range s.entities {
			if !yield(k) {
				return
			}
		}
	}
}

func (w *World) matchesFilters(entity Entity, selectionStores []*componentStore, withFilters, withoutFilters []Filter) bool {
	for _, store := range selectionStores {
		if !store.has(entity) {
			return false
		}
	}
	for _, filter := range withFilters {
		d := filter.toDesc()
		if d.kind == kindTag {
			store := w.tagStores[d.id]
			if store == nil || !store.has(entity) {
				return false
			}
		} else {
			store := w.componentStores[d.id]
			if store == nil || !store.has(entity) {
				return false
			}
		}
	}
	for _, filter := range withoutFilters {
		d := filter.toDesc()
		var present bool
		if d.kind == kindTag {
			store := w.tagStores[d.id]
			present = store != nil && store.has(entity)
		} else {
			store := w.componentStores[d.id]
			present = store != nil && store.has(entity)
		}
		if present {
			return false
		}
	}
	return true
}
