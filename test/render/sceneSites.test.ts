import { describe, expect, it, vi } from 'vitest'
import { Mesh, Scene } from 'three/webgpu'
import { uniform } from 'three/tsl'
import { tileKey, type TileCoord, type TileFrame } from '@src/game/core/hex/coords'
import { BUILDINGS } from '@src/game/models/buildings/registry'
import type { TreeItem } from '@src/game/models/types'
import type { SiteOnIsland } from '@src/game/render/hexGridScene'
import { createSiteLayer, type SiteLayer } from '@src/game/render/sceneSites'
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

const SITE: TileCoord = { col: 3, row: 5 }

/** 一座工地：格子固定，建筑 / 阶段 / 进度按参数给；`working` 是不是已动工 */
function siteAt(
  building: SiteOnIsland['building'],
  stage: SiteOnIsland['stage'],
  progress: number,
  working = true,
): SiteOnIsland[] {
  return [{ coord: SITE, building, stage, progress, working, paused: false, workNow: true }]
}

/** 挂骨架的用例：院树桩只回一对空网格（树骨会摘挂 body / shadow） */
function createRigTestLayer(scene: Scene): SiteLayer {
  return createSiteLayer({
    scene,
    sceneTime: uniform(0),
    sceneTint: createSceneTint(),
    frame: FRAME,
    pixelsPerUnit: () => 64,
    drawYardTrees: () => ({ body: new Mesh(), shadow: new Mesh() }) as unknown as YardTrees,
    dropYardTrees: () => undefined,
  })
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

  it('施工工地接施工骨架：进度跟世界走、阶段换了不重挂；进度变了这一趟算有变', () => {
    const layer = createRigTestLayer(new Scene())
    layer.applySites(siteAt('residence', 'foundation', 0.25))
    const rig = layer.siteViews.get(tileKey(SITE))?.rig
    expect(rig?.progress).toBe(0.25)

    // 阶段换了不重挂：地基段 / 建造段是同一副骨架的两个半程，动画接着走
    layer.applySites(siteAt('residence', 'construction', 0.6))
    expect(layer.siteViews.get(tileKey(SITE))?.rig).toBe(rig)
    expect(rig?.progress).toBe(0.6)

    // 进度变了但几何没重挂：这一趟要算有变，场景才会重画
    expect(layer.applySites(siteAt('residence', 'construction', 0.75))).toBe(true)
    expect(rig?.progress).toBe(0.75)
    layer.dispose()
  })

  it('没登记施工动画的建筑工地不接骨架，维持静态两档', () => {
    const layer = createRigTestLayer(new Scene())
    layer.applySites(siteAt('caravan-post', 'construction', 0.4))
    expect(layer.siteViews.get(tileKey(SITE))?.rig).toBeNull()
    layer.dispose()
  })

  it('等人到岗的工地顶着静态地基（进度 0 的骨架是空的），动工后让位给动画', () => {
    const layer = createRigTestLayer(new Scene())
    layer.applySites(siteAt('residence', 'foundation', 0, false))
    const view = layer.siteViews.get(tileKey(SITE))
    expect(view?.rig).not.toBeNull()
    expect(view?.fallback?.visible).toBe(true)

    expect(layer.applySites(siteAt('residence', 'foundation', 0.1, true))).toBe(true)
    expect(view?.fallback?.visible).toBe(false)
    expect(view?.rig?.progress).toBe(0.1)
    layer.dispose()
  })
})
