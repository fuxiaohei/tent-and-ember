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

/** mulberry32 PRNG：种子 → [0, 1) 序列，用于洗牌等可回放随机 */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** seed 与若干值逐级搅成新种子；同输入必得同输出 */
export function mixSeed(seed: number, ...values: number[]): number {
  let h = seed >>> 0
  for (const value of values) {
    h = Math.imul(h ^ (value + 0x9e3779b9), 2246822519)
    h = Math.imul(h ^ (h >>> 13), 1274126177)
  }
  return (h ^ (h >>> 16)) >>> 0
}

/** Fisher-Yates 洗牌；返回新数组，不改入参 */
export function shuffle<T>(values: readonly T[], rng: () => number): T[] {
  const result = [...values]
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[result[i], result[j]] = [result[j]!, result[i]!]
  }
  return result
}

/** 字符串 FNV-1a：`?seed=cove` 这类文字种子转成 32 位数字 */
export function fnv1a(text: string): number {
  let hash = 2166136261
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}
