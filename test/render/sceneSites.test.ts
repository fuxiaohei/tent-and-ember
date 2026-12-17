import { describe, expect, it, vi } from 'vitest'
import { Scene } from 'three/webgpu'
import { uniform } from 'three/tsl'
import type { TileCoord, TileFrame } from '@src/game/core/hex/coords'
import { BUILDINGS } from '@src/game/models/buildings/registry'
import type { TreeItem } from '@src/game/models/types'
import type { SiteOnIsland } from '@src/game/render/hexGridScene'
import { createSiteLayer } from '@src/game/render/sceneSites'
import type { YardTrees } from '@src/game/render/sceneProps'
import { createSceneTint } from '@src/game/render/treeMaterial'

// 光晕贴图要 canvas：给一份够建 CanvasTexture 的假画布
vi.stubGlobal('document', {
  createElement: (): unknown => ({
    width: 0,
    height: 0,
    getContext: () => ({
      fillStyle: '',
      createRadialGradient: () => ({ addColorStop: () => undefined }),
      fillRect: () => undefined,
    }),
  }),
})

const FRAME: TileFrame = { cols: 32, rows: 40 }
const TREES_PER_SITE = BUILDINGS.residence.finished().trees.length

/** 2×2 里第 `region` 块的所有格子 */
function quadrant(region: number): TileCoord[] {
  const colFrom = region % 2 === 0 ? 0 : 16
  const rowFrom = region >= 2 ? 20 : 0
  const cells: TileCoord[] = []
  for (let col = colFrom; col < colFrom + 16; col++) {
    for (let row = rowFrom; row < rowFrom + 20; row++) cells.push({ col, row })
  }
  return cells
}

function sitesAt(coords: readonly TileCoord[]): SiteOnIsland[] {
  return coords.map((coord) => ({
    coord,
    building: 'residence',
    stage: 'finished',
    progress: 1,
    working: false,
    paused: false,
    workNow: false,
  }))
}

/**
 * 老存档 108 座在最右下、42 座在右上；新存档 138 座在右上、12 座在最右下。
 * 换存档时旧工地还挂着，座数临时翻一倍；区域号要按同步完的座数算，右下那片才不会既不被重建、旧批也不拆。
 */
const oldSites = sitesAt([...quadrant(3).slice(0, 108), ...quadrant(1).slice(0, 42)])
const newSites = sitesAt([...quadrant(1).slice(42, 180), ...quadrant(3).slice(108, 120)])

describe('工地层', () => {
  it('会话内换一份同样多座的大存档：院树按新名单重画，不留下旧批', () => {
    const scene = new Scene()
    /** 画出来的院树批：拆掉的从表里摘掉，剩下的就是场景里还在的树 */
    const yards = new Map<YardTrees, readonly TreeItem[]>()
    const layer = createSiteLayer({
      scene,
      sceneTime: uniform(0),
      sceneTint: createSceneTint(),
      frame: FRAME,
      pixelsPerUnit: () => 64,
      drawYardTrees: (trees) => {
        const yard = { trees } as unknown as YardTrees
        yards.set(yard, trees)
        return yard
      },
      dropYardTrees: (yard) => {
        yards.delete(yard)
      },
    })
    const treeCount = (): number =>
      [...yards.values()].reduce((sum, trees) => sum + trees.length, 0)

    layer.applySites(oldSites)
    expect(treeCount()).toBe(oldSites.length * TREES_PER_SITE)

    layer.applySites(newSites)
    expect(treeCount()).toBe(newSites.length * TREES_PER_SITE)
    layer.dispose()
  })
})
