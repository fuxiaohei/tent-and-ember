/**
 * parcels golden 取值探针（P9.1 金样换代用；9.6 金样/语料收口可复用）。
 *
 * 机制同 trace.mjs：经 vite SSR 加载 ../tiny-town（TS 参考，只读）的 parcels.ts，
 * 跑 parcelGeometry / buildParcelLand / unlockReveal，把 Go `internal/sim` parcels_test
 * 需要的黄金值打成 JSON（stdout）。**TS 侧是权威语义**：Go 测试值以本脚本输出为准。
 *
 * 用法：`node scripts/parcels-probe.mjs [seed] [direction]`（缺省 3 cw）。
 */
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { existsSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const TS_ROOT = process.env.TINY_TOWN_TS_ROOT
  ? resolve(process.env.TINY_TOWN_TS_ROOT)
  : resolve(SCRIPT_DIR, '..', '..', 'tiny-town')
const seed = Number(process.argv[2] ?? 3)
const direction = process.argv[3] ?? 'cw'

if (!existsSync(join(TS_ROOT, 'package.json'))) {
  throw new Error(`[parcels-probe] 找不到 TS 参考仓：${TS_ROOT}`)
}

const require = createRequire(join(TS_ROOT, 'package.json'))
const { createServer } = await import(pathToFileURL(require.resolve('vite')).href)
const server = await createServer({
  root: TS_ROOT,
  configFile: join(TS_ROOT, 'vite.config.ts'),
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'error',
})
const load = (path) => server.ssrLoadModule(path)

const {
  parcelGeometry,
  unlockCells,
  unlockReveal,
  patchCorridor,
  buildParcelLand,
  expansionOf,
} = await load('/src/game/core/hex/parcels.ts')

const u32 = (n) => n >>> 0

/** Go sortedHash 口径：键数值升序，h = h*31 + key（uint32 溢出截断） */
const sortedHash = (set) => {
  const keys = [...set].sort((a, b) => a - b)
  let h = 0
  for (const k of keys) h = u32(h * 31 + k)
  return h
}

const geometry = parcelGeometry(seed, direction)
const bases = geometry.bases.map((set) => ({ size: set.size, hash: sortedHash(set) }))
const patches = geometry.patchSteps.map((set) => ({ size: set.size, hash: sortedHash(set) }))
const focus = unlockCells(geometry, 1)
const reveal = unlockReveal(geometry, 1)
let rh = 0
for (const c of reveal.newCells) rh = u32(rh * 31 + (c.col * 1009 + c.row))
const corridor = patchCorridor(geometry, [0, 1])

const landStat = (owned) => {
  const land = buildParcelLand({ seed, direction, owned, terrain: 'standard' })
  const counts = {}
  const parcelCounts = {}
  let th = 0
  for (const cell of land.grid.cells) {
    const tile = land.tiles.get(cell)
    counts[tile.terrain] = (counts[tile.terrain] ?? 0) + 1
    const parcel = tile.parcel === 0 ? 1 : tile.parcel
    parcelCounts[parcel] = (parcelCounts[parcel] ?? 0) + 1
    th = u32(th * 31 + (parcel * 7 + tile.terrain.length + (tile.element?.length ?? 0)))
  }
  const deposits = land.props.deposits ?? []
  return {
    cells: land.grid.cells.length,
    trees: land.props.trees.length,
    rocks: land.props.rocks.length,
    deposits: deposits.length,
    fish: land.fish.size,
    terrain: counts,
    parcelCounts,
    tilesHash: th,
    firstDeposit: deposits[0],
    lastDeposit: deposits[deposits.length - 1],
  }
}

console.log(JSON.stringify({
  seed,
  direction,
  expansionOf: expansionOf(seed),
  bases,
  patches,
  focus: focus.size,
  reveal: {
    newCells: reveal.newCells.length,
    center: reveal.center,
    hash: rh,
  },
  corridor: corridor.size,
  land01: landStat([0, 1]),
  land0: landStat([0]),
}, null, 2))

await server.close()
