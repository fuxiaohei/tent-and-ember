/**
 * 放置虚影与服务范围：虚影染绿 / 红，范围是屏幕等宽的虚线面。
 */
import {
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Mesh,
  MeshBasicMaterial,
  type Scene,
} from 'three/webgpu'
import { tileCenter, tileKey, type TileCoord } from '@src/game/core/hex/coords'
import {
  coverageRadiusOf,
  facingAt,
  facingYaw,
  type PlaceableBuilding,
} from '@src/game/core/construction'
import { coverageCells } from '@src/game/core/hex/coverage'
import type { TileMap } from '@src/game/core/hex/tiles'
import { BUILDINGS } from '@src/game/models/buildings/registry'
import { buildCoverageOutline } from '@src/game/render/coverageOutline'
import type { BuildMode } from '@src/game/render/hexGridScene'
import type { SiteMount } from '@src/game/render/sceneSites'

/** 建造虚影：能落绿、不能落红；白天的原色也压一点透明 */
const GHOST_OK_COLOR = '#8fc46a'
const GHOST_BLOCKED_COLOR = '#d97a6c'
const GHOST_OPACITY = 0.62
/** 服务范围虚线的颜色：放置与选中同一套 */
const COVERAGE_COLOR = '#7d8c76'
/** 范围虚线：条宽 / 段长 / 间隔按屏幕像素定，缩放时屏幕上的粗细不变 */
const COVERAGE_BAND_PX = 2
const COVERAGE_DASH_PX = 6
const COVERAGE_GAP_PX = 5
/** 虚线压在网格线之上、选中描边之下 */
const COVERAGE_Y = 0.02

export interface PlacementLayerDeps {
  readonly scene: Scene
  /** 屏幕像素 → 世界单位 */
  readonly bandWorld: (bandPx: number) => number
  readonly tiles: TileMap
  readonly render: () => void
  /** 当前选中格 */
  readonly getSelected: () => TileCoord | null
  /** 当前缩放：范围缓存的身份里带它 */
  readonly getZoom: () => number
  readonly siteViews: Map<string, SiteMount>
}

export interface PlacementLayer {
  /** 进 / 出放置模式：虚影与范围一起跟着换 */
  applyBuildMode(next: BuildMode | null): void
  setHover(coord: TileCoord | null): void
  clearHover(): void
  refreshCoverage(): void
  isPlacing(): boolean
  dispose(): void
}

export function createPlacementLayer(deps: PlacementLayerDeps): PlacementLayer {
  const { scene, bandWorld, tiles, render, getSelected, getZoom, siteViews } = deps

  // —— 放置虚影：建成后的本体，整片染绿 / 红 ——
  const ghostMaterial = new MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: GHOST_OPACITY,
    depthWrite: false,
    side: DoubleSide,
  })
  const emptyGhost = new BufferGeometry()
  const ghost = new Mesh(emptyGhost, ghostMaterial)
  ghost.visible = false
  ghost.renderOrder = 2
  scene.add(ghost)
  /** 当前放置状态；`null` = 不在放置 */
  let placement: BuildMode | null = null
  /** 悬停格：放置模式下虚影与范围跟着它 */
  let hovered: TileCoord | null = null
  /** 虚影几何：每座一份，第一次放它时建，其余件用不上当场放掉 */
  const ghostBodies = new Map<PlaceableBuilding, BufferGeometry>()

  const ghostBodyOf = (building: PlaceableBuilding): BufferGeometry => {
    const cached = ghostBodies.get(building)
    if (cached !== undefined) return cached
    const parts = BUILDINGS[building].finished().parts
    for (const part of [parts.shadow, parts.doorGlow, parts.flame, parts.glow]) {
      part?.dispose()
    }
    ghostBodies.set(building, parts.body)
    return parts.body
  }

  const placeGhost = (coord: TileCoord | null): void => {
    if (placement === null || coord === null) {
      ghost.visible = false
      return
    }
    ghost.geometry = ghostBodyOf(placement.building)
    ghostMaterial.color.set(placement.canPlace(coord) ? GHOST_OK_COLOR : GHOST_BLOCKED_COLOR)
    const center = tileCenter(coord.col, coord.row)
    ghost.position.set(center.x, 0, center.z)
    ghost.rotation.y = facingYaw(facingAt(coord, placement.building))
    ghost.visible = true
  }

  // —— 服务范围的虚线：选中带范围的建筑，或正在放置它时显示 ——
  const coverageMaterial = new MeshBasicMaterial({
    color: COVERAGE_COLOR,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    side: DoubleSide,
  })
  const coverage = new Mesh(new BufferGeometry(), coverageMaterial)
  coverage.visible = false
  coverage.renderOrder = 2
  scene.add(coverage)

  /** 这一刻该画哪一圈范围；虚影与选中各自一格，虚影优先 */
  const coverageSource = (): { center: TileCoord; radius: number } | null => {
    if (placement !== null) {
      if (hovered === null) return null
      const radius = coverageRadiusOf(placement.building)
      return radius === null ? null : { center: hovered, radius }
    }
    const selectedCoord = getSelected()
    if (selectedCoord === null) return null
    const site = siteViews.get(tileKey(selectedCoord))
    if (site === undefined || site.stage !== 'finished') return null
    const radius = coverageRadiusOf(site.building)
    return radius === null ? null : { center: selectedCoord, radius }
  }

  /** 上一圈范围的身份：格心 + 半径 + 缩放不变就不重铺 */
  let shownCoverage = ''

  /** 重铺虚线几何：范围或缩放一变，世界单位就变了 */
  function refreshCoverage(): void {
    const source = coverageSource()
    if (source === null) {
      shownCoverage = ''
      coverage.visible = false
      return
    }
    const key = `${tileKey(source.center)}|${source.radius}|${getZoom()}`
    coverage.visible = true
    if (key === shownCoverage) return
    shownCoverage = key
    const cells = coverageCells(source.center, source.radius, tiles)
    coverage.geometry.dispose()
    coverage.geometry = new BufferGeometry().setAttribute(
      'position',
      new Float32BufferAttribute(
        buildCoverageOutline(
          cells,
          bandWorld(COVERAGE_BAND_PX),
          bandWorld(COVERAGE_DASH_PX),
          bandWorld(COVERAGE_GAP_PX),
          COVERAGE_Y,
        ),
        3,
      ),
    )
  }

  /** 进 / 出放置模式：虚影与范围一起跟着换 */
  const applyBuildMode = (next: BuildMode | null): void => {
    placement = next
    // 退出时清掉悬停格：下次进来等鼠标落到地图上再画，别停在旧位置
    if (next === null) hovered = null
    placeGhost(hovered)
    refreshCoverage()
    render()
  }

  return {
    applyBuildMode,
    setHover(coord: TileCoord | null): void {
      hovered = coord
      placeGhost(hovered)
      refreshCoverage()
      render()
    },
    /** 指针离开画布：虚影跟着收起来，别停在最后一格上 */
    clearHover(): void {
      if (placement === null) return
      hovered = null
      ghost.visible = false
      refreshCoverage()
      render()
    },
    refreshCoverage,
    isPlacing(): boolean {
      return placement !== null
    },
    dispose(): void {
      emptyGhost.dispose()
      for (const body of ghostBodies.values()) body.dispose()
      ghostMaterial.dispose()
      coverage.geometry.dispose()
      coverageMaterial.dispose()
    },
  }
}
