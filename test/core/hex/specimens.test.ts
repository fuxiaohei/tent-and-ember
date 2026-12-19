import { describe, expect, it } from 'vitest'
import { ROCKS_PER_TILE, TREES_PER_TILE } from '@src/game/core/balance'
import { buildAssetGroups, buildGroundSpecimens, type GroundSpecimen } from '@src/game/core/hex/specimens'

const byId = (specimens: readonly GroundSpecimen[], id: GroundSpecimen['id']): GroundSpecimen =>
  specimens.find((specimen) => specimen.id === id)!

describe('地面素材样张', () => {
  it('六张样张：树林 / 石滩 / 矿点数量与位置，每次生成一致', () => {
    const specimens = buildGroundSpecimens()
    expect(specimens.map((specimen) => specimen.id)).toEqual([
      'dense-forest',
      'sparse-forest',
      'many-stones',
      'few-stones',
      'clay',
      'iron-ore',
    ])

    const dense = byId(specimens, 'dense-forest')
    expect(dense.terrain).toBe('forest')
    expect(dense.trees.length).toBeGreaterThanOrEqual(TREES_PER_TILE.dense[0])
    expect(dense.trees.length).toBeLessThanOrEqual(TREES_PER_TILE.dense[1])
    expect(dense.rocks).toEqual([])

    const sparse = byId(specimens, 'sparse-forest')
    expect(sparse.terrain).toBe('grass')
    expect(sparse.trees.length).toBeGreaterThanOrEqual(TREES_PER_TILE.sparse[0])
    expect(sparse.trees.length).toBeLessThanOrEqual(TREES_PER_TILE.sparse[1])
    expect(sparse.rocks).toEqual([])

    const many = byId(specimens, 'many-stones')
    expect(many.terrain).toBe('rocky')
    expect(many.trees).toEqual([])
    expect(many.rocks).toHaveLength(ROCKS_PER_TILE.rocky![1])

    const few = byId(specimens, 'few-stones')
    expect(few.terrain).toBe('gravel')
    expect(few.trees).toEqual([])
    expect(few.rocks).toHaveLength(ROCKS_PER_TILE.gravel![1])

    const clay = byId(specimens, 'clay')
    expect(clay.terrain).toBe('meadow')
    expect(clay.trees).toEqual([])
    expect(clay.rocks).toEqual([])
    expect(clay.deposits.map((deposit) => deposit.kind)).toEqual(['clay'])

    const iron = byId(specimens, 'iron-ore')
    expect(iron.terrain).toBe('gravel')
    expect(iron.trees).toEqual([])
    expect(iron.rocks).toEqual([])
    expect(iron.deposits.map((deposit) => deposit.kind)).toEqual(['iron-ore'])

    // 样张的坐标已经平移到格心：所有树 / 石头都在中心附近
    for (const specimen of specimens) {
      for (const item of [...specimen.trees, ...specimen.rocks, ...specimen.deposits]) {
        expect(Math.hypot(item.x, item.z)).toBeLessThan(1)
      }
    }

    // 同一份样张每次生成完全一致；整张素材表的 id 全局唯一
    expect(buildGroundSpecimens()).toEqual(buildGroundSpecimens())
    const ids = buildAssetGroups().flatMap((group) =>
      group.specimens.map((specimen) => specimen.id),
    )
    expect({
      unique: new Set(ids).size === ids.length,
      duplicates: [...new Set(ids.filter((id, index) => ids.indexOf(id) !== index))],
    }).toEqual({ unique: true, duplicates: [] })
  })
})

describe('建筑样张的施工动画档', () => {
  it('除商队驿站外的建筑各带一条施工动画，动画不再单列成样张', () => {
    const buildings = buildAssetGroups().find((group) => group.id === 'buildings')!.specimens
    const animated = buildings.flatMap((specimen) =>
      specimen.kind === 'building' && specimen.animation !== undefined
        ? [[specimen.id, specimen.animation] as const]
        : [],
    )
    expect(animated).toEqual([
      ['base-camp', 'base-camp-build'],
      ['grand-camp', 'grand-camp-build'],
      ['great-camp', 'great-camp-build'],
      ['lumber-camp', 'lumber-camp-build'],
      ['timber-camp', 'timber-camp-build'],
      ['sawmill', 'sawmill-build'],
      ['warehouse', 'warehouse-build'],
      ['market', 'market-build'],
      ['migrant-camp', 'migrant-camp-build'],
      ['festival-center', 'festival-center-build'],
      ['quarry', 'quarry-build'],
      ['stone-yard', 'stone-yard-build'],
      ['clay-pit', 'clay-pit-build'],
      ['brick-kiln', 'brick-kiln-build'],
      ['iron-mine', 'iron-mine-build'],
      ['workshop', 'workshop-build'],
      ['fishery', 'fishery-build'],
      ['smokehouse', 'smokehouse-build'],
      ['plantation', 'plantation-build'],
      ['residence', 'residence-build'],
      ['stone-residence', 'stone-residence-build'],
      ['tavern', 'tavern-build'],
      ['ranch', 'ranch-build'],
      ['loom', 'loom-build'],
    ])
  })
})
