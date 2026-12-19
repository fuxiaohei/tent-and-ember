import { it, expect } from 'vitest'
import { Color } from 'three/webgpu'
import { buildTerrainSpecimens, type TerrainSpecimen } from '@src/game/core/hex/specimens'
import { SEASON_ORDER } from '@src/game/core/season'
import { HEX_CORNERS } from '@src/game/core/hex/coords'
import { terrainTileColorsOf } from '@src/game/models/terrain/tilePalette'
import {
  buildTerrainTile,
  collectTerrainTileColors,
  type TerrainTileBatch,
} from '@src/game/models/terrain/tileModel'
import {
  buildBladeGeometry,
  buildFlowerHeadGeometry,
} from '@src/game/models/terrain/bladeModel'
import { WATER_TOP_Y } from '@src/game/models/terrain/tileParts'

const SPECIMENS = buildTerrainSpecimens()

/** 地表主体色：老纯色地板的绿阶（测试用一对真的中绿两档） */
const SURFACE: readonly [Color, Color] = [new Color('#d1e3a7'), new Color('#c2d694')]

/** 单件几何的三角面数：实例画 N 遍就算 N 次 */
const BLADE_TRIS = buildBladeGeometry().getAttribute('position').count / 3
const HEAD_TRIS = buildFlowerHeadGeometry().getAttribute('position').count / 3

function build(specimen: TerrainSpecimen, snow = false): TerrainTileBatch {
  return buildTerrainTile(specimen, terrainTileColorsOf('spring', snow), SURFACE)
}

/** 静态件的顶点色 */
function surfaceColors(batch: TerrainTileBatch): number[] {
  return Array.from(batch.colors.array as Float32Array)
}

/** 一批实例的当前色（A/B 交错） */
function instanceColors(batch: TerrainTileBatch, kind: 'blades' | 'heads'): number[] {
  return Array.from(batch[kind].colorsNow.array as Float32Array)
}

/** 全部颜色（静态 + 两组实例）：看雪盖盖到多白 */
function allColors(batch: TerrainTileBatch): number[] {
  return [...surfaceColors(batch), ...instanceColors(batch, 'blades'), ...instanceColors(batch, 'heads')]
}

/** 平均亮度：雪盖只换色，整批颜色该明显提亮 */
function meanLuminance(colors: readonly number[]): number {
  let sum = 0
  let count = 0
  for (let index = 0; index < colors.length; index += 3) {
    sum += colors[index]! * 0.2126 + colors[index + 1]! * 0.7152 + colors[index + 2]! * 0.0722
    count++
  }
  return sum / count
}

/** 六边形包含：到六条边的投影都不越过内切半径（角点正好落在边界上） */
function outsideHex(x: number, z: number): boolean {
  for (const corner of HEX_CORNERS) {
    const normal = Math.atan2(corner.z, corner.x) + Math.PI / 6
    if (Math.abs(x * Math.cos(normal) + z * Math.sin(normal)) > 0.866 + 0.005) return true
  }
  return false
}

/** 交错缓冲的整份数组（倒幅 / 风摆实例属性都在交错缓冲里） */
function interleaved(attr: unknown): Float32Array {
  return (attr as { data: { array: Float32Array } }).data.array
}

/** 水面样张：细节天然稀，预算带与波光规则按它分家 */
function isWater(specimen: TerrainSpecimen): boolean {
  return specimen.terrain === 'lake' || specimen.terrain === 'deeplake'
}

/** 一批实例的落点与尖端（矩阵平移 + 倒幅）：摆位不能跑出本格 */
function instanceReaches(batch: TerrainTileBatch, kind: 'blades' | 'heads'): { x: number; z: number }[] {
  const pack = batch[kind]
  const out: { x: number; z: number }[] = []
  const motionArray = interleaved(pack.geometry.getAttribute('bladeLean'))
  for (let index = 0; index < pack.count; index++) {
    const x = pack.matrices[index * 16 + 12]!
    const z = pack.matrices[index * 16 + 14]!
    out.push({ x, z })
    // 尖端 = 落点 + 倒幅（草叶才有；花头倒幅 0）
    const leanX = motionArray[index * 5]!
    const leanZ = motionArray[index * 5 + 1]!
    out.push({ x: x + leanX, z: z + leanZ })
  }
  return out
}

it('同一份样张两次建出来一字不差，摆位与颜色都由种子定死', () => {
  for (const specimen of SPECIMENS) {
    const first = build(specimen)
    const second = build(specimen)
    expect({
      id: specimen.id,
      positions: Array.from(first.geometry.getAttribute('position').array as Float32Array),
      surface: surfaceColors(first),
      matrices: Array.from(first.blades.matrices),
      bladeColors: instanceColors(first, 'blades'),
      headColors: instanceColors(first, 'heads'),
    }).toEqual({
      id: specimen.id,
      positions: Array.from(second.geometry.getAttribute('position').array as Float32Array),
      surface: surfaceColors(second),
      matrices: Array.from(second.blades.matrices),
      bladeColors: instanceColors(second, 'blades'),
      headColors: instanceColors(second, 'heads'),
    })
  }
})

it('细节不出本格：静态顶点、草叶落点与尖端都在六边形内，高度不冒草高', () => {
  for (const specimen of SPECIMENS) {
    const batch = build(specimen)
    const positions = Array.from(batch.geometry.getAttribute('position').array as Float32Array)
    const points: number[][] = []
    let top = 0
    for (let index = 0; index < positions.length; index += 3) {
      points.push([positions[index]!, positions[index + 1]!, positions[index + 2]!])
    }
    for (const reach of [...instanceReaches(batch, 'blades'), ...instanceReaches(batch, 'heads')]) {
      points.push([reach.x, 0, reach.z])
    }
    // 实例的高度：草叶 = 平移 y + 缩放 y（单件高 1），花头 = 平移 y + 单件高（缩放就是大小）
    for (let index = 0; index < batch.blades.count; index++) {
      top = Math.max(top, batch.blades.matrices[index * 16 + 13]! + batch.blades.matrices[index * 16 + 5]!)
    }
    batch.heads.geometry.computeBoundingBox()
    const headHeight = batch.heads.geometry.boundingBox!.max.y
    for (let index = 0; index < batch.heads.count; index++) {
      top = Math.max(top, batch.heads.matrices[index * 16 + 13]! + headHeight * batch.heads.matrices[index * 16 + 5]!)
    }
    const outside = points.filter(([x, , z]) => outsideHex(x!, z!))
    expect({ id: specimen.id, outside, top: top <= 0.3 }).toEqual({
      id: specimen.id,
      outside: [],
      top: true,
    })
  }
})

it('花从草丛中长出，花头贴住茎尖并同步摇摆', () => {
  for (const specimen of SPECIMENS.filter(({ terrain }) => terrain === 'grass' || terrain === 'meadow')) {
    const batch = build(specimen)
    const { blades, heads, bladeBase } = batch
    const reaches = instanceReaches(batch, 'blades')
    const leaves = reaches.slice(0, bladeBase * 2).filter((_, j) => j % 2 === 0)
    const stems = interleaved(blades.geometry.getAttribute('bladeLean'))
    const flowers = interleaved(heads.geometry.getAttribute('bladeLean'))
    const detached: number[] = []
    for (let i = 0; i < heads.count; i++) {
      const stem = bladeBase + i
      const root = reaches[stem * 2]!
      const tip = reaches[stem * 2 + 1]!
      const rooted = leaves.some(({ x, z }) => Math.hypot(x - root.x, z - root.z) < 0.02)
      const gap = Math.hypot(
        tip.x - heads.matrices[i * 16 + 12]!,
        blades.matrices[stem * 16 + 13]! + blades.matrices[stem * 16 + 5]! - heads.matrices[i * 16 + 13]!,
        tip.z - heads.matrices[i * 16 + 14]!
      )
      const synced = [2, 3, 4].every((k) => stems[stem * 5 + k] === flowers[i * 5 + k])
      if (!rooted || gap > 1e-6 || !synced) detached.push(i)
    }
    expect({ blooming: heads.count > 0, detached }).toEqual({ blooming: true, detached: [] })
  }
})

it('草叶吃风、地面不动：单件柔度升到 1，静态顶点全是 0，吃风实例有摆幅', () => {
  const bladeMix = buildBladeGeometry().getAttribute('bladeMix')
  const headMix = buildFlowerHeadGeometry().getAttribute('bladeMix')
  const flexOf = (mix: { array: ArrayLike<number>; count: number }): number[] => {
    const out: number[] = []
    for (let index = 0; index < mix.count; index++) out.push(mix.array[index * 2]!)
    return out
  }
  const bladeFlex = flexOf(bladeMix)
  const headFlex = flexOf(headMix)
  for (const specimen of SPECIMENS) {
    const batch = build(specimen)
    const staticFlex = Array.from(
      batch.geometry.getAttribute('swayFlex').array as Float32Array,
    )
    const motionArray = interleaved(batch.blades.geometry.getAttribute('bladeWind'))
    let deadSway = 0
    for (let index = 0; index < batch.blades.count; index++) {
      if (!(motionArray[index * 5 + 3]! > 0 && motionArray[index * 5 + 4]! > 0)) deadSway++
    }
    expect({
      id: specimen.id,
      staticMoving: staticFlex.filter((value) => value > 0).length,
      minBladeFlex: Math.min(...bladeFlex),
      maxBladeFlex: Math.max(...bladeFlex),
      headFlex: [...new Set(headFlex)],
      deadSway,
    }).toEqual({
      id: specimen.id,
      staticMoving: 0,
      minBladeFlex: 0,
      maxBladeFlex: 1,
      headFlex: [1],
      deadSway: 0,
    })
  }
})

it('雪盖只换色不添几何：位置与实例矩阵一字不差，整批颜色盖白一截', () => {
  for (const specimen of SPECIMENS) {
    const bare = build(specimen)
    const snowy = build(specimen, true)
    expect({
      id: specimen.id,
      positions: Array.from(snowy.geometry.getAttribute('position').array as Float32Array),
      matrices: Array.from(snowy.blades.matrices),
      brighter: meanLuminance(allColors(snowy)) > meanLuminance(allColors(bare)) + 0.08,
    }).toEqual({
      id: specimen.id,
      positions: Array.from(bare.geometry.getAttribute('position').array as Float32Array),
      matrices: Array.from(bare.blades.matrices),
      brighter: true,
    })
  }
})

it('换季只重算颜色：四季 × 雪盖的颜色长度都和几何 / 实例对得上', () => {
  for (const specimen of SPECIMENS) {
    const batch = build(specimen)
    const surface = (batch.colors.array as Float32Array).length
    const blades = (batch.blades.colorsNow.array as Float32Array).length
    const heads = (batch.heads.colorsNow.array as Float32Array).length
    for (const season of SEASON_ORDER) {
      for (const snow of [false, true]) {
        const sets = collectTerrainTileColors(specimen, terrainTileColorsOf(season, snow), SURFACE)
        expect({
          id: specimen.id,
          season,
          snow,
          lengths: [sets.surface.length, sets.blades.length, sets.heads.length],
        }).toEqual({ id: specimen.id, season, snow, lengths: [surface, blades, heads] })
      }
    }
  }
})

it('三角面落在预算带里：草地细节铺得开又不爆面，水面只留台体与零星石头', () => {
  for (const specimen of SPECIMENS) {
    const batch = build(specimen)
    const surfaceTris = (batch.geometry.getAttribute('position').count ?? 0) / 3
    const triangles = surfaceTris + batch.blades.count * BLADE_TRIS + batch.heads.count * HEAD_TRIS
    // 水面没细节可铺：地板只守「别是空样张」，上限不变
    const floor = isWater(specimen) ? 40 : 300
    expect({ id: specimen.id, band: triangles >= floor && triangles <= 1200 }).toEqual({
      id: specimen.id,
      band: true,
    })
  }
})

it('波光只落在水面：标了波光的顶点贴着水面高度，干地一张都不标', () => {
  for (const specimen of SPECIMENS) {
    const batch = build(specimen)
    const positions = batch.geometry.getAttribute('position')
    const waterMix = batch.geometry.getAttribute('waterMix')
    let marked = 0
    let offSurface = 0
    for (let index = 0; index < positions.count; index++) {
      if (!(waterMix.array[index]! > 0)) continue
      marked++
      if (Math.abs(positions.getY(index) - WATER_TOP_Y) > 1e-9) offSurface++
    }
    expect({
      id: specimen.id,
      marked: isWater(specimen) ? marked > 0 : marked === 0,
      offSurface,
    }).toEqual({ id: specimen.id, marked: true, offSurface: 0 })
  }
})
