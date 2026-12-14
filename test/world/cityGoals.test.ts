/**
 * 建城收尾（世界）：条件逐条拒绝、达成记一次、读档保留、目标条推进。
 */
import { describe, expect, it } from 'vitest'
import {
  EXPERIENCE_MAX,
  MILESTONE_SPECS,
  type MilestoneId,
  type TechId,
} from '@src/game/core/balance'
import { expansionOf, expansionOrder } from '@src/game/core/hex/parcels'
import { neighbors } from '@src/game/core/hex/coords'
import type { GameSave } from '@src/game/core/save'
import { villagersAt } from '@src/game/core/villagers'
import { createGameWorld } from '@src/game/world/gameWorld'
import { age3Save } from './fixtures'

const AGE3_REGULAR: readonly TechId[] = [
  'cabbage-head',
  'wheat-ear',
  'stone-residence',
  'bricks',
  'dig-stone',
  'tool-forge',
  'machinery',
  'stone-roads',
]

const ALL_TECHS: readonly TechId[] = [...AGE3_REGULAR, 'land1']

/** 全条件的 AGE III 存档：30 人、第二块已开、石院居所建成、8 张常规科技 + land1 */
function readySave(): GameSave {
  const base = age3Save(EXPERIENCE_MAX)
  const camp = base.sites[0]!.coord
  const second = expansionOrder(base.expansion ?? expansionOf(base.seed))[1]!
  return {
    ...base,
    parcels: [0, second],
    tech: { owned: ALL_TECHS, lastTaxAt: 0 },
    villagers: villagersAt(camp, base.seed, 0, 30),
    sites: [
      ...base.sites,
      {
        building: 'stone-residence',
        coord: neighbors(camp.col, camp.row)[0]!,
        startedAt: base.seconds - 100000,
        workers: [],
        paused: false,
      },
    ],
  }
}

const techsWithout = (id: TechId): readonly TechId[] => ALL_TECHS.filter((each) => each !== id)

const chronicleDoneOf = (save: GameSave): number | null =>
  save.chronicle?.cityCompletedAt ?? null

describe('建城收尾（世界）', () => {
  it('任一条件差一档都不达成：经验 99 / 上限 90 / 人口 29 / 缺 land1 / 没石院居所 / 缺三科技', () => {
    const ready = readySave()
    const cases: Record<string, GameSave> = {
      value99: { ...ready, experience: { ...ready.experience!, value: EXPERIENCE_MAX - 1 } },
      cap90: { ...ready, tech: { owned: techsWithout('stone-roads'), lastTaxAt: 0 } },
      people29: { ...ready, villagers: ready.villagers.slice(0, 29) },
      noLandTech: { ...ready, tech: { owned: techsWithout('land1'), lastTaxAt: 0 } },
      noStoneHome: {
        ...ready,
        sites: ready.sites.filter((site) => site.building !== 'stone-residence'),
      },
      noBricks: { ...ready, tech: { owned: techsWithout('bricks'), lastTaxAt: 0 } },
      noToolForge: { ...ready, tech: { owned: techsWithout('tool-forge'), lastTaxAt: 0 } },
      noMachinery: { ...ready, tech: { owned: techsWithout('machinery'), lastTaxAt: 0 } },
    }
    const result: Record<string, number | null> = {}
    for (const [name, save] of Object.entries(cases)) {
      const world = createGameWorld({ save })
      world.tick()
      result[name] = chronicleDoneOf(world.save())
    }
    expect(result).toEqual({
      value99: null,
      cap90: null,
      people29: null,
      noLandTech: null,
      noStoneHome: null,
      noBricks: null,
      noToolForge: null,
      noMachinery: null,
    })
  })

  it('全条件达成当拍记一次建城时间，后续 tick 不改；读档保留并直接显示建城完成', () => {
    const world = createGameWorld({ save: readySave() })
    expect(world.view().cityGoal.met).toBe(true)
    world.tick()
    const completedAt = world.view().cityGoal.completedAt
    expect(completedAt).toBe(world.view().seconds)
    expect(world.view().goal).toEqual({ kind: 'founded' })
    expect(world.save().chronicle?.cityCompletedAt).toBe(completedAt)

    world.tick()
    expect(world.view().cityGoal.completedAt).toBe(completedAt)
    const reloaded = createGameWorld({ save: world.save() })
    expect(reloaded.view().cityGoal).toMatchObject({ completedAt, met: true })
    expect(reloaded.save().chronicle?.cityCompletedAt).toBe(completedAt)
  })

  it('目标条：AGE III 先逐条推里程碑，里程碑全完后显示经验收尾进度，建城完成后转完成', () => {
    const ready = readySave()
    const base = age3Save(0)
    const age3Pending: readonly MilestoneId[] = MILESTONE_SPECS.filter(
      (spec) => spec.age === 3,
    ).map((spec) => spec.id)
    // 把 AGE III 条目从镇志里清掉，只留 AGE I / II 已达成项
    const cleaned = createGameWorld({
      save: {
        ...base,
        chronicle: {
          ...base.chronicle!,
          milestones: (base.chronicle?.milestones ?? []).filter(
            (entry) => !age3Pending.includes(entry.id),
          ),
        },
      },
    })
    const notDone = createGameWorld({
      save: {
        ...ready,
        experience: { ...ready.experience!, value: 99 },
      },
    })
    expect({
      firstPending: cleaned.view().goal,
      nearDone: notDone.view().goal,
    }).toEqual({
      firstPending: { kind: 'milestone', id: 'new-land', xp: 4, progress: null },
      nearDone: {
        kind: 'age',
        progress: { current: 99, target: EXPERIENCE_MAX },
      },
    })
  })
})
