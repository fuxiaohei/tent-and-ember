import { it, expect } from 'vitest'
import { tileAt, tileCenter, tileKey, type TileCoord } from '@src/game/core/hex/coords'
import type { Terrain } from '@src/game/core/hex/terrain'
import { FIELD_TOP_Y, bandRowOf, buildTerrainField, type TerrainSurfaceOf } from '@src/game/models/terrain/terrainField'
import { terrainTileColorsOf } from '@src/game/models/terrain/tilePalette'

/** 一小张 6×12 的测试图（两带）：上半草地、下半平地，(0, 0)~(2, 0) 是湖 */
const COLS = 6
const ROWS = 12
const cells: TileCoord[] = []
for (let row = 0; row < ROWS; row++) {
  for (let col = 0; col < COLS; col++) cells.push({ col, row })
}
const terrainOf = (coord: TileCoord): Terrain | undefined =>
  coord.row === 0 && coord.col <= 2 ? 'lake' : coord.row < 6 ? 'grass' : 'flat'

/** 地表主体色：注入的老纯色地板配色（测试用一对固定值） */
const surfaceOf: TerrainSurfaceOf = () => [0.85, 0.92, 0.75]

/** 建场：挡草表给可变引用，重建一带时读的是当前那份 */
function build(blocked: Set<string> = new Set()) {
  return buildTerrainField(cells, terrainOf, {
    seed: 42,
    blocked: () => blocked,
    density: 1,
    palette: terrainTileColorsOf('spring', false),
  })
}

type Field = ReturnType<typeof build>

/** 全场草叶落点（矩阵平移列） */
function bladeOrigins(field: Field): { x: number; z: number }[] {
  const out: { x: number; z: number }[] = []
  for (const band of field.bands) {
    for (let index = 0; index < band.blades.count; index++) {
      out.push({ x: band.blades.matrices[index * 16 + 12]!, z: band.blades.matrices[index * 16 + 14]! })
    }
  }
  return out
}

/** 落在某一格的草叶数 */
function bladesOn(field: Field, coord: TileCoord): number {
  return bladeOrigins(field).filter((origin) => {
    const at = tileAt(origin.x, origin.z)
    return at.col === coord.col && at.row === coord.row
  }).length
}

/** 落在某一格的花头数 */
function headsOn(field: Field, coord: TileCoord): number {
  const origins: { x: number; z: number }[] = []
  for (const band of field.bands) {
    for (let index = 0; index < band.heads.count; index++) {
      origins.push({
        x: band.heads.matrices[index * 16 + 12]!,
        z: band.heads.matrices[index * 16 + 14]!,
      })
    }
  }
  return origins.filter((origin) => {
    const at = tileAt(origin.x, origin.z)
    return at.col === coord.col && at.row === coord.row
  }).length
}

it('同一份种子两次建场一字不差，实例色重算也走同一条流', () => {
  const first = build()
  const second = build()
  const snapshot = (field: Field) =>
    field.bands.map((band) => ({
      positions: Array.from(band.geometry.getAttribute('position').array as Float32Array),
      matrices: Array.from(band.blades.matrices),
      colors: Array.from(band.blades.colorsNow.array as Float32Array),
    }))
  expect(snapshot(first)).toEqual(snapshot(second))
  first.recolor('next', terrainTileColorsOf('autumn', false), 0, surfaceOf)
  second.recolor('next', terrainTileColorsOf('autumn', false), 0, surfaceOf)
  expect(
    first.bands.map((band) => Array.from(band.blades.colorsNext.array as Float32Array)),
  ).toEqual(second.bands.map((band) => Array.from(band.blades.colorsNext.array as Float32Array)))
})

it('草长在自己格里、水格的水草按点缀开张：开张两丛、纯水面一根没有，都不长花', () => {
  const field = build()
  const onMap = new Set(cells.map(tileKey))
  for (const origin of bladeOrigins(field)) {
    expect(onMap.has(tileKey(tileAt(origin.x, origin.z)))).toBe(true)
  }
  // 渲染随机按格定死（seed 42）：(0, 0)(1, 0) 开张两丛 5 + 4 根，(2, 0) 纯水面
  expect({
    openA: bladesOn(field, { col: 0, row: 0 }),
    openB: bladesOn(field, { col: 1, row: 0 }),
    bare: bladesOn(field, { col: 2, row: 0 }),
    flowers: headsOn(field, { col: 0, row: 0 }),
  }).toEqual({ openA: 9, openB: 9, bare: 0, flowers: 0 })
  expect(bladesOn(field, { col: 2, row: 2 })).toBeGreaterThan(0)
})

it('水格铺水面并标波光：标了的顶点是沉在台面下的水面，岸沿与石头都不标', () => {
  const field = build()
  let marked = 0
  let offLevel = 0
  for (const band of field.bands) {
    const positions = band.geometry.getAttribute('position')
    const waterMix = band.geometry.getAttribute('waterMix')
    expect(waterMix.count).toBe(positions.count)
    for (let index = 0; index < positions.count; index++) {
      if (!(waterMix.array[index]! > 0)) continue
      marked++
      // 水面严格沉在台面（FIELD_TOP_Y）之下、浮在填色（y=0）之上
      if (!(positions.getY(index) > 0 && positions.getY(index) < FIELD_TOP_Y)) offLevel++
    }
  }
  // 每格水面 18 个三角形（扇面 + 外环）= 54 顶点，三格水 162；多标少标都出错
  expect({ marked, offLevel }).toEqual({ marked: 162, offLevel: 0 })
})

it('水面铺到格边、土岸只长在贴岸的边：两格水之间不长土岸', () => {
  const field = build()
  const points: { x: number; y: number; z: number; water: boolean }[] = []
  for (const band of field.bands) {
    const positions = band.geometry.getAttribute('position')
    const waterMix = band.geometry.getAttribute('waterMix')
    for (let index = 0; index < positions.count; index++) {
      points.push({
        x: positions.getX(index),
        y: positions.getY(index),
        z: positions.getZ(index),
        water: waterMix.array[index]! > 0,
      })
    }
  }
  // 水面顶点要铺到格边：相邻水面才接得上
  const at = tileCenter(0, 0)
  const reach = Math.max(
    ...points
      .filter((point) => point.water)
      .map((point) => Math.hypot(point.x - at.x, point.z - at.z)),
  )
  // (0, 0) 与 (1, 0) 的共享边中段：岸顶高度的顶点不该贴着水水边（石头不长到台面高，不会误撞）
  const other = tileCenter(1, 0)
  const probes = [0.45, 0.5, 0.55].map((t) => ({
    x: at.x + (other.x - at.x) * t,
    z: at.z + (other.z - at.z) * t,
  }))
  const intruders = points.filter(
    (point) =>
      !point.water &&
      Math.abs(point.y - FIELD_TOP_Y) < 1e-6 &&
      probes.some((probe) => Math.hypot(point.x - probe.x, point.z - probe.z) < 0.12),
  )
  expect({ reached: reach > 0.99, intruders: intruders.length }).toEqual({
    reached: true,
    intruders: 0,
  })
})

it('挡草的格不长草；建好后变了挡草表，重建一带草就没了、别带不动', () => {
  const blockedCell: TileCoord = { col: 2, row: 2 }
  const blocked = new Set<string>()
  const field = build(blocked)
  expect(bladesOn(field, blockedCell)).toBeGreaterThan(0)
  const countsBefore = field.bands.map((band) => band.blades.count)

  blocked.add(tileKey(blockedCell))
  const index = field.bandIndexOf(blockedCell)
  field.rebuildBand(index)

  expect(bladesOn(field, blockedCell)).toBe(0)
  const countsAfter = field.bands.map((band) => band.blades.count)
  expect(countsAfter.filter((_, band) => band !== index)).toEqual(
    countsBefore.filter((_, band) => band !== index),
  )
})

it('颜色重算只写所选那一份：换季写「后」不动「前」，雪盖把整批盖白', () => {
  const field = build()
  const before = field.bands.map((band) => Array.from(band.blades.colorsNow.array as Float32Array))
  field.recolor('next', terrainTileColorsOf('autumn', false), 0, surfaceOf)
  expect(field.bands.map((band) => Array.from(band.blades.colorsNow.array as Float32Array))).toEqual(before)
  const autumn = field.bands.map((band) => Array.from(band.blades.colorsNext.array as Float32Array))
  field.recolor('next', terrainTileColorsOf('autumn', false), 1, surfaceOf)
  const snowy = field.bands.map((band) => Array.from(band.blades.colorsNext.array as Float32Array))
  const mean = (colors: number[][]): number => {
    const flat = colors.flat()
    let sum = 0
    for (let index = 0; index < flat.length; index += 3) {
      sum += flat[index]! * 0.2126 + flat[index + 1]! * 0.7152 + flat[index + 2]! * 0.0722
    }
    return sum / (flat.length / 3)
  }
  expect(mean(snowy)).toBeGreaterThan(mean(autumn))
})

it('实例落在带的包围球里、三类网格共用一个球：镜头剔除才不误剔', () => {
  const field = build()
  for (const band of field.bands) {
    const sphere = band.geometry.boundingSphere
    expect(sphere).not.toBeNull()
    for (let index = 0; index < band.blades.count; index++) {
      const x = band.blades.matrices[index * 16 + 12]!
      const z = band.blades.matrices[index * 16 + 14]!
      expect(Math.hypot(x - sphere!.center.x, z - sphere!.center.z)).toBeLessThanOrEqual(sphere!.radius)
    }
    expect(band.blades.geometry.boundingSphere!.radius).toBe(sphere!.radius)
    expect(band.heads.geometry.boundingSphere!.radius).toBe(sphere!.radius)
  }
  expect([bandRowOf(0), bandRowOf(7), bandRowOf(8)]).toEqual([0, 0, 1])
})

it('石面细节（高出台面的顶点）落在 gravel/rocky 格心旁，不堆在世界原点', () => {
  // 格心都在 x≈3 以外：配方若忘按格心平移，顶点会全堆到 (0, 0)，一眼能抓
  const stoneCells: TileCoord[] = [
    { col: 2, row: 1 },
    { col: 3, row: 1 },
    { col: 2, row: 2 },
  ]
  const stoneTerrainOf = (coord: TileCoord): Terrain | undefined =>
    coord.col === 3 ? 'gravel' : 'rocky'
  const field = buildTerrainField(stoneCells, stoneTerrainOf, {
    seed: 42,
    blocked: () => new Set<string>(),
    density: 1,
    palette: terrainTileColorsOf('spring', false),
  })
  const positions = field.bands[0]!.geometry.getAttribute('position')
  let lifted = 0
  for (let vertex = 0; vertex < positions.count; vertex++) {
    if (positions.getY(vertex) <= 0.002) continue
    lifted++
    const x = positions.getX(vertex)
    const z = positions.getZ(vertex)
    const nearStone = stoneCells.some((cell) => {
      const at = tileCenter(cell.col, cell.row)
      return Math.hypot(x - at.x, z - at.z) < 1.2
    })
    expect(nearStone, `顶点 (${x.toFixed(2)}, ${z.toFixed(2)}) 不在石地格旁`).toBe(true)
  }
  // 碎石 / 石板面真的建出来了
  expect(lifted).toBeGreaterThan(0)
})
