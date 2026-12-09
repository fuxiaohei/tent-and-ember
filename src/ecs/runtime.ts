/**
 * Runtime：资源 / 服务 + 有序调度。
 *
 * 每个 system 在独立日志里写入：抛异常时，本系统的资源写入按逆序回滚，
 * 之前成功的系统保留，本帧中止。
 */

import type {
  AnyResource,
  AnyService,
  Resource,
  ResourceAccess,
  ServiceAccess,
} from './descriptor'
import { failure, ok, type Result } from './result'
import type { AnySystem, SystemContext, SystemSpec } from './system'
import type { DeepReadonly, ReadCell, WriteCell } from './types'

export interface RuntimeOptions {
  /** [描述符, 初始值]；描述符 id 必须全局唯一 */
  resources?: readonly (readonly [AnyResource, unknown])[]
  /** [描述符, 实现]；系统在 spec.services 里声明后按 id 取用 */
  services?: readonly (readonly [AnyService, unknown])[]
}

export type FrameFailure =
  | { readonly kind: 'system'; readonly system: string; readonly error: unknown }
  | { readonly kind: 'requirement'; readonly system: string; readonly requirement: string }

export interface Schedule {
  readonly kind: 'schedule'
  readonly systems: readonly AnySystem[]
}

/** 固定顺序的系统表：每帧从上到下跑一遍 */
export const schedule = (...systems: AnySystem[]): Schedule => ({ kind: 'schedule', systems })

interface ResourceSlot {
  readonly descriptor: AnyResource
  value: unknown
}

interface ServiceSlot {
  readonly descriptor: AnyService
  value: unknown
}

/** 一个 system 的资源写入日志：失败时按逆序撤回 */
class Journal {
  private readonly writes: { slot: ResourceSlot; previous: unknown }[] = []

  record(slot: ResourceSlot): void {
    this.writes.push({ slot, previous: slot.value })
  }

  rollback(): void {
    for (let index = this.writes.length - 1; index >= 0; index--) {
      const entry = this.writes[index]!
      entry.slot.value = entry.previous
    }
    this.writes.length = 0
  }
}

export class Runtime {
  private readonly resources = new Map<string, ResourceSlot>()
  private readonly services = new Map<string, ServiceSlot>()

  private constructor() {}

  static make(options: RuntimeOptions = {}): Runtime {
    const runtime = new Runtime()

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

  tick(schedule: Schedule): Result<void, FrameFailure> {
    for (const system of schedule.systems) {
      const requirement = this.checkRequirements(system)
      if (requirement !== undefined) {
        return failure({ kind: 'requirement', system: system.id, requirement })
      }

      const journal = new Journal()
      try {
        system.run(this.buildContext(system, journal))
      } catch (error) {
        journal.rollback()
        return failure({ kind: 'system', system: system.id, error })
      }
    }

    return ok(undefined)
  }

  /** 返回缺什么；undefined 表示可以运行 */
  private checkRequirements(system: AnySystem): string | undefined {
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

    return undefined
  }

  private buildContext(system: AnySystem, journal: Journal): SystemContext<SystemSpec> {
    const spec: SystemSpec = system.spec

    const resources: Record<string, ReadCell<unknown> | WriteCell<unknown>> = {}
    for (const [key, access] of Object.entries(spec.resources ?? {}) as [string, ResourceAccess][]) {
      const slot = this.resources.get(access.resource.id)!
      if (access.kind === 'resource-write') {
        resources[key] = {
          get: () => slot.value as DeepReadonly<unknown>,
          set: (value: unknown) => {
            journal.record(slot)
            slot.value = value
          },
          update: (update: (current: DeepReadonly<unknown>) => unknown) => {
            journal.record(slot)
            slot.value = update(slot.value as DeepReadonly<unknown>)
          },
        }
      } else {
        resources[key] = { get: () => slot.value as DeepReadonly<unknown> }
      }
    }

    const services: Record<string, unknown> = {}
    for (const [key, access] of Object.entries(spec.services ?? {}) as [
      string,
      ServiceAccess<AnyService>,
    ][]) {
      services[key] = this.services.get(access.service.id)!.value
    }

    return { resources, services } as unknown as SystemContext<SystemSpec>
  }
}
