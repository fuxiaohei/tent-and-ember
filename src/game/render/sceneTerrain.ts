/**
 * 地形素材层：把 `terrainField` 的分带几何挂进游戏场景，接上换季 / 昼夜 / 积雪与镜头 LOD。
 *
 * 细节分三类网格：地表（表面材质：换季淡变 + 昼夜色调 + 水面波光）、草叶 / 花头（实例材质：吃风）。
 * 镜头 LOD 是两道：缩放低于阈值整层收起（露出底下的平色填色），转镜头按带的包围球剔除。
 * 换季 / 积雪走「当前 / 换之后」两份颜色淡变，与地面 / 树同一条 settle 接；
 * 建筑 / 田地的格不撒草（`setBlocked`），变了只重建受影响的带。
 */
import { InstancedMesh, Mesh, type Node, type Scene } from 'three/webgpu'
import { uniform } from 'three/tsl'
import { tileKey, type TileCoord } from '@src/game/core/hex/coords'
import type { MapShape } from '@src/game/core/hex/mapShape'
import type { TileMap } from '@src/game/core/hex/tiles'
import type { SeasonKind } from '@src/game/core/season'
import {
  buildTerrainField,
  type TerrainField,
  type TerrainFieldBand,
  type TerrainSurfaceOf,
} from '@src/game/models/terrain/terrainField'
import { terrainTileColorsOf } from '@src/game/models/terrain/tilePalette'
import { colorOf } from '@src/game/render/terrainPalette'
import { createBladeMaterial } from '@src/game/render/bladeMaterial'
import { createTerrainSurfaceMaterial } from '@src/game/render/terrainSurfaceMaterial'
import type { SceneClock, SceneTint, SeasonBlend } from '@src/game/render/treeMaterial'

/** 镜头缩放的淡入淡出区间：低于 START 全隐，高于 END 全显（默认 1× 是开的） */
export const TERRAIN_LOD_FADE_START = 0.78
export const TERRAIN_LOD_FADE_END = 0.96

/** 淡入淡出的时间缓动（秒）：滚轮一格跳变也拉成顺滑过渡 */
const LOD_FADE_TAU = 0.12

/** 缩放 → 目标透明度：区间内平滑扫过 */
function lodTargetOf(zoom: number): number {
  const t = Math.min(1, Math.max(0, (zoom - TERRAIN_LOD_FADE_START) / (TERRAIN_LOD_FADE_END - TERRAIN_LOD_FADE_START)))
  return t * t * (3 - 2 * t)
}

/** 细节密度系数：`terrainField` 每格的草叶 / 干草 / 花按它整体放大，各地表之间的比例不变 */
const FIELD_DENSITY = 2

export interface TerrainLayerDeps {
  readonly scene: Scene
  readonly grid: MapShape
  readonly tiles: TileMap
  /** 全部地表格（含水格）：水格铺水面，陆格铺草皮与细节 */
  readonly cells: readonly TileCoord[]
  readonly seasonBlend: SeasonBlend
  readonly sceneTint: SceneTint
  readonly sceneTime: SceneClock
  /** 湖面冰封程度（0 = 水、1 = 冰）：冻上水面波光就停，与地面层共用同一份 uniform */
  readonly frozen?: Node<'float'>
}

export interface TerrainLayer {
  /** 镜头缩放变了：按区间淡入淡出，低于阈值收起细节 */
  setZoom(zoom: number): void
  /** 每帧推淡入淡出缓动：还在变返回 true（场景要重画） */
  advance(realSeconds: number): boolean
  /** 开关：关 = 整层收起，地表回平色填色（缩放 LOD 不变） */
  setEnabled(enabled: boolean): void
  /** 细节在不在显示：`advance` 要不要推时钟 */
  readonly visible: boolean
  /** 挡草的格（建筑 / 田地）：变了只重建受影响的带 */
  setBlocked(blocked: ReadonlySet<string>): void
  /** 换季：写「换之后」那份色，淡变走共享的 `seasonBlend` */
  recolorNext(season: SeasonKind): void
  /** 直切重上色（积雪逐小时变）：两份一起写当前色 */
  recolorNow(season: SeasonKind, snow: number): void
  /** 淡变收尾：把「后」按进度落成「前」（与地面 / 树同一条接） */
  settle(t: number): void
  dispose(): void
}

/** 两份颜色数组：淡完把「后」按进度落成「前」 */
interface ColorPair {
  readonly array: ArrayLike<number>
  needsUpdate: boolean
}

export function createTerrainLayer(deps: TerrainLayerDeps): TerrainLayer {
  const { scene, grid, tiles, cells, seasonBlend, sceneTint, sceneTime } = deps
  const fade = uniform(1)
  const grow = uniform(1)
  const surfaceMaterial = createTerrainSurfaceMaterial(sceneTime, sceneTint, seasonBlend, deps.frozen)
  // 地表走透明淡入（与地面填色同色系，淡过去不跳）；画在透明队列最前，云影 / 烟再叠上去
  surfaceMaterial.opacityNode = fade
  surfaceMaterial.transparent = true
  surfaceMaterial.depthWrite = false
  surfaceMaterial.forceSinglePass = true
  const bladeMaterial = createBladeMaterial(sceneTime, sceneTint, seasonBlend, grow)

  /** 挡草的格：`buildTerrainField` 拿取值函数读它，重建一带时读的都是当前这份 */
  let blocked: ReadonlySet<string> = new Set()
  /** 当前 / 换之后的季与雪量：重建一带后按它们补色 */
  let shownSeason: SeasonKind = 'spring'
  let nextSeason: SeasonKind = shownSeason
  let shownSnow = 0
  let field: TerrainField = buildTerrainField(
    cells,
    (coord) => tiles.get(coord)?.terrain,
    {
      seed: grid.seed,
      blocked: () => blocked,
      density: FIELD_DENSITY,
      palette: terrainTileColorsOf(shownSeason, false),
    },
  )
  field.recolor('now', terrainTileColorsOf(shownSeason, false), shownSnow, surfaceOf(shownSeason))
  field.recolor('next', terrainTileColorsOf(shownSeason, false), shownSnow, surfaceOf(shownSeason))

  /** 地表主体色：老纯色地板的配色（两档斑驳与季节变换都在里面），按格与季节取 */
  function surfaceOf(season: SeasonKind): TerrainSurfaceOf {
    return (cell, terrain) => colorOf(terrain, cell.col, cell.row, grid.seed, season)
  }

  interface BandMeshes {
    readonly surface: Mesh
    readonly blades: InstancedMesh
    readonly heads: InstancedMesh
    readonly bladeBase: number
    readonly flowerCount: number
  }
  let visible = false
  let enabled = true
  let zoomLevel = 0
  let currentFade = 0
  let targetFade = 0
  let fadeReady = false
  let meshes: BandMeshes[] = field.bands.map(mountBand)

  /** 花季：春天五成、夏天全开、秋冬不开（花排在实例末尾，只改 count） */
  const SEASON_BLOOM: Record<SeasonKind, number> = { spring: 0.5, summer: 1, autumn: 0, winter: 0 }
  function applyBloom(season: SeasonKind): void {
    const bloom = SEASON_BLOOM[season]
    for (const band of meshes) {
      const open = Math.round(band.flowerCount * bloom)
      band.blades.count = band.bladeBase + open
      band.heads.count = open
    }
  }
  applyBloom(shownSeason)

  /** 显隐落到三类网格上 */
  function setVisible(next: boolean): void {
    if (next === visible) return
    visible = next
    for (const band of meshes) {
      band.surface.visible = next
      band.blades.visible = next
      band.heads.visible = next
    }
  }

  /** 把当前淡入值落到 uniform 与显隐上 */
  function applyFade(): void {
    fade.value = currentFade
    grow.value = currentFade
    setVisible(enabled && currentFade > 0.001)
  }

  /** 缩放 / 开关变了：算目标淡入值；首次直接落定，之后交给 advance 缓动 */
  const refreshTarget = (): void => {
    targetFade = enabled ? lodTargetOf(zoomLevel) : 0
    if (!fadeReady) {
      fadeReady = true
      currentFade = targetFade
      applyFade()
    }
  }
  refreshTarget()

  /** 一带三类网格：实例矩阵一次拷进去，包围球已按整带给好 */
  function mountBand(band: TerrainFieldBand): BandMeshes {
    const surface = new Mesh(band.geometry, surfaceMaterial)
    surface.renderOrder = -1
    const blades = new InstancedMesh(band.blades.geometry, bladeMaterial, band.blades.count)
    blades.instanceMatrix.array.set(band.blades.matrices)
    const heads = new InstancedMesh(band.heads.geometry, bladeMaterial, band.heads.count)
    heads.instanceMatrix.array.set(band.heads.matrices)
    for (const mesh of [surface, blades, heads]) {
      mesh.visible = visible
      scene.add(mesh)
    }
    return { surface, blades, heads, bladeBase: band.bladeBase, flowerCount: band.flowerCount }
  }

  const unmountBand = (band: BandMeshes): void => {
    scene.remove(band.surface, band.blades, band.heads)
    band.blades.dispose()
    band.heads.dispose()
  }

  return {
    setZoom(zoom: number): void {
      zoomLevel = zoom
      refreshTarget()
    },
    advance(realSeconds: number): boolean {
      if (!fadeReady || currentFade === targetFade) return false
      if (Math.abs(targetFade - currentFade) < 0.002) {
        currentFade = targetFade
        applyFade()
        return false
      }
      const t = realSeconds > 0 ? 1 - Math.exp(-realSeconds / LOD_FADE_TAU) : 0
      currentFade += (targetFade - currentFade) * t
      applyFade()
      return true
    },
    setEnabled(next: boolean): void {
      enabled = next
      refreshTarget()
    },
    get visible(): boolean {
      return visible
    },
    setBlocked(next: ReadonlySet<string>): void {
      // 前后差集里有格才动：换的只是它所在的那一带，其余不重建
      const affected = new Set<number>()
      for (const key of next) if (!blocked.has(key)) affected.add(bandOfKey(key))
      for (const key of blocked) if (!next.has(key)) affected.add(bandOfKey(key))
      if (affected.size === 0) return
      blocked = next
      for (const index of affected) {
        if (index < 0 || index >= meshes.length) continue
        unmountBand(meshes[index]!)
        meshes[index] = mountBand(field.rebuildBand(index))
      }
      // 新带的颜色是占位色：两份各按当前 / 换之后的季与雪量补上
      field.recolor('now', terrainTileColorsOf(shownSeason, false), shownSnow, surfaceOf(shownSeason))
      field.recolor('next', terrainTileColorsOf(nextSeason, false), shownSnow, surfaceOf(nextSeason))
      applyBloom(nextSeason)
    },
    recolorNext(season: SeasonKind): void {
      nextSeason = season
      field.recolor('next', terrainTileColorsOf(season, false), shownSnow, surfaceOf(season))
      applyBloom(season)
    },
    recolorNow(season: SeasonKind, snow: number): void {
      shownSeason = season
      nextSeason = season
      shownSnow = snow
      const palette = terrainTileColorsOf(season, false)
      field.recolor('now', palette, snow, surfaceOf(season))
      field.recolor('next', palette, snow, surfaceOf(season))
      applyBloom(season)
    },
    settle(t: number): void {
      const settlePair = (now: ColorPair, next: ColorPair): void => {
        const a = now.array as Float32Array
        const b = next.array as Float32Array
        for (let index = 0; index < a.length; index++) {
          a[index] += (b[index]! - a[index]!) * t
        }
        now.needsUpdate = true
      }
      for (const band of field.bands) {
        settlePair(
          band.geometry.getAttribute('color') as unknown as ColorPair,
          band.geometry.getAttribute('colorNext') as unknown as ColorPair,
        )
        settlePair(band.blades.colorsNow, band.blades.colorsNext)
        settlePair(band.heads.colorsNow, band.heads.colorsNext)
      }
      if (t >= 1) shownSeason = nextSeason
    },
    dispose(): void {
      for (const band of meshes) unmountBand(band)
      meshes = []
      for (const band of field.bands) {
        band.geometry.dispose()
        band.blades.geometry.dispose()
        band.heads.geometry.dispose()
      }
      surfaceMaterial.dispose()
      bladeMaterial.dispose()
    },
  }

  /** 键（`col,row`）落在哪一带：`setBlocked` 按它找要重建的带 */
  function bandOfKey(key: string): number {
    const [col, row] = key.split(',').map(Number)
    return field.bandIndexOf({ col: col!, row: row! })
  }
}

/** 挡草的格：建筑 / 田地占的格 */
export function blockedKeysOf(
  sites: readonly { readonly coord: TileCoord }[],
  fields: readonly { readonly coord: TileCoord }[],
): ReadonlySet<string> {
  const keys = new Set<string>()
  for (const site of sites) keys.add(tileKey(site.coord))
  for (const field of fields) keys.add(tileKey(field.coord))
  return keys
}
