/**
 * 9.2 树套件对拍探针：TS buildTreeBatch 的世界顶点 / 顶点色 vs nature.mjs 重组的逐顶点差。
 * 诊断用，不进烘焙。跑法：node scripts/tree-probe.mjs
 */
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(SCRIPT_DIR, '..')
const TS_ROOT = resolve(REPO_ROOT, '..', 'tiny-town')

const require = createRequire(join(TS_ROOT, 'package.json'))
const { createServer } = await import(pathToFileURL(require.resolve('vite')).href)
const server = await createServer({
  root: TS_ROOT,
  configFile: join(TS_ROOT, 'vite.config.ts'),
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'error',
})

try {
  const load = (path) => server.ssrLoadModule(path)
  const tree = await load('/src/game/models/nature/treeModel.ts')
  const { TREE_SEASON_COLORS } = await load('/src/game/render/treeSeasons.ts')
  const nature = await import(pathToFileURL(join(REPO_ROOT, 'tools', 'export-gltf', 'nature.mjs')).href)

  const unitItem = (variant, tone, yaw = 0) => ({
    x: 0, z: 0, scale: 1, yaw, tone, variant, bendX: 0, bendZ: 0, swayPhase: 0, swayAmp: 0, swayRate: 0,
  })
  const ALL = [
    { x: 0.3, z: -0.2, scale: 0.44, yaw: 0.8, tone: 1, variant: 1, bendX: 0.03, bendZ: -0.02, swayPhase: 0, swayAmp: 0.045, swayRate: 2.4 },
    { x: -1.7, z: 2.4, scale: 1.15, yaw: 2.9, tone: 0, variant: 0, bendX: -0.05, bendZ: 0.04, swayPhase: 0, swayAmp: 0.05, swayRate: 2.2 },
    { x: 5.2, z: 1.1, scale: 0.9, yaw: -1.3, tone: 0.4, variant: 2, bendX: 0.02, bendZ: 0.01, swayPhase: 0, swayAmp: 0.03, swayRate: 2.8 },
    { x: -3.3, z: -4.1, scale: 0.62, yaw: 5.5, tone: 1, variant: 0, bendX: 0, bendZ: 0, swayPhase: 0, swayAmp: 0.04, swayRate: 2.6 },
    { x: 2.2, z: 3.7, scale: 0.5, yaw: 3.9, tone: 1, variant: 2, bendX: -0.03, bendZ: 0.05, swayPhase: 0, swayAmp: 0.035, swayRate: 2.7 },
    { x: -6.1, z: 0.4, scale: 1.3, yaw: 1.1, tone: 0.6, variant: 1, bendX: 0.06, bendZ: -0.04, swayPhase: 0, swayAmp: 0.05, swayRate: 2.3 },
    { x: 4.4, z: -2.8, scale: 0.75, yaw: 4.7, tone: 0, variant: 1, bendX: -0.01, bendZ: -0.02, swayPhase: 0, swayAmp: 0.04, swayRate: 2.6 },
    { x: 0, z: 0, scale: 1, yaw: 0, tone: 0, variant: 0, bendX: 0, bendZ: 0, swayPhase: 0, swayAmp: 0.04, swayRate: 2.5 },
  ]

  for (const item of ALL) {
    console.log(`\n== variant ${item.variant} tone ${item.tone} scale ${item.scale} ==`)
    const tone = Math.max(0, Math.min(1, Math.round(item.tone)))
    const unit = tree.buildTreeBatch([unitItem(item.variant, tone)], TREE_SEASON_COLORS.spring)
    const raw = unit.geometry.getAttribute('position').array
    const model = new Float32Array(raw.length)
    for (let i = 0; i < raw.length; i++) model[i] = i % 3 === 1 ? raw[i] - nature.TREE_BASE_Y : raw[i]
    const bough = nature.detectBough(tree.buildTreeBatch, TREE_SEASON_COLORS.spring, item.variant, tone, model)
    const kits = new Map([[`${item.variant}/${tone}`, {
      model, flex: unit.geometry.getAttribute('swayFlex').array, bough,
      colors: [0, 1, 2, 3].map(() => unit.geometry.getAttribute('color').array),
      snowColors: [0, 1, 2, 3].map(() => unit.geometry.getAttribute('color').array),
    }]])

    const batch = tree.buildTreeBatch([item], TREE_SEASON_COLORS.spring)
    const ts = batch.geometry.getAttribute('position').array
    const mine = nature.recomposeTrees(kits, [item], 'spring', 'spring')

    let pw = 0
    for (let v = 0; v < ts.length / 3; v++) {
      pw = Math.max(pw, Math.hypot(ts[v * 3] - mine.positions[v * 3], ts[v * 3 + 1] - mine.positions[v * 3 + 1], ts[v * 3 + 2] - mine.positions[v * 3 + 2]))
    }
    const tsColor = batch.geometry.getAttribute('color').array
    let cw = 0, cv = -1
    for (let i = 0; i < tsColor.length; i++) {
      const d = Math.abs(tsColor[i] - mine.colors[i])
      if (d > cw) { cw = d; cv = i }
    }
    console.log(`顶点 ${ts.length / 3} 位置worst=${pw.toFixed(7)} 颜色worst=${cw.toFixed(6)}`)
    if (cw > 1e-5) {
      const vi = Math.floor(cv / 3)
      console.log(`  色差 @v${vi}（tri ${Math.floor(vi / 3)}）ch${cv % 3}: TS=${tsColor[cv].toFixed(4)} mine=${mine.colors[cv].toFixed(4)} model=[${model[vi * 3].toFixed(3)}, ${model[vi * 3 + 1].toFixed(3)}, ${model[vi * 3 + 2].toFixed(3)}] bough=${bough[vi]}`)
    }
  }
} finally {
  await server.close()
}
