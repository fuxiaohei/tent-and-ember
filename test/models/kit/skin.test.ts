import { describe, expect, it } from 'vitest'
import { buildSkinGeometry, type SkinBone, type SkinPart } from '@src/game/models/kit/skin'
import { buildDonkeyGeometry, donkeyRecipe } from '@src/game/models/villager/donkeyModel'
import { buildVillagerGeometry } from '@src/game/models/villager/villagerModel'
import { villagerRecipe } from '@src/game/models/villager/villagerRecipe'

interface SkinFigure {
  readonly bones: readonly SkinBone[]
  readonly parts: readonly SkinPart[]
}

/** 每根骨头的绑定位置：沿父骨链把 pivot 相加（绑定姿态不转） */
function bindOffsets(bones: readonly SkinBone[]): Map<string, [number, number, number]> {
  const offsets = new Map<string, [number, number, number]>()
  const walk = (name: string): [number, number, number] => {
    const cached = offsets.get(name)
    if (cached !== undefined) return cached
    const bone = bones.find((spec) => spec.name === name)!
    const parent = bone.parent === null ? [0, 0, 0] : walk(bone.parent)
    const offset: [number, number, number] = [
      parent[0] + bone.pivot[0],
      parent[1] + bone.pivot[1],
      parent[2] + bone.pivot[2],
    ]
    offsets.set(name, offset)
    return offset
  }
  bones.forEach((bone) => walk(bone.name))
  return offsets
}

const villager = (seed: number): SkinFigure => buildVillagerGeometry(villagerRecipe(seed))
const donkey = (seed: number): SkinFigure => buildDonkeyGeometry(donkeyRecipe(seed))

describe('通用蒙皮几何', () => {
  it('村民与驮驴：顶点 / 三角面总量不变，权重 1、骨头序号都在骨架上', () => {
    const figures = [
      ...Array.from({ length: 12 }, (_, index) => villager(index + 1)),
      ...Array.from({ length: 8 }, (_, index) => donkey(index + 1)),
    ]
    const problems: string[] = []
    for (const [at, figure] of figures.entries()) {
      const skin = buildSkinGeometry(figure.bones, figure.parts)
      const position = skin.getAttribute('position')
      const color = skin.getAttribute('color')
      const skinIndex = skin.getAttribute('skinIndex')
      const skinWeight = skin.getAttribute('skinWeight')
      if (position === undefined || color === undefined || skinIndex === undefined || skinWeight === undefined) {
        problems.push(`第 ${at} 份缺属性`)
        continue
      }
      const partsVertices = figure.parts.reduce(
        (sum, part) => sum + part.geometry.getAttribute('position').count,
        0,
      )
      const triangles = partsVertices / 3
      if (position.count !== partsVertices) problems.push(`第 ${at} 份顶点数`)
      if (position.count !== triangles * 3) problems.push(`第 ${at} 份三角面数`)
      if (color.count !== partsVertices) problems.push(`第 ${at} 份颜色数`)
      if (skinWeight.itemSize !== 4 || skinIndex.itemSize !== 4) {
        problems.push(`第 ${at} 份蒙皮属性不是四元组`)
      }
      for (let vertex = 0; vertex < position.count; vertex++) {
        if (skinWeight.getX(vertex) !== 1) problems.push(`第 ${at} 份第 ${vertex} 个顶点权重`)
        if (
          skinWeight.getY(vertex) !== 0 ||
          skinWeight.getZ(vertex) !== 0 ||
          skinWeight.getW(vertex) !== 0
        ) {
          problems.push(`第 ${at} 份第 ${vertex} 个顶点多骨权重`)
        }
        if (skinIndex.getX(vertex) >= figure.bones.length) {
          problems.push(`第 ${at} 份第 ${vertex} 个顶点骨头序号越界`)
        }
      }
      // 每个 part 的首个顶点归它那根骨头
      let base = 0
      for (const part of figure.parts) {
        const expected = figure.bones.findIndex((bone) => bone.name === part.bone)
        if (skinIndex.getX(base) !== expected) {
          problems.push(`第 ${at} 份 ${part.bone} 首顶点骨头序号 ${skinIndex.getX(base)} ≠ ${expected}`)
        }
        base += part.geometry.getAttribute('position').count
      }
    }
    expect(problems).toEqual([])
  })

  it('每个 part 的顶点平移到自己的骨头绑定位置、颜色逐顶点原样', () => {
    const problems: string[] = []
    // 村民与驮驴各取一份；foreArm / shin 是嵌套骨头，偏移要沿父骨叠两段
    for (const figure of [villager(3), donkey(5)]) {
      const offsets = bindOffsets(figure.bones)
      const skin = buildSkinGeometry(figure.bones, figure.parts)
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
            problems.push(`${part.bone} 第 ${vertex} 个顶点没落在绑定位置`)
            break
          }
          if (
            Math.abs(skinColor.getX(at) - color.getX(vertex)) > 1e-6 ||
            Math.abs(skinColor.getY(at) - color.getY(vertex)) > 1e-6 ||
            Math.abs(skinColor.getZ(at) - color.getZ(vertex)) > 1e-6
          ) {
            problems.push(`${part.bone} 第 ${vertex} 个顶点颜色变了`)
            break
          }
        }
        base += position.count
      }
    }
    expect(problems).toEqual([])
  })
})
