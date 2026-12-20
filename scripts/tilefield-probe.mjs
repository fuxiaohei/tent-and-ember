/**
 * terrainField 对拍探针（P9.3）：固定格阵建场 + recolor 两份，逐数组导出，
 * 给 Go `internal/render/terrainfield.go` 的对拍 golden。
 *
 * 用法：node scripts/tilefield-probe.mjs > testdata/golden/models/tile-field.json
 */
import { createRequire } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'
import path from 'node:path'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const tsRoot = path.join(root, '..', 'tiny-town')
const require = createRequire(path.join(tsRoot, 'package.json'))
const { createServer } = await import(pathToFileURL(require.resolve('vite')).href)
const server = await createServer({
  root: tsRoot,
  configFile: path.join(tsRoot, 'vite.config.ts'),
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'error',
})
try {
  const mod = await server.ssrLoadModule('/src/game/models/terrain/terrainField.ts')
  const paletteMod = await server.ssrLoadModule('/src/game/models/terrain/tilePalette.ts')
  const palette = paletteMod.terrainTileColorsOf('spring', false)
  // 固定格阵：草/林/石/砾/平/湖/深湖 + blocked 一格；分属两个行带
  const terrains = {
    '4,0': 'grass', '5,0': 'forest', '6,0': 'rocky',
    '4,1': 'gravel', '5,1': 'flat', '6,1': 'lake',
    '4,2': 'meadow', '5,2': 'deeplake', '6,2': 'grass',
    '4,9': 'grass', '5,9': 'lake', '6,9': 'forest',
  }
  const cells = Object.keys(terrains).map((key) => {
    const [col, row] = key.split(',').map(Number)
    return { col, row }
  })
  const terrainOf = (coord) => terrains[`${coord.col},${coord.row}`]
  const blocked = new Set(['4,0'])
  const field = mod.buildTerrainField(cells, terrainOf, { seed: 42, blocked: () => blocked, density: 1, palette })
  field.recolor('now', palette, 0, (cell, terrain) => {
    const table = { grass: [0.82, 0.89, 0.65], meadow: [0.9, 0.93, 0.8], forest: [0.72, 0.81, 0.51], rocky: [0.85, 0.85, 0.8], gravel: [0.88, 0.85, 0.75], flat: [0.97, 0.99, 0.95], lake: [0.63, 0.88, 0.95], deeplake: [0.44, 0.79, 0.9] }
    return table[terrain] ?? [1, 1, 1]
  })
  field.recolor('next', palette, 1, (cell, terrain) => {
    const table = { grass: [0.82, 0.89, 0.65], meadow: [0.9, 0.93, 0.8], forest: [0.72, 0.81, 0.51], rocky: [0.85, 0.85, 0.8], gravel: [0.88, 0.85, 0.75], flat: [0.97, 0.99, 0.95], lake: [0.63, 0.88, 0.95], deeplake: [0.44, 0.79, 0.9] }
    return table[terrain] ?? [1, 1, 1]
  })
  const out = { bands: [] }
  for (const band of field.bands) {
    out.bands.push({
      positions: Array.from(band.geometry.getAttribute('position').array),
      colors: Array.from(band.geometry.getAttribute('color').array),
      colorsNext: Array.from(band.geometry.getAttribute('colorNext').array),
      waterMix: Array.from(band.geometry.getAttribute('waterMix').array),
      bladeBase: band.bladeBase,
      flowerCount: band.flowerCount,
      bladesCount: band.blades.count,
      headsCount: band.heads.count,
      bladesColors: Array.from(band.blades.colorsNow.array),
      headsColors: Array.from(band.heads.colorsNow.array),
    })
  }
  out.bandIndexOf = { '4,0': field.bandIndexOf({ col: 4, row: 0 }), '4,9': field.bandIndexOf({ col: 4, row: 9 }), '5,3': field.bandIndexOf({ col: 5, row: 3 }) }
  // 逐格单独建场（单格带）：各格顶点数用于段长对齐
  out.perCell = {}
  for (const cell of cells) {
    const f = mod.buildTerrainField([cell], terrainOf, { seed: 42, blocked: () => new Set(), density: 1, palette })
    f.recolor('now', palette, 0, (c, terrain) => {
      const table = { grass: [0.82, 0.89, 0.65], meadow: [0.9, 0.93, 0.8], forest: [0.72, 0.81, 0.51], rocky: [0.85, 0.85, 0.8], gravel: [0.88, 0.85, 0.75], flat: [0.97, 0.99, 0.95], lake: [0.63, 0.88, 0.95], deeplake: [0.44, 0.79, 0.9] }
      return table[terrain] ?? [1, 1, 1]
    })
    const band = f.bands[0]
    out.perCell[`${cell.col},${cell.row}`] = band ? {
      positions: Array.from(band.geometry.getAttribute('position').array),
      colors: Array.from(band.geometry.getAttribute('color').array),
      waterMix: Array.from(band.geometry.getAttribute('waterMix').array),
      bladesCount: band.blades.count,
      headsCount: band.heads.count,
      bladeBase: band.bladeBase,
    } : null
  }

  process.stdout.write(JSON.stringify(out, null, 2) + '\n')
} finally {
  await server.close()
}
