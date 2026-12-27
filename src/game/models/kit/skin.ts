/**
 * 通用蒙皮几何：骨架 + 按骨头分组的部件 → 一份能绑 `SkinnedMesh` 的几何。
 *
 * 村民与驮驴共用：每个 part 平移到它的骨头绑定位置（沿父骨链把 `pivot` 相加），
 * 顶点只归所属骨头（skinWeight 1），骨头序号与传进来的 `bones` 顺序一致。
 *
 * 绑定姿态不转；影子不进蒙皮，仍是一块单独几何。
 */
import { BufferGeometry, Float32BufferAttribute, Uint16BufferAttribute } from 'three/webgpu'
import { buildingGeometryOf, type Vec3 } from '@src/game/models/kit/geometry'

export interface SkinBone {
  readonly name: string
  readonly parent: string | null
  readonly pivot: Vec3
}

/** 一件挂在骨头上的几何：坐标以关节为原点 */
export interface SkinPart {
  readonly bone: string
  readonly geometry: BufferGeometry
}

export function buildSkinGeometry(
  bones: readonly SkinBone[],
  parts: readonly SkinPart[],
): BufferGeometry {
  /** 骨头按名字查序号；绑定位置沿父骨链累加（父骨先算） */
  const boneIndex = new Map(bones.map((bone, at) => [bone.name, at]))
  const offsets = new Map<string, Vec3>()
  const bindOffset = (name: string): Vec3 => {
    const cached = offsets.get(name)
    if (cached !== undefined) return cached
    const at = boneIndex.get(name)
    if (at === undefined) throw new Error(`skin 骨头 "${name}" 不在 bones 列表里`)
    const bone = bones[at]!
    const parent = bone.parent === null ? ([0, 0, 0] as const) : bindOffset(bone.parent)
    const offset: Vec3 = [
      parent[0] + bone.pivot[0],
      parent[1] + bone.pivot[1],
      parent[2] + bone.pivot[2],
    ]
    offsets.set(name, offset)
    return offset
  }

  const positions: number[] = []
  const colors: number[] = []
  const skinIndex: number[] = []
  const skinWeight: number[] = []
  for (const part of parts) {
    const offset = bindOffset(part.bone)
    const index = boneIndex.get(part.bone)!
    const position = part.geometry.getAttribute('position')
    const color = part.geometry.getAttribute('color')
    if (position === undefined || color === undefined) {
      throw new Error(`skin 部件 "${part.bone}" 的几何缺 position / color 顶点属性`)
    }
    for (let vertex = 0; vertex < position.count; vertex++) {
      positions.push(
        position.getX(vertex) + offset[0],
        position.getY(vertex) + offset[1],
        position.getZ(vertex) + offset[2],
      )
      colors.push(color.getX(vertex), color.getY(vertex), color.getZ(vertex))
      skinIndex.push(index, 0, 0, 0)
      skinWeight.push(1, 0, 0, 0)
    }
  }

  const geometry = buildingGeometryOf(positions, colors, 'skin')
  geometry.setAttribute('skinIndex', new Uint16BufferAttribute(skinIndex, 4))
  geometry.setAttribute('skinWeight', new Float32BufferAttribute(skinWeight, 4))
  return geometry
}
