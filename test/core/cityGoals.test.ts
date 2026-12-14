import { describe, expect, it } from 'vitest'
import { CITY_GOAL_POPULATION, EXPERIENCE_MAX, type TechId } from '@src/game/core/balance'
import { cityGoalMet, type CityGoalFacts } from '@src/game/core/cityGoals'

const READY: CityGoalFacts = {
  value: EXPERIENCE_MAX,
  cap: EXPERIENCE_MAX,
  people: CITY_GOAL_POPULATION,
  techOwned: ['land1', 'bricks', 'tool-forge', 'machinery'],
  parcels: [0, 1],
  stoneResidences: 1,
}

const withFacts = (overrides: Partial<CityGoalFacts>): CityGoalFacts => ({ ...READY, ...overrides })
const techsWithout = (id: TechId): readonly TechId[] => READY.techOwned.filter((each) => each !== id)

describe('建城条件', () => {
  it('全满足才达成；经验 / cap / 人口 / land1 / 第二块 / 石院居所 / 三张科技逐条差 1 都不算', () => {
    expect({
      ready: cityGoalMet(READY),
      value99: cityGoalMet(withFacts({ value: EXPERIENCE_MAX - 1 })),
      cap99: cityGoalMet(withFacts({ cap: EXPERIENCE_MAX - 1 })),
      people29: cityGoalMet(withFacts({ people: CITY_GOAL_POPULATION - 1 })),
      noLandTech: cityGoalMet(withFacts({ techOwned: techsWithout('land1') })),
      lockedParcel: cityGoalMet(withFacts({ parcels: [0] })),
      noStoneHome: cityGoalMet(withFacts({ stoneResidences: 0 })),
      noBricks: cityGoalMet(withFacts({ techOwned: techsWithout('bricks') })),
      noToolForge: cityGoalMet(withFacts({ techOwned: techsWithout('tool-forge') })),
      noMachinery: cityGoalMet(withFacts({ techOwned: techsWithout('machinery') })),
      empty: cityGoalMet({
        value: 0,
        cap: 20,
        people: 0,
        techOwned: [],
        parcels: [],
        stoneResidences: 0,
      }),
    }).toEqual({
      ready: true,
      value99: false,
      cap99: false,
      people29: false,
      noLandTech: false,
      lockedParcel: false,
      noStoneHome: false,
      noBricks: false,
      noToolForge: false,
      noMachinery: false,
      empty: false,
    })
  })
})
