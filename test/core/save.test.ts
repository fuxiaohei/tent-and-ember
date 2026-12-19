import { describe, expect, it } from 'vitest'
import {
  SAVE_VERSION,
  manualSlotFor,
  savedMapSizeOf,
  parseLoadSlot,
  parseSave,
  serializeSave,
  type GameSave,
} from '@src/game/core/save'
import { EMPTY_RESOURCES, FLAT_TRENDS } from '@src/game/core/resources'
import type { ChronicleState } from '@src/game/world/schema'

function fixtureSave(): GameSave {
  return {
    version: SAVE_VERSION,
    seed: 20261113,
    name: 'Test Hollow',
    seconds: 3600,
    props: { trees: [], rocks: [] },
    cleared: [7, 42],
    fish: [['3,4', { cap: 100, current: 80, since: 0 }]],
    sites: [],
    roads: [],
    harvests: [],
    plantations: [],
    smokehouses: [{ coord: { col: 1, row: 2 }, rawWood: 3, rawFish: 4, stored: 5, progress: 0.25, lastAt: 120 }],
    storage: { camp: EMPTY_RESOURCES, warehouses: [], trends: FLAT_TRENDS },
    carts: [],
    consumption: {
      lastMealAt: 0,
      last: { at: 0, food: 0, fish: 0, smokedFish: 0, wood: 0, unfed: 0, cold: 0 },
    },
    mealChoices: ['food', 'fish'],
    villagers: [],
    terrain: 'standard',
  }
}

describe('存档里的科技', () => {
  it('tech 可缺省 / 为 null，owned 与 lastTaxAt 类型要对；旧 tax 字段照样认', () => {
    const save = fixtureSave()
    const broken = (patch: Record<string, unknown>): string => JSON.stringify({ ...save, ...patch })
    expect({
      missing: parseSave(serializeSave(save)) !== null,
      nulled: parseSave(serializeSave({ ...save, tech: null }))?.tech,
      kept: parseSave(serializeSave({ ...save, tech: { owned: ['tax'], lastTaxAt: 43200 } }))?.tech,
      legacy: parseSave(serializeSave({ ...save, tax: { lastTaxAt: 43200 } }))?.tax,
      badOwned: parseSave(broken({ tech: { owned: 'tax', lastTaxAt: 43200 } })),
      badTime: parseSave(broken({ tech: { owned: ['tax'], lastTaxAt: 'noon' } })),
    }).toEqual({
      missing: true,
      nulled: null,
      kept: { owned: ['tax'], lastTaxAt: 43200 },
      legacy: { lastTaxAt: 43200 },
      badOwned: null,
      badTime: null,
    })
  })
})

describe('存档里的植树', () => {
  it('plantings 可缺省，必须是数组；坏值当坏档', () => {
    const save = fixtureSave()
    const broken = (patch: Record<string, unknown>): string => JSON.stringify({ ...save, ...patch })
    expect({
      missing: parseSave(serializeSave(save)) !== null,
      array: parseSave(serializeSave({ ...save, plantings: [] }))?.plantings,
      bad: parseSave(broken({ plantings: 'none' })),
    }).toEqual({ missing: true, array: [], bad: null })
  })
})

describe('存档里的熏鱼坊', () => {
  it('smokehouses 可缺省，必须是数组；坏值当坏档', () => {
    const save = fixtureSave()
    const broken = (patch: Record<string, unknown>): string => JSON.stringify({ ...save, ...patch })
    expect({
      missing: parseSave(serializeSave({ ...save, smokehouses: undefined })) !== null,
      kept: parseSave(serializeSave(save))?.smokehouses,
      bad: parseSave(broken({ smokehouses: 'none' })),
    }).toEqual({ missing: true, kept: save.smokehouses, bad: null })
  })
})

describe('存档里的口粮选择', () => {
  it('mealChoices 可缺省，必须是数组；坏值当坏档', () => {
    const save = fixtureSave()
    const broken = (patch: Record<string, unknown>): string => JSON.stringify({ ...save, ...patch })
    expect({
      missing: parseSave(serializeSave({ ...save, mealChoices: undefined }))?.mealChoices,
      kept: parseSave(serializeSave(save))?.mealChoices,
      bad: parseSave(broken({ mealChoices: 'food' })),
    }).toEqual({ missing: undefined, kept: ['food', 'fish'], bad: null })
  })
})

describe('存档里的地形档', () => {
  it('认新字段；缺省与非法值回标准', () => {
    const save = fixtureSave()
    expect(parseSave(serializeSave({ ...save, terrain: 'lake' }))?.terrain).toBe('lake')
    // 坏档是故意的：补丁走宽松类型，模拟磁盘上真坏的数据
    const without = JSON.parse(serializeSave(save)) as Record<string, unknown>
    delete without.terrain
    expect(parseSave(JSON.stringify(without))?.terrain).toBe('standard')
    expect(parseSave(JSON.stringify({ ...save, terrain: 'bogus' }))?.terrain).toBe('standard')
    expect(parseSave(JSON.stringify({ ...save, terrain: 7 }))?.terrain).toBe('standard')
  })
})

describe('存档里的地图尺寸', () => {
  it('mapSize 可选且只认 small / medium；缺省时按旧 frame 识别，再缺省 medium', () => {
    const save = fixtureSave()
    const broken = (patch: Record<string, unknown>): string => JSON.stringify({ ...save, ...patch })
    expect({
      kept: parseSave(serializeSave({ ...save, mapSize: 'small' }))?.mapSize,
      medium: parseSave(serializeSave({ ...save, mapSize: 'medium' }))?.mapSize,
      bad: parseSave(broken({ mapSize: 'large' })),
      missingDefaultsMedium: savedMapSizeOf(save),
      legacyFrameMedium: savedMapSizeOf({ frame: { cols: 64, rows: 80 } }),
      legacySmall: savedMapSizeOf({ frame: { cols: 48, rows: 60 } }),
      explicitWins: savedMapSizeOf({ mapSize: 'small', frame: { cols: 64, rows: 80 } }),
    }).toEqual({
      kept: 'small',
      medium: 'medium',
      bad: null,
      missingDefaultsMedium: 'medium',
      legacyFrameMedium: 'medium',
      legacySmall: 'small',
      explicitWins: 'small',
    })
  })
})

describe('存档格式', () => {
  it('?load= 只认 manual / auto,别的值与空值当没传', () => {
    expect(parseLoadSlot('manual')).toBe('manual')
    expect(parseLoadSlot('auto')).toBe('auto')
    expect(parseLoadSlot('MANUAL')).toBeNull()
    expect(parseLoadSlot('x')).toBeNull()
    expect(parseLoadSlot('')).toBeNull()
    expect(parseLoadSlot(null)).toBeNull()
  })

  it('存档格式：JSON 往返原样、镇志建镇字段可缺省但类型校验，坏版本 / 截断 / 缺字段当空槽', () => {
    {
      const save = fixtureSave()
      expect(parseSave(serializeSave(save))).toEqual(save)
    }
    {
      const save = fixtureSave()
      const broken = (patch: Record<string, unknown>): string => JSON.stringify({ ...save, ...patch })
      const legacy = {
        milestones: [],
        deliveries: 0,
        trades: 0,
        incidentAt: null,
        festivals: 0,
        petitions: 0,
        orders: 0,
        events: [],
        departures: 0,
      } as unknown as ChronicleState
      expect({
        missing: parseSave(serializeSave({ ...save, chronicle: legacy })) !== null,
        nulled: parseSave(
          serializeSave({ ...save, chronicle: { ...legacy, tradeValue: 0, foundedAt: null } }),
        )?.chronicle,
        badTrade: parseSave(broken({ chronicle: { ...legacy, tradeValue: 'coins', foundedAt: null } })),
        badFounded: parseSave(broken({ chronicle: { ...legacy, tradeValue: 0, foundedAt: 'day 1' } })),
      }).toEqual({
        missing: true,
        nulled: { ...legacy, tradeValue: 0, foundedAt: null },
        badTrade: null,
        badFounded: null,
      })
    }
    {
      const save = fixtureSave()
      const raw = serializeSave(save)
      // 坏档是故意的：补丁走宽松类型，模拟磁盘上真坏的数据
      const broken = (patch: Record<string, unknown>): string => JSON.stringify({ ...save, ...patch })
      expect(parseSave(broken({ version: 999 }))).toBeNull()
      expect(parseSave(raw.slice(0, 40))).toBeNull()
      expect(parseSave('{}')).toBeNull()
      expect(parseSave(broken({ storage: undefined }))).toBeNull()
      expect(parseSave(broken({ name: 7 }))).toBeNull()
    }
  })

})

describe('存档槽', () => {
  it('?load= 认三个槽名，别的当没有；手动档按 seed 归槽，同 seed 覆盖、空槽优先、都占着覆盖更早的', () => {
    expect(['manual', 'manual2', 'auto', 'MANUAL', 'x', null].map(parseLoadSlot)).toEqual([
      'manual',
      'manual2',
      'auto',
      null,
      null,
      null,
    ])
    const held = (seed: number, seconds: number) => ({ ...fixtureSave(), seed, seconds })
    expect({
      sameFirst: manualSlotFor(held(1, 5), held(1, 99), null),
      sameSecond: manualSlotFor(held(2, 5), held(1, 99), held(2, 88)),
      firstEmpty: manualSlotFor(held(3, 5), null, held(2, 88)),
      secondEmpty: manualSlotFor(held(3, 5), held(1, 99), null),
      bothEmpty: manualSlotFor(held(3, 5), null, null),
      replaceOlder: manualSlotFor(held(3, 5), held(1, 100), held(2, 40)),
      replaceOlderFlip: manualSlotFor(held(3, 5), held(1, 40), held(2, 100)),
    }).toEqual({
      sameFirst: 'manual',
      sameSecond: 'manual2',
      firstEmpty: 'manual',
      secondEmpty: 'manual2',
      bothEmpty: 'manual',
      replaceOlder: 'manual2',
      replaceOlderFlip: 'manual',
    })
  })
})
