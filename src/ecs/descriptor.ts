/**
 * ECS 描述符与访问声明。
 *
 * 数据（组件 / 标签 / 资源 / 事件 / 服务）先声明，
 * 系统再用 read/write 明确声明自己只能用哪些东西。类型参数里的字符串
 * 名字让两个结构相同但语义不同的组件也不会互相赋值。
 */

import type { DeepReadonly, ReadCell, WriteCell } from './types'

declare const componentPhantom: unique symbol
declare const tagPhantom: unique symbol
declare const resourcePhantom: unique symbol
declare const eventPhantom: unique symbol
declare const servicePhantom: unique symbol

// —— 数据描述符 ——

export interface Component<T, N extends string = string> {
  readonly kind: 'component'
  readonly id: N
  /** 仅存在于类型层面的数据标记 */
  readonly [componentPhantom]?: T
}

export interface Tag<N extends string = string> {
  readonly kind: 'tag'
  readonly id: N
  readonly [tagPhantom]?: true
}

export interface Resource<T, N extends string = string> {
  readonly kind: 'resource'
  readonly id: N
  readonly [resourcePhantom]?: T
}

export interface GameEvent<T, N extends string = string> {
  readonly kind: 'event'
  readonly id: N
  readonly [eventPhantom]?: T
}

export interface Service<T, N extends string = string> {
  readonly kind: 'service'
  readonly id: N
  readonly [servicePhantom]?: T
}

export type AnyComponent = Component<unknown, string>
export type AnyTag = Tag<string>
export type AnyResource = Resource<unknown, string>
export type AnyEvent = GameEvent<unknown, string>
export type AnyService = Service<unknown, string>
export type AnyFilter = AnyComponent | AnyTag

/** 组件数据类型 */
export type ComponentValue<C extends AnyComponent> = C extends Component<infer T, string> ? T : never
/** 标签允许“有数据 / 无数据”两种写法，保留占位 */
export type TagValue<T extends AnyTag> = T extends Tag<string> ? true : never
export type ResourceValue<R extends AnyResource> = R extends Resource<infer T, string> ? T : never
export type EventValue<E extends AnyEvent> = E extends GameEvent<infer T, string> ? T : never
export type ServiceValue<S extends AnyService> = S extends Service<infer T, string> ? T : never

// 描述符工厂。名字用 const 泛型推断成字面量，写错名字会得到清晰错误。

export const Component =
  <T>() =>
  <const N extends string>(id: N): Component<T, N> => ({ kind: 'component', id })

export const Tag = <const N extends string>(id: N): Tag<N> => ({ kind: 'tag', id })

export const Resource =
  <T>() =>
  <const N extends string>(id: N): Resource<T, N> => ({ kind: 'resource', id })

export const event =
  <T>() =>
  <const N extends string>(id: N): GameEvent<T, N> => ({ kind: 'event', id })

export const Service =
  <T>() =>
  <const N extends string>(id: N): Service<T, N> => ({ kind: 'service', id })

// —— 访问声明（read / write） ——

export interface ReadAccess<C extends AnyComponent> {
  readonly kind: 'component-read'
  readonly component: C
}

export interface WriteAccess<C extends AnyComponent> {
  readonly kind: 'component-write'
  readonly component: C
}

export type ComponentAccess = ReadAccess<AnyComponent> | WriteAccess<AnyComponent>

export const read = <C extends AnyComponent>(component: C): ReadAccess<C> => ({
  kind: 'component-read',
  component,
})

export const write = <C extends AnyComponent>(component: C): WriteAccess<C> => ({
  kind: 'component-write',
  component,
})

export interface ReadResourceAccess<R extends AnyResource> {
  readonly kind: 'resource-read'
  readonly resource: R
}

export interface WriteResourceAccess<R extends AnyResource> {
  readonly kind: 'resource-write'
  readonly resource: R
}

export type ResourceAccess = ReadResourceAccess<AnyResource> | WriteResourceAccess<AnyResource>

export const readResource = <R extends AnyResource>(resource: R): ReadResourceAccess<R> => ({
  kind: 'resource-read',
  resource,
})

export const writeResource = <R extends AnyResource>(resource: R): WriteResourceAccess<R> => ({
  kind: 'resource-write',
  resource,
})

export interface ReadEventAccess<E extends AnyEvent> {
  readonly kind: 'event-read'
  readonly event: E
  /** true = 读本 tick 刚 emit 的事件；false = 读上一个 tick 的事件（默认） */
  readonly thisTick: boolean
}

export interface WriteEventAccess<E extends AnyEvent> {
  readonly kind: 'event-write'
  readonly event: E
}

export type EventAccess = ReadEventAccess<AnyEvent> | WriteEventAccess<AnyEvent>

export const readEvent = <E extends AnyEvent>(e: E): ReadEventAccess<E> => ({
  kind: 'event-read',
  event: e,
  thisTick: false,
})

/** 标记成“本 tick 内就要读到”，运行时也会校验 writer 是否已经跑过。 */
export const thisTick = <E extends AnyEvent>(access: ReadEventAccess<E>): ReadEventAccess<E> => ({
  ...access,
  thisTick: true,
})

export const writeEvent = <E extends AnyEvent>(e: E): WriteEventAccess<E> => ({
  kind: 'event-write',
  event: e,
})

export interface ServiceAccess<S extends AnyService> {
  readonly kind: 'service'
  readonly service: S
}

export const service = <S extends AnyService>(svc: S): ServiceAccess<S> => ({
  kind: 'service',
  service: svc,
})

// —— 查询定义 ——

export interface QuerySpec<
  S extends Record<string, ComponentAccess>,
  W extends readonly AnyFilter[] = readonly AnyFilter[],
  X extends readonly AnyFilter[] = readonly AnyFilter[],
> {
  selection: S
  with?: W
  without?: X
}

export interface QueryDef<
  S extends Record<string, ComponentAccess> = Record<string, ComponentAccess>,
  W extends readonly AnyFilter[] = readonly AnyFilter[],
  X extends readonly AnyFilter[] = readonly AnyFilter[],
> {
  readonly kind: 'query'
  readonly selection: S
  readonly with: W
  readonly without: X
}

export const query = <
  const S extends Record<string, ComponentAccess>,
  const W extends readonly AnyFilter[] = readonly [],
  const X extends readonly AnyFilter[] = readonly [],
>(
  spec: QuerySpec<S, W, X>,
): QueryDef<S, W, X> => ({
  kind: 'query',
  selection: spec.selection,
  with: spec.with ?? ([] as unknown as W),
  without: spec.without ?? ([] as unknown as X),
})

/** 查询结果里每个 selection 字段对应的单元格类型 */
export type QueryData<S extends Record<string, ComponentAccess>> = {
  [K in keyof S]: S[K] extends WriteAccess<infer C>
    ? WriteCell<ComponentValue<C>>
    : S[K] extends ReadAccess<infer C>
      ? ReadCell<ComponentValue<C>>
      : never
}

/** selection 只读值映射，便于外部渲染层直接消费 */
export type QueryValues<S extends Record<string, ComponentAccess>> = {
  [K in keyof S]: S[K] extends ComponentAccess
    ? DeepReadonly<ComponentValue<Extract<S[K], { component: AnyComponent }>['component']>>
    : never
}

// —— Commands 权限 ——

export interface SpawnsPermission<C extends readonly AnyComponent[]> {
  readonly kind: 'spawns'
  readonly components: C
}

export interface DespawnsPermission<C extends readonly AnyComponent[]> {
  readonly kind: 'despawns'
  readonly components: C
}

export interface InsertsPermission<C extends readonly AnyComponent[]> {
  readonly kind: 'inserts'
  readonly components: C
}

export interface RemovesPermission<C extends readonly AnyComponent[]> {
  readonly kind: 'removes'
  readonly components: C
}

/** 标签的增删共用一条权限：标记只有“有 / 没有”，不需要再分读写 */
export interface TagsPermission<G extends readonly AnyTag[]> {
  readonly kind: 'tags'
  readonly tags: G
}

export type Permission =
  | SpawnsPermission<readonly AnyComponent[]>
  | DespawnsPermission<readonly AnyComponent[]>
  | InsertsPermission<readonly AnyComponent[]>
  | RemovesPermission<readonly AnyComponent[]>
  | TagsPermission<readonly AnyTag[]>

export const spawns = <const C extends readonly AnyComponent[]>(...components: C): SpawnsPermission<C> => ({
  kind: 'spawns',
  components,
})

export const despawns = <const C extends readonly AnyComponent[]>(
  ...components: C
): DespawnsPermission<C> => ({ kind: 'despawns', components })

export const inserts = <const C extends readonly AnyComponent[]>(
  ...components: C
): InsertsPermission<C> => ({ kind: 'inserts', components })

export const removes = <const C extends readonly AnyComponent[]>(
  ...components: C
): RemovesPermission<C> => ({ kind: 'removes', components })

/** 允许系统增删这些标签（走 commands.addTag / removeTag，延迟到 applyDeferred） */
export const tags = <const G extends readonly AnyTag[]>(...entries: G): TagsPermission<G> => ({
  kind: 'tags',
  tags: entries,
})

export const commandPermissions = <const P extends readonly Permission[]>(
  ...permissions: P
): P => permissions

/** 某个权限种类允许触碰的组件集合（跨多条同类权限取并集） */
export type AllowedByKind<
  P extends readonly Permission[],
  K extends Permission['kind'],
> = {
  [I in keyof P]: P[I] extends { kind: K; components: readonly (infer C extends AnyComponent)[] }
    ? C
    : never
}[number]

/** 某个权限种类允许触碰的标签集合（跨多条 `tags(...)` 取并集） */
export type AllowedTagsByKind<
  P extends readonly Permission[],
  K extends Permission['kind'],
> = {
  [I in keyof P]: P[I] extends { kind: K; tags: readonly (infer G extends AnyTag)[] }
    ? G
    : never
}[number]

/** 一次 spawn/insert 的组件条目：[描述符, 值] */
export type ComponentEntry<C extends AnyComponent = AnyComponent> = readonly [C, ComponentValue<C>]
