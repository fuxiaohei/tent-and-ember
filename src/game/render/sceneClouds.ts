/**
 * 地图外的云海：贴着地图一圈密、越远越大的云团把背景铺满，
 * 地图边界就沉在云雾里。摆位纯数学、同种子同一片；几何在 `models/nature/cloudModel.ts`。
 *
 * 云盖住的树石不画（`hides`）：雾吃掉岸边的林子，比树从云里戳出来干净；
 * 三档云各自慢慢漂（正弦游走，有界），远的幅度大、周期长，凑一点视差。
 */
import {
  BufferGeometry,
  Float32BufferAttribute,
  Mesh,
  MeshBasicMaterial,
  type Scene,
} from 'three/webgpu'
import { mixSeed, mulberry32 } from '@src/game/core/random'
import { neighborCoord, tileCenter, type TileCoord } from '@src/game/core/hex/coords'
import { insideLookup, type MapShape } from '@src/game/core/hex/mapShape'
import { pushCloud, type CloudPlacement } from '@src/game/models/nature/cloudModel'
import type { SceneTint } from '@src/game/render/treeMaterial'

/** 云海向外铺多少圈格：镜头拉远后看到的外围也要盖住 */
const OUTER_RINGS = 12
/** 贴边 / 中圈 / 远处：越远越稀、越大，铺满背景的开销才小 */
const BANDS: readonly {
  readonly maxDist: number
  readonly chance: number
  readonly scale: readonly [number, number]
}[] = [
  { maxDist: 3, chance: 0.7, scale: [1.5, 1.9] },
  { maxDist: 6, chance: 0.55, scale: [2.2, 3.0] },
  { maxDist: Number.POSITIVE_INFINITY, chance: 0.42, scale: [3.4, 4.6] },
]
/** 摆位抖动：格宽的 ±32%，云才不排成格子 */
const JITTER = 0.32
/** 摇号盐 */
const PLACE_SALT = 0x2f1b2c3d
/** 云团水平铺开的半径（相对尺寸）：中心泡 + 一圈泡 + 抖动余量 */
const REACH = 1.2

/** 一档云的漂移：正弦游走（振幅小、有界），竖向再轻轻起伏一点 */
interface BandMotion {
  readonly ampX: number
  readonly ampZ: number
  readonly bob: number
  /** 一圈的现实秒（1× 下也是缩放秒） */
  readonly period: number
  readonly phase: number
}
const MOTION: readonly BandMotion[] = [
  { ampX: 0.3, ampZ: 0.22, bob: 0.07, period: 55, phase: 0 },
  { ampX: 0.6, ampZ: 0.45, bob: 0.1, period: 75, phase: 1.7 },
  { ampX: 1.1, ampZ: 0.8, bob: 0.13, period: 95, phase: 3.1 },
]

export interface CloudLayerDeps {
  readonly scene: Scene
  readonly grid: MapShape
  readonly sceneTint: SceneTint
}

export interface CloudLayer {
  /** 昼夜色调乘在这上面 */
  readonly material: MeshBasicMaterial
  /** 这一点在不在这片云底（云盖住的树石不画） */
  hides(x: number, z: number): boolean
  /** 推进漂移；`scaledSeconds` 跟倍率（暂停就停）。返回这一帧动没动 */
  advance(scaledSeconds: number): boolean
  dispose(): void
}

interface BankItem {
  readonly cloud: CloudPlacement
  readonly band: number
}

/** 地图外的云团摆位：按「离地图几格」分档给密度与尺寸，同种子同一片 */
function layoutOf(grid: MapShape): BankItem[] {
  const frame = grid.frame
  const inside = insideLookup(grid)
  const at = (col: number, row: number): boolean =>
    col >= -OUTER_RINGS &&
    col < frame.cols + OUTER_RINGS &&
    row >= -OUTER_RINGS &&
    row < frame.rows + OUTER_RINGS
  /** 离地图几格：从地图格向外一层层推 */
  const dist = new Map<string, number>()
  let frontier: TileCoord[] = []
  for (const cell of grid.cells) {
    dist.set(`${cell.col},${cell.row}`, 0)
    frontier.push(cell)
  }
  for (let step = 1; step <= OUTER_RINGS + 1 && frontier.length > 0; step++) {
    const next: TileCoord[] = []
    for (const cell of frontier) {
      for (let edge = 0; edge < 6; edge++) {
        const near = neighborCoord(cell.col, cell.row, edge)
        if (!at(near.col, near.row) || inside(near.col, near.row)) continue
        const key = `${near.col},${near.row}`
        if (dist.has(key)) continue
        dist.set(key, step)
        next.push(near)
      }
    }
    frontier = next
  }

  const items: BankItem[] = []
  for (const [key, distance] of dist) {
    // 贴边一圈不摆云：云退开一点距离，地图边缘的树石矿不被盖住
    if (distance <= 1) continue
    const [col, row] = key.split(',').map(Number) as [number, number]
    const band = BANDS.findIndex((each) => distance <= each.maxDist)
    const spec = BANDS[band]!
    const rng = mulberry32(mixSeed(grid.seed, PLACE_SALT, col, row))
    if (rng() > spec.chance) continue
    const at0 = tileCenter(col, row)
    const scale = spec.scale[0] + rng() * (spec.scale[1] - spec.scale[0])
    items.push({
      cloud: {
        x: at0.x + (rng() - 0.5) * 2 * JITTER * Math.sqrt(3),
        z: at0.z + (rng() - 0.5) * 2 * JITTER * 1.5,
        scale,
        seed: Math.floor(rng() * 0x7fffffff),
      },
      band,
    })
  }
  return items
}

/** 地图外的云团摆位（测试读它）：只回云，不带档位 */
export function cloudPlacements(grid: MapShape): CloudPlacement[] {
  return layoutOf(grid).map((item) => item.cloud)
}

/** 云海：每档一份几何一个 draw call，档与档慢慢错开漂 */
export function createCloudLayer(deps: CloudLayerDeps): CloudLayer {
  const items = layoutOf(deps.grid)
  const material = new MeshBasicMaterial({ vertexColors: true })
  const meshes: { readonly mesh: Mesh; readonly band: number }[] = []
  for (let band = 0; band < BANDS.length; band++) {
    const positions: number[] = []
    const colors: number[] = []
    for (const item of items) if (item.band === band) pushCloud(positions, colors, item.cloud)
    if (positions.length === 0) continue
    const geometry = new BufferGeometry()
      .setAttribute('position', new Float32BufferAttribute(positions, 3))
      .setAttribute('color', new Float32BufferAttribute(colors, 3))
    const mesh = new Mesh(geometry, material)
    deps.scene.add(mesh)
    meshes.push({ mesh, band })
  }
  /** 云底半径：剔除树石按它放宽一圈，漂移也不会把树露回云里 */
  const hideRadius = items.map((item) => item.cloud.scale * REACH + MOTION[item.band]!.ampX)
  let clock = 0

  return {
    material,
    hides(x: number, z: number): boolean {
      return items.some((item, index) => {
        const dx = x - item.cloud.x
        const dz = z - item.cloud.z
        return dx * dx + dz * dz <= hideRadius[index]! * hideRadius[index]!
      })
    },
    advance(scaledSeconds: number): boolean {
      if (scaledSeconds <= 0) return false
      clock += scaledSeconds
      for (const { mesh, band } of meshes) {
        const motion = MOTION[band]!
        const angle = (clock / motion.period) * Math.PI * 2 + motion.phase
        mesh.position.set(
          motion.ampX * Math.sin(angle),
          motion.bob * Math.sin(angle * 1.7),
          motion.ampZ * Math.cos(angle),
        )
      }
      return true
    },
    dispose(): void {
      for (const { mesh } of meshes) {
        deps.scene.remove(mesh)
        mesh.geometry.dispose()
      }
      material.dispose()
    },
  }
}
