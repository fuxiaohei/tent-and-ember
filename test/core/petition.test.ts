/**
 * 请愿的纯规则：进池筛、摇人摇题、实现判定与落空时机。
 */
import { describe, expect, it } from 'vitest'
import {
  DAY_GAME_SECONDS,
  PETITION_HOUR,
  PETITION_LIFE_GAME_SECONDS,
} from '@src/game/core/balance'
import {
  festivalAt,
  festivalDeadlineAt,
  festivalSeasonOfYear,
  gameSecondsOf,
} from '@src/game/core/gameTime'
import {
  petitionFallAt,
  petitionFestivalAt,
  petitionFulfilled,
  petitionNodeAfter,
  petitionOf,
  petitionPoolOf,
  type Petition,
  type PetitionPoolState,
  type PetitionWish,
  type PetitionWorld,
} from '@src/game/core/petition'

const basePool: PetitionPoolState = {
  age: 2,
  techs: [],
  present: [],
  mealChoices: ['food', 'fish'],
  smokedFish: 0,
  festival: { until: 3 * DAY_GAME_SECONDS, confirmed: false, open: true },
  cornOwned: false,
  berryFarms: 0,
}

/** 池子里的愿望种类；`building` 的带上座名 */
const kinds = (pool: readonly PetitionWish[]): string[] =>
  pool.map((wish) => (wish.building === undefined ? wish.kind : `${wish.kind}:${wish.building}`))

const has = (pool: readonly PetitionWish[], kind: string): boolean =>
  kinds(pool).includes(kind)

describe('请愿的池子', () => {
  it('请愿池：升级系归一与四类愿望进池条件（够格进、不够格不进）', () => {
    expect({
      locked: has(petitionPoolOf(basePool), 'building:brick-kiln'),
      unlocked: has(petitionPoolOf({ ...basePool, techs: ['bricks'] }), 'building:brick-kiln'),
      plain: has(petitionPoolOf(basePool), 'building:residence'),
      stoneHome: has(
        petitionPoolOf({ ...basePool, present: ['stone-residence'] }),
        'building:residence',
      ),
      stoneYard: has(petitionPoolOf({ ...basePool, present: ['stone-yard'] }), 'building:quarry'),
      timber: has(petitionPoolOf({ ...basePool, present: ['timber-camp'] }), 'building:lumber-camp'),
    }).toEqual({
      locked: false,
      unlocked: true,
      plain: true,
      stoneHome: false,
      stoneYard: false,
      timber: false,
    })
    expect({
      // building：当前纪元可建、镇上还没有（含在建）的各一条
      age2: kinds(petitionPoolOf(basePool)),
      age1: kinds(petitionPoolOf({ ...basePool, age: 1 })),
      present: kinds(petitionPoolOf({ ...basePool, present: ['lumber-camp', 'smokehouse'] })),
      // smoked-fish：没勾进口粮 + 有存货才进
      smoked: has(petitionPoolOf({ ...basePool, smokedFish: 3 }), 'smoked-fish'),
      smokedPicked: has(
        petitionPoolOf({ ...basePool, smokedFish: 3, mealChoices: ['food', 'fish', 'smoked-fish'] }),
        'smoked-fish',
      ),
      smokedDry: has(petitionPoolOf(basePool), 'smoked-fish'),
      // festival：AGE II 起、2 天内有节、没确认、还在截止前进
      festival: has(
        petitionPoolOf({
          ...basePool,
          festival: { until: DAY_GAME_SECONDS, confirmed: false, open: true },
        }),
        'festival',
      ),
      festivalConfirmed: has(
        petitionPoolOf({
          ...basePool,
          festival: { until: DAY_GAME_SECONDS, confirmed: true, open: true },
        }),
        'festival',
      ),
      festivalFar: has(
        petitionPoolOf({
          ...basePool,
          festival: { until: 3 * DAY_GAME_SECONDS, confirmed: false, open: true },
        }),
        'festival',
      ),
      festivalClosed: has(
        petitionPoolOf({
          ...basePool,
          festival: { until: DAY_GAME_SECONDS, confirmed: false, open: false },
        }),
        'festival',
      ),
      festivalAge1: has(
        petitionPoolOf({
          ...basePool,
          age: 1,
          festival: { until: DAY_GAME_SECONDS, confirmed: false, open: true },
        }),
        'festival',
      ),
      // corn：买了 Corn + 还有种莓果的园才进
      corn: has(petitionPoolOf({ ...basePool, cornOwned: true, berryFarms: 1 }), 'corn'),
      cornNoFarm: has(petitionPoolOf({ ...basePool, cornOwned: true }), 'corn'),
      cornNotBought: has(petitionPoolOf({ ...basePool, berryFarms: 1 }), 'corn'),
    }).toEqual({
      age2: [
        'building:lumber-camp',
        'building:quarry',
        'building:fishery',
        'building:plantation',
        'building:sawmill',
        'building:smokehouse',
        'building:warehouse',
        'building:residence',
        'building:market',
      ],
      age1: [
        'building:lumber-camp',
        'building:quarry',
        'building:fishery',
        'building:plantation',
        'building:warehouse',
        'building:residence',
      ],
      present: [
        'building:quarry',
        'building:fishery',
        'building:plantation',
        'building:sawmill',
        'building:warehouse',
        'building:residence',
        'building:market',
      ],
      smoked: true,
      smokedPicked: false,
      smokedDry: false,
      festival: true,
      festivalConfirmed: false,
      festivalFar: false,
      festivalClosed: false,
      festivalAge1: false,
      corn: true,
      cornNoFarm: false,
      cornNotBought: false,
    })
  })

})

describe('请愿的摇号与了结', () => {
  const at = gameSecondsOf(1, 'spring', 2, 9)

  it('同种子同结果：愿望与人都由「地图种子 + 提出时刻」定，空池 / 没人交 null', () => {
    const pool = petitionPoolOf(basePool)
    const ids = [3, 7, 11]
    const first = petitionOf(77, at, pool, ids)
    const second = petitionOf(77, at, pool, ids)
    return expect({
      same: JSON.stringify(first) === JSON.stringify(second),
      person: first !== null && ids.includes(first.villagerId),
      life: first === null ? null : first.dueAt - first.raisedAt,
      emptyPool: petitionOf(77, at, [], ids),
      emptyPeople: petitionOf(77, at, pool, []),
    }).toEqual({
      same: true,
      person: true,
      life: PETITION_LIFE_GAME_SECONDS,
      emptyPool: null,
      emptyPeople: null,
    })
  })

  it('请愿了结：实现判定四条正反与升级系同族，普通愿望到 dueAt、festival 当场落空', () => {
    {
      const wish = (kind: Petition['kind'], building?: Petition['building']): Petition => ({
        kind,
        ...(building === undefined ? {} : { building }),
        villagerId: 0,
        raisedAt: at,
        dueAt: at + PETITION_LIFE_GAME_SECONDS,
      })
      const target = festivalAt(1, 77)
      const world: PetitionWorld = {
        built: ['lumber-camp'],
        mealChoices: ['food', 'fish'],
        crops: ['berry'],
        festival: { lastFestivalAt: null, lastResult: null },
        seed: 77,
      }
      expect({
        // building：那座建成 / 还没建成；升级系算同族
        built: petitionFulfilled(wish('building', 'lumber-camp'), world),
        unbuilt: petitionFulfilled(wish('building', 'quarry'), world),
        family: petitionFulfilled(wish('building', 'residence'), {
          ...world,
          built: ['stone-residence'],
        }),
        // smoked-fish：勾进 / 没勾
        picked: petitionFulfilled(wish('smoked-fish'), { ...world, mealChoices: ['food', 'smoked-fish'] }),
        unpicked: petitionFulfilled(wish('smoked-fish'), world),
        // festival：那场办成 / 没办
        held: petitionFulfilled(wish('festival'), {
          ...world,
          festival: { lastFestivalAt: target, lastResult: 'grand' },
        }),
        missed: petitionFulfilled(wish('festival'), {
          ...world,
          festival: { lastFestivalAt: target, lastResult: 'missed' },
        }),
        // corn：有园改种 / 还都种着莓果
        corn: petitionFulfilled(wish('corn'), { ...world, crops: ['berry', 'corn'] }),
        berries: petitionFulfilled(wish('corn'), world),
      }).toEqual({
        built: true,
        unbuilt: false,
        family: true,
        picked: true,
        unpicked: false,
        held: true,
        missed: false,
        corn: true,
        berries: false,
      })
    }
    {
      // 愿望在节前两天提出（进池条件保证的窗口）：截止先于 3 天到期
      const raised = gameSecondsOf(1, festivalSeasonOfYear(1, 77), 2, 9)
      const plain: Petition = {
        kind: 'corn',
        villagerId: 0,
        raisedAt: raised,
        dueAt: raised + PETITION_LIFE_GAME_SECONDS,
      }
      const festival: Petition = { ...plain, kind: 'festival' }
      const target = festivalAt(1, 77)
      expect({
        // 指向的确实是提出后的第一场
        target: petitionFestivalAt(festival, 77) === target,
        plain: petitionFallAt(plain, 77, null) - plain.dueAt,
        unconfirmed: petitionFallAt(festival, 77, null) === festivalDeadlineAt(1, 77),
        confirmed: petitionFallAt(festival, 77, target) === festival.dueAt,
        // 当场落空的那一刻早于 3 天到期
        early: festivalDeadlineAt(1, 77) < festival.dueAt,
      }).toEqual({
        target: true,
        plain: 0,
        unconfirmed: true,
        confirmed: true,
        early: true,
      })
    }
  })

  it('提出节点卡在 09:00：没过就今天、过了（含正好卡点）就明天', () => {
    const day = gameSecondsOf(1, 'spring', 3, 0)
    return expect({
      morning: petitionNodeAfter(day + 8 * 3600),
      exact: petitionNodeAfter(day + PETITION_HOUR * 3600),
      late: petitionNodeAfter(day + 10 * 3600),
    }).toEqual({
      morning: day + PETITION_HOUR * 3600,
      exact: day + PETITION_HOUR * 3600,
      late: day + DAY_GAME_SECONDS + PETITION_HOUR * 3600,
    })
  })
})
