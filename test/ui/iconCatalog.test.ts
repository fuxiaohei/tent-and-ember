import { describe, expect, it } from 'vitest'
import { ICON_ENTRIES } from '@src/ui/iconCatalog'
import * as icons from '@src/ui/icons'

describe('图标分桶', () => {
  it('每个图标导出正好落在一档里，且都拿得到组件', () => {
    const entries = Object.values(ICON_ENTRIES).flatMap((list) => list)
    expect(entries.map((entry) => `Icon${entry.name}`).sort()).toEqual(Object.keys(icons).sort())
    expect(entries.every((entry) => typeof entry.Icon === 'function')).toBe(true)
  })
})
