/**
 * 品牌取景第一步：造一张「夏日黄昏、湖边小镇」存档（start-bg / 宣传图取景用）。
 * 用法：node scripts/make-brand-save.mjs → temp/start-save.json
 */
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { createServer } from 'vite'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const server = await createServer({ root: ROOT, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
try {
  const { createGameWorld } = await server.ssrLoadModule('/src/game/world/gameWorld.ts')
  const { advanceTo, freeSpot, placeCamp } = await server.ssrLoadModule('/test/world/harness.ts')
  const { EMPTY_RESOURCES } = await server.ssrLoadModule('/src/game/core/resources.ts')

  // 夏日 D3 黄昏 17:30（5 天一季：dayIndex 7）；取景脚本会钉时段档，漂移不影响定稿
  const TARGET = 7 * 86400 + 17.5 * 3600
  const PLAN = ['lumber-camp', 'quarry', 'fishery', 'plantation', 'plantation', 'warehouse', 'residence', 'residence', 'residence']

  let picked = null
  for (let seed = 1; seed <= 40 && picked === null; seed++) {
    const world = createGameWorld({
      seed,
      name: 'Emberwick',
      terrain: 'lake',
      resources: { ...EMPTY_RESOURCES, wood: 900, stone: 500, food: 500, fish: 200 },
    })
    placeCamp(world)
    const spots = []
    let ok = true
    for (const building of PLAN) {
      const spot = freeSpot(world.view(), building)
      if (spot === undefined) { ok = false; break }
      world.input.place = { building, coord: spot }
      world.tick()
      spots.push(building)
    }
    if (!ok || spots.length < PLAN.length) continue
    advanceTo(world, TARGET)
    picked = { seed, save: world.save() }
  }
  if (picked === null) throw new Error('40 个种子没凑齐湖边小镇')
  writeFileSync(resolve(ROOT, 'temp/start-save.json'), JSON.stringify(picked.save))
  console.log('seed', picked.seed, 'buildings', PLAN.length, 'seconds', picked.save.seconds)
} finally {
  await server.close()
}
