/**
 * 建城收尾条件：纯函数，只读世界读数。
 *
 * 100 经验的上限由 AGE III 的 8 张常规科技全买齐才抬到 100，所以 cap 满格也隐含 8 张全买。
 * 其余条件单列，`land1` / 第二块土地 / 石院居所 / 三张指定科技缺一不可。
 */
import {
  CITY_GOAL_POPULATION,
  EXPERIENCE_MAX,
  type TechId,
} from '@src/game/core/balance'

/** 建城判定要的读数 */
export interface CityGoalFacts {
  readonly value: number
  readonly cap: number
  readonly people: number
  readonly techOwned: readonly TechId[]
  readonly parcels: readonly number[]
  readonly stoneResidences: number
}

const REQUIRED_TECHS: readonly TechId[] = ['bricks', 'tool-forge', 'machinery']

/** 建城条件是否全满足 */
export function cityGoalMet(facts: CityGoalFacts): boolean {
  return (
    facts.value >= EXPERIENCE_MAX &&
    facts.cap >= EXPERIENCE_MAX &&
    facts.people >= CITY_GOAL_POPULATION &&
    facts.techOwned.includes('land1') &&
    facts.parcels.length > 1 &&
    facts.stoneResidences >= 1 &&
    REQUIRED_TECHS.every((id) => facts.techOwned.includes(id))
  )
}
