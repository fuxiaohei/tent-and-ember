import { describe, expect, it } from 'vitest'
import { TRAIT_MATCH_BONUS } from '@src/game/core/balance'
import type { BuildWorker } from '@src/game/core/construction'
import { efficiencyOf, workerFactor } from '@src/game/core/efficiency'
import type { TileCoord } from '@src/game/core/hex/coords'
import { traitMatches, traitOf, type Villager } from '@src/game/core/villagers'

const HOME: TileCoord = { col: 1, row: 1 }

/** 一定对口伐木场 / 一定不对口的种子：扫固定的前 200 个 */
const seeds = Array.from({ length: 200 }, (_, index) => index + 1)
const matched = seeds.filter((seed) => traitMatches(traitOf(seed), 'lumber-camp'))
const plain = seeds.filter((seed) => !traitMatches(traitOf(seed), 'lumber-camp'))

const villager = (id: number, seed: number): Villager => ({
  id,
  name: `V${id}`,
  seed,
  mood: 60,
  home: HOME,
  workplace: null,
})

const worker = (id: number, arriveAt: number): BuildWorker => ({ id, arriveAt })

describe('效率', () => {
  it('空岗与全组在途都交 0；缺员按满编摊（1 人干 2 人岗是半速），对口 ×1.25、不对口 1，没到岗的不计入', () => {
    const axer = villager(1, matched[0]!)
    const other = villager(2, plain[0]!)
    expect({
      empty: efficiencyOf('lumber-camp', [], [axer], 10),
      enRoute: efficiencyOf('lumber-camp', [worker(1, 50)], [axer], 10),
      matched: efficiencyOf('lumber-camp', [worker(1, 0)], [axer], 10),
      plain: efficiencyOf('lumber-camp', [worker(2, 0)], [other], 10),
      mixed: efficiencyOf('lumber-camp', [worker(1, 0), worker(2, 0)], [axer, other], 10),
      // 只有斧手到岗：没到岗的不计入系数和，分母照旧是满编 2
      halfArrived: efficiencyOf('lumber-camp', [worker(1, 0), worker(2, 50)], [axer, other], 10),
      factor: workerFactor('lumber-camp', axer),
    }).toEqual({
      empty: 0,
      enRoute: 0,
      matched: TRAIT_MATCH_BONUS / 2,
      plain: 0.5,
      mixed: (1 + TRAIT_MATCH_BONUS) / 2,
      halfArrived: TRAIT_MATCH_BONUS / 2,
      factor: TRAIT_MATCH_BONUS,
    })
  })
})
