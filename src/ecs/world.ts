/**
 * World：实体分配、组件/标签存储、查询执行。
 *
 * 存储用 Map（稀疏集），查询按最小的候选集合遍历；对当前规模
 * （几千个实体）足够，且实现简单、可预测。查询结果按实体索引升序返回，
 * 与插入/删除顺序无关，便于回放。
 */

import type {
  AnyComponent,
  AnyFilter,
  AnyTag,
  Component,
  ComponentAccess,
  QueryData,
  QueryDef,
} from './descriptor'
import type { DeepReadonly, Entity, ReadCell, WriteCell } from './types'
import { failure, ok, type Result } from './result'

const INDEX_BITS = 20
const INDEX_MASK = 2 ** INDEX_BITS - 1
/** 实体 = generation * STRIDE + index；用算术而不是 32 位位运算，避免 generation 溢出回绕 */
const ENTITY_STRIDE = 2 ** INDEX_BITS

export const entityIndex = (entity: Entity): number => entity % ENTITY_STRIDE
export const entityGeneration = (entity: Entity): number => Math.floor(entity / ENTITY_STRIDE)

export class ComponentStore<T> {
  readonly data = new Map<Entity, T>()

  constructor(readonly descriptor: Component<T, string>) {}

  has(entity: Entity): boolean {
    return this.data.has(entity)
  }

  get(entity: Entity): T | undefined {
    return this.data.get(entity)
  }
}

class TagStore {
  readonly entities = new Set<Entity>()

  constructor(readonly descriptor: AnyTag) {}
}

/** 组件单元格工厂：系统运行时会换成带 undo 日志的版本 */
export interface CellBinder {
  read<T>(store: ComponentStore<T>, entity: Entity): ReadCell<T>
  write<T>(store: ComponentStore<T>, entity: Entity): WriteCell<T>
}

export interface QueryMatch<D> {
  readonly entity: Entity
  readonly data: D
}

export class QueryHandle<Q extends QueryDef> {
  constructor(
    readonly world: World,
    readonly def: Q,
    private readonly binder?: CellBinder,
  ) {}

  *each(): Generator<QueryMatch<QueryData<Q['selection']>>> {
    yield* this.world.iterate(this.def, this.binder ?? this.world.defaultBinder)
  }

  count(): number {
    let count = 0
    for (const _ of this.each()) count++
    return count
  }

  first(): QueryMatch<QueryData<Q['selection']>> | undefined {
    for (const match of this.each()) return match
    return undefined
  }

  single(): Result<QueryMatch<QueryData<Q['selection']>>, 'none' | 'multiple'> {
    const iterator = this.each()
    const first = iterator.next()
    if (first.done) return failure('none')
    if (!iterator.next().done) return failure('multiple')
    return ok(first.value)
  }
}

export class World {
  private readonly generations: number[] = []
  private readonly alive: boolean[] = []
  private readonly freeIndices: number[] = []
  private nextIndex = 0

  private readonly componentStores = new Map<string, ComponentStore<unknown>>()
  private readonly tagStores = new Map<string, TagStore>()

  /** 组件写入版本号：任意组件值写入或结构变化都会 +1 */
  version = 0

  /**
   * 结构变化版本号：只在 spawn / despawn / 增删组件 / 增删标签时 +1。
   *
   * 只缓存“有哪些实体 / 有哪些组件”时用它（普通组件值写入不会变它）；
   * 如果缓存里抄了组件字段的值（比如建筑的 `startedAt`），要用 `version` ——
   * 值写入不改结构版本号，用它就会漏掉那次变化。
   */
  structureVersion = 0

  /** 查询默认使用“直接写入”单元格（适合渲染层等外部读取/写入） */
  readonly defaultBinder: CellBinder = {
    read: <T>(store: ComponentStore<T>, entity: Entity): ReadCell<T> => ({
      get: () => store.data.get(entity) as DeepReadonly<T>,
    }),
    write: <T>(store: ComponentStore<T>, entity: Entity): WriteCell<T> => ({
      get: () => store.data.get(entity) as DeepReadonly<T>,
      set: (value: T) => {
        store.data.set(entity, value)
        this.markChanged()
      },
      update: (update: (current: DeepReadonly<T>) => T) => {
        const next = update(store.data.get(entity) as DeepReadonly<T>)
        store.data.set(entity, next)
        this.markChanged()
      },
    }),
  }

  markChanged(): void {
    this.version++
  }

  markStructureChanged(): void {
    this.version++
    this.structureVersion++
  }

  // —— 实体 ——

  isAlive(entity: Entity): boolean {
    const index = entityIndex(entity)
    return (
      index < this.nextIndex &&
      this.alive[index] === true &&
      this.generations[index] === entityGeneration(entity)
    )
  }

  /** 预分配实体：尚未 alive，commands 在 applyDeferred 前查询不到 */
  reserve(): Entity {
    const index = this.freeIndices.length > 0 ? this.freeIndices.pop()! : this.nextIndex++
    if (index > INDEX_MASK) throw new Error('[ecs] entity 索引耗尽')
    this.alive[index] = false
    const generation = this.generations[index] ?? 0
    this.generations[index] = generation
    return (generation * ENTITY_STRIDE + index) as Entity
  }

  /** 只校验、不写入：CommandBuffer.flush 在应用整批命令前先跑一遍，避免半批落库 */
  validateSpawn(entity: Entity, entries: readonly (readonly [AnyComponent, unknown])[]): void {
    const index = entityIndex(entity)
    if (index >= this.nextIndex) throw new Error('[ecs] commitSpawn 收到未分配的实体')
    if (this.generations[index] !== entityGeneration(entity)) {
      throw new Error('[ecs] commitSpawn 收到过期实体句柄')
    }
    if (this.alive[index]) throw new Error('[ecs] commitSpawn 重复提交了同一个实体')

    const seen = new Set<string>()
    for (const [component] of entries) {
      if (seen.has(component.id)) {
        throw new Error(`[ecs] spawn 时组件 "${component.id}" 重复出现`)
      }
      seen.add(component.id)
    }
  }

  /** 提交预分配实体：写入组件后标记为 alive */
  commitSpawn(entity: Entity, entries: readonly (readonly [AnyComponent, unknown])[]): void {
    this.validateSpawn(entity, entries)
    const index = entityIndex(entity)
    for (const [component, value] of entries) {
      this.storeFor(component).data.set(entity, value)
    }
    this.alive[index] = true
    this.markStructureChanged()
  }

  /** 取消一个尚未提交的预分配实体（系统失败时回滚 commands 用） */
  cancelReserved(entity: Entity): void {
    const index = entityIndex(entity)
    if (index >= this.nextIndex) return
    if (this.generations[index] !== entityGeneration(entity)) return
    if (this.alive[index]) return
    this.generations[index] = (this.generations[index] ?? 0) + 1
    this.freeIndices.push(index)
    this.markStructureChanged()
  }

  /** 直接生成实体（测试 / 初始化用；系统内请用 commands.spawn） */
  spawn(...entries: readonly (readonly [AnyComponent, unknown])[]): Entity {
    const entity = this.reserve()
    this.commitSpawn(entity, entries)
    return entity
  }

  despawn(entity: Entity): boolean {
    if (!this.isAlive(entity)) return false
    const index = entityIndex(entity)
    for (const store of this.componentStores.values()) store.data.delete(entity)
    for (const store of this.tagStores.values()) store.entities.delete(entity)
    this.alive[index] = false
    this.generations[index] = (this.generations[index] ?? 0) + 1
    this.freeIndices.push(index)
    this.markStructureChanged()
    return true
  }

  *entities(): Generator<Entity> {
    for (let index = 0; index < this.nextIndex; index++) {
      if (this.alive[index]) {
        yield (this.generations[index] * ENTITY_STRIDE + index) as Entity
      }
    }
  }

  get entityCount(): number {
    let count = 0
    for (let index = 0; index < this.nextIndex; index++) if (this.alive[index]) count++
    return count
  }

  // —— 组件 ——

  storeFor<T>(component: Component<T, string>): ComponentStore<T> {
    const existing = this.componentStores.get(component.id)
    if (existing) {
      if (existing.descriptor !== component) {
        throw new Error(
          `[ecs] 组件 id "${component.id}" 被两个不同描述符使用：请保证 id 全局唯一`,
        )
      }
      return existing as ComponentStore<T>
    }
    const store = new ComponentStore(component)
    this.componentStores.set(component.id, store as ComponentStore<unknown>)
    return store
  }

  private storeById(id: string): ComponentStore<unknown> | undefined {
    return this.componentStores.get(id)
  }

  set<T>(entity: Entity, component: Component<T, string>, value: T): void {
    this.assertAlive(entity)
    const store = this.storeFor(component)
    const existed = store.data.has(entity)
    store.data.set(entity, value)
    if (existed) this.markChanged()
    else this.markStructureChanged()
  }

  get<T>(entity: Entity, component: Component<T, string>): T | undefined {
    return this.componentStores.get(component.id)?.data.get(entity) as T | undefined
  }

  has(entity: Entity, component: AnyComponent): boolean {
    return this.componentStores.get(component.id)?.has(entity) ?? false
  }

  remove(entity: Entity, component: AnyComponent): boolean {
    const store = this.componentStores.get(component.id)
    if (!store || !store.data.has(entity)) return false
    store.data.delete(entity)
    this.markStructureChanged()
    return true
  }

  // —— 标签 ——

  private tagStoreFor(tag: AnyTag): TagStore {
    const existing = this.tagStores.get(tag.id)
    if (existing) {
      if (existing.descriptor !== tag) {
        throw new Error(`[ecs] 标签 id "${tag.id}" 被两个不同描述符使用：请保证 id 全局唯一`)
      }
      return existing
    }
    const store = new TagStore(tag)
    this.tagStores.set(tag.id, store)
    return store
  }

  addTag(entity: Entity, tag: AnyTag): void {
    this.assertAlive(entity)
    const store = this.tagStoreFor(tag)
    if (store.entities.has(entity)) return
    store.entities.add(entity)
    this.markStructureChanged()
  }

  removeTag(entity: Entity, tag: AnyTag): boolean {
    const store = this.tagStores.get(tag.id)
    if (!store) return false
    if (!store.entities.delete(entity)) return false
    this.markStructureChanged()
    return true
  }

  hasTag(entity: Entity, tag: AnyTag): boolean {
    return this.tagStores.get(tag.id)?.entities.has(entity) ?? false
  }

  // —— 查询 ——

  query<Q extends QueryDef>(def: Q): QueryHandle<Q> {
    return new QueryHandle(this, def)
  }

  *iterate<Q extends QueryDef>(
    def: Q,
    binder: CellBinder,
  ): Generator<QueryMatch<QueryData<Q['selection']>>> {
    const selection = Object.entries(def.selection) as [string, ComponentAccess][]

    for (const required of def.with) {
      if (def.without.some((excluded) => excluded.id === required.id)) {
        throw new Error(
          `[ecs] 查询中 "${required.id}" 同时出现在 with 和 without 里，永远不会匹配`,
        )
      }
    }

    const selectionStores: ComponentStore<unknown>[] = []
    let source: Iterable<Entity> = this.entities()
    let sourceSize = Infinity

    const consider = (entities: Iterable<Entity>, size: number): boolean => {
      if (size === 0) return false
      if (size < sourceSize) {
        source = entities
        sourceSize = size
      }
      return true
    }

    for (const [, access] of selection) {
      const store = this.storeById(access.component.id)
      if (!store || !consider(store.data.keys(), store.data.size)) return
      selectionStores.push(store)
    }

    for (const filter of def.with) {
      if (filter.kind === 'tag') {
        const store = this.tagStores.get(filter.id)
        if (!store || !consider(store.entities, store.entities.size)) return
      } else {
        const store = this.storeById(filter.id)
        if (!store || !consider(store.data.keys(), store.data.size)) return
      }
    }

    const candidates = Array.from(source).filter((entity) =>
      this.matchesFilters(entity, selectionStores, def.with, def.without),
    )
    candidates.sort((a, b) => entityIndex(a) - entityIndex(b))

    for (const entity of candidates) {
      if (!this.isAlive(entity)) continue
      const data = {} as QueryData<Q['selection']>
      for (const [key, access] of selection) {
        const store = this.storeById(access.component.id)
        if (!store || !store.has(entity)) continue
        const cell =
          access.kind === 'component-write'
            ? binder.write(store, entity)
            : binder.read(store, entity)
        ;(data as Record<string, unknown>)[key] = cell
      }
      yield { entity, data }
    }
  }

  private matchesFilters(
    entity: Entity,
    selectionStores: readonly ComponentStore<unknown>[],
    withFilters: readonly AnyFilter[],
    withoutFilters: readonly AnyFilter[],
  ): boolean {
    for (const store of selectionStores) if (!store.has(entity)) return false
    for (const filter of withFilters) {
      if (filter.kind === 'tag') {
        if (!this.tagStores.get(filter.id)?.entities.has(entity)) return false
      } else if (!this.componentStores.get(filter.id)?.has(entity)) {
        return false
      }
    }
    for (const filter of withoutFilters) {
      const present =
        filter.kind === 'tag'
          ? (this.tagStores.get(filter.id)?.entities.has(entity) ?? false)
          : (this.componentStores.get(filter.id)?.has(entity) ?? false)
      if (present) return false
    }
    return true
  }

  private assertAlive(entity: Entity): void {
    if (!this.isAlive(entity)) throw new Error('[ecs] 操作了一个已失效的实体句柄')
  }
}
