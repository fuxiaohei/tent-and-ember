import { describe, expect, it } from 'vitest'
import { buildVillagerGeometry, type VillagerFigure } from '@src/game/models/villager/villagerModel'
import { villagerRecipe } from '@src/game/models/villager/villagerRecipe'
import { buildVillagerSkin } from '@src/game/models/villager/villagerSkin'

/** 每根骨头的绑定位置：沿父骨链把 pivot 相加（绑定姿态不转） */
function bindOffsets(figure: VillagerFigure): Map<string, [number, number, number]> {
  const offsets = new Map<string, [number, number, number]>()
  const walk = (name: string): [number, number, number] => {
    const cached = offsets.get(name)
    if (cached !== undefined) return cached
    const bone = figure.bones.find((spec) => spec.name === name)!
    const parent = bone.parent === null ? [0, 0, 0] : walk(bone.parent)
    const offset: [number, number, number] = [
      parent[0] + bone.pivot[0],
      parent[1] + bone.pivot[1],
      parent[2] + bone.pivot[2],
    ]
    offsets.set(name, offset)
    return offset
  }
  figure.bones.forEach((bone) => walk(bone.name))
  return offsets
}

describe('村民蒙皮几何', () => {
  it('顶点与三角面总量不变，权重 1、骨头序号都落在骨架上', () => {
    const problems: string[] = []
    for (let seed = 1; seed <= 20; seed++) {
      const figure = buildVillagerGeometry(villagerRecipe(seed))
      const skin = buildVillagerSkin(figure)
      const position = skin.getAttribute('position')
      const color = skin.getAttribute('color')
      const skinIndex = skin.getAttribute('skinIndex')
      const skinWeight = skin.getAttribute('skinWeight')
      if (position === undefined || color === undefined || skinIndex === undefined || skinWeight === undefined) {
        problems.push(`seed ${seed} 缺属性`)
        continue
      }
      const partsVertices = figure.parts.reduce(
        (sum, part) => sum + part.geometry.getAttribute('position').count,
        0,
      )
      const triangles = figure.parts.reduce(
        (sum, part) => sum + part.geometry.getAttribute('position').count / 3,
        0,
      )
      if (position.count !== partsVertices) problems.push(`seed ${seed} 顶点数`)
      if (position.count !== triangles * 3) problems.push(`seed ${seed} 三角面数`)
      if (color.count !== partsVertices) problems.push(`seed ${seed} 颜色数`)
      if (skinWeight.itemSize !== 4 || skinIndex.itemSize !== 4) {
        problems.push(`seed ${seed} 蒙皮属性不是四元组`)
      }
      for (let vertex = 0; vertex < position.count; vertex++) {
        if (skinWeight.getX(vertex) !== 1) problems.push(`seed ${seed} 第 ${vertex} 个顶点权重 ${skinWeight.getX(vertex)}`)
        if (
          skinWeight.getY(vertex) !== 0 ||
          skinWeight.getZ(vertex) !== 0 ||
          skinWeight.getW(vertex) !== 0
        ) {
          problems.push(`seed ${seed} 第 ${vertex} 个顶点多骨权重`)
        }
        if (skinIndex.getX(vertex) >= figure.bones.length) {
          problems.push(`seed ${seed} 第 ${vertex} 个顶点骨头序号越界`)
        }
      }
      // 每个 part 的首个顶点归它那根骨头
      let base = 0
      for (const part of figure.parts) {
        const expected = figure.bones.findIndex((bone) => bone.name === part.bone)
        if (skinIndex.getX(base) !== expected) {
          problems.push(`seed ${seed} ${part.bone} 首顶点骨头序号 ${skinIndex.getX(base)} ≠ ${expected}`)
        }
        base += part.geometry.getAttribute('position').count
      }
    }
    expect(problems).toEqual([])
  })

  it('每个 part 的顶点平移到自己的骨头绑定位置、颜色逐顶点原样', () => {
    const problems: string[] = []
    // foreArm / shin 是嵌套骨头，偏移要沿父骨叠两段
    for (const seed of [3, 11, 29]) {
      const figure = buildVillagerGeometry(villagerRecipe(seed))
      const offsets = bindOffsets(figure)
      const skin = buildVillagerSkin(figure)
      const skinPosition = skin.getAttribute('position')
      const skinColor = skin.getAttribute('color')
      let base = 0
      for (const part of figure.parts) {
        const offset = offsets.get(part.bone)!
        const position = part.geometry.getAttribute('position')
        const color = part.geometry.getAttribute('color')
        for (let vertex = 0; vertex < position.count; vertex++) {
          const at = base + vertex
          if (
            Math.abs(skinPosition.getX(at) - (position.getX(vertex) + offset[0])) > 1e-6 ||
            Math.abs(skinPosition.getY(at) - (position.getY(vertex) + offset[1])) > 1e-6 ||
            Math.abs(skinPosition.getZ(at) - (position.getZ(vertex) + offset[2])) > 1e-6
          ) {
            problems.push(`seed ${seed} ${part.bone} 第 ${vertex} 个顶点没落在绑定位置`)
            break
          }
          if (
            Math.abs(skinColor.getX(at) - color.getX(vertex)) > 1e-6 ||
            Math.abs(skinColor.getY(at) - color.getY(vertex)) > 1e-6 ||
            Math.abs(skinColor.getZ(at) - color.getZ(vertex)) > 1e-6
          ) {
            problems.push(`seed ${seed} ${part.bone} 第 ${vertex} 个顶点颜色变了`)
            break
          }
        }
        base += position.count
      }
    }
    expect(problems).toEqual([])
  })
})
