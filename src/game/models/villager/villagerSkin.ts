/**
 * 村民蒙皮几何：把 `VillagerFigure.parts` 合成一份 —— 每个 part 平移到它的骨头绑定位置，
 * 顶点只归所属骨头（skinWeight 1），骨头顺序与 `figure.bones` 一致。
 *
 * 绑定姿态不转：偏移 = 沿父骨链把 `pivot` 相加。几何交给 `render/villagerMount.ts`
 * 建一个 `SkinnedMesh`；影子不在蒙皮里，仍是一块单独几何。
 */
import { BufferGeometry, Float32BufferAttribute, Uint16BufferAttribute } from 'three/webgpu'
import { buildingGeometryOf, type Vec3 } from '@src/game/models/kit/geometry'
import type { VillagerFigure } from '@src/game/models/villager/villagerModel'

export function buildVillagerSkin(figure: VillagerFigure): BufferGeometry {
  /** 每根骨头的绑定位置：父骨先算，子骨在父骨上叠自己的 pivot */
  const offsets = new Map<string, Vec3>()
  const bindOffset = (name: string): Vec3 => {
    const cached = offsets.get(name)
    if (cached !== undefined) return cached
    const bone = figure.bones.find((spec) => spec.name === name)
    if (bone === undefined) throw new Error(`unknown villager bone: ${name}`)
    const parent = bone.parent === null ? ([0, 0, 0] as const) : bindOffset(bone.parent)
    const offset: Vec3 = [
      parent[0] + bone.pivot[0],
      parent[1] + bone.pivot[1],
      parent[2] + bone.pivot[2],
    ]
    offsets.set(name, offset)
    return offset
  }

  const boneIndex = new Map(figure.bones.map((bone, at) => [bone.name, at]))
  const positions: number[] = []
  const colors: number[] = []
  const skinIndex: number[] = []
  const skinWeight: number[] = []
  for (const part of figure.parts) {
    const offset = bindOffset(part.bone)
    const index = boneIndex.get(part.bone)
    if (index === undefined) throw new Error(`unknown villager bone: ${part.bone}`)
    const position = part.geometry.getAttribute('position')
    const color = part.geometry.getAttribute('color')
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

  const geometry = buildingGeometryOf(positions, colors, 'villager-skin')
  geometry.setAttribute('skinIndex', new Uint16BufferAttribute(skinIndex, 4))
  geometry.setAttribute('skinWeight', new Float32BufferAttribute(skinWeight, 4))
  return geometry
}
