/**
 * System：声明式访问规格 + 只拿到自己声明的上下文。
 *
 * 系统 body 的 queries / resources / events / commands 类型完全由 spec
 * 推导：没声明的东西在类型上根本不存在；声明成 read 的单元格没有 set。
 */

import type {
  AllowedByKind,
  AllowedTagsByKind,
  AnyEvent,
  AnyResource,
  AnyService,
  AnyTag,
  ComponentEntry,
  EventValue,
  Permission,
  QueryDef,
  ReadEventAccess,
  ReadResourceAccess,
  ResourceValue,
  ServiceAccess,
  ServiceValue,
  WriteEventAccess,
  WriteResourceAccess,
} from './descriptor'
import type { DeepReadonly, Entity, ReadCell, WriteCell } from './types'
import type { QueryHandle, World } from './world'
import type { Result } from './result'

// —— Spec ——

export interface SystemSpec {
  /**
   * 显式声明系统需要只读访问 World（主要给统一读模型用）。
   * 不声明时 SystemContext 里没有 world，避免通过 queries.x.world 偷偷绕过 spec。
   */
  world?: true
  queries?: Record<string, QueryDef>
  resources?: Record<string, ReadResourceAccess<AnyResource> | WriteResourceAccess<AnyResource>>
  events?: Record<string, ReadEventAccess<AnyEvent> | WriteEventAccess<AnyEvent>>
  commands?: readonly Permission[]
  services?: Record<string, ServiceAccess<AnyService>>
}

type QueriesOf<S> = S extends { queries?: infer Q }
  ? NonNullable<Q> extends Record<string, QueryDef>
    ? NonNullable<Q>
    : {}
  : {}

type ResourcesOf<S> = S extends { resources?: infer R }
  ? NonNullable<R> extends Record<string, ReadResourceAccess<AnyResource> | WriteResourceAccess<AnyResource>>
    ? NonNullable<R>
    : {}
  : {}

type EventsOf<S> = S extends { events?: infer E }
  ? NonNullable<E> extends Record<string, ReadEventAccess<AnyEvent> | WriteEventAccess<AnyEvent>>
    ? NonNullable<E>
    : {}
  : {}

type CommandsOf<S> = S extends { commands?: infer P }
  ? NonNullable<P> extends readonly Permission[]
    ? NonNullable<P>
    : undefined
  : undefined

type ServicesOf<S> = S extends { services?: infer V }
  ? NonNullable<V> extends Record<string, ServiceAccess<AnyService>>
    ? NonNullable<V>
    : {}
  : {}

// —— 上下文 ——

export type QueryContext<Q> = {
  [K in keyof Q]: Q[K] extends QueryDef ? QueryHandle<Q[K]> : never
}

export type ResourceContext<R> = {
  [K in keyof R]: R[K] extends WriteResourceAccess<infer D>
    ? WriteCell<ResourceValue<D>>
    : R[K] extends ReadResourceAccess<infer D>
      ? ReadCell<ResourceValue<D>>
      : never
}

export interface EventReader<T> {
  all(): readonly DeepReadonly<T>[]
}

export interface EventWriter<T> {
  emit(value: T): void
}

export type EventContext<E> = {
  [K in keyof E]: E[K] extends WriteEventAccess<infer D>
    ? EventWriter<EventValue<D>>
    : E[K] extends ReadEventAccess<infer D>
      ? EventReader<EventValue<D>>
      : never
}

export type ServiceContext<S> = {
  [K in keyof S]: S[K] extends ServiceAccess<infer D> ? ServiceValue<D> : never
}

export type CommandsNotDeclared =
  'commands are not declared for this system: add commands: commandPermissions(spawns(...), inserts(...), ...) to its spec'

export type CommandsNeedDespawnPermission =
  'despawn is not declared for this system: add despawns(...) to commandPermissions(...)'

export type CommandsNeedTagPermission =
  'tags are not declared for this system: add tags(...) to commandPermissions(...)'

/** 没声明 `tags(...)` 时给一个不可能匹配的字符串类型，而不是静默允许 */
type TagOrError<P extends readonly Permission[]> = [AllowedTagsByKind<P, 'tags'>] extends [never]
  ? CommandsNeedTagPermission
  : AllowedTagsByKind<P, 'tags'>

export interface CommandsHandle<P extends readonly Permission[]> {
  /** spawn 的组件必须在 spawns(...) 里声明过 */
  spawn<T extends readonly ComponentEntry<AllowedByKind<P, 'spawns'>>[]>(
    ...entries: T
  ): Entity

  /** 仅当声明了 despawns(...) 才能调用 */
  despawn(entity: P extends readonly Permission[] ? DespawnTarget<P> : never): void

  insert<T extends readonly ComponentEntry<AllowedByKind<P, 'inserts'>>[]>(
    entity: Entity,
    ...entries: T
  ): void

  remove(entity: Entity, ...components: readonly AllowedByKind<P, 'removes'>[]): void

  /** 标签增删共用 `tags(...)` 权限，延迟到 applyDeferred 生效 */
  addTag(entity: Entity, ...tags: readonly TagOrError<P>[]): void

  removeTag(entity: Entity, ...tags: readonly TagOrError<P>[]): void
}

type DespawnAllowed<P extends readonly Permission[]> = AllowedByKind<P, 'despawns'>
type DespawnTarget<P extends readonly Permission[]> = [DespawnAllowed<P>] extends [never]
  ? CommandsNeedDespawnPermission
  : Entity

export type CommandsContext<P> = P extends readonly Permission[] ? CommandsHandle<P> : CommandsNotDeclared

export type SystemContext<Spec extends SystemSpec> = {
  /** 仅在 spec 声明 world: true 时存在；只读使用，写入仍走 cells / commands */
  world: Spec extends { world: true } ? World : undefined
  queries: QueryContext<QueriesOf<Spec>>
  resources: ResourceContext<ResourcesOf<Spec>>
  events: EventContext<EventsOf<Spec>>
  services: ServiceContext<ServicesOf<Spec>>
  commands: CommandsContext<CommandsOf<Spec>>
}

/** 系统可以返回 void，或返回 Result.failure(...) 表达预期内失败 */
export type SystemOutcome<E = unknown> = void | Result<unknown, E>

export interface SystemDef<Id extends string = string, Spec extends SystemSpec = SystemSpec> {
  readonly kind: 'system'
  readonly id: Id
  readonly spec: Spec
  readonly run: (context: SystemContext<Spec>) => SystemOutcome
}

export type AnySystem = SystemDef<string, SystemSpec>

export function System<const Id extends string, const Spec extends SystemSpec>(
  id: Id,
  spec: Spec,
  run: (context: SystemContext<Spec>) => SystemOutcome,
): SystemDef<Id, Spec> {
  return { kind: 'system', id, spec, run }
}
