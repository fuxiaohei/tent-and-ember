import { describe, expect, it } from 'vitest'
import { DEFAULT_STOCK } from '@src/game/core/balance'
import {
  EMPTY_RESOURCES,
  addStock,
  kindsTable,
  resourceStockOf,
} from '@src/game/core/resources'

describe('镇上库存', () => {
  it('addStock 逐项相加；两份空库存相加还是空', () => {
    expect({
      sum: addStock(kindsTable(() => 2), kindsTable((kind) => (kind === 'coin' ? 5 : 1))),
      zero: addStock(EMPTY_RESOURCES, EMPTY_RESOURCES),
    }).toEqual({
      sum: kindsTable((kind) => (kind === 'coin' ? 7 : 3)),
      zero: EMPTY_RESOURCES,
    })
  })

  it('resourceStockOf：非负整数把 8 种全设成它（0 算合法），其余输入回落开局库存', () => {
    expect({
      all300: resourceStockOf('300'),
      zero: resourceStockOf('0'),
      negative: resourceStockOf('-1'),
      decimal: resourceStockOf('1.5'),
      text: resourceStockOf('abc'),
      empty: resourceStockOf(''),
      missing: resourceStockOf(null),
      unsafe: resourceStockOf('9007199254740993'),
    }).toEqual({
      all300: kindsTable(() => 300),
      zero: kindsTable(() => 0),
      negative: DEFAULT_STOCK,
      decimal: DEFAULT_STOCK,
      text: DEFAULT_STOCK,
      missing: DEFAULT_STOCK,
      empty: DEFAULT_STOCK,
      unsafe: DEFAULT_STOCK,
    })
  })
})
