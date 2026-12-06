import { describe, expect, it } from 'vitest'
import {
  BufferGeometry,
  Float32BufferAttribute,
  Mesh,
  MeshBasicMaterial,
  Scene,
} from 'three/webgpu'
import {
  createMergedChannels,
  placedGeometry,
  placementMatrix,
} from '@src/game/render/mergedMesh'

/** 一块三角形；`withColor` 为假时少一个属性，用来造属性不一致 */
function triangle(x: number, withColor = true): BufferGeometry {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute([x, 0, 0, x + 1, 0, 0, x, 0, 1], 3))
  if (withColor) {
    geometry.setAttribute('color', new Float32BufferAttribute([1, 1, 1, 1, 1, 1, 1, 1, 1], 3))
  }
  return geometry
}

describe('合批通道', () => {
  it('每个通道合成一块：顶点翻倍、空通道不建、清空后再挂回', () => {
    const scene = new Scene()
    const channels = createMergedChannels(scene)
    const red = new MeshBasicMaterial()
    const blue = new MeshBasicMaterial()
    const empty = new MeshBasicMaterial()

    const built = channels.rebuild([
      { name: 'red', material: red, pieces: [triangle(0), triangle(2)] },
      { name: 'blue', material: blue, pieces: [triangle(4)] },
      { name: 'empty', material: empty, pieces: [] },
    ])
    expect(built).toBe(2)
    expect(scene.children.map((child) => child.name)).toEqual(['red', 'blue'])
    const redMesh = scene.getObjectByName('red') as Mesh
    expect(redMesh.geometry.getAttribute('position').count).toBe(6)
    expect(scene.getObjectByName('empty')).toBeUndefined()

    channels.rebuild([])
    expect(scene.children).toHaveLength(0)

    channels.rebuild([
      { name: 'red', material: red, pieces: [triangle(0)] },
      { name: 'blue', material: blue, pieces: [triangle(4)] },
    ])
    expect(scene.children).toHaveLength(2)
  })

  it('同名通道重建复用同一个 mesh，场景对象数不涨', () => {
    const scene = new Scene()
    const channels = createMergedChannels(scene)
    const material = new MeshBasicMaterial()
    channels.rebuild([{ name: 'body', material, pieces: [triangle(0)] }])
    const first = scene.getObjectByName('body') as Mesh
    channels.rebuild([{ name: 'body', material, pieces: [triangle(0), triangle(2)] }])
    expect(scene.children).toHaveLength(1)
    expect(scene.getObjectByName('body')).toBe(first)
    expect(first.geometry.getAttribute('position').count).toBe(6)
  })

  it('属性不一致的两块几何直接抛，不静默丢件', () => {
    const channels = createMergedChannels(new Scene())
    const material = new MeshBasicMaterial()
    expect(() =>
      channels.rebuild([{ name: 'body', material, pieces: [triangle(0), triangle(2, false)] }]),
    ).toThrow(/属性不一致/)
  })

  it('placedGeometry 克隆后绕 y 摆到世界，原几何不动', () => {
    const source = triangle(1)
    const placed = placedGeometry(source, placementMatrix(2, 3, Math.PI / 2))
    const position = placed.getAttribute('position')
    // (1, 0, 0) 绕 y 转 90° → (0, 0, -1)，再挪到 (2, 0, 3)
    expect(position.getX(0)).toBeCloseTo(2, 5)
    expect(position.getZ(0)).toBeCloseTo(2, 5)
    expect(source.getAttribute('position').getX(0)).toBe(1)
    expect(placed).not.toBe(source)
  })
})
