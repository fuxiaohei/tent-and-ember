/**
 * ECS 运行时：游戏只走「资源 / 服务 / 调度」这条通路，这里守它的两条规则 ——
 * 缺资源或服务时整帧不跑；系统失败时本系统的写入回滚、之前系统的写入保留。
 */
import { describe, expect, it } from 'vitest'
import {
  Component,
  Resource,
  Runtime,
  Service,
  System,
  commandPermissions,
  event,
  failure,
  query,
  schedule,
  service,
  spawns,
  write,
  writeEvent,
  writeResource,
} from '@src/ecs'

const Position = Component<{ x: number; y: number }>()('Test/Position')
const Health = Component<number>()('Test/Health')
const Mana = Resource<number>()('Test/Mana')
const Damage = event<{ amount: number }>()('Test/Damage')

describe('ECS 运行时', () => {
  it('缺少资源或服务时 tick 返回 requirement，不执行系统', () => {
    const Audio = Service<{ play(name: string): string }>()('Test/Audio')
    let ran = false
    const NeedAudio = System(
      'Test/NeedAudio',
      { services: { audio: service(Audio) } },
      () => {
        ran = true
      },
    )
    const runtime = Runtime.make()
    const result = runtime.tick(schedule(NeedAudio))
    expect(result.ok).toBe(false)
    if (!result.ok && result.error.kind === 'requirement') {
      expect(result.error.requirement).toContain('Test/Audio')
    }
    expect(ran).toBe(false)
  })

  it('系统失败：本系统回滚、前面成功系统的写入保留；rollbackFrame 开启时整帧回滚', () => {
    const runtime = Runtime.make({ resources: [[Mana, 10]] })
    const entity = runtime.world.spawn([Position, { x: 0, y: 0 }], [Health, 10])

    let readValue = -1
    const Bad = System(
      'Test/Bad',
      {
        queries: { targets: query({ selection: { health: write(Health) } }) },
        resources: { mana: writeResource(Mana) },
        events: { damage: writeEvent(Damage) },
        commands: commandPermissions(spawns(Position)),
      },
      ({ queries, resources, events, commands }) => {
        readValue = resources.mana.get()
        for (const match of queries.targets.each()) match.data.health.set(0)
        resources.mana.set(0)
        events.damage.emit({ amount: 99 })
        commands.spawn([Position, { x: 5, y: 5 }])
        return failure('boom' as const)
      },
    )

    const result = runtime.tick(schedule(Bad))
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error).toEqual({ kind: 'system', system: 'Test/Bad', error: 'boom' })
    }
    expect(readValue).toBe(10)
    expect(runtime.world.get(entity, Health)).toBe(10)
    expect(runtime.getResource(Mana)).toBe(10)
    expect(runtime.world.entityCount).toBe(1)

    // 抛异常走同一条回滚：前面成功系统的写入保留，本系统的写入撤掉
    const thrown = Runtime.make()
    const target = thrown.world.spawn([Position, { x: 0, y: 0 }], [Health, 10])
    const Good = System(
      'Test/Good',
      { queries: { targets: query({ selection: { position: write(Position) } }) } },
      ({ queries }) => {
        for (const match of queries.targets.each()) match.data.position.set({ x: 8, y: 0 })
      },
    )
    const Throw = System(
      'Test/Throw',
      { queries: { targets: query({ selection: { health: write(Health) } }) } },
      ({ queries }) => {
        for (const match of queries.targets.each()) match.data.health.set(1)
        throw new Error('unexpected')
      },
    )
    expect(thrown.tick(schedule(Good, Throw)).ok).toBe(false)
    expect(thrown.world.get(target, Position)).toEqual({ x: 8, y: 0 })
    expect(thrown.world.get(target, Health)).toBe(10)

    // rollbackFrame 开启时，后续系统失败会回滚前面成功系统的写入
    const frameRuntime = Runtime.make({ rollbackFrame: true })
    const frameEntity = frameRuntime.world.spawn([Position, { x: 0, y: 0 }], [Health, 10])

    const FrameGood = System(
      'Test/FrameGood',
      { queries: { targets: query({ selection: { position: write(Position) } }) } },
      ({ queries }) => {
        for (const match of queries.targets.each()) match.data.position.set({ x: 8, y: 0 })
      },
    )
    const FrameThrow = System(
      'Test/FrameThrow',
      { queries: { targets: query({ selection: { health: write(Health) } }) } },
      ({ queries }) => {
        for (const match of queries.targets.each()) match.data.health.set(1)
        throw new Error('frame boom')
      },
    )

    const frameResult = frameRuntime.tick(schedule(FrameGood, FrameThrow))
    expect(frameResult.ok).toBe(false)
    expect(frameRuntime.world.get(frameEntity, Position)).toEqual({ x: 0, y: 0 })
    expect(frameRuntime.world.get(frameEntity, Health)).toBe(10)
  })
})
