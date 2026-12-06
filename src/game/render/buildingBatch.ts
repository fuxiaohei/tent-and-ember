/**
 * 建成建筑的合批：同一份材质的几何合成一块 —— 本体 / 影 / 门洞光 / 火苗 / 光池 / 旗。
 * 按区域各管一组通道：区域里的座位名单变了才重建那一块，整场固定占「区域数 × 通道数」个 draw call；
 * 工地与地基要逐座抖，不进这里。
 *
 * 烟与光晕不合：烟每串一份材质、光晕是 Sprite，留在 `sceneSites.ts` 的锚点组里。
 * 重建只发生在工地增删 / 完工并入时；`flameBase` 按每簇火的落点写回，火苗仍绕自己的根呼吸。
 * 风摆方向从每座自己的局部 z 变成全场 z（幅度一个像素级），见 `docs/plan/0.2.16-1-drawcalls.md`。
 */
import {
  BufferGeometry,
  Matrix4,
  Vector3,
  type Float32BufferAttribute,
  type Material,
  type Scene,
} from 'three/webgpu'
import type { FinishedBuilding } from '@src/game/models/types'
import type { BuildingMaterials } from '@src/game/render/buildingMount'
import {
  createMergedChannels,
  placementMatrix,
  placedGeometry,
  type MergeChannel,
  type MergedChannels,
} from '@src/game/render/mergedMesh'

export interface BatchPlacement {
  readonly finished: FinishedBuilding
  readonly x: number
  readonly z: number
  readonly yaw: number
  /** 合批区域：同一区域的座位名单变了才重建那一块 */
  readonly region: number
}

export interface BuildingBatch {
  /** 用整套 placement 重建；空数组 = 全部收起 */
  rebuild(placements: readonly BatchPlacement[]): void
  /** 当前各自的 draw call（调试 / 测试用） */
  readonly drawCalls: number
  dispose(): void
}

interface RegionBatch {
  readonly placements: readonly BatchPlacement[]
  readonly channels: MergedChannels
  readonly drawCalls: number
}

/** 火苗几何以火根为原点：位置叠上 `flameAt`，缩放原点（`flameBase`）写成它在世界里的落点 */
function flamePieces(finished: FinishedBuilding, matrix: Matrix4): BufferGeometry[] {
  const { flame, flameAt } = finished.parts
  if (flame === undefined || flameAt === undefined) return []
  const piece = placedGeometry(
    flame,
    matrix.clone().multiply(new Matrix4().makeTranslation(flameAt.x, flameAt.y, flameAt.z)),
  )
  const base = new Vector3(flameAt.x, flameAt.y, flameAt.z).applyMatrix4(matrix)
  const attribute = piece.getAttribute('flameBase') as Float32BufferAttribute
  for (let vertex = 0; vertex < attribute.count; vertex++) {
    attribute.setXYZ(vertex, base.x, base.y, base.z)
  }
  return [piece]
}

/** 旗：几何以旗杆为原点，先套旗自己的转角与杆位，再跟建筑一起摆到格上 */
function flagPieces(finished: FinishedBuilding, matrix: Matrix4): BufferGeometry[] {
  return finished.flags.map((one) =>
    placedGeometry(
      one.geometry,
      matrix
        .clone()
        .multiply(new Matrix4().makeRotationY(one.yaw).setPosition(one.anchor.x, 0, one.anchor.z)),
    ),
  )
}

/** 一个区域的六道通道：每座先把件摆到世界，空通道不进 */
function regionChannels(
  placements: readonly BatchPlacement[],
  materials: BuildingMaterials,
  flagMaterial: Material,
): MergeChannel[] {
  const body: BufferGeometry[] = []
  const shadow: BufferGeometry[] = []
  const doorGlow: BufferGeometry[] = []
  const flame: BufferGeometry[] = []
  const pool: BufferGeometry[] = []
  const flag: BufferGeometry[] = []
  for (const placement of placements) {
    const matrix = placementMatrix(placement.x, placement.z, placement.yaw)
    const parts = placement.finished.parts
    body.push(placedGeometry(parts.body, matrix))
    shadow.push(placedGeometry(parts.shadow, matrix))
    if (parts.doorGlow !== undefined) doorGlow.push(placedGeometry(parts.doorGlow, matrix))
    flame.push(...flamePieces(placement.finished, matrix))
    if (parts.glow !== undefined) pool.push(placedGeometry(parts.glow, matrix))
    flag.push(...flagPieces(placement.finished, matrix))
  }
  return [
    { name: 'body', material: materials.body, pieces: body },
    { name: 'shadow', material: materials.shadow, pieces: shadow },
    { name: 'door-glow', material: materials.doorGlow, pieces: doorGlow },
    { name: 'flame', material: materials.flame, pieces: flame },
    { name: 'pool', material: materials.pool, pieces: pool },
    { name: 'flag', material: flagMaterial, pieces: flag },
  ]
}

/** 同一区域的座位名单有没有变：同一份建筑几何 + 同一个落点与转角 */
function samePlacements(
  a: readonly BatchPlacement[],
  b: readonly BatchPlacement[],
): boolean {
  return (
    a.length === b.length &&
    a.every((one, at) => {
      const other = b[at]!
      return (
        one.finished === other.finished && one.x === other.x && one.z === other.z && one.yaw === other.yaw
      )
    })
  )
}

export function createBuildingBatch(
  scene: Scene,
  materials: BuildingMaterials,
  flagMaterial: Material,
): BuildingBatch {
  const regions = new Map<number, RegionBatch>()
  let drawCalls = 0

  const rebuild = (placements: readonly BatchPlacement[]): void => {
    const grouped = new Map<number, BatchPlacement[]>()
    for (const placement of placements) {
      const list = grouped.get(placement.region)
      if (list === undefined) grouped.set(placement.region, [placement])
      else list.push(placement)
    }
    let calls = 0
    for (const [region, list] of grouped) {
      const current = regions.get(region)
      if (current !== undefined && samePlacements(current.placements, list)) {
        calls += current.drawCalls
        continue
      }
      const channels = current?.channels ?? createMergedChannels(scene, `batch-${region}-`)
      const built = channels.rebuild(regionChannels(list, materials, flagMaterial))
      regions.set(region, { placements: list, channels, drawCalls: built })
      calls += built
    }
    // 这一轮没出现的区域：整块收起
    for (const [region, batch] of [...regions]) {
      if (grouped.has(region)) continue
      batch.channels.dispose()
      regions.delete(region)
    }
    drawCalls = calls
  }

  return {
    rebuild,
    get drawCalls(): number {
      return drawCalls
    },
    dispose(): void {
      for (const batch of regions.values()) batch.channels.dispose()
      regions.clear()
      drawCalls = 0
    },
  }
}
