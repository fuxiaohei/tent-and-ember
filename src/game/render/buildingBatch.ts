/**
 * 建成建筑的合批：同一份材质的几何合成一块 —— 本体 / 影 / 门洞光 / 火苗 / 光池 / 旗。
 * 每座只摆一次矩阵（位置 + 转角），整场建成建筑固定占「通道数」个 draw call；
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
} from '@src/game/render/mergedMesh'

export interface BatchPlacement {
  readonly finished: FinishedBuilding
  readonly x: number
  readonly z: number
  readonly yaw: number
}

export interface BuildingBatch {
  /** 用整套 placement 重建；空数组 = 全部收起 */
  rebuild(placements: readonly BatchPlacement[]): void
  /** 当前各自的 draw call（调试 / 测试用） */
  readonly drawCalls: number
  dispose(): void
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

export function createBuildingBatch(
  scene: Scene,
  materials: BuildingMaterials,
  flagMaterial: Material,
): BuildingBatch {
  const channels = createMergedChannels(scene)
  let drawCalls = 0

  const rebuild = (placements: readonly BatchPlacement[]): void => {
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
    drawCalls = channels.rebuild([
      { name: 'batch-body', material: materials.body, pieces: body },
      { name: 'batch-shadow', material: materials.shadow, pieces: shadow },
      { name: 'batch-door-glow', material: materials.doorGlow, pieces: doorGlow },
      { name: 'batch-flame', material: materials.flame, pieces: flame },
      { name: 'batch-pool', material: materials.pool, pieces: pool },
      { name: 'batch-flag', material: flagMaterial, pieces: flag },
    ])
  }

  return {
    rebuild,
    get drawCalls(): number {
      return drawCalls
    },
    dispose(): void {
      channels.dispose()
      drawCalls = 0
    },
  }
}
