/**
 * 地块遮罩：按地块形状烘一张纹理，云影只落在有格子的地方。
 *
 * 纹理铺在帧的世界矩形上（`frameRect`），每像素一个 inside 判定；
 * 着色器按世界坐标取样，网格外自然是 0。
 *
 * 分辨率给足，边缘再做一次羽化：遮罩按格判定，边界天然是六边形的折线，
 * 低分辨率 + 硬 0/255 会在云影边缘留下明显的锯齿。
 */
import { DataTexture, LinearFilter, RedFormat, ClampToEdgeWrapping, UnsignedByteType } from 'three/webgpu'
import { frameRect, tileAtFramePoint, type FrameRect, type TileFrame } from '@src/game/core/hex/coords'
import type { TileMap } from '@src/game/core/hex/tiles'

/** 每个世界单位铺几个像素：边界够细，羽化后看不出台阶 */
const PIXELS_PER_UNIT = 16
/** 羽化半径（遮罩像素）：约 0.3 个世界单位，云影在地块边缘柔和地淡出 */
const FEATHER_TEXELS = 2

export interface MapMask {
  readonly texture: DataTexture
  readonly rect: FrameRect
  readonly width: number
  readonly height: number
}

const clampIndex = (value: number, max: number): number =>
  Math.min(Math.max(value, 0), max)

/** 可分离的盒式模糊：只抹边界，内部仍是纯 255 */
function featherMask(
  data: Uint8Array,
  width: number,
  height: number,
  radius: number,
): Uint8Array {
  const size = radius * 2 + 1
  const horizontal = new Uint8Array(width * height)
  for (let y = 0; y < height; y++) {
    const row = y * width
    let sum = 0
    for (let offset = -radius; offset <= radius; offset++) {
      sum += data[row + clampIndex(offset, width - 1)]!
    }
    for (let x = 0; x < width; x++) {
      horizontal[row + x] = Math.round(sum / size)
      sum +=
        data[row + clampIndex(x + radius + 1, width - 1)]! -
        data[row + clampIndex(x - radius, width - 1)]!
    }
  }

  const output = new Uint8Array(width * height)
  for (let x = 0; x < width; x++) {
    let sum = 0
    for (let offset = -radius; offset <= radius; offset++) {
      sum += horizontal[clampIndex(offset, height - 1) * width + x]!
    }
    for (let y = 0; y < height; y++) {
      output[y * width + x] = Math.round(sum / size)
      sum +=
        horizontal[clampIndex(y + radius + 1, height - 1) * width + x]! -
        horizontal[clampIndex(y - radius, height - 1) * width + x]!
    }
  }
  return output
}

export function buildMapMask(frame: TileFrame, tiles: TileMap): MapMask {
  const rect = frameRect(frame)
  const width = Math.ceil((rect.maxX - rect.minX) * PIXELS_PER_UNIT)
  const height = Math.ceil((rect.maxZ - rect.minZ) * PIXELS_PER_UNIT)
  const data = new Uint8Array(width * height)

  for (let row = 0; row < height; row++) {
    const z = rect.minZ + ((row + 0.5) / height) * (rect.maxZ - rect.minZ)
    for (let col = 0; col < width; col++) {
      const x = rect.minX + ((col + 0.5) / width) * (rect.maxX - rect.minX)
      const coord = tileAtFramePoint(frame, x, z)
      const inside = coord !== null && tiles.get(coord)?.inside === true
      // 纹理行 0 对应 minZ：用 flipY = false 直接按行号铺
      data[row * width + col] = inside ? 255 : 0
    }
  }

  const texture = new DataTexture(
    featherMask(data, width, height, FEATHER_TEXELS),
    width,
    height,
    RedFormat,
    UnsignedByteType,
  )
  texture.flipY = false
  texture.wrapS = ClampToEdgeWrapping
  texture.wrapT = ClampToEdgeWrapping
  texture.minFilter = LinearFilter
  texture.magFilter = LinearFilter
  texture.needsUpdate = true

  return { texture, rect, width, height }
}
