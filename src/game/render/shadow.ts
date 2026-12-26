/** 贴地圆盘：圆心到边缘的距离由顶点插值，树石显形时整片再跟着地块淡入。 */
import { DoubleSide, MeshBasicNodeMaterial } from 'three/webgpu'
import { select, smoothstep, uint, varying, vertexIndex } from 'three/tsl'
import type { RevealAlpha } from './reveal'

export function createShadowMaterial(color: string, opacity: number, reveal?: RevealAlpha): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial({
    color,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    forceSinglePass: true,
  })
  // pushShadowDisc 是无索引扇面，每个三角形的第一个顶点都是圆心。
  const center = varying(select(vertexIndex.mod(uint(3)).equal(uint(0)), 1.0, 0.0))
  const alpha = smoothstep(0, 0.46, center).mul(opacity * 1.45)
  material.opacityNode = reveal ? alpha.mul(reveal) : alpha
  return material
}
