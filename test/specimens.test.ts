import { describe, expect, it } from 'vitest'
import {
  buildAssetGroups,
  buildGroundSpecimens,
  type GroundSpecimen,
} from '@src/game/core/hex/specimens'

const byId = (specimens: readonly GroundSpecimen[], id: GroundSpecimen['id']): GroundSpecimen =>
  specimens.find((specimen) => specimen.id === id)!

describe('地面素材样张', () => {
  it('四张：两种树林与两种石滩，数量落在展示区间', () => {
    const specimens = buildGroundSpecimens()
    expect(specimens.map((specimen) => specimen.id)).toEqual([
      'dense-forest',
      'sparse-forest',
      'many-stones',
      'few-stones',
    ])

    const dense = byId(specimens, 'dense-forest')
    expect(dense.terrain).toBe('forest')
    expect(dense.trees.length).toBeGreaterThanOrEqual(3)
    expect(dense.trees.length).toBeLessThanOrEqual(5)
    expect(dense.rocks).toEqual([])

    const sparse = byId(specimens, 'sparse-forest')
    expect(sparse.terrain).toBe('grass')
    expect(sparse.trees.length).toBeGreaterThanOrEqual(2)
    expect(sparse.trees.length).toBeLessThanOrEqual(3)
    expect(sparse.rocks).toEqual([])

    const many = byId(specimens, 'many-stones')
    expect(many.terrain).toBe('rocky')
    expect(many.trees).toEqual([])
    expect(many.rocks.length).toBe(4)

    const few = byId(specimens, 'few-stones')
    expect(few.terrain).toBe('gravel')
    expect(few.trees).toEqual([])
    expect(few.rocks.length).toBe(2)

    // 样张的坐标已经平移到格心：所有树 / 石头都在中心附近
    for (const specimen of specimens) {
      for (const item of [...specimen.trees, ...specimen.rocks]) {
        expect(Math.hypot(item.x, item.z)).toBeLessThan(1)
      }
    }
  })

  it('同一份样张每次生成完全一致', () => {
    expect(buildGroundSpecimens()).toEqual(buildGroundSpecimens())
  })

  it('素材分组只有「地面资源」一组，条目就是四张样张', () => {
    const groups = buildAssetGroups()
    expect(groups.map((group) => group.id)).toEqual(['resources'])
    expect(groups[0]!.specimens).toEqual(buildGroundSpecimens())
  })
})
