/**
 * tileParts 对拍探针（P9.3）：一份固定现场把全部零件画一遍，逐数组导出，
 * 给 Go `internal/render/tileparts.go` 的对拍 golden。
 *
 * 用法：node scripts/tileparts-probe.mjs > testdata/golden/models/tile-parts.json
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
  const parts = await server.ssrLoadModule('/src/game/models/terrain/tileParts.ts')
  const paletteMod = await server.ssrLoadModule('/src/game/models/terrain/tilePalette.ts')
  const { Color } = await server.ssrLoadModule('three/webgpu')
  const palette = paletteMod.terrainTileColorsOf('spring', false)
  const ctx = {
    positions: [], colors: [], sway: { flex: [], phase: [], amp: [], rate: [] },
    waterMix: [], blades: [], heads: [], palette,
    surface: [new Color('#f8fdf2'), new Color('#e5eecb')], seed: 42.5,
  }
  const surface = [1, 2].map((i) => {
    const c = new Color(['#f8fdf2', '#e5eecb'][i - 1])
    return c
  })
  ctx.surface = surface
  // 草皮台 + 水面台 + 整格水面 + 土岸 + 石地细节 + 实例件 + 小件
  parts.pushTurfSlab(ctx, surface[0], surface[1])
  parts.pushWaterSlab(ctx, surface[0], surface[1], parts.TERRAIN_TOP_Y)
  parts.pushWaterTop(ctx, surface[0], surface[1], parts.TERRAIN_TOP_Y)
  parts.pushShoreBand(ctx, [true, false, true, true, false, false], parts.TERRAIN_TOP_Y)
  parts.pushLakeStones(ctx, parts.TERRAIN_TOP_Y)
  parts.pushGravelDetail(ctx)
  parts.pushRockyDetail(ctx)
  parts.pushTuft(ctx, 0.1, -0.2, 3, 0.12, palette.blade, palette.bladeTip, 0.5)
  parts.pushFlower(ctx, 0.3, 0.1, 1.2, 0.16, palette.petals[1], palette.flowerCore, 0.8, 0.4, 1.2)
  parts.pushMushroom(ctx, -0.25, 0.3, 1.1)
  parts.pushClod(ctx, 0.05, 0.4, 0.05, 0.03, palette.soil)
  parts.pushPatch(ctx, -0.4, -0.1, 0.09, palette.moss)
  const color = (c) => [c.r, c.g, c.b]
  process.stdout.write(JSON.stringify({
    positions: ctx.positions,
    colors: ctx.colors,
    sway: { flex: ctx.sway.flex, phase: ctx.sway.phase, amp: ctx.sway.amp, rate: ctx.sway.rate },
    waterMix: ctx.waterMix,
    blades: ctx.blades.map((b) => ({ x: b.x, y: b.y, z: b.z, yaw: b.yaw, width: b.width, height: b.height, lean: b.lean, phase: b.phase, amp: b.amp, rate: b.rate, root: color(b.root), tip: color(b.tip) })),
    heads: ctx.heads.map((h) => ({ x: h.x, y: h.y, z: h.z, yaw: h.yaw, size: h.size, phase: h.phase, amp: h.amp, rate: h.rate, petal: color(h.petal), core: color(h.core) })),
    surface: ctx.surface.map(color),
  }, null, 2) + '\n')
} finally {
  await server.close()
}
