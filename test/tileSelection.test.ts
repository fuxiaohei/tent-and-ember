import { describe, expect, it } from 'vitest'
import { nextSelectedTile } from '@src/game/core/hex/tileSelection'

describe('地块选中', () => {
  it('点同一格收起，点别的格换过去，点空白保持原样', () => {
    const tile = { col: 3, row: 4 }
    const other = { col: 5, row: 8 }

    expect(nextSelectedTile(null, tile)).toEqual(tile)
    expect(nextSelectedTile(tile, other)).toEqual(other)
    // 同坐标的不同对象也算同一格
    expect(nextSelectedTile(tile, { col: 3, row: 4 })).toBeNull()
    // 空白不改变当前选中：面板不会因为点背景消失
    expect(nextSelectedTile(tile, null)).toBe(tile)
    expect(nextSelectedTile(null, null)).toBeNull()
  })
})
