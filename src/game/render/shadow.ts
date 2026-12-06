/**
 * 贴地软阴影材质：树影与石影只有颜色 / 透明度不同，其余参数完全一样 —— 别再各写一遍。
 *
 * 透明、不写深度（免得挡住同一层里先后画上的圆盘）、双面（阴影是平铺的圆盘，
 * 俯角再低也不会翻面）。岛图与素材页共用。
 */
import { DoubleSide, MeshBasicMaterial } from 'three/webgpu'

export function createShadowMaterial(color: string, opacity: number): MeshBasicMaterial {
  return new MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    depthWrite: false,
    side: DoubleSide,
    // 贴地圆盘：透明双面默认分两遍画，背面那遍一个像素都落不上，单遍即可
    forceSinglePass: true,
  })
}
