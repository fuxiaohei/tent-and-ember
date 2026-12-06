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
  Mesh,
  Vector3,
  type Float32BufferAttribute,
  type Material,
  type Scene,
} from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { FinishedBuilding } from '@src/game/models/types'
import type { BuildingMaterials } from '@src/game/render/buildingMount'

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

/** 一个材质通道：一件的几何（已摆到世界里），没有就空数组 */
interface Channel {
  readonly name: string
  readonly material: Material
  /** 有内容才建；空通道不占场景、不算 draw call */
  mesh: Mesh | null
  pieces(placement: BatchPlacement, matrix: Matrix4): BufferGeometry[]
}

/** 摆到世界里的一份几何：克隆后套上矩阵，原几何（多实例共享）不动 */
function transformed(geometry: BufferGeometry, matrix: Matrix4): BufferGeometry {
  const piece = geometry.clone()
  piece.applyMatrix4(matrix)
  return piece
}

/** 一座在场景里的姿态：先站到格心，再绕 y 转 */
function placementMatrix(x: number, z: number, yaw: number): Matrix4 {
  return new Matrix4().makeRotationY(yaw).setPosition(x, 0, z)
}

/** 火苗几何以火根为原点：位置叠上 `flameAt`，缩放原点（`flameBase`）写成它在世界里的落点 */
function flamePiece(finished: FinishedBuilding, matrix: Matrix4): BufferGeometry[] {
  const { flame, flameAt } = finished.parts
  if (flame === undefined || flameAt === undefined) return []
  const piece = transformed(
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

export function createBuildingBatch(
  scene: Scene,
  materials: BuildingMaterials,
  flagMaterial: Material,
): BuildingBatch {
  const channels: Channel[] = [
    {
      name: 'batch-body',
      material: materials.body,
      mesh: null,
      pieces: (placement, matrix) => [transformed(placement.finished.parts.body, matrix)],
    },
    {
      name: 'batch-shadow',
      material: materials.shadow,
      mesh: null,
      pieces: (placement, matrix) => [transformed(placement.finished.parts.shadow, matrix)],
    },
    {
      name: 'batch-door-glow',
      material: materials.doorGlow,
      mesh: null,
      pieces: (placement, matrix) => {
        const geometry = placement.finished.parts.doorGlow
        return geometry === undefined ? [] : [transformed(geometry, matrix)]
      },
    },
    {
      name: 'batch-flame',
      material: materials.flame,
      mesh: null,
      pieces: (placement, matrix) => flamePiece(placement.finished, matrix),
    },
    {
      name: 'batch-pool',
      material: materials.pool,
      mesh: null,
      pieces: (placement, matrix) => {
        const geometry = placement.finished.parts.glow
        return geometry === undefined ? [] : [transformed(geometry, matrix)]
      },
    },
    {
      name: 'batch-flag',
      material: flagMaterial,
      mesh: null,
      pieces: (placement, matrix) =>
        placement.finished.flags.map((one) =>
          transformed(
            one.geometry,
            matrix
              .clone()
              .multiply(
                new Matrix4().makeRotationY(one.yaw).setPosition(one.anchor.x, 0, one.anchor.z),
              ),
          ),
        ),
    },
  ]

  let drawCalls = 0

  const rebuild = (placements: readonly BatchPlacement[]): void => {
    let calls = 0
    for (const channel of channels) {
      const pieces: BufferGeometry[] = []
      for (const placement of placements) {
        pieces.push(
          ...channel.pieces(placement, placementMatrix(placement.x, placement.z, placement.yaw)),
        )
      }
      // 上一轮的那块整块换掉
      if (channel.mesh !== null) {
        scene.remove(channel.mesh)
        channel.mesh.geometry.dispose()
        channel.mesh = null
      }
      if (pieces.length === 0) continue
      const merged = mergeGeometries(pieces, false)
      for (const piece of pieces) piece.dispose()
      if (merged === null) throw new Error(`building batch: ${channel.name} 属性不一致`)
      if (merged.getAttribute('position').count === 0) {
        merged.dispose()
        continue
      }
      merged.name = channel.name
      const mesh = new Mesh(merged, channel.material)
      mesh.name = channel.name
      scene.add(mesh)
      channel.mesh = mesh
      calls += 1
    }
    drawCalls = calls
  }

  return {
    rebuild,
    get drawCalls(): number {
      return drawCalls
    },
    dispose(): void {
      for (const channel of channels) {
        if (channel.mesh === null) continue
        scene.remove(channel.mesh)
        channel.mesh.geometry.dispose()
        channel.mesh = null
      }
      drawCalls = 0
    },
  }
}
