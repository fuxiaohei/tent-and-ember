/**
 * tileModel 对拍探针（P9.3）：八种样张各画一份，静态件顶点色 + 实例记录逐值导出，
 * 给 Go `internal/render/tilemodel.go` 的对拍 golden。
 *
 * 用法：node scripts/tilemodel-probe.mjs > testdata/golden/models/tile-model.json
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
  const mod = await server.ssrLoadModule('/src/game/models/terrain/tileModel.ts')
  const paletteMod = await server.ssrLoadModule('/src/game/models/terrain/tilePalette.ts')
  const { Color } = await server.ssrLoadModule('three/webgpu')
  const palette = paletteMod.terrainTileColorsOf('spring', false)
  const surface = [new Color('#f8fdf2'), new Color('#e5eecb')]
  const ids = ['grass-tile', 'meadow-tile', 'forest-tile', 'rocky-tile', 'gravel-tile', 'flat-tile', 'lake-tile', 'deeplake-tile']
  const out = {}
  for (const id of ids) {
    const batch = mod.buildTerrainTile({ id, seed: 42.5 }, palette, surface)
    const sets = mod.collectTerrainTileColors({ id, seed: 42.5 }, palette, surface)
    out[id] = {
      positions: Array.from(batch.geometry.getAttribute('position').array),
      colors: Array.from(batch.colors.array),
      waterMix: Array.from(batch.geometry.getAttribute('waterMix').array),
      swayFlex: Array.from(batch.geometry.getAttribute('swayFlex').array),
      bladeBase: batch.bladeBase,
      flowerCount: batch.flowerCount,
      bladesCount: batch.blades.count,
      headsCount: batch.heads.count,
      bladesMotion: Array.from(batch.blades.geometry.getAttribute('bladeWind').array),
      bladesColors: Array.from(batch.blades.colorsNow.array),
      headsMotion: Array.from(batch.heads.geometry.getAttribute('bladeWind').array),
      headsColors: Array.from(batch.heads.colorsNow.array),
      setsSurface: sets.surface,
      setsBlades: sets.blades,
      setsHeads: sets.heads,
    }
  }
  process.stdout.write(JSON.stringify(out, null, 2) + '\n')
} finally {
  await server.close()
}
