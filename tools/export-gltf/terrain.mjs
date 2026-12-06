/**
 * P3.3 地形季节色板：地面 / 湖面的换季色不是烘出来的网格，而是 `render/terrainPalette.ts` 的一组纯函数。
 *
 * 这里把它的**输入**（常量，含模块私有的两个盐值与季节变换表 —— 从源码里抠，抠不到就炸，
 * 免得 Go 侧抄一份没人对过的值）与**输出**（`colorOf` / `groundJitter` / `lakePairSum`
 * 在一批格子 × 四季上的原样结果）落成对拍基准，Go 侧（P4.2 地面层）照此移植后逐 float 对拍。
 *
 * 自检：用抠出来的常量在 JS 里把 `colorOf` 重写一遍，与 TS 的输出逐 float 比；
 * 盐值 / 色板 / 变换表任一项抠错或漏抠，这里就会超差。
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const SOURCE = 'src/game/render/terrainPalette.ts'

const hexOf = (color) => `#${color.getHexString()}`
const rgbOf = (color) => [color.r, color.g, color.b]

/** 源码里模块私有常量的文本块（配对花括号），抠不到就报错 */
function blockOf(source, name) {
  const start = source.indexOf(`const ${name}`)
  if (start < 0) throw new Error(`[bake] ${SOURCE}: 找不到常量 ${name}`)
  const open = source.indexOf('{', start)
  let depth = 0
  for (let index = open; index < source.length; index++) {
    if (source[index] === '{') depth++
    else if (source[index] === '}') {
      depth--
      if (depth === 0) return source.slice(open, index + 1)
    }
  }
  throw new Error(`[bake] ${SOURCE}: 常量 ${name} 的花括号没配对`)
}

function numberOf(source, name) {
  const hit = new RegExp(`const ${name} = (0x[0-9a-fA-F]+|\\d+)`).exec(source)
  if (hit === null) throw new Error(`[bake] ${SOURCE}: 找不到常量 ${name}`)
  return Number(hit[1])
}

/** 四季的地面变换表：`{ hue, saturation, lift }`（hue 为 null = 不换色相） */
function shiftTableOf(source) {
  const table = {}
  const pattern = /(\w+):\s*\{\s*hue:\s*(null|-?[\d.]+),\s*saturation:\s*(-?[\d.]+),\s*lift:\s*(-?[\d.]+)\s*,?\s*\}/g
  for (const hit of blockOf(source, 'SEASON_GROUND_SHIFT').matchAll(pattern)) {
    table[hit[1]] = { hue: hit[2] === 'null' ? null : Number(hit[2]), saturation: Number(hit[3]), lift: Number(hit[4]) }
  }
  return table
}

/** 石头只跟两成变化：`rocky` / `gravel` 的权重 */
function weightTableOf(source) {
  const table = {}
  for (const hit of blockOf(source, 'SEASON_GROUND_WEIGHT').matchAll(/(\w+):\s*(-?[\d.]+)/g)) {
    table[hit[1]] = Number(hit[2])
  }
  return table
}

const worst = (a, b) => {
  let max = 0
  for (let index = 0; index < a.length; index++) max = Math.max(max, Math.abs(a[index] - b[index]))
  return max
}

export async function bakeTerrain({ load, tsRoot, Color, SRGBColorSpace }) {
  const palette = await load('/src/game/render/terrainPalette.ts')
  const terrain = await load('/src/game/core/hex/terrain.ts')
  const baseColors = await load('/src/game/core/hex/terrainColors.ts')
  const season = await load('/src/game/core/season.ts')
  const random = await load('/src/game/core/random.ts')

  const source = readFileSync(join(tsRoot, SOURCE), 'utf8')
  const flatEarthSalt = numberOf(source, 'FLAT_EARTH_SALT')
  const lakeDeepenSalt = numberOf(source, 'LAKE_DEEPEN_SALT')
  const shiftTable = shiftTableOf(source)
  const weightTable = weightTableOf(source)
  for (const name of season.SEASON_ORDER) {
    if (shiftTable[name] === undefined) throw new Error(`[bake] ${SOURCE}: 季节变换表缺 ${name}`)
  }

  const hexes = {
    flatEarth: palette.FLAT_EARTH,
    flatAutumn: palette.FLAT_AUTUMN,
    flatEarthAutumn: palette.FLAT_EARTH_AUTUMN,
    flatWinter: palette.FLAT_WINTER,
    flatEarthWinter: palette.FLAT_EARTH_WINTER,
    lakeDeepen: palette.LAKE_DEEPEN,
    lakeFrozen: palette.LAKE_FROZEN,
    lakeFrozenDeepen: palette.LAKE_FROZEN_DEEPEN,
    deepLakeFrozen: palette.DEEPLAKE_FROZEN,
  }

  // —— 用抠出来的常量重写一遍 colorOf（自检用，也是 Go 侧移植的参考实现） ——
  const linear = (hex) => rgbOf(new Color(hex))
  const isFlatEarth = (col, row, seed) => random.hash2(col, row, seed ^ flatEarthSalt) < 0.5
  const isLakeDeepen = (col, row, seed) => random.hash2(col, row, seed ^ lakeDeepenSalt) < 0.5
  const seasonal = new Map()
  const seasonalTerrainColor = (name, target) => {
    const key = `${target}:${name}`
    if (seasonal.has(key)) return seasonal.get(key)
    const color = new Color(baseColors.TERRAIN_COLORS[name])
    const shift = shiftTable[target]
    if (shift.hue !== null) {
      const hsl = { h: 0, s: 0, l: 0 }
      color.getHSL(hsl, SRGBColorSpace)
      color.setHSL(shift.hue / 360, hsl.s * shift.saturation, hsl.l + (0.97 - hsl.l) * shift.lift, SRGBColorSpace)
      const weight = weightTable[name] ?? 1
      if (weight < 1) color.lerp(new Color(baseColors.TERRAIN_COLORS[name]), 1 - weight)
    }
    seasonal.set(key, color)
    return color
  }
  const colorOfMine = (name, col, row, seed, target) => {
    if (name === 'flat') {
      const earth = isFlatEarth(col, row, seed)
      if (target === 'autumn') return linear(earth ? hexes.flatEarthAutumn : hexes.flatAutumn)
      if (target === 'winter') return linear(earth ? hexes.flatEarthWinter : hexes.flatWinter)
      return linear(earth ? hexes.flatEarth : baseColors.TERRAIN_COLORS.flat)
    }
    if (name === 'lake') {
      const deepen = isLakeDeepen(col, row, seed)
      if (season.isFrozenSeason(target)) return linear(deepen ? hexes.lakeFrozenDeepen : hexes.lakeFrozen)
      return linear(deepen ? hexes.lakeDeepen : baseColors.TERRAIN_COLORS.lake)
    }
    if (name === 'deeplake') {
      return linear(season.isFrozenSeason(target) ? hexes.deepLakeFrozen : baseColors.TERRAIN_COLORS.deeplake)
    }
    return rgbOf(seasonalTerrainColor(name, target))
  }

  // —— 采样格子：两个盐值各命中两支（自检里断言），种子与坐标都取几组 ——
  const seeds = [0, 42, 20261113]
  const coords = [
    [0, 0],
    [1, 0],
    [3, 5],
    [7, 2],
    [12, 9],
  ]
  const cells = []
  let earthHits = 0
  let deepenHits = 0
  let colorError = 0
  for (const seed of seeds) {
    for (const [col, row] of coords) {
      const colors = {}
      for (const name of terrain.TERRAIN_ORDER) {
        colors[name] = {}
        for (const target of season.SEASON_ORDER) {
          const ts = palette.colorOf(name, col, row, seed, target)
          const mine = colorOfMine(name, col, row, seed, target)
          colorError = Math.max(colorError, worst(ts, mine))
          colors[name][target] = Array.from(ts)
        }
      }
      if (isFlatEarth(col, row, seed)) earthHits++
      if (isLakeDeepen(col, row, seed)) deepenHits++
      cells.push({ col, row, seed, jitter: palette.groundJitter(col, row, seed), colors })
    }
  }
  const sampleCount = seeds.length * coords.length
  if (earthHits === 0 || earthHits === sampleCount) throw new Error(`[bake] 采样格子没覆盖土黄两支：${earthHits}/${sampleCount}`)
  if (deepenHits === 0 || deepenHits === sampleCount) throw new Error(`[bake] 采样格子没覆盖深水两支：${deepenHits}/${sampleCount}`)
  if (colorError > 1e-12) throw new Error(`[bake] 地形色板自检超差：${colorError}（抠出来的常量与 TS 不一致）`)

  // —— 湖面两档色之和（翻色用）：冻上时换成冰面那一对 ——
  const lakePairSum = {}
  let pairError = 0
  for (const target of season.SEASON_ORDER) {
    const ts = palette.lakePairSum(target)
    const frozen = season.isFrozenSeason(target)
    const shallow = linear(frozen ? hexes.lakeFrozen : baseColors.TERRAIN_COLORS.lake)
    const deepen = linear(frozen ? hexes.lakeFrozenDeepen : hexes.lakeDeepen)
    const mine = [shallow[0] + deepen[0], shallow[1] + deepen[1], shallow[2] + deepen[2]]
    pairError = Math.max(pairError, worst(ts, mine))
    lakePairSum[target] = Array.from(ts)
  }
  if (pairError > 1e-12) throw new Error(`[bake] 湖面翻色对自检超差：${pairError}`)

  console.log(
    `[bake] 地形季节色板自检 ${sampleCount} 格 × ${terrain.TERRAIN_ORDER.length} 地形 × ${season.SEASON_ORDER.length} 季：` +
      `重写 colorOf 偏差 ≤ ${colorError.toExponential(1)} · 土黄 ${earthHits}/${sampleCount} · 深水 ${deepenHits}/${sampleCount}`,
  )

  const withRgb = (hex) => ({ hex, rgb: linear(hex) })
  return {
    golden: {
      note:
        'render/terrainPalette.ts 的输入与原样输出：constants 是移植要用的全部常量（盐值与季节变换表从源码抠出，' +
        'Go 侧不要再手抄一遍），cells[].colors[地形][季节] 是 colorOf 的结果，jitter 是 groundJitter，' +
        'lakePairSum 是湖面翻色用的两档色之和',
      seasons: Array.from(season.SEASON_ORDER),
      constants: {
        seasonFadeSeconds: season.SEASON_FADE_SECONDS,
        flatEarthSalt,
        lakeDeepenSalt,
        seasonGroundShift: shiftTable,
        seasonGroundWeight: weightTable,
        terrainColors: Object.fromEntries(
          terrain.TERRAIN_ORDER.map((name) => [name, withRgb(baseColors.TERRAIN_COLORS[name])]),
        ),
        flatEarth: withRgb(hexes.flatEarth),
        flatAutumn: withRgb(hexes.flatAutumn),
        flatEarthAutumn: withRgb(hexes.flatEarthAutumn),
        flatWinter: withRgb(hexes.flatWinter),
        flatEarthWinter: withRgb(hexes.flatEarthWinter),
        lakeDeepen: withRgb(hexes.lakeDeepen),
        lakeFrozen: withRgb(hexes.lakeFrozen),
        lakeFrozenDeepen: withRgb(hexes.lakeFrozenDeepen),
        deepLakeFrozen: withRgb(hexes.deepLakeFrozen),
      },
      cells,
      lakePairSum,
    },
  }
}
