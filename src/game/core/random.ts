/**
 * 确定性随机工具：格子哈希与值噪声。
 *
 * 全部输出只由输入决定（不含 Math.random），同一 seed 永远同一张图；
 * 各域之间的差异用不同的 salt 表达。
 */

/** 2D 格子哈希 → [0, 1)（值噪声的格点来源） */
export function hash2(x: number, y: number, seed: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 2246822519)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/** 单值 + salt 哈希 → [0, 1)；用于由 seed 决定的每局全局参数 */
export function hashUnit(value: number, salt: number): number {
  let h = Math.imul(value ^ salt, 2246822519)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/** 2D 值噪声：格点 hash2 + smoothstep 双线性插值 */
export function valueNoise(x: number, y: number, seed: number): number {
  const x0 = Math.floor(x)
  const y0 = Math.floor(y)
  const fx = x - x0
  const fy = y - y0
  const sx = fx * fx * (3 - 2 * fx)
  const sy = fy * fy * (3 - 2 * fy)
  const a = hash2(x0, y0, seed) + (hash2(x0 + 1, y0, seed) - hash2(x0, y0, seed)) * sx
  const b =
    hash2(x0, y0 + 1, seed) + (hash2(x0 + 1, y0 + 1, seed) - hash2(x0, y0 + 1, seed)) * sx
  return a + (b - a) * sy
}
