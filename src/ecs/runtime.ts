/**
 * Runtime：资源 / 服务 / 事件 + tick 调度。
 *
 * 每个 system 在独立日志里写入：返回预期失败或抛异常时，
 * 组件与资源的写入会按逆序回滚，本系统的 commands / events 被丢弃。
 *
 * 整帧失败（某一系统失败导致这一帧中止）时：已成功系统的组件写入按 `rollbackFrame`
 * 回滚，`applyDeferred` 已落库的命令留下，**已 emit 的事件顺延到下一个成功的帧**
 * 才随 `lastEvents` 发布 —— 否则「命令落地了、驱动它的那个事件没发出去」会留下
 * 半截状态（例如建筑放好了却永远没人被派到工地）。
 */

import {
  type AnyComponent,
  type AnyEvent,
  type AnyResource,
  type AnyService,
  type AnyTag,
  type EventAccess,
  type GameEvent,
  type Permission,
  type QueryDef,
  type Resource,
  type ResourceAccess,
  type ServiceAccess,
} from './descriptor'
import { CommandBuffer } from './commands'
import { failure, ok, type Result } from './result'
import {
  type AnySystem,
  type SystemContext,
  type SystemOutcome,
  type SystemSpec,
} from './system'
import type { DeepReadonly, Entity, ReadCell, WriteCell } from './types'
import { type CellBinder, type ComponentStore, QueryHandle, World } from './world'

export interface RuntimeOptions {
  /** [描述符, 初始值]；描述符 id 必须全局唯一 */
  resources?: readonly (readonly [AnyResource, unknown])[]
  /** [描述符, 实现]；系统在 spec.services 里声明后按 id 取用 */
  services?: readonly (readonly [AnyService, unknown])[]
  /**
   * 开启后，tick 内某个系统失败时回滚前面成功系统的组件/资源写入。
   * 注意：已经 applyDeferred 落库的命令不在这份 journal 里；需要命令级
   * 事务时仍要由调用方保证命令可逆或使用单独的项目。
   */
  rollbackFrame?: boolean
}

export interface FrameSummary {
  readonly tick: number
  readonly systems: number
  readonly skippedCommands: number
}

export type FrameFailure =
  | { readonly kind: 'system'; readonly system: string; readonly error: unknown }
  | { readonly kind: 'requirement'; readonly system: string; readonly requirement: string }
  /** 命令真正落库时才发现的问题（例如同一实体重复写同一组件） */
  | { readonly kind: 'commands'; readonly error: unknown }

export type ApplyDeferredStep = { readonly kind: 'applyDeferred' }

export type ScheduleStep = AnySystem | ApplyDeferredStep

export interface Schedule {
  readonly kind: 'schedule'
  readonly steps: readonly ScheduleStep[]
}

/** 显式冲刷 commands：在这之后，前面系统 spawn 的实体才能被查询到 */
export const applyDeferred = (): ApplyDeferredStep => ({ kind: 'applyDeferred' })

export const schedule = (...steps: ScheduleStep[]): Schedule => ({ kind: 'schedule', steps })

interface ResourceSlot {
  readonly descriptor: AnyResource
  value: unknown
}

interface ServiceSlot {
  readonly descriptor: AnyService
  value: unknown
}

interface EventBatch {
  readonly descriptor: AnyEvent
  values: unknown[]
}

type EventMap = Map<string, EventBatch>

// —— 回滚日志 ——

class Journal {
  private readonly components: { store: ComponentStore<unknown>; entity: Entity; previous: unknown }[] = []
  private readonly resources: { slot: ResourceSlot; previous: unknown }[] = []

  recordComponent<T>(store: ComponentStore<T>, entity: Entity): void {
    this.components.push({
      store: store as ComponentStore<unknown>,
      entity,
      previous: store.data.get(entity),
    })
  }

  recordResource(slot: ResourceSlot): void {
    this.resources.push({ slot, previous: slot.value })
  }

  rollback(world: World): void {
    for (let i = this.components.length - 1; i >= 0; i--) {
      const entry = this.components[i]
      entry.store.data.set(entry.entity, entry.previous)
    }
    for (let i = this.resources.length - 1; i >= 0; i--) {
      this.resources[i].slot.value = this.resources[i].previous
    }
    this.components.length = 0
    this.resources.length = 0
    world.markChanged()
  }
}

// —— Commands 运行时权限检查（类型之外的兜底） ——

class CommandHandleImpl {
  constructor(
    private readonly buffer: CommandBuffer,
    private readonly permissions: readonly Permission[],
  ) {}

  spawn(...entries: readonly (readonly [AnyComponent, unknown])[]): Entity {
    this.assertAllowed('spawns', entries.map(([component]) => component))
    return this.buffer.spawn(entries)
  }

  despawn(entity: Entity): void {
    if (!this.permissions.some((permission) => permission.kind === 'despawns')) {
      throw new Error('[ecs] despawn 未在命令权限中声明：给 commandPermissions(...) 加 despawns(...)')
    }
    this.buffer.despawn(entity)
  }

  insert(entity: Entity, ...entries: readonly (readonly [AnyComponent, unknown])[]): void {
    this.assertAllowed('inserts', entries.map(([component]) => component))
    this.buffer.insert(entity, entries)
  }

  remove(entity: Entity, ...components: readonly AnyComponent[]): void {
    this.assertAllowed('removes', components)
    this.buffer.remove(entity, components)
  }

  addTag(entity: Entity, ...tags: readonly AnyTag[]): void {
    this.assertTagsAllowed(tags)
    this.buffer.addTag(entity, tags)
  }

  removeTag(entity: Entity, ...tags: readonly AnyTag[]): void {
    this.assertTagsAllowed(tags)
    this.buffer.removeTag(entity, tags)
  }

  private assertAllowed(
    kind: 'spawns' | 'inserts' | 'removes',
    components: readonly AnyComponent[],
  ): void {
    for (const component of components) {
      const allowed = this.permissions.some(
        (permission) => permission.kind === kind && permission.components.includes(component),
      )
      if (!allowed) {
        throw new Error(
          `[ecs] 组件 "${component.id}" 未在 ${kind} 权限中声明：给 commandPermissions(...) 补上对应权限`,
        )
      }
    }
  }

  private assertTagsAllowed(tags: readonly AnyTag[]): void {
    for (const tag of tags) {
      const allowed = this.permissions.some(
        (permission) => permission.kind === 'tags' && permission.tags.includes(tag),
      )
      if (!allowed) {
        throw new Error(
          `[ecs] 标签 "${tag.id}" 未在 tags 权限中声明：给 commandPermissions(...) 加 tags(...)`,
        )
      }
    }
  }
}

// —— Runtime ——

export class Runtime {
  readonly world: World
  private readonly resources = new Map<string, ResourceSlot>()
  private readonly services = new Map<string, ServiceSlot>()
  private readonly rollbackFrame: boolean
  private lastEvents: EventMap = new Map()
  /** 失败帧已 emit、尚未发布的事件：下一个成功的帧一并发布 */
  private pendingEvents: EventMap = new Map()
  private tickIndex = 0

  private constructor(world: World, rollbackFrame: boolean) {
    this.world = world
    this.rollbackFrame = rollbackFrame
  }

  static make(options: RuntimeOptions = {}): Runtime {
    const runtime = new Runtime(new World(), options.rollbackFrame ?? false)

    for (const [descriptor, value] of options.resources ?? []) {
      const existing = runtime.resources.get(descriptor.id)
      if (existing && existing.descriptor !== descriptor) {
        throw new Error(`[ecs] 资源 id "${descriptor.id}" 被两个不同描述符使用`)
      }
      runtime.resources.set(descriptor.id, { descriptor, value })
    }
    for (const [descriptor, value] of options.services ?? []) {
      const existing = runtime.services.get(descriptor.id)
      if (existing && existing.descriptor !== descriptor) {
        throw new Error(`[ecs] 服务 id "${descriptor.id}" 被两个不同描述符使用`)
      }
      runtime.services.set(descriptor.id, { descriptor, value })
    }

    return runtime
  }

  getResource<T>(descriptor: Resource<T, string>): T | undefined {
    const slot = this.resources.get(descriptor.id)
    if (!slot || slot.descriptor !== descriptor) return undefined
    return slot.value as T
  }

  /**
   * 宿主读本帧输出：上一 tick 发布的事件值（没发过就是空数组）。
   *
   * 只读 —— 事件是「世界 → 外」的出口，宿主能读不能 emit。
   * 失败帧 emit 的事件不在这里出现，它们顺延到下一个成功的帧才发布。
   */
  events<T>(descriptor: GameEvent<T, string>): readonly DeepReadonly<T>[] {
    const batch = this.lastEvents.get(descriptor.id)
    if (!batch || batch.descriptor !== descriptor) return []
    return batch.values as readonly DeepReadonly<T>[]
  }

  tick(schedule: Schedule): Result<FrameSummary, FrameFailure> {
    this.tickIndex++
    const globalCommands = new CommandBuffer(this.world)
    const tickEvents: EventMap = new Map()
    // 上一帧失败时攒下的事件先补进来：本帧的 thisTick 读者和帧末的 lastEvents 都能看见
    mergeEvents(tickEvents, this.pendingEvents)
    this.pendingEvents.clear()
    const writtenThisTick = new Set<string>()
    const frameJournals: Journal[] = []
    let systems = 0
    let skippedCommands = 0

    const rollbackFrameJournals = () => {
      if (!this.rollbackFrame) return
      for (let index = frameJournals.length - 1; index >= 0; index--) {
        frameJournals[index]!.rollback(this.world)
      }
      frameJournals.length = 0
    }

    const abort = (frameFailure: FrameFailure): Result<FrameSummary, FrameFailure> => {
      rollbackFrameJournals()
      globalCommands.discard()
      // 命令已落库的事实无法撤销，驱动它的事件也不能丢：顺延到下一个成功的帧
      mergeEvents(this.pendingEvents, tickEvents)
      return failure(frameFailure)
    }

    const flushCommands = (): Result<void, FrameFailure> => {
      try {
        skippedCommands += globalCommands.flush().skipped
        return ok(undefined)
      } catch (error) {
        globalCommands.discard()
        return failure({ kind: 'commands', error })
      }
    }

    for (const step of schedule.steps) {
      if (step.kind === 'applyDeferred') {
        const flushed = flushCommands()
        if (!flushed.ok) return abort(flushed.error)
        continue
      }

      const system: AnySystem = step
      const requirement = this.checkRequirements(system, writtenThisTick)
      if (requirement) {
        return abort({ kind: 'requirement', system: system.id, requirement })
      }

      const journal = new Journal()
      const localCommands = new CommandBuffer(this.world)
      const localEvents: EventMap = new Map()

      let outcome: SystemOutcome
      try {
        outcome = system.run(
          this.buildContext(system, journal, localCommands, localEvents, tickEvents),
        )
      } catch (error) {
        journal.rollback(this.world)
        localCommands.discard()
        return abort({ kind: 'system', system: system.id, error })
      }

      if (outcome !== undefined && !outcome.ok) {
        journal.rollback(this.world)
        localCommands.discard()
        return abort({ kind: 'system', system: system.id, error: outcome.error })
      }

      globalCommands.absorb(localCommands)
      mergeEvents(tickEvents, localEvents)
      for (const access of Object.values(system.spec.events ?? {})) {
        if (access.kind === 'event-write') writtenThisTick.add(access.event.id)
      }
      if (this.rollbackFrame) frameJournals.push(journal)
      systems++
    }

    const flushed = flushCommands()
    if (!flushed.ok) return abort(flushed.error)

    this.lastEvents = tickEvents
    return ok({ tick: this.tickIndex, systems, skippedCommands })
  }

  /** 返回缺什么；undefined 表示可以运行 */
  private checkRequirements(system: AnySystem, writtenThisTick: ReadonlySet<string>): string | undefined {
    const spec: SystemSpec = system.spec

    for (const access of Object.values(spec.resources ?? {}) as ResourceAccess[]) {
      const slot = this.resources.get(access.resource.id)
      if (!slot) return `resource "${access.resource.id}"`
      if (slot.descriptor !== access.resource) {
        return `resource id collision "${access.resource.id}"`
      }
    }

    for (const access of Object.values(spec.services ?? {}) as ServiceAccess<AnyService>[]) {
      const slot = this.services.get(access.service.id)
      if (!slot) return `service "${access.service.id}" (runtime 未提供)`
      if (slot.descriptor !== access.service) {
        return `service id collision "${access.service.id}"`
      }
    }

    const eventAccesses = Object.values(spec.events ?? {}) as EventAccess[]
    const readIds = new Set(
      eventAccesses.filter((access) => access.kind === 'event-read').map((access) => access.event.id),
    )
    for (const access of eventAccesses) {
      if (access.kind === 'event-write' && readIds.has(access.event.id)) {
        return `event "${access.event.id}" 不能在同一系统里既读又写`
      }
    }
    for (const access of eventAccesses) {
      if (access.kind === 'event-read' && access.thisTick && !writtenThisTick.has(access.event.id)) {
        return `event "${access.event.id}" from this tick：writer 必须排在当前系统之前（检查 schedule 顺序）`
      }
    }

    return undefined
  }

  private buildContext(
    system: AnySystem,
    journal: Journal,
    commands: CommandBuffer,
    localEvents: EventMap,
    tickEvents: EventMap,
  ): SystemContext<SystemSpec> {
    const spec: SystemSpec = system.spec

    const binder: CellBinder = {
      read: <T>(store: ComponentStore<T>, entity: Entity): ReadCell<T> => ({
        get: () => store.data.get(entity) as DeepReadonly<T>,
      }),
      write: <T>(store: ComponentStore<T>, entity: Entity): WriteCell<T> => ({
        get: () => store.data.get(entity) as DeepReadonly<T>,
        set: (value: T) => {
          journal.recordComponent(store, entity)
          store.data.set(entity, value)
          this.world.markChanged()
        },
        update: (update: (current: DeepReadonly<T>) => T) => {
          journal.recordComponent(store, entity)
          const next = update(store.data.get(entity) as DeepReadonly<T>)
          store.data.set(entity, next)
          this.world.markChanged()
        },
      }),
    }

    const queries: Record<string, QueryHandle<QueryDef>> = {}
    for (const [key, def] of Object.entries(spec.queries ?? {})) {
      queries[key] = new QueryHandle(this.world, def, binder)
    }

    const resources: Record<string, ReadCell<unknown> | WriteCell<unknown>> = {}
    for (const [key, access] of Object.entries(spec.resources ?? {}) as [string, ResourceAccess][]) {
      const slot = this.resources.get(access.resource.id)!
      if (access.kind === 'resource-write') {
        resources[key] = {
          get: () => slot.value as DeepReadonly<unknown>,
          set: (value: unknown) => {
            journal.recordResource(slot)
            slot.value = value
          },
          update: (update: (current: DeepReadonly<unknown>) => unknown) => {
            journal.recordResource(slot)
            slot.value = update(slot.value as DeepReadonly<unknown>)
          },
        }
      } else {
        resources[key] = { get: () => slot.value as DeepReadonly<unknown> }
      }
    }

    const events: Record<
      string,
      { emit(value: unknown): void } | { all(): readonly DeepReadonly<unknown>[] }
    > = {}
    for (const [key, access] of Object.entries(spec.events ?? {}) as [string, EventAccess][]) {
      if (access.kind === 'event-write') {
        events[key] = {
          emit: (value: unknown) => {
            const batch = localEvents.get(access.event.id)
            if (batch) {
              batch.values.push(value)
            } else {
              localEvents.set(access.event.id, { descriptor: access.event, values: [value] })
            }
          },
        }
      } else {
        const source = access.thisTick ? tickEvents : this.lastEvents
        events[key] = {
          all: () => (source.get(access.event.id)?.values ?? []) as readonly DeepReadonly<unknown>[],
        }
      }
    }

    const services: Record<string, unknown> = {}
    for (const [key, access] of Object.entries(spec.services ?? {}) as [string, ServiceAccess<AnyService>][]) {
      services[key] = this.services.get(access.service.id)!.value
    }

    return {
      world: this.world,
      queries,
      resources,
      events,
      services,
      commands: new CommandHandleImpl(commands, spec.commands ?? []),
    } as unknown as SystemContext<SystemSpec>
  }
}

function mergeEvents(target: EventMap, source: EventMap): void {
  for (const [id, batch] of source) {
    const existing = target.get(id)
    if (!existing) {
      target.set(id, { descriptor: batch.descriptor, values: [...batch.values] })
      continue
    }
    if (existing.descriptor !== batch.descriptor) {
      throw new Error(`[ecs] 事件 id "${id}" 被两个不同描述符使用`)
    }
    existing.values.push(...batch.values)
  }
}
