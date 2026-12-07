import { describe, expect, it } from 'vitest'
import { InstancedMesh, PointsNodeMaterial, Scene, Vector3 } from 'three/webgpu'
import { createEffectsLayer } from '@src/game/render/confetti'

/** 喷一撮烟花，读回这一撮的粒径（像素） */
function fireworkSize(pixelsPerUnit: number): number {
  const scene = new Scene()
  const layer = createEffectsLayer(scene, () => pixelsPerUnit)
  layer.burst(new Vector3(0, 1, 0), 'firework')
  const mesh = scene.children.find((child): child is InstancedMesh => child instanceof InstancedMesh)!
  const sizeNode = (mesh.material as PointsNodeMaterial).sizeNode as unknown as { value: number }
  const size = sizeNode.value
  layer.dispose()
  return size
}

describe('粒子粒径', () => {
  it('正交相机下粒径是像素：按「世界尺寸 × 每单位像素」换算，跟着缩放走', () => {
    return expect({
      // 世界尺寸 0.12：换算后是像素级，不是亚像素
      px: fireworkSize(64),
      // 缩放翻倍（每单位像素翻倍）粒径跟着翻倍
      double: fireworkSize(128) / fireworkSize(64),
    }).toEqual({ px: 0.12 * 64, double: 2 })
  })
})
