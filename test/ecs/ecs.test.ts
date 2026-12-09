/**
 * ECS 运行时：游戏只走「资源 / 服务 / 调度」这条通路，这里守它的两条规则 ——
 * 缺资源或服务时整帧不跑；系统失败时本系统的写入回滚、之前系统的写入保留。
 */
import { describe, expect, it } from 'vitest'
import {
  Resource,
  Runtime,
  Service,
  System,
  readResource,
  schedule,
  service,
  writeResource,
} from '@src/ecs'

const Mana = Resource<number>()('Test/Mana')
const Count = Resource<number>()('Test/Count')

describe('ECS 运行时', () => {
  it('缺少资源或服务时 tick 返回 requirement，不执行系统', () => {
    let ran = false
    const Audio = Service<{ play(name: string): string }>()('Test/Audio')
    const needAudio = System(
      'Test/NeedAudio',
      { services: { audio: service(Audio) } },
      () => {
        ran = true
      },
    )
    const needMana = System(
      'Test/NeedMana',
      { resources: { mana: readResource(Mana) } },
      () => {
        ran = true
      },
    )

    expect(Runtime.make().tick(schedule(needAudio))).toMatchObject({
      ok: false,
      error: {
        kind: 'requirement',
        system: 'Test/NeedAudio',
        requirement: 'service "Test/Audio" (runtime 未提供)',
      },
    })
    expect(Runtime.make().tick(schedule(needMana))).toMatchObject({
      ok: false,
      error: { kind: 'requirement', system: 'Test/NeedMana', requirement: 'resource "Test/Mana"' },
    })
    expect(ran).toBe(false)
  })

  it('系统失败：本系统回滚、前面成功系统的写入保留', () => {
    const runtime = Runtime.make({
      resources: [
        [Mana, 10],
        [Count, 0],
      ],
    })
    const Good = System(
      'Test/Good',
      { resources: { count: writeResource(Count) } },
      ({ resources }) => {
        resources.count.set(1)
      },
    )
    const Bad = System(
      'Test/Bad',
      { resources: { mana: writeResource(Mana), count: writeResource(Count) } },
      ({ resources }) => {
        resources.mana.set(0)
        resources.count.update((count) => count + 1)
        throw new Error('boom')
      },
    )

    expect(runtime.tick(schedule(Good, Bad))).toMatchObject({
      ok: false,
      error: { kind: 'system', system: 'Test/Bad', error: new Error('boom') },
    })
    expect({ mana: runtime.getResource(Mana), count: runtime.getResource(Count) }).toEqual({
      mana: 10,
      count: 1,
    })
  })
})
