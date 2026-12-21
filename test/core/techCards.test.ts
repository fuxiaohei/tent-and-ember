import { describe, expect, it } from 'vitest'
import {
  AGE3_TECH_SPECS,
  TECH_CARD_SLOTS,
  TECH_SPECS,
  techCardSlots,
  type TechId,
} from '@src/game/core/balance'

/** 固定随机数：只验抽样规则（抽几张、从哪来、不重复），不验顺序 */
const RAND = () => 0.5
const ids = (cards: readonly { readonly id: TechId }[]): TechId[] => cards.map((card) => card.id)

describe('商店科技卡的栏位', () => {
  it('AGE III 从十张里抽 3 张不重复，land1 / land2 没买各必占一栏，买下的不进池，池不满 3 全给', () => {
    const age3Ids: readonly string[] = AGE3_TECH_SPECS.map((tech) => tech.id)
    const owned: TechId[] = ['cabbage-head', 'wheat-ear', 'bricks']
    const fresh = techCardSlots(3, [], RAND)
    const afterBuy = techCardSlots(3, owned, RAND)
    const landOwned = techCardSlots(3, ['land1'], RAND)
    const lastTwo = techCardSlots(
      3,
      age3Ids.filter((id) => id !== 'land1' && id !== 'machinery') as TechId[],
      RAND,
    )
    expect({
      freshCount: fresh.length,
      freshUnique: new Set(ids(fresh)).size,
      freshInPool: ids(fresh).every((id) => age3Ids.includes(id)),
      landPinned: ids(fresh).includes('land1'),
      land2Pinned: ids(fresh).includes('land2'),
      landGone: ids(landOwned).includes('land1'),
      boughtLeak: ids(afterBuy).filter((id) => owned.includes(id)),
      boughtCount: afterBuy.length,
      lastCount: lastTwo.length,
      lastHasLand: ids(lastTwo).includes('land1'),
      lastRest: ids(lastTwo).filter((id) => id !== 'land1'),
    }).toEqual({
      freshCount: TECH_CARD_SLOTS,
      freshUnique: TECH_CARD_SLOTS,
      freshInPool: true,
      landPinned: true,
      land2Pinned: true,
      landGone: false,
      boughtLeak: [],
      boughtCount: TECH_CARD_SLOTS,
      lastCount: 2,
      lastHasLand: true,
      lastRest: ['machinery'],
    })
  })

  it('AGE II 仍是旧三张：全没买就三张全给，买过的不进池', () => {
    const age2Ids = TECH_SPECS.map((tech) => tech.id)
    expect({
      fresh: ids(techCardSlots(2, [], RAND)).sort(),
      afterBuy: ids(techCardSlots(2, ['corn'], RAND)).sort(),
    }).toEqual({
      fresh: [...age2Ids].sort(),
      afterBuy: ['tax', 'tree-planting'],
    })
  })
})
