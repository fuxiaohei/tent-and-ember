/**
 * 贴地软阴影：只有位置，颜色 / 透明度由材质给。
 * 树影、石影、建筑影共用同一片圆盘的画法，各自的层数与大小自己叠。
 */
import { SHADOW_LAYER_Y } from '@src/game/models/layers'
import { TAU } from '@src/game/models/kit/geometry'

/** 一层贴地阴影圆盘（朝上的扇面） */
export function pushShadowDisc(
  positions: number[],
  cx: number,
  cz: number,
  y: number,
  radius: number,
  segments = 8,
): void {
  for (let index = 0; index < segments; index++) {
    const a0 = (index / segments) * TAU
    const a1 = ((index + 1) / segments) * TAU
    positions.push(cx, y, cz)
    positions.push(cx + Math.cos(a1) * radius, y, cz + Math.sin(a1) * radius)
    positions.push(cx + Math.cos(a0) * radius, y, cz + Math.sin(a0) * radius)
  }
}

/**
 * 贴地的一片软阴影：几块由浅到深的圆盘叠出来 —— 每座建筑自己说哪几块地有影子。
 * `radius` 是这块影子的相对大小（1 是标准大小）。
 */
export function pushSoftShadow(
  positions: number[],
  discs: readonly { readonly x: number; readonly z: number; readonly radius: number }[],
  y = SHADOW_LAYER_Y,
): void {
  for (const disc of discs) {
    // 第三圈是最小最深的接触芯：大件落地那一点先暗下去
    for (const scale of [1, 0.62, 0.3]) {
      pushShadowDisc(positions, disc.x, disc.z, y, 0.46 * disc.radius * scale)
    }
  }
}
