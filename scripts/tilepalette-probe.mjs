/**
 * tilePalette 对拍探针（P9.3）：四季地形素材色板逐值导出（three Color 的 .r/.g/.b=线性工作空间），
 * 给 Go `internal/render/tilepalette.go` 的对拍 golden（scripts 里 node 直接跑）。
 *
 * 用法：node scripts/tilepalette-probe.mjs > testdata/golden/models/tile-palette.json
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
  const mod = await server.ssrLoadModule('/src/game/models/terrain/tilePalette.ts')
  const out = {}
  for (const [season, palette] of Object.entries(mod.TERRAIN_TILE_SEASON_COLORS)) {
    out[season] = {
      blade: [palette.blade.r, palette.blade.g, palette.blade.b],
      bladeTip: [palette.bladeTip.r, palette.bladeTip.g, palette.bladeTip.b],
      petals: palette.petals.map((c) => [c.r, c.g, c.b]),
      flowerCore: [palette.flowerCore.r, palette.flowerCore.g, palette.flowerCore.b],
      soil: [palette.soil.r, palette.soil.g, palette.soil.b],
      soilDark: [palette.soilDark.r, palette.soilDark.g, palette.soilDark.b],
      stone: [palette.stone.r, palette.stone.g, palette.stone.b],
      stoneDark: [palette.stoneDark.r, palette.stoneDark.g, palette.stoneDark.b],
      moss: [palette.moss.r, palette.moss.g, palette.moss.b],
      straw: [palette.straw.r, palette.straw.g, palette.straw.b],
      cap: [palette.cap.r, palette.cap.g, palette.cap.b],
      stem: [palette.stem.r, palette.stem.g, palette.stem.b],
      snow: palette.snow,
    }
  }
  // snow 档的 terrainTileColorsOf（winter + snow=true）
  const snowed = mod.terrainTileColorsOf('winter', true)
  out.winterSnow = { snow: snowed.snow, blade: [snowed.blade.r, snowed.blade.g, snowed.blade.b] }
  process.stdout.write(JSON.stringify(out, null, 2) + '\n')
} finally {
  await server.close()
}
