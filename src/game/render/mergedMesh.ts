/**
 * 合批通道：同一个材质的一批几何合成一块 —— 建成建筑与田共用这一套。
 *
 * 通道按名字复用 mesh：重建只换 geometry，空通道摘掉、旧几何放掉。几何由调用方
 * 先摆到世界（`placedGeometry`），合批完在这里放掉；同名通道的材质只在建 mesh 时用一次。
 * 前缀给分区域的合批用（`batch-0-body`），同一场景里多套通道不撞名。
 */
import {
  BufferGeometry,
  Matrix4,
  Mesh,
  type Material,
  type Scene,
} from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

export interface MergeChannel {
  readonly name: string
  readonly material: Material
  /** 已经摆到世界里的几何；空数组 = 这道通道收起 */
  readonly pieces: readonly BufferGeometry[]
}

export interface MergedChannels {
  /** 用一批通道重建，返回非空通道数；同名通道复用上一轮的 mesh */
  rebuild(channels: readonly MergeChannel[]): number
  dispose(): void
}

/** 一座在场景里的姿态：先站到落点，再绕 y 转 */
export function placementMatrix(x: number, z: number, yaw: number): Matrix4 {
  return new Matrix4().makeRotationY(yaw).setPosition(x, 0, z)
}

/** 克隆一份几何并套上矩阵（多实例共享的原几何不动） */
export function placedGeometry(geometry: BufferGeometry, matrix: Matrix4): BufferGeometry {
  const piece = geometry.clone()
  piece.applyMatrix4(matrix)
  return piece
}

export function createMergedChannels(scene: Scene, prefix = ''): MergedChannels {
  const meshes = new Map<string, Mesh>()

  const release = (mesh: Mesh): void => {
    scene.remove(mesh)
    mesh.geometry.dispose()
  }

  return {
    rebuild(channels: readonly MergeChannel[]): number {
      const live = new Set<string>()
      let count = 0
      for (const channel of channels) {
        if (channel.pieces.length === 0) continue
        const merged = mergeGeometries([...channel.pieces], false)
        for (const piece of channel.pieces) piece.dispose()
        if (merged === null) throw new Error(`merged mesh: ${channel.name} 属性不一致`)
        if (merged.getAttribute('position').count === 0) {
          merged.dispose()
          continue
        }
        merged.name = prefix + channel.name
        const current = meshes.get(channel.name)
        if (current !== undefined) {
          current.geometry.dispose()
          current.geometry = merged
        } else {
          const mesh = new Mesh(merged, channel.material)
          mesh.name = prefix + channel.name
          scene.add(mesh)
          meshes.set(channel.name, mesh)
        }
        live.add(channel.name)
        count += 1
      }
      for (const [name, mesh] of [...meshes]) {
        if (live.has(name)) continue
        release(mesh)
        meshes.delete(name)
      }
      return count
    },
    dispose(): void {
      for (const mesh of meshes.values()) release(mesh)
      meshes.clear()
    },
  }
}
