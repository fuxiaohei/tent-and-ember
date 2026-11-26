/**
 * 延迟命令：spawn / despawn / insert / remove / addTag / removeTag 先进缓冲区，
 * 直到 Schedule.applyDeferred() 或 tick 结束才真正落到 World。
 *
 * 这样同一 tick 里刚 spawn 的实体不会莫名其妙出现在前面的查询里，
 * 也不会出现“半成品实体”（只写了一半组件）。
 */

import type { AnyComponent, AnyTag } from './descriptor'
import type { Entity } from './types'
import type { World } from './world'

type ComponentEntries = readonly (readonly [AnyComponent, unknown])[]

type CommandOp =
  | { readonly kind: 'spawn'; readonly entity: Entity; readonly entries: MutableEntries }
  | { readonly kind: 'despawn'; readonly entity: Entity }
  | { readonly kind: 'insert'; readonly entity: Entity; readonly entries: MutableEntries }
  | { readonly kind: 'remove'; readonly entity: Entity; readonly components: AnyComponent[] }
  | { readonly kind: 'addTag'; readonly entity: Entity; readonly tags: AnyTag[] }
  | { readonly kind: 'removeTag'; readonly entity: Entity; readonly tags: AnyTag[] }

type MutableEntries = [AnyComponent, unknown][]

export interface FlushReport {
  readonly applied: number
  readonly skipped: number
}

export class CommandBuffer {
  private ops: CommandOp[] = []
  private readonly reserved = new Set<Entity>()

  constructor(private readonly world: World) {}

  spawn(entries: ComponentEntries): Entity {
    const entity = this.world.reserve()
    this.reserved.add(entity)
    this.ops.push({
      kind: 'spawn',
      entity,
      entries: entries.map(([component, value]) => [component, value]),
    })
    return entity
  }

  despawn(entity: Entity): void {
    this.ops.push({ kind: 'despawn', entity })
  }

  insert(entity: Entity, entries: ComponentEntries): void {
    this.ops.push({
      kind: 'insert',
      entity,
      entries: entries.map(([component, value]) => [component, value]),
    })
  }

  remove(entity: Entity, components: readonly AnyComponent[]): void {
    this.ops.push({ kind: 'remove', entity, components: [...components] })
  }

  addTag(entity: Entity, entries: readonly AnyTag[]): void {
    this.ops.push({ kind: 'addTag', entity, tags: [...entries] })
  }

  removeTag(entity: Entity, entries: readonly AnyTag[]): void {
    this.ops.push({ kind: 'removeTag', entity, tags: [...entries] })
  }

  flush(): FlushReport {
    // 先校验所有 spawn，再统一写入：避免第一条命令已落库、后一条才抛错留下半批状态。
    const spawning = new Set<Entity>()
    for (const op of this.ops) {
      if (op.kind !== 'spawn') continue
      if (spawning.has(op.entity)) {
        throw new Error('[ecs] 同一批命令重复 spawn 了同一个实体')
      }
      spawning.add(op.entity)
      this.world.validateSpawn(op.entity, op.entries)
    }

    let applied = 0
    let skipped = 0
    for (const op of this.ops) {
      switch (op.kind) {
        case 'spawn':
          this.world.commitSpawn(op.entity, op.entries)
          this.reserved.delete(op.entity)
          applied++
          break
        case 'despawn':
          if (this.world.isAlive(op.entity)) {
            this.world.despawn(op.entity)
            applied++
          } else if (this.reserved.delete(op.entity)) {
            this.world.cancelReserved(op.entity)
            skipped++
          } else {
            skipped++
          }
          break
        case 'insert':
          if (!this.world.isAlive(op.entity)) {
            skipped++
            break
          }
          for (const [component, value] of op.entries) {
            this.world.set(op.entity, component, value)
          }
          applied++
          break
        case 'remove':
          if (!this.world.isAlive(op.entity)) {
            skipped++
            break
          }
          for (const component of op.components) {
            this.world.remove(op.entity, component)
          }
          applied++
          break
        case 'addTag':
          if (!this.world.isAlive(op.entity)) {
            skipped++
            break
          }
          for (const tag of op.tags) this.world.addTag(op.entity, tag)
          applied++
          break
        case 'removeTag':
          if (!this.world.isAlive(op.entity)) {
            skipped++
            break
          }
          for (const tag of op.tags) this.world.removeTag(op.entity, tag)
          applied++
          break
      }
    }
    this.ops = []
    this.reserved.clear()
    return { applied, skipped }
  }

  /** 系统失败：丢弃尚未应用的命令，并让预分配实体句柄失效 */
  discard(): void {
    for (const entity of this.reserved) this.world.cancelReserved(entity)
    this.ops = []
    this.reserved.clear()
  }

  /** 系统成功：把自己的命令并入本次 tick 的全局缓冲区 */
  absorb(other: CommandBuffer): void {
    for (const op of other.ops) this.ops.push(op)
    for (const entity of other.reserved) this.reserved.add(entity)
    other.ops = []
    other.reserved.clear()
  }

  get size(): number {
    return this.ops.length
  }
}
