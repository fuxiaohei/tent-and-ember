import { describe, expect, it } from 'vitest'
import { MOOD_DROP, MOOD_JITTER, MOOD_MATCH_BONUS } from '@src/game/core/balance'
import { moodBandOf, moodBaseOf, moodHourOf, moodJitter } from '@src/game/core/mood'
import { traitMatches, traitOf, type Villager } from '@src/game/core/villagers'

const HOME = { col: 0, row: 0 }
const villager = (seed: number, mood = 60): Villager => ({
  id: 1,
  name: 'V',
  seed,
  home: HOME,
  workplace: null,
  mood,
})

/** 一定对口渔场 / 一定乐天 / 一定斧手（普通、不对口渔场）的种子 */
const seeds = Array.from({ length: 200 }, (_, index) => index + 1)
const fisherSeed = seeds.find((seed) => traitMatches(traitOf(seed), 'fishery'))!
const optimistSeed = seeds.find((seed) => traitOf(seed) === 'optimist')!
const plainSeed = seeds.find((seed) => traitOf(seed) === 'axer')!

describe('心情', () => {
  it('基准线随特质与对口走：乐天高 10、对口再 +10（哪座工地都一样），闲人不加', () => {
    expect({
      fisherIdle: moodBaseOf(villager(fisherSeed), null),
      fisherMatched: moodBaseOf(villager(fisherSeed), 'fishery'),
      fisherWrong: moodBaseOf(villager(fisherSeed), 'quarry'),
      optimist: moodBaseOf(villager(optimistSeed), null),
      plain: moodBaseOf(villager(plainSeed), null),
    }).toEqual({
      fisherIdle: 60,
      fisherMatched: 60 + MOOD_MATCH_BONUS,
      fisherWrong: 60,
      optimist: 70,
      plain: 60,
    })
  })

  it('缺额的小时按比例扣、两项叠加且不回升；没缺的小时向基准线走；封顶 0 / 100', () => {
    expect({
      starved: moodHourOf(60, 60, 1, 0),
      frozenAndStarved: moodHourOf(60, 60, 1, 1),
      half: moodHourOf(60, 60, 0.5, 0),
      // 有缺额就不回升：低于基准也只往下
      hungryBelow: moodHourOf(50, 60, 1, 0),
      recoverUp: moodHourOf(50, 60, 0, 0),
      recoverDown: moodHourOf(70, 60, 0, 0),
      settled: moodHourOf(60, 60, 0, 0),
      ceiling: moodHourOf(99, 100, 0, 0),
      floor: moodHourOf(3, 60, 1, 0),
      // 抖动在步进之后叠：不动时 ±J，封顶照旧
      jittered: moodHourOf(60, 60, 0, 0, 1),
      jitterCeiling: moodHourOf(100, 100, 0, 0, 1),
      jitterFloor: moodHourOf(3, 60, 1, 0, -1),
    }).toEqual({
      starved: 60 - MOOD_DROP,
      frozenAndStarved: 60 - 2 * MOOD_DROP,
      half: 60 - MOOD_DROP / 2,
      hungryBelow: 50 - MOOD_DROP,
      recoverUp: 52,
      recoverDown: 69,
      settled: 60,
      ceiling: 100,
      floor: 0,
      jittered: 61,
      jitterCeiling: 100,
      jitterFloor: 0,
    })
  })

  it('抖动：同拍同人同结果，换拍换人会变，幅度不超 ±MOOD_JITTER', () => {
    const first = moodJitter(7, 3600, 1)
    const samples = [
      moodJitter(7, 3600, 1),
      moodJitter(7, 7200, 1),
      moodJitter(7, 3600, 2),
      moodJitter(8, 3600, 1),
    ]
    expect({
      same: first,
      otherHour: moodJitter(7, 7200, 1) !== first,
      otherPerson: moodJitter(7, 3600, 2) !== first,
      inRange: samples.every((value) => Math.abs(value) <= MOOD_JITTER),
    }).toEqual({
      same: first,
      otherHour: true,
      otherPerson: true,
      inRange: true,
    })
  })

  it('四档分界：75 / 40 / 20，小数不留缝', () => {
    expect({
      top: moodBandOf(100),
      at75: moodBandOf(75),
      below75: moodBandOf(74.5),
      at40: moodBandOf(40),
      below40: moodBandOf(39.5),
      above20: moodBandOf(20.5),
      at20: moodBandOf(20),
      below20: moodBandOf(0),
    }).toEqual({
      top: 'cheerful',
      at75: 'cheerful',
      below75: 'steady',
      at40: 'steady',
      below40: 'low',
      above20: 'low',
      at20: 'leaving',
      below20: 'leaving',
    })
  })
})
