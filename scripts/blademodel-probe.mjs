/**
 * bladeModel 对拍探针（P9.3）：草叶 / 花头单件几何与实例打包数组逐值导出，
 * 给 Go `internal/render/blademodel.go` 的对拍 golden。
 *
 * 用法：node scripts/blademodel-probe.mjs > testdata/golden/models/blade-model.json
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
  const mod = await server.ssrLoadModule('/src/game/models/terrain/bladeModel.ts')
  const arr = (x) => Array.from(x && x.array ? x.array : x)
  const unit = (geometry) => ({
    positions: arr(geometry.getAttribute('position')),
    colors: arr(geometry.getAttribute('color')),
    mix: arr(geometry.getAttribute('bladeMix')),
  })
  const blades = mod.packBlades([
    { x: 1.5, y: 0.02, z: -2.25, yaw: 0.7, width: 0.35, height: 0.22, lean: 0.01, phase: 1.25, amp: 0.6, rate: 1.5,
      root: { r: 0.158960835050774, g: 0.4232676699760063, b: 0.059511238155621766 },
      tip: { r: 0.5902883217524494, g: 0.764708393290761, b: 0.1498712387974183 } },
    { x: -0.5, y: 0.02, z: 3.5, yaw: 2.4, width: 0.28, height: 0.31, lean: 0.02, phase: 0, amp: 0.3, rate: 0.8,
      root: { r: 0.1, g: 0.2, b: 0.05 }, tip: { r: 0.9, g: 0.8, b: 0.3 } },
  ])
  const heads = mod.packHeads([
    { x: 2, y: 0.25, z: 1, yaw: 1.1, size: 0.9, phase: 0.5, amp: 0.4, rate: 1.2,
      petal: { r: 1, g: 0.9, b: 0.8 }, core: { r: 0.8, g: 0.5, b: 0.1 } },
  ])
  process.stdout.write(JSON.stringify({
    bladeUnit: unit(mod.buildBladeGeometry()),
    headUnit: unit(mod.buildFlowerHeadGeometry()),
    blades: { count: blades.count, matrices: arr(blades.matrices), motion: arr(blades.geometry.getAttribute('bladeWind')), colorsNow: arr(blades.colorsNow) },
    heads: { count: heads.count, matrices: arr(heads.matrices), motion: arr(heads.geometry.getAttribute('bladeWind')), colorsNow: arr(heads.colorsNow) },
  }, null, 2) + '\n')
} finally {
  await server.close()
}
