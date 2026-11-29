import { describe, expect, it } from 'vitest'
import { isFrozenSeason, isFrozenTile, SEASON_ORDER } from '@src/game/core/season'

describe('季节规则', () => {
  it('只有冬天冻水：湖与深水冻住，陆地不冻', () => {
    expect(SEASON_ORDER.filter(isFrozenSeason)).toEqual(['winter'])
    for (const season of SEASON_ORDER) {
      const frozen = isFrozenSeason(season)
      expect(isFrozenTile('lake', season)).toBe(frozen)
      expect(isFrozenTile('deeplake', season)).toBe(frozen)
      expect(isFrozenTile('grass', season)).toBe(false)
      expect(isFrozenTile('forest', season)).toBe(false)
    }
  })
})
