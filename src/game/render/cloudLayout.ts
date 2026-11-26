/**
 * 云影的摆位与漂移：多云天里一片片影子铺满地块，朝一个随机方向匀速飘。
 *
 * 位置用抖动过的网格铺在「地块 + 边距」的矩形里，出界就从对面绕回来（绕回发生在图外）；
 * 方向、速度、每片的形状都由种子决定 —— 切到多云时换一个种子就是另一套云影。
 * 只做纯数学，遮罩与材质在 `cloudShadows.ts`。
 */
import type { FrameRect } from '@src/game/core/hex/coords'
import { mixSeed, mulberry32 } from '@src/game/core/random'

/** 影子铺开的矩形：地块四周各留这么多（大于最大半径），绕回时影子已经全在图外 */
const FIELD_MARGIN = 10
/** 影子的排布：四排 × 每排七片，抖动后铺满整块地 */
const SHADOW_ROWS = 4
const SHADOW_COLS = 7
/** 影子半径区间（世界单位） */
const RADIUS_MIN = 6
const RADIUS_SPREAD = 2
/** 网格抖动：比例越小越整齐，越大越像自然分布 */
const X_JITTER = 0.6
const Z_JITTER = 0.6
/** 漂移速度区间：每缩放秒（`advance` 的 `scaledSeconds`，1× 下等于现实秒）多少世界单位 */
const SPEED_MIN = 2.0
const SPEED_SPREAD = 2.8
/** 盐值：位置 / 方向 / 形状各自一条流，改一个不动另一个 */
const PLACE_SALT = 0x6a09e667
const DIRECTION_SALT = 0xbb67ae85
const SHAPE_SALT = 0x3c6ef372

/** 漂移区域：地块矩形四周各留 `FIELD_MARGIN` */
export interface ShadowArea {
  readonly minX: number
  readonly maxX: number
  readonly minZ: number
  readonly maxZ: number
}

/** 一片云影：位置、半径、形状种子 */
export interface ShadowBlob {
  readonly x: number
  readonly z: number
  readonly radius: number
  readonly shape: number
}

/** 一整套云影：铺开的区域、飘的方向与速度、每一片影子 */
export interface ShadowField {
  readonly area: ShadowArea
  readonly speed: number
  /** 单位向量 */
  readonly direction: { readonly x: number; readonly z: number }
  readonly blobs: readonly ShadowBlob[]
}

export function shadowArea(rect: FrameRect): ShadowArea {
  return {
    minX: rect.minX - FIELD_MARGIN,
    maxX: rect.maxX + FIELD_MARGIN,
    minZ: rect.minZ - FIELD_MARGIN,
    maxZ: rect.maxZ + FIELD_MARGIN,
  }
}

/** 按种子铺一套云影：方向、速度、每片的半径与形状都在这里定下来 */
export function layoutCloudShadows(rect: FrameRect, seed: number): ShadowField {
  const area = shadowArea(rect)
  const width = area.maxX - area.minX
  const depth = area.maxZ - area.minZ
  const placeRng = mulberry32(mixSeed(seed, PLACE_SALT))
  const directionRng = mulberry32(mixSeed(seed, DIRECTION_SALT))
  const shapeRng = mulberry32(mixSeed(seed, SHAPE_SALT))
  const blobs: ShadowBlob[] = []

  for (let row = 0; row < SHADOW_ROWS; row++) {
    for (let col = 0; col < SHADOW_COLS; col++) {
      blobs.push({
        x: area.minX + ((col + 0.5 + (placeRng() - 0.5) * X_JITTER) / SHADOW_COLS) * width,
        z: area.minZ + ((row + 0.5 + (placeRng() - 0.5) * Z_JITTER) / SHADOW_ROWS) * depth,
        radius: RADIUS_MIN + placeRng() * RADIUS_SPREAD,
        shape: Math.floor(shapeRng() * 0x7fffffff),
      })
    }
  }

  const angle = directionRng() * Math.PI * 2
  return {
    area,
    speed: SPEED_MIN + directionRng() * SPEED_SPREAD,
    direction: { x: Math.cos(angle), z: Math.sin(angle) },
    blobs,
  }
}

/** 数值在 [min, max) 里循环 */
function wrap(value: number, min: number, max: number): number {
  const size = max - min
  return min + (((value - min) % size) + size) % size
}

/** 某一时刻一片影子的位置：沿方向匀速飘，出界从对面绕回 */
export function shadowPositionAt(
  blob: ShadowBlob,
  field: ShadowField,
  seconds: number,
): { readonly x: number; readonly z: number } {
  const travel = seconds * field.speed
  return {
    x: wrap(blob.x + field.direction.x * travel, field.area.minX, field.area.maxX),
    z: wrap(blob.z + field.direction.z * travel, field.area.minZ, field.area.maxZ),
  }
}