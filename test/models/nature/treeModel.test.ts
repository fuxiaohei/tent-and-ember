import { describe, expect, it } from 'vitest'
import { Color, Float32BufferAttribute, Matrix4, Ray, SRGBColorSpace, Vector3 } from 'three/webgpu'
import {
  TREE_COLORS,
  buildTreeBatch,
  collectTreeColors,
  worldTreesOf,
} from '@src/game/models/nature/treeModel'
import type { TreeItem } from '@src/game/models/types'

function treeAt(x: number, z: number, yaw = 0): TreeItem {
  return {
    x,
    z,
    scale: 1,
    yaw,
    tone: 0,
    variant: 0,
    bendX: 0,
    bendZ: 0,
    swayPhase: 0,
    swayAmp: 0.02,
    swayRate: 1,
  }
}

describe('院树摆到世界', () => {
  it('转角与 three.js 的 rotation.y 同向：树烘到世界等于挂到同转角的 Group 下', () => {
    const source = { ...treeAt(1, 0, 0.3), bendX: 1, bendZ: 0 }
    const yaw = Math.PI / 2
    const [tree] = worldTreesOf([source], 5, -2, yaw)
    // 位置与树干倾斜按 rotation.y 转：局部 (1, 0) 转 90° 是 (0, -1)，再落到格心 (5, -2) 上
    const placed = new Vector3(1, 0, 0).applyMatrix4(new Matrix4().makeRotationY(yaw))
    expect(tree!.x).toBeCloseTo(5 + placed.x, 6)
    expect(tree!.z).toBeCloseTo(-2 + placed.z, 6)
    // 树的自转是数学向，跟着挂载转反着叠
    expect(tree!.yaw).toBeCloseTo(0.3 - yaw, 6)
    expect(tree!.bendX).toBeCloseTo(0, 6)
    expect(tree!.bendZ).toBeCloseTo(-1, 6)
  })

  it('空数组返回空，原数组不动', () => {
    expect(worldTreesOf([], 1, 2, 0.5)).toEqual([])
    const source = [treeAt(1, 2, 0.4)]
    worldTreesOf(source, 10, 20, Math.PI)
    expect(source[0]).toMatchObject({ x: 1, z: 2, yaw: 0.4 })
  })
})

it('35° 俯视绕老松、幼松一周，低垂的松枝从各个方向遮住树干下段', () => {
  const exposed: { variant: number; angle: number }[] = []
  for (const variant of [0, 1] as const) {
    const tree = { ...treeAt(0, 0), variant, bendX: 0.05, bendZ: -0.05, swayPhase: 1.2 }
    const { geometry } = buildTreeBatch([tree], TREE_COLORS)
    const position = geometry.getAttribute('position')
    const points = Array.from({ length: position.count }, (_, i) => new Vector3().fromBufferAttribute(position, i))
    for (let angle = 0; angle < 360; angle += 10) {
      const yaw = angle * Math.PI / 180
      const view = new Vector3(Math.cos(yaw), Math.tan(35 * Math.PI / 180), Math.sin(yaw)).normalize()
      // 从树干下段朝镜头发射，忽略树皮本身的交点。
      const ray = new Ray(new Vector3(0, 0.04, 0), view)
      const hit = new Vector3()
      let covered = false
      for (let i = 0; i < points.length; i += 3) {
        if (ray.intersectTriangle(points[i]!, points[i + 1]!, points[i + 2]!, false, hit) &&
            Math.hypot(hit.x, hit.z) > 0.1) {
          covered = true
          break
        }
      }
      if (!covered) exposed.push({ variant, angle })
    }
  }
  expect(exposed).toEqual([])
})

describe('树的雪盖', () => {
  it('雪只动色不动形：位置一字不差，树冠顶盖白、树干不挂雪', () => {
    const trees: TreeItem[] = [
      { ...treeAt(0, 0, 0.2), cover: 'dense' },
      { ...treeAt(-0.5, 0.1, 2), cover: 'sparse', variant: 1 },
      { ...treeAt(0.6, -0.2, 1.1), variant: 2 },
    ]
    const snowy = { ...TREE_COLORS, snow: 1 }
    const bareBatch = buildTreeBatch(trees, TREE_COLORS)
    const snowyBatch = buildTreeBatch(trees, snowy)
    const bareColors = collectTreeColors(trees, TREE_COLORS)
    const snowyColors = collectTreeColors(trees, snowy)

    // 换季原地替换颜色，顶点顺序与整批重建一致；雪不添几何、树冠顶盖白一截、树干不挂雪
    const sameAs = (a: ArrayLike<number>, b: ArrayLike<number>): boolean =>
      a.length === b.length && Array.from(a).every((value, index) => value === b[index])
    expect({
      recolorMatchesRebuild: sameAs(new Float32Array(snowyColors), snowyBatch.colors.array),
      positionsStable: sameAs(
        (snowyBatch.geometry.getAttribute('position') as Float32BufferAttribute).array,
        (bareBatch.geometry.getAttribute('position') as Float32BufferAttribute).array,
      ),
      crownWhitened: maxLuminance(snowyColors) > maxLuminance(bareColors) + 0.15,
      trunkUntouched: sameAs(snowyColors.slice(0, 9), bareColors.slice(0, 9)),
    }).toEqual({
      recolorMatchesRebuild: true,
      positionsStable: true,
      crownWhitened: true,
      trunkUntouched: true,
    })
  })
})

describe('树冠色阶', () => {
  it('五档由深到浅、色度不退回灰绿，顶冠比最亮一档还亮', () => {
    const lum = (color: Color): number => 0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b
    const sat = (color: Color): number =>
      color.getHSL({ h: 0, s: 0, l: 0 }, SRGBColorSpace).s
    const tiers = TREE_COLORS.tiers
    expect(tiers.length).toBe(5)
    for (let index = 1; index < tiers.length; index++) {
      expect(lum(tiers[index]!)).toBeGreaterThan(lum(tiers[index - 1]!))
    }
    for (const tier of tiers) expect(sat(tier)).toBeGreaterThanOrEqual(0.32)
    expect(sat(TREE_COLORS.tip)).toBeGreaterThanOrEqual(0.6)
    expect(lum(TREE_COLORS.tip)).toBeGreaterThan(lum(tiers[4]!))
  })
})

/** 顶点色里最亮的一档亮度：看雪盖盖到多白 */
function maxLuminance(colors: readonly number[]): number {
  let max = 0
  for (let index = 0; index < colors.length; index += 3) {
    const lum = colors[index]! * 0.2126 + colors[index + 1]! * 0.7152 + colors[index + 2]! * 0.0722
    if (lum > max) max = lum
  }
  return max
}
