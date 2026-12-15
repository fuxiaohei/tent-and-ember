#!/usr/bin/env node
/**
 * P2.6 对拍 trace 语料生成器（TS 侧组交付物）。
 *
 * 用法：`node scripts/trace.mjs [outdir]`，缺省写 `<tiny-town-go>/testdata/golden/traces/`。
 *
 * 机制：经 vite SSR 加载 `../tiny-town` 的 TS 源码执行（照抄 TS 仓 `scripts/export.mjs`
 * 的做法，但入口脚本住在本仓）——**绝不向 TS 仓写任何文件**，vite 至多写
 * `node_modules/.vite` 缓存。TS 侧是权威语义，语料直接采它跑出来的状态。
 *
 * 两遍法（P26-CONTRACT）：
 *   pass1 试探：闭环策略边跑边决定命令 —— 挑格、商队在场窗口、科技买得起 /
 *             建成的时刻都在真实世界态上现算，命令当场解析成具体 `at` / `tile`；
 *   pass2 回放：只按 pass1 的命令表推进（同 seed 同命令必得同状态），按合同节奏采
 *             checkpoint 落盘。
 *
 * 步进语义与 Go `internal/simtest.Run` 逐字一致：
 *   snapshot(0) 为初始态；每步（step 从 1 到 steps）先按数组序填 `at == step-1` 的命令，
 *   再 `input.realSeconds = realSecondsPerStep; world.tick()`；checkpoint step ∈ [0, steps]。
 *
 * checkpoint state 形状（合同）：
 *   `save`     = `JSON.parse(JSON.stringify(world.save()))`，step>0 删 `props` 键；
 *   `readings` = `world.view()` 去掉 grid/tiles/props/fish 四键后原样。
 */
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

// —— 路径：生成器住在 tiny-town-go/scripts/，TS 参考实现是上两级的 ../tiny-town（v0.4.8
// rev 354c5b9 冻结拷贝，只读；不再追 live 仓的更新） ——
const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(SCRIPT_DIR, '..')
const TS_ROOT = process.env.TINY_TOWN_TS_ROOT
  ? resolve(process.env.TINY_TOWN_TS_ROOT)
  : resolve(SCRIPT_DIR, '..', '..', 'tiny-town')
const OUT_DIR = process.argv[2] ? resolve(process.argv[2]) : join(REPO_ROOT, 'testdata', 'golden', 'traces')

if (!existsSync(join(TS_ROOT, 'package.json'))) {
  throw new Error(`[trace] 找不到 TS 参考仓：${TS_ROOT}（可用环境变量 TINY_TOWN_TS_ROOT 覆盖）`)
}

// ================================================================
// 1. 经 vite SSR 加载 TS 源码（@src 别名由 TS 自己的 vite.config.ts 提供）
// ================================================================
const require = createRequire(join(TS_ROOT, 'package.json'))
const { createServer } = await import(pathToFileURL(require.resolve('vite')).href)

const server = await createServer({
  root: TS_ROOT,
  configFile: join(TS_ROOT, 'vite.config.ts'),
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'error',
})

/** 按需加载一个 TS 模块（路径相对 TS 仓根） */
const load = (path) => server.ssrLoadModule(path)

const { createGameWorld } = await load('/src/game/world/gameWorld.ts')
const {
  buildBlock,
  placeBlock,
  buildCostOf,
  isPausable,
  jobSlotsOf,
  lumberUpgradeBlock,
  siteCovers,
} = await load('/src/game/core/construction.ts')
const { GRID_FRAME } = await load('/src/game/core/hex/grid.ts')
const { neighbors, hexDistance } = await load('/src/game/core/hex/coords.ts')
const { isWalkable } = await load('/src/game/core/hex/reach.ts')
const { isWaterTerrain } = await load('/src/game/core/hex/terrain.ts')
const {
  isForestElement,
  isStoneElement,
  isClayElement,
  isIronOreElement,
  isDepositElement,
} = await load('/src/game/core/hex/tiles.ts')
const { GAME_SECONDS_PER_REAL_SECOND, TECH_SPECS } = await load('/src/game/core/balance.ts')
const { canAfford } = await load('/src/game/core/resources.ts')
const { calendarAt } = await load('/src/game/core/gameTime.ts')
const { routeBetween, routeEdges } = await load('/src/game/core/hex/roads.ts')
const { mixSeed, mulberry32 } = await load('/src/game/core/random.ts')
const { AGE3_TECH_SPECS } = await load('/src/game/core/balance.ts')

// ================================================================
// 2. 场景表（合同：12 个场景 = 30d 家族 ×10 seeds（其中 2 个变速） + fine ×2 seeds）
// ================================================================
const DAY_GAME_SECONDS = 24 * 3600
const THIRTY_DAYS = 30 * DAY_GAME_SECONDS
const THREE_DAYS = 3 * DAY_GAME_SECONDS

const SEEDS_30D = [20261113, 1, 7777, 42, 12345, 999, 31337, 271828, 8675309, 1000000]
/** 这两个 seed 出变速变体（-speed） */
const SPEED_SEEDS = new Set([8675309, 1000000])
const SEEDS_FINE = [42, 20261113]

/**
 * 变速段：`at` = 命令注入步（该命令在 step = at+1 的 tick 生效，与步进语义一致）。
 * 30d 变速：1× → 2× → 4× → speed 0 暂停 → 1×，步数按实际变速段折算加大到 ≥30 游戏日。
 */
const SPEED_PLAN_30D = [
  { at: 600, speed: 2 },
  { at: 660, speed: 4 },
  { at: 690, speed: 0 },
  { at: 870, speed: 1 },
]
/** fine 变速：2× 与 speed 0 暂停各 120 步、互相对冲，总游戏秒仍是 3 整天 */
const SPEED_PLAN_FINE = [
  { at: 1000, speed: 2 },
  { at: 1120, speed: 0 },
  { at: 1240, speed: 1 },
]

const NOTE_30D =
  '30 游戏日全链路：营地→伐木×2→采石→种植园→市场→商队交易→买科技→伐木场升级/玉米换茬'
const NOTE_30D_SPEED =
  '30 游戏日全链路 + 变速段（1×→2×→4×→speed 0 暂停→1×）；步数按变速段折算加大到 ≥30 游戏日'
const NOTE_FINE =
  '3 游戏日细粒度对拍：开局建造、口粮调整、暂停/恢复、变速段（含 speed 0 暂停），checkpoint 每 720 步'

/** 按倍率表折算 steps 步走完的游戏总秒数（与 advanceTime 同一口径逐 tick 累加） */
function finalGameSecondsOf(steps, realSecondsPerStep, speedPlan) {
  const at = new Map(speedPlan.map((entry) => [entry.at, entry.speed]))
  let speed = 1
  let total = 0
  for (let step = 1; step <= steps; step++) {
    const requested = at.get(step - 1)
    if (requested !== undefined) speed = requested
    total += realSecondsPerStep * GAME_SECONDS_PER_REAL_SECOND * speed
  }
  return total
}

/** 变速变体的步数：最终游戏秒 ≥ 30 整天的最小「60 的倍数」步 */
function computeSteps(spec) {
  if (spec.family === '30d') return 1800
  if (spec.family === '45d') return 2700
  if (spec.family === 'fine') return 4320
  if (spec.family === 'age3') return 13200
  if (spec.family === 'snow') return 1200
  for (let steps = 1800; steps <= 2400; steps += 60) {
    if (finalGameSecondsOf(steps, spec.realSecondsPerStep, spec.speedPlan) >= THIRTY_DAYS) {
      return steps
    }
  }
  throw new Error('[trace] 变速变体步数折算不出来')
}

function buildSpecs() {
  const specs = []
  // 45d 长局：AGE II 后要攒到 100 经验才够建镇（great-camp），30d 不够走完
  // 「升级→AGE II→攒经验→建镇」整链——999 是 30d 档里经验到顶最早的种子。
  specs.push({
    family: '45d',
    name: 'seed-999-45d',
    seed: 999,
    startSeconds: 0,
    realSecondsPerStep: 2.4,
    checkpointEvery: 90,
    speedPlan: [],
    extraFarms: true,
    note: '45 游戏日长局对拍：建镇（great-camp）/节庆的成功路径，checkpoint 每 90 步',
  })
  // 囤货专攻档：订单量 = 日产 × 8~15 天（成熟镇量级），只囤不卖才交得割
  specs.push({
    family: '45d',
    name: 'seed-7777-45d-hoard',
    seed: 7777,
    startSeconds: 0,
    realSecondsPerStep: 2.4,
    checkpointEvery: 90,
    speedPlan: [],
    hoardOrders: true,
    extraFarms: true,
    note: '45 游戏日囤货档对拍：订单交割（deliverOrder）的成功路径，checkpoint 每 90 步',
  })
  for (const seed of SEEDS_30D) {
    const speed = SPEED_SEEDS.has(seed)
    specs.push({
      family: speed ? '30d-speed' : '30d',
      name: speed ? `seed-${seed}-30d-speed` : `seed-${seed}-30d`,
      seed,
      startSeconds: 0,
      realSecondsPerStep: 2.4,
      checkpointEvery: 60,
      speedPlan: speed ? SPEED_PLAN_30D : [],
      note: speed ? NOTE_30D_SPEED : NOTE_30D,
    })
  }
  for (const seed of SEEDS_FINE) {
    specs.push({
      family: 'fine',
      name: `fine-${seed}-3d`,
      seed,
      startSeconds: 0,
      realSecondsPerStep: 0.1,
      checkpointEvery: 720,
      speedPlan: SPEED_PLAN_FINE,
      note: NOTE_FINE,
    })
  }
  // v0.4.8 AGE III 完整线长局：建镇→AGE III→拓土/新材/工具架/石板路/建城
  specs.push({
    family: 'age3',
    name: 'seed-999-age3-220d',
    seed: 999,
    startSeconds: 0,
    realSecondsPerStep: 2.4,
    checkpointEvery: 300,
    speedPlan: [],
    age3Policy: true,
    note: '220 游戏日 AGE III 完整线：建营→AGE II→建镇→AGE III→拓土/矿场/砖窑/工坊/工具架/石板路/建城收尾',
  })
  // 雪 + 趋势专攻：钉雪到 20% 再放开按整点融化（两轮），过程留趋势
  specs.push({
    family: 'snow',
    name: 'seed-42-snow-20d',
    seed: 42,
    startSeconds: 0,
    realSecondsPerStep: 2.4,
    checkpointEvery: 20,
    speedPlan: [],
    age3Policy: true,
    snowPlan: [
      { at: 0, weather: 'snow' },
      { at: 30, weather: null },
      { at: 60, weather: 'snow' },
      { at: 90, weather: null },
    ],
    note: '20 游戏日雪/趋势专攻：weatherPin 钉雪至满 20% 后放开按整点融化（两轮），采集中途趋势随净速率翻向',
  })
  for (const spec of specs) spec.steps = computeSteps(spec)
  return specs
}

// ================================================================
// 3. 命令 → 世界输入（合同命令表逐字映射；tile 恒为具体 {col,row}）
// ================================================================
function applyCommand(world, cmd) {
  const input = world.input
  switch (cmd.kind) {
    case 'speed':
      input.speed = cmd.speed
      break
    case 'place':
      input.place = { building: cmd.building, coord: cmd.tile }
      break
    case 'sitePause':
      input.sitePause = { coord: cmd.tile, paused: cmd.paused }
      break
    case 'upgradeCamp':
      input.upgradeCamp = true
      break
    case 'trade':
      input.trade = { lots: cmd.lots }
      break
    case 'buyTech':
      input.buyTech = cmd.tech
      break
    case 'mealChoices':
      input.mealChoices = cmd.choices
      break
    case 'upgradeLumberCamp':
      input.upgradeLumberCamp = cmd.tile
      break
    case 'plantationCrop':
      input.plantationCrop = { coord: cmd.tile, crop: cmd.crop }
      break
    case 'confirmFestival':
      input.confirmFestival = true
      break
    case 'deliverOrder':
      input.deliverOrder = cmd.index
      break
    case 'buy':
      input.buy = { lots: cmd.lots }
      break
    case 'upgradeGreatCamp':
      input.upgradeGreatCamp = true
      break
    case 'guests':
      input.guests = cmd.reply
      break
    case 'selectVillager':
      // 不消费：一直有效直到换一个；null = 清选
      input.selectVillager = cmd.id
      break
    case 'upgradeQuarry':
      input.upgradeQuarry = cmd.tile
      break
    case 'upgradeResidence':
      input.upgradeResidence = cmd.tile
      break
    case 'weatherPin':
      // null / 未设 = 自动；'snow' 钉满雪，其它天气清零
      input.weatherPin = cmd.weather
      break
    default:
      throw new Error(`[trace] 未知命令 kind=${cmd.kind}`)
  }
}

/**
 * 把 TS 侧唯一的 Math.random 消费点（refreshOffer → techCardSlots）钉成与 Go 侧
 * 同一口径：按「本期行程 startAt + 当前纪元」播出的 Mulberry32 流，每 tick 惰性
 * 建流（refreshOffer 在 updateCaravan 之后，首次取数时行程已建好）。
 * 这样语料不再依赖机器随机数，Go 侧 `sim.Mulberry32(sim.MixSeed(startAt, age, 7919))`
 * 可与 TS 逐位对齐。
 */
function installDeterministicRandom(world) {
  let rng = null
  Math.random = () => {
    if (rng === null) {
      const trip = world.save().caravanTrip ?? null
      const age = world.view().experience.age
      rng = mulberry32(mixSeed(trip?.startAt ?? 0, age, 7919))
    }
    return rng()
  }
}

/** 走一步：先按数组序填命令，再推进一个 tick（步进语义的后两行） */
function runStep(world, cmds, realSecondsPerStep) {
  for (const cmd of cmds) applyCommand(world, cmd)
  world.input.realSeconds = realSecondsPerStep
  installDeterministicRandom(world)
  const result = world.tick()
  if (!result.ok) {
    throw new Error(`[trace] tick 失败：${JSON.stringify(result.error)}`)
  }
}

function createWorld(spec) {
  // 合同钉死：name 参数 = 场景名本身（= 文件名去 .json）
  return createGameWorld({
    frame: GRID_FRAME,
    seed: spec.seed,
    name: spec.name,
    startSeconds: spec.startSeconds,
  })
}

// ================================================================
// 4. 挑格规则（镜像 TS test/world/harness.ts，用 ssrLoadModule 到的函数重实现）
// ================================================================
/** camp 专用：能落 base-camp 的格子里挑「六邻空地最多」的一格 */
function openCamp(view) {
  let best = null
  let most = -1
  for (const cell of view.grid.cells) {
    if (buildBlock('base-camp', cell, view.tiles, view.sites) !== null) continue
    const free = neighbors(cell.col, cell.row).filter((next) => isWalkable(view.tiles.get(next)))
      .length
    if (free > most) {
      most = free
      best = cell
    }
  }
  return best === null ? null : { col: best.col, row: best.row }
}

/**
 * freeSpot：`grid.cells` 顺序第一个能落的格子。harness 用 `buildBlock==null` 判地，
 * 这里用 `placeBlock==null`（= buildBlock + 费用 / 田格 / 商队旗标）作为最终放行 ——
 * 同一格在费用够时两者一致，费用不够时不发命令，田格 / 旗标冲突时直接换下一格。
 */
function freeSpot(view, building) {
  for (const cell of view.grid.cells) {
    if (
      placeBlock(
        building,
        cell,
        view.tiles,
        view.sites,
        view.storage,
        view.fieldSlots,
        view.caravanPost,
      ) === null
    ) {
      return { col: cell.col, row: cell.row }
    }
  }
  return null
}

/**
 * 石滩开路目标：整张图没有任何 quarry 能落的格、却有「仅差可达性」的格 ——
 * 这类图的石滩被树墙 / 水围死（reachableFromCamp 拦着），只能靠伐木场啃开树墙。
 * 只要有一格是「钱够就能落」（null/'resources'）就不用开路，返回空。
 */
function chopTargets(view) {
  const targets = []
  for (const cell of view.grid.cells) {
    const reason = placeBlock(
      'quarry',
      cell,
      view.tiles,
      view.sites,
      view.storage,
      view.fieldSlots,
      view.caravanPost,
    )
    if (reason === null || reason === 'resources') return []
    if (reason === 'unreachable') targets.push(cell)
  }
  return targets
}

/**
 * 伐木场挑格：平时走 freeSpot（grid.cells 顺序第一个）；需要开路时改挑
 * 「离最近目标格最近」的可落格 —— 伐木场先啃树墙，路通了 quarry 自然能落。
 */
function lumberSpot(view) {
  const targets = chopTargets(view)
  if (targets.length === 0) return freeSpot(view, 'lumber-camp')
  const camp = view.sites.find((site) => site.building === 'base-camp' || site.building === 'grand-camp')
  const from = camp === undefined ? { col: 0, row: 0 } : camp.coord
  targets.sort(
    (a, b) => hexDistance(from, a) - hexDistance(from, b) || a.row - b.row || a.col - b.col,
  )
  const target = targets[0]
  const cells = view.grid.cells.filter(
    (cell) =>
      placeBlock(
        'lumber-camp',
        cell,
        view.tiles,
        view.sites,
        view.storage,
        view.fieldSlots,
        view.caravanPost,
      ) === null,
  )
  if (cells.length === 0) return null
  cells.sort((a, b) => hexDistance(a, target) - hexDistance(b, target) || a.row - b.row || a.col - b.col)
  return { col: cells[0].col, row: cells[0].row }
}

/** 按建筑挑格：base-camp 走 openCamp，伐木场可能走开路挑格，其余 freeSpot */
function spotFor(view, building) {
  if (building === 'base-camp' && view.sites.length === 0) return openCamp(view)
  if (building === 'lumber-camp') return lumberSpot(view)
  return freeSpot(view, building)
}

// ================================================================
// 5. pass1：闭环策略（边跑边决定命令）
// ================================================================

/**
 * 建造愿望队列：顺序 = 派工优先级（assignJobs 按工地落位顺序抢闲人）+ 花钱优先级。
 * base-camp 打头（免费、挑格走 openCamp 规则），它是人口与路网的根。
 * quarry 紧随其后：开局仓里正好有 50 木头，采石场 40 就能落，越早落石头越早流起来；
 * 有的图石滩被树墙围死（reachableFromCamp 拦着），这时 quarry 挑不到格不挡后面的愿望，
 * 改由伐木场贴着树墙啃（见 lumberSpot）。
 * residence 无岗位、建成后 +4 人，穿插在队列里给人手续命。
 */
const BUILD_QUEUE = [
  'base-camp', // 营地：开局落，openCamp 挑格
  'lumber-camp', // 木头收入① / 开路
  'quarry', // 石头（越早越好；被树墙围住时靠伐木场开路）
  'residence', // +4 人
  'lumber-camp', // 木头收入② / 开路
  'lumber-camp', // 木头收入③ / 开路
  'plantation', // 食物（玉米换茬的载体）
  'market', // 商队 / 交易（时间敏感）
  'residence', // +4 人
  'lumber-camp', // 木头收入④ / 开路
  'warehouse', // 丰富度：仓储
  'sawmill', // 丰富度：锯木（贴着伐木场落）
  'residence', // +4 人
  'smokehouse', // 丰富度：熏鱼坊
  'residence', // +4 人
]

/** 45d 档的补粮队列：市场时点不动，在仓库前插两座种植园、收尾一座渔场（gen11 实证位） */
const EXTRA_FARM_QUEUE = [
  ...BUILD_QUEUE.slice(0, BUILD_QUEUE.indexOf('warehouse')),
  'plantation',
  'plantation',
  ...BUILD_QUEUE.slice(BUILD_QUEUE.indexOf('warehouse')),
  'fishery',
]

/** 挑格每格要跑一次可达性判定（BFS），每个愿望按这个节拍重扫 */
const SCAN_EVERY_STEPS = 12
/**
 * 付不起的愿望最多把后面的愿望压多久（游戏秒，10 整天）：平时钱是流进来的、
 * 等等就有；真被卡死（如没石头）就放行后面的，别让整条队列陪葬。市场另有
 * 预算保护，不怕被后面的插队花掉它的钱。
 */
const WISH_YIELD_GAME_SECONDS = 10 * DAY_GAME_SECONDS
/**
 * 关键场：丰富度钉死要它建成 / 出货的三座。它们可能很晚才落成（有的图石滩要靠
 * 伐木场啃开树墙），落成时闲人早被别的场抢光 —— 派工腾人时优先保它们。
 */
const CRITICAL_BUILDINGS = new Set(['quarry', 'plantation', 'market'])
/** 仓储压力阈值（四种资源合计的空位）：低于 LOW 停产腾仓，回到 OK 才复产 */
const STORAGE_ROOM_LOW = 25
const STORAGE_ROOM_OK = 120
/** 交易节拍：多少步最多发一单 */
const TRADE_INTERVAL_STEPS = 12
/** 每步至多一个「花销」命令（place/trade/buyTech/upgradeCamp），避免同 tick 抢同一份库存 */
const SPENDER_KINDS = new Set(['place', 'trade', 'buyTech', 'upgradeCamp', 'upgradeGreatCamp', 'deliverOrder', 'buy'])

/** 买得起就买、按这个优先序挑科技（玉米先：食物好攒；植树要 100 木头） */
const TECH_WISHES = ['corn', 'tree-planting']
function techCostOf(id) {
  const spec = TECH_SPECS.find((entry) => entry.id === id)
  return spec === undefined ? [] : spec.cost
}

/** 已经买下的科技 */
function ownedTechs(save) {
  return save.tech?.owned ?? []
}

/**
 * 交易留底：还没落成的建造愿望 + 还没买的科技都算「已经许出去」的资源，
 * 只卖超出留底的余量 —— 商机优先喂给关键路径。留底封顶：愿望单再长，兜里
 * 留 200 木头 / 60 石头也够等下一笔收入了，再多就是囤死（金币才是瓶颈）。
 */
function tradeReserves(view, st) {
  let wood = 30
  let stone = 15
  for (const wish of st.queue) {
    for (const cost of buildCostOf(wish.building)) {
      if (cost.kind === 'wood') wood += cost.amount
      if (cost.kind === 'stone') stone += cost.amount
    }
  }
  const owned = ownedTechs(st.save)
  for (const id of TECH_WISHES) {
    if (owned.includes(id)) continue
    for (const cost of techCostOf(id)) {
      if (cost.kind === 'wood') wood += cost.amount
    }
  }
  return {
    wood: Math.min(wood, 130),
    stone: Math.min(stone, 75),
    // 玉米科技要恰好 100 食物：开局就把它切到鱼 / 熏鱼上，105 之下一点不卖
    food: owned.includes('corn') ? 20 : 105,
    fish: 0,
    plank: 0,
    'smoked-fish': 0,
    coin: 0,
  }
}

/** 挑一单：清单里每行按「余量 - 留底」折整步，最多折到 max */
function pickTradeLots(view, st) {
  const reserves = tradeReserves(view, st)
  const lots = {}
  let total = 0
  for (const row of view.trade.offer) {
    const surplus = view.storage[row.kind] - (reserves[row.kind] ?? 0)
    const count = Math.min(row.max, Math.floor(Math.max(0, surplus) / row.lot))
    if (count >= 1) {
      lots[row.kind] = count
      total += count
    }
  }
  return total > 0 ? lots : null
}

/** 挑一个已建成的可暂停场（暂停/恢复各来一次做丰富度）：优先锯木厂 → 采石场 → 伐木场 */
function pickPausableTarget(view) {
  const prefer = ['sawmill', 'quarry', 'lumber-camp', 'timber-camp', 'plantation', 'smokehouse']
  for (const building of prefer) {
    const site = view.sites.find((entry) => entry.building === building && entry.stage === 'finished')
    if (site !== undefined) return { col: site.coord.col, row: site.coord.row }
  }
  return null
}

/**
 * 口粮脚本（policy 驱动）：每次都确实换一档（mealChoices 命令覆盖），
 * 且每档至少勾一种「有货」的口粮。⚠ v0.4.0 起饿肚子不再是无害的：
 * 缺额扣心情 → 效率掉到 0.5 → 木头攒不起来 → 市场落不了 → 没商队没金币
 * → 买不下科技、升级空转，全村进离乡死亡螺旋（旧「只扣经验」假设已失效，
 * 见 ⑩ 换代时的语料丰富度记录）。所以不再为「保住 100 食物买玉米」饿村。
 *  1. 开局用默认 ['food','fish']（不发命令）；
 *  2. 0.35 改 ['food']（单勾路径）；
 *  3. 0.55 改 ['food','fish']；
 *  4. 0.90 改 ['food','fish','smoked-fish']（熏鱼上桌路径）；
 *  5. 0.97 改 ['food','fish']。
 */
function mealPlanOf(steps) {
  return [
    { at: Math.floor(steps * 0.35), ready: () => true, choices: ['food'], fired: false },
    { at: Math.floor(steps * 0.55), ready: () => true, choices: ['food', 'fish'], fired: false },
    {
      at: Math.floor(steps * 0.9),
      ready: () => true,
      choices: ['food', 'fish', 'smoked-fish'],
      fired: false,
    },
    {
      at: Math.floor(steps * 0.97),
      ready: () => true,
      choices: ['food', 'fish'],
      fired: false,
    },
  ]
}

/** pass1 的闭环策略：每步读一次世界态，产出该步（at = step-1）的命令 */
function makePolicy(spec) {
  const st = {
    spec,
    queue: (spec.extraFarms ? EXTRA_FARM_QUEUE : BUILD_QUEUE).map((building) => ({ building })),
    save: null, // 每步刷新
    lastTradeStep: -1e9,
    pausedTile: null, // sitePause 开着的那格（关的时候用同一格）
    mealPlan: mealPlanOf(spec.steps),
    mealPhase: 0, // 已发出的口粮改动次数
    staffPaused: [], // 派工腾人而暂停的场（恢复时按同一格）
    storagePaused: [], // 腾仓而暂停的场（仓位回来后按同一格恢复）
    pauseEvents: 0, // 已发出的 sitePause 开 / 关计数（丰富度 + 兜底脚本判据）
    unpauseEvents: 0,
    forcedPauseTile: null, // 兜底脚本补发的那格（关的时候用同一格）
    forceUnpauseStep: Math.floor(spec.steps * 0.85),
    upgradeCampSteps: new Set([
      Math.floor(spec.steps * 0.85),
      Math.floor(spec.steps * 0.95),
    ]),
    // 试探命令（拒绝路径）：商队不在场的 trade、买不起的 buyTech、条件不齐的
    // upgradeLumberCamp / plantationCrop —— 语料顺带钉住两侧的拒绝语义。
    // 30d 家族每个科技各试一次（tree-planting/corn/tax 三条拒绝路径都进语料）。
    tryTradeSteps: new Set(
      spec.family === 'fine'
        ? [Math.floor(spec.steps * 0.02), Math.floor(spec.steps * 0.5)]
        : [Math.floor(spec.steps * 0.02), Math.floor(spec.steps * 0.5), Math.floor(spec.steps * 0.88)],
    ),
    tryBuyTechSteps: new Set(
      spec.family === 'fine'
        ? [Math.floor(spec.steps * 0.03), Math.floor(spec.steps * 0.3), Math.floor(spec.steps * 0.6)]
        : [Math.floor(spec.steps * 0.03), Math.floor(spec.steps * 0.45), Math.floor(spec.steps * 0.92)],
    ),
    tryLumberSteps: new Set([Math.floor(spec.steps * 0.55)]),
    tryCropSteps: new Set([Math.floor(spec.steps * 0.6)]),
    tryGreatCampSteps: new Set([
      Math.floor(spec.steps * 0.65),
      Math.floor(spec.steps * 0.95),
    ]),
    usedTryTech: new Set(),
    // —— v0.4.0 命令的账（⑩ 语料词表换代）——
    selectPlan: [
      { at: Math.floor(spec.steps * 0.1), index: 0, clear: false },
      { at: Math.floor(spec.steps * 0.3), index: 1, clear: false },
      { at: Math.floor(spec.steps * 0.55), index: 0, clear: true },
      { at: Math.floor(spec.steps * 0.8), index: 2, clear: false },
    ],
    guestReplied: new Set(),      // 波次 deadline → 已答复（波次交替收/拒）
    festivalConfirmed: new Set(), // 一年一场只确认一次（key = 开席时刻）
    orderFired: new Set(),        // 每张订单序号只发一次交割
    buyFired: false,
    upgradeCampFired: false,
  }

  /** 花销命令：建造队列 → 买科技 → 交易（每步至多一个）。
   * 队列按序扫描：第一个「付得起 + 挑到格」的愿望落地。两个放行规则：
   *   · 付得起却挑不到格（树墙 / 没位子）→ 不挡后面的愿望；
   *   · 付不起 → 压住后面的愿望，但最多压 WISH_YIELD_GAME_SECONDS（钱是流进来的，等等就有）。
   * 只压建造这一步；买科技与交易照常在这一步找机会。
   * 挑格每格要跑一次可达性判定（BFS），先用「付得起」把大多数步挡掉，再按节拍重扫。
   */
  function decideSpend(view, step, { skipTrade = false } = {}) {
    // 1) 建造队列
    const now = view.seconds
    const marketIndex = st.queue.findIndex((wish) => wish.building === 'market')
    if (process.env.TRACE_DEBUG === spec.name && step % 60 === 0) {
      const wish = st.queue
        .map((w) => {
          const aff =
            w.building === 'base-camp' || canAfford(view.storage, buildCostOf(w.building))
          return `${w.building}${aff ? '(有)' : '(无)'}${w.spotBlocked ? '[无格]' : ''}`
        })
        .join(' ')
      console.log(`[dbg] step=${step} day=${(now / DAY_GAME_SECONDS).toFixed(2)} 木=${view.storage.wood.toFixed(0)} 石=${view.storage.stone.toFixed(0)} 食=${view.storage.food.toFixed(0)} 币=${view.storage.coin.toFixed(0)} 队列: ${wish}`)
    }
    for (let index = 0; index < st.queue.length; index++) {
      const wish = st.queue[index]
      const cost = wish.building === 'base-camp' ? [] : buildCostOf(wish.building)
      // 预算保护：市场还没落、只差钱时，排它后面的愿望不许把它的预算花掉
      // （商队 / 交易是关键路径，晚落一天就少一天商机）。
      if (marketIndex >= 0 && index > marketIndex) {
        const left = { ...view.storage }
        for (const c of cost) left[c.kind] = (left[c.kind] ?? 0) - c.amount
        if (!canAfford(left, buildCostOf('market'))) continue
      }
      const affordable = canAfford(view.storage, cost)
      const due = wish.lastScanStep === undefined || step - wish.lastScanStep >= SCAN_EVERY_STEPS
      if (affordable && due) {
        wish.lastScanStep = step
        const spot = spotFor(view, wish.building)
        wish.spotBlocked = spot === null
        if (spot !== null) {
          st.queue.splice(index, 1)
          return { kind: 'place', building: wish.building, tile: spot }
        }
      }
      if (wish.spotBlocked === true) continue // 挑不到格：不挡后面的愿望
      if (affordable) break // 付得起、等重扫：停在这里，但买科技 / 交易照常找机会
      if (wish.starvedSince === undefined) wish.starvedSince = now
      if (now - wish.starvedSince <= WISH_YIELD_GAME_SECONDS) break // 等钱：压住后面的建造
      continue // 饿过宽限：放行后面的愿望
    }
    // 2) 买科技：买得起就买（先玉米后植树）
    const owned = ownedTechs(st.save)
    for (const id of TECH_WISHES) {
      if (owned.includes(id)) continue
      if (canAfford(view.storage, techCostOf(id))) return { kind: 'buyTech', tech: id }
    }
    // 3) 交易：商队在场（resting/camped）+ 有超出留底的余量，按节拍发单
    if (!skipTrade && step - st.lastTradeStep >= TRADE_INTERVAL_STEPS && view.trade.reason === null) {
      const lots = pickTradeLots(view, st)
      if (lots !== null) {
        st.lastTradeStep = step
        return { kind: 'trade', lots }
      }
    }
    return null
  }

  function decide(world, step) {
    const cmds = []
    const view = world.view()
    st.save = world.save()

    // —— 免费命令（可与花销命令同帧共存；同字段一帧最多一条）——
    for (const entry of spec.speedPlan) {
      if (entry.at === step - 1) cmds.push({ kind: 'speed', speed: entry.speed })
    }
    const owned = ownedTechs(st.save)
    for (const event of st.mealPlan) {
      if (event.fired) continue
      if (event.at !== null && step !== event.at) continue
      if (event.at === null && step < 2) continue
      if (!event.ready(view, owned, st)) continue
      event.fired = true
      st.mealPhase += 1
      cmds.push({ kind: 'mealChoices', choices: event.choices })
      break // 一帧最多一条口粮命令
    }
    // —— sitePause 统一出口：一帧最多一条（同字段不冲突）——
    let pauseEmitted = false
    const emitPause = (tile, paused) => {
      if (pauseEmitted || tile === null || tile === undefined) return false
      pauseEmitted = true
      cmds.push({ kind: 'sitePause', tile, paused })
      if (paused) st.pauseEvents += 1
      else st.unpauseEvents += 1
      return true
    }
    const inForcePhase = step >= st.forceUnpauseStep
    // 仓储压力：一车要 10 格空位，仓满了石头 / 木头都送不进（钱和石头都卡死）——
    // 先把木头洪峰的场停掉，让维护费把仓腾出来，稀缺的石头才有位子进。
    const room = view.stores.reduce(
      (sum, store) => sum + Math.max(0, store.capacity - store.total),
      0,
    )
    const starvedCritical = view.sites.some(
      (site) =>
        CRITICAL_BUILDINGS.has(site.building) &&
        !site.paused &&
        jobSlotsOf(site.building) > site.workers.length,
    )
    if (inForcePhase) {
      // 收尾：把为腾人 / 腾仓停掉的场逐个恢复（一拍一个）
      const tile = st.staffPaused.shift() ?? st.storagePaused.shift()
      emitPause(tile, false)
    } else if (!starvedCritical && st.staffPaused.length > 0) {
      emitPause(st.staffPaused.shift(), false)
    } else if (room >= STORAGE_ROOM_OK && st.storagePaused.length > 0) {
      emitPause(st.storagePaused.shift(), false)
    } else if (
      starvedCritical &&
      (st.staffPaused.length === 0 || step - (st.lastPauseStep ?? -1e9) >= 60)
    ) {
      // 派工腾人：关键场（采石场 / 种植园 / 市场）晚落成抢不到闲人时，
      // 暂停一座多余的生产场把工人让出来；关键场满编后按同一格恢复。
      const victim = view.sites
        .filter(
          (site) =>
            !CRITICAL_BUILDINGS.has(site.building) &&
            isPausable(site.building) &&
            site.stage === 'finished' &&
            !site.paused &&
            site.workers.length > 0,
        )
        .reverse()[0]
      if (victim !== undefined) {
        emitPause({ col: victim.coord.col, row: victim.coord.row }, true)
        st.staffPaused.push({ col: victim.coord.col, row: victim.coord.row })
        st.lastPauseStep = step
      }
    } else if (
      room < STORAGE_ROOM_LOW &&
      (st.storagePaused.length === 0 || step - (st.lastStoragePauseStep ?? -1e9) >= 24)
    ) {
      // 腾仓：先停伐木场（木头是洪峰来源），没有就停别的；采石场不进候选（石头最金贵）
      const pausable = view.sites.filter(
        (site) =>
          isPausable(site.building) &&
          site.building !== 'quarry' &&
          site.stage === 'finished' &&
          !site.paused,
      )
      const victim =
        pausable.filter((site) => site.building === 'lumber-camp' || site.building === 'timber-camp')
          .reverse()[0] ?? pausable.reverse()[0]
      if (victim !== undefined) {
        emitPause({ col: victim.coord.col, row: victim.coord.row }, true)
        st.storagePaused.push({ col: victim.coord.col, row: victim.coord.row })
        st.lastStoragePauseStep = step
      }
    }
    // 兜底：丰富度要 sitePause 开 / 关各 ≥1，到点还没有就补一发
    if (st.pauseEvents === 0 && step === Math.floor(spec.steps * 0.7)) {
      const target = pickPausableTarget(view)
      if (emitPause(target, true)) st.forcedPauseTile = target
    }
    if (st.unpauseEvents === 0 && step >= Math.floor(spec.steps * 0.72)) {
      emitPause(st.forcedPauseTile, false)
    }

    // —— 升级类（免费；科技齐了立刻动）——
    if (owned.includes('tree-planting') && !st.lumberUpgraded) {
      const lumber = view.sites.find(
        (site) => site.building === 'lumber-camp' && site.stage === 'finished',
      )
      if (
        lumber !== undefined &&
        lumberUpgradeBlock(
          lumber,
          view.tiles,
          view.sites,
          view.fieldSlots,
          view.caravanPost,
          view.seconds,
        ) === null
      ) {
        cmds.push({ kind: 'upgradeLumberCamp', tile: { col: lumber.coord.col, row: lumber.coord.row } })
        st.lumberUpgraded = true
      }
    }
    if (owned.includes('corn')) {
      const farmSite = view.sites.find(
        (site) => site.building === 'plantation' && site.stage === 'finished',
      )
      if (farmSite !== undefined && !st.cropSwitched) {
        cmds.push({ kind: 'plantationCrop', tile: { col: farmSite.coord.col, row: farmSite.coord.row }, crop: 'corn' })
        st.cropSwitched = true
      }
    }

    // —— v0.4.0 命令（⑩ 语料词表换代：选人/答复/节庆/升级/交割/买入）——
    for (const entry of st.selectPlan) {
      if (entry.at !== step - 1) continue
      const person = view.villagers[entry.index % Math.max(1, view.villagers.length)]
      cmds.push({ kind: 'selectVillager', id: entry.clear ? null : (person?.id ?? null) })
    }
    if (view.guests !== null && !st.guestReplied.has(view.guests.deadline)) {
      st.guestReplied.add(view.guests.deadline)
      cmds.push({ kind: 'guests', reply: st.guestReplied.size % 2 === 1 ? 'accept' : 'reject' })
    }
    if (view.festival.open && !view.festival.confirmed && !st.festivalConfirmed.has(view.festival.at)) {
      st.festivalConfirmed.add(view.festival.at)
      cmds.push({ kind: 'confirmFestival' })
    }
    const hasGrand = view.sites.some((site) => site.building === 'grand-camp' || site.building === 'great-camp')
    if (view.campUpgrade === '' && !st.upgradeCampFired) {
      st.upgradeCampFired = true
      cmds.push({ kind: 'upgradeCamp' })
    }
    if (view.greatCampUpgrade === '') cmds.push({ kind: 'upgradeGreatCamp' })

    // —— 试探 / 尝试型命令（合同：upgradeCamp 条件不满足照发、允许空转）——
    if (st.upgradeCampSteps.has(step)) cmds.push({ kind: 'upgradeCamp' })
    if (st.tryTradeSteps.has(step)) cmds.push({ kind: 'trade', lots: { wood: 1 } })
    if (st.tryBuyTechSteps.has(step)) {
      for (const id of ['tree-planting', 'corn', 'tax']) {
        if (st.usedTryTech.has(id) || owned.includes(id)) continue
        st.usedTryTech.add(id)
        cmds.push({ kind: 'buyTech', tech: id })
        break
      }
    }
    if (st.tryGreatCampSteps.has(step)) cmds.push({ kind: 'upgradeGreatCamp' })
    if (st.tryLumberSteps.has(step)) {
      const lumber = view.sites.find((site) => site.building === 'lumber-camp')
      if (lumber !== undefined) {
        cmds.push({ kind: 'upgradeLumberCamp', tile: { col: lumber.coord.col, row: lumber.coord.row } })
      }
    }
    if (st.tryCropSteps.has(step)) {
      const target =
        freeSpot(view, 'plantation') ??
        (view.sites[0] !== undefined
          ? { col: view.sites[0].coord.col, row: view.sites[0].coord.row }
          : { col: 0, row: 0 })
      cmds.push({ kind: 'plantationCrop', tile: target, crop: 'corn' })
    }

    // —— 订单交割：商队在场 + 有没交的单就交（每张序号只发一次；货不够先囤着）——
    const pending = view.trade.orders.find(
      (order, index) => !order.done && !st.orderFired.has(index),
    )
    const orderReady =
      pending !== undefined &&
      pending.items.every((item) => (view.storage[item.kind] ?? 0) >= item.units)
    if (view.trade.reason === null && orderReady) {
      const index = view.trade.orders.indexOf(pending)
      st.orderFired.add(index)
      cmds.push({ kind: 'deliverOrder', index })
    }
    // —— 金币买货：商队在场 + 金币够就买最小一单（一次）——
    if (view.trade.reason === null && !st.buyFired) {
      const offer = view.trade.buy.find(
        (item) => item.price <= view.storage.coin && view.trade.freeSpace >= item.lot,
      )
      if (offer !== undefined) {
        st.buyFired = true
        cmds.push({ kind: 'buy', lots: { [offer.kind]: 1 } })
      }
    }

    // —— 花销命令：一帧最多一个，试探命令也占这一帧 ——
    // 升级囤积（v0.4.0 语料）：经验到顶就停花销，攒 wood100/stone20/food200 等营地升级
    //（AGE II 是节庆开窗的门槛，不囤就永远走到不了——见 ⑩ 语料丰富度记录）。
    const upgradeHoard =
      !hasGrand &&
      view.campUpgrade !== '' &&
      view.campUpgrade !== 'no-annex' &&
      view.experience.value >= view.experience.cap
    const busy = cmds.some((cmd) => SPENDER_KINDS.has(cmd.kind))
    // 订单囤货（只在 hoardOrders 专攻档）：单子没交就先不卖货——
    // 交易与交割共用商队在场的窗口，普通档囤货会把交易一并饿死（⑩ 语料实证）。
    const orderHoarding =
      spec.hoardOrders === true && !st.orderDelivered && pending !== undefined && !orderReady
    if (!busy && !upgradeHoard) {
      const spend = decideSpend(view, step, { skipTrade: orderHoarding })
      if (spend !== null) cmds.push(spend)
    }
    return cmds
  }

  return { decide, st }
}


// ================================================================
// 5B. v0.4.8 长局策略：AGE I→II→III 完整线 + 雪/趋势场景
// ================================================================

const AGE2_TECH_IDS = ['tree-planting', 'corn', 'tax']
const AGE3_PRIORITY = [
  'land1',
  'dig-stone',
  'stone-residence',
  'bricks',
  'tool-forge',
  'cabbage-head',
  'wheat-ear',
  'machinery',
  'stone-roads',
]

function techSpecById(id) {
  return TECH_SPECS.find((entry) => entry.id === id) ?? AGE3_TECH_SPECS.find((entry) => entry.id === id)
}

/** 忽略库存的落位扫描（用富库存调 placeBlock，缓存 12 步） */
function richStock(view) {
  const out = {}
  for (const key of Object.keys(view.storage)) out[key] = 999999
  return out
}

function spotForV048(view, building, step, st) {
  const cached = st.spotCache.get(building)
  if (cached !== undefined && step - cached.step < SCAN_EVERY_STEPS) return cached.spot
  let spot = null
  if (building === 'base-camp' && view.sites.length === 0) {
    spot = openCamp(view)
  } else {
    const rich = richStock(view)
    const keyOf = (c) => `${c.col},${c.row}`
    const roadSet = new Set()
    for (const link of view.roads) {
      roadSet.add(keyOf(link.from))
      roadSet.add(keyOf(link.to))
    }
    const covered = new Set()
    const nearSite = new Set()
    for (const site of view.sites) {
      const coords = [site.coord, ...(site.annexes ?? [])]
      for (const coord of coords) {
        covered.add(keyOf(coord))
        for (const n of neighbors(coord.col, coord.row)) nearSite.add(keyOf(n))
      }
    }
    const fieldSet = new Set(view.fieldSlots.map(keyOf))
    const postKey = view.caravanPost === null ? null : keyOf(view.caravanPost)
    const lumberCoords = new Set(
      view.sites
        .filter((s) => s.building === 'lumber-camp' || s.building === 'timber-camp')
        .map((s) => keyOf(s.coord)),
    )
    const nonLumberCoords = view.sites.filter(
      (s) => s.building !== 'lumber-camp' && s.building !== 'timber-camp',
    )
    const nearNonLumber = new Set()
    for (const site of nonLumberCoords) {
      const coords = [site.coord, ...(site.annexes ?? [])]
      for (const coord of coords) {
        for (const n of neighbors(coord.col, coord.row)) nearNonLumber.add(keyOf(n))
      }
    }
    const campDone = view.sites.some((s) => s.building === 'migrant-camp' && s.stage === 'finished')
    const migrantParcels = new Set(
      view.sites
        .filter((s) => s.building === 'migrant-camp')
        .map((s) => {
          const t = view.tiles.get(s.coord)
          return t?.parcel ?? 1
        }),
    )
    const canMigrantFinish = (parcel) =>
      view.sites.some((s) => {
        if (s.building !== 'migrant-camp' || s.stage !== 'finished') return false
        const t = view.tiles.get(s.coord)
        return (t?.parcel ?? 1) === parcel
      })
    const secondWarehouse = building === 'warehouse' && familyCount(view, 'warehouse') >= 2
    const warehouseAnchors = secondWarehouse
      ? view.sites
          .filter((s) => ['brick-kiln', 'workshop'].includes(s.building))
          .map((s) => s.coord)
      : []
    if (secondWarehouse) {
      if (warehouseAnchors.length === 0) {
        st.spotCache.set(building, { step, spot: null })
        return null
      }
      const candidates = []
      for (const cell of view.grid.cells) {
        const tile = view.tiles.get(cell)
        if (tile === undefined || !tile.inside) continue
        if ((tile.parcel ?? 1) === 1) continue
        if (isWaterTerrain(tile.terrain)) continue
        if (
          isForestElement(tile.element) ||
          isStoneElement(tile.element) ||
          isDepositElement(tile.element)
        ) {
          continue
        }
        const key = keyOf(cell)
        if (covered.has(key) || postKey === key || fieldSet.has(key) || nearSite.has(key)) continue
        const touchesRoad =
          roadSet.has(key) || neighbors(cell.col, cell.row).some((next) => roadSet.has(keyOf(next)))
        if (!touchesRoad) continue
        const dist = Math.min(...warehouseAnchors.map((a) => hexDistance(cell, a)))
        let routeDist = Infinity
        for (const anchor of warehouseAnchors) {
          const route = routeBetween(anchor, cell, view.roads, view.tiles, false)
          const edges = routeEdges(route, anchor, cell)
          if (edges > 0 && edges < routeDist) routeDist = edges
        }
        if (!Number.isFinite(routeDist)) routeDist = dist * 2
        candidates.push({ cell, dist, score: routeDist * 100 + dist })
      }
      candidates.sort((a, b) => a.score - b.score || a.cell.row - b.cell.row || a.cell.col - b.cell.col)
      for (const entry of candidates) {
        const cell = entry.cell
        if (
          placeBlock(
            building,
            cell,
            view.tiles,
            view.sites,
            rich,
            view.fieldSlots,
            view.caravanPost,
            view.roads,
            view.seconds,
          ) === null
        ) {
          spot = { col: cell.col, row: cell.row }
          break
        }
      }
      st.spotCache.set(building, { step, spot })
      return spot
    }
    for (const cell of view.grid.cells) {
      const key = keyOf(cell)
      const tile = view.tiles.get(cell)
      if (tile === undefined || !tile.inside) continue
      const water = isWaterTerrain(tile.terrain)
      if (building === 'fishery') {
        if (!water) continue
        const shore = neighbors(cell.col, cell.row).some((next) => {
          const near = view.tiles.get(next)
          return near !== undefined && near.inside && !isWaterTerrain(near.terrain)
        })
        if (!shore) continue
      } else {
        if (water) continue
        if (
          isForestElement(tile.element) ||
          isStoneElement(tile.element) ||
          isDepositElement(tile.element)
        ) {
          continue
        }
        if (covered.has(key)) continue
        if (postKey === key) continue
        if (fieldSet.has(key)) continue
        if (building === 'plantation') {
          const camp = view.sites.find((s) =>
            s.building === 'base-camp' || s.building === 'grand-camp' || s.building === 'great-camp',
          )
          if (camp !== undefined && hexDistance(cell, camp.coord) < 4) continue
        }
        if (building === 'lumber-camp') {
          if (!neighbors(cell.col, cell.row).some((next) => isForestElement(view.tiles.get(next)?.element))) continue
          if (nearSite.has(key)) continue
        } else if (building === 'quarry') {
          if (!neighbors(cell.col, cell.row).some((next) => isStoneElement(view.tiles.get(next)?.element))) continue
          if (nearSite.has(key)) continue
        } else if (building === 'iron-mine') {
          if (!neighbors(cell.col, cell.row).some((next) => isIronOreElement(view.tiles.get(next)?.element))) continue
          if (!campDone) continue
          const parcel = tile.parcel ?? 1
          if (!canMigrantFinish(parcel)) continue
          if (nearSite.has(key)) continue
        } else if (building === 'clay-pit') {
          if (!neighbors(cell.col, cell.row).some((next) => isClayElement(view.tiles.get(next)?.element))) continue
          if (!campDone) continue
          const parcel = tile.parcel ?? 1
          if (!canMigrantFinish(parcel)) continue
          if (nearSite.has(key)) continue
        } else if (building === 'sawmill') {
          if (!neighbors(cell.col, cell.row).some((next) => lumberCoords.has(keyOf(next)))) continue
          if (nearNonLumber.has(key)) continue
        } else if (building === 'migrant-camp') {
          const parcel = tile.parcel ?? 1
          if (parcel === 1) continue
          if (migrantParcels.has(parcel)) continue
        } else {
          if (nearSite.has(key)) continue
        }
      }
      if (
        placeBlock(
          building,
          cell,
          view.tiles,
          view.sites,
          rich,
          view.fieldSlots,
          view.caravanPost,
          view.roads,
          view.seconds,
        ) === null
      ) {
        spot = { col: cell.col, row: cell.row }
        break
      }
    }
  }
  st.spotCache.set(building, { step, spot })
  return spot
}

function familyOfBuilding(building) {
  if (building === 'timber-camp') return 'lumber-camp'
  if (building === 'stone-yard') return 'quarry'
  if (building === 'stone-residence') return 'residence'
  return building
}

function familyCount(view, family) {
  return view.sites.filter((s) => familyOfBuilding(s.building) === family).length
}

/** 各纪元期望建筑的有序计划（含重复；已有建筑先消费同名项，缺的按序返回） */
function buildPlan(age) {
  if (age === 1) {
    return [
      'base-camp',
      'lumber-camp',
      'quarry',
      'residence',
      'lumber-camp',
      'lumber-camp',
      'warehouse',
      'plantation',
      'plantation',
      'residence',
      'residence',
      'fishery',
    ]
  }
  if (age === 2) {
    return [
      'market',
      'sawmill',
      'lumber-camp',
      'lumber-camp',
      'lumber-camp',
      'lumber-camp',
      'lumber-camp',
      'quarry',
      'quarry',
      'residence',
      'residence',
      'residence',
      'residence',
      'residence',
      'residence',
      'residence',
      'plantation',
      'plantation',
      'plantation',
      'plantation',
      'plantation',
      'plantation',
      'warehouse',
      'warehouse',
      'fishery',
    ]
  }
  return [
    'migrant-camp',
    'clay-pit',
    'iron-mine',
    'brick-kiln',
    'workshop',
    'lumber-camp',
    'lumber-camp',
    'lumber-camp',
    'lumber-camp',
    'lumber-camp',
    'lumber-camp',
    'market',
    'sawmill',
    'warehouse',
    'warehouse',
    'warehouse',
    'quarry',
    'quarry',
    'residence',
    'residence',
    'residence',
    'residence',
    'residence',
    'residence',
    'residence',
    'residence',
    'residence',
    'plantation',
    'plantation',
    'plantation',
    'plantation',
    'plantation',
    'plantation',
    'fishery',
  ]
}

function neededBuildings(view, age, owned) {
  const existing = new Map()
  for (const site of view.sites) {
    const family = familyOfBuilding(site.building)
    existing.set(family, (existing.get(family) ?? 0) + 1)
  }
  const missing = []
  for (const building of buildPlan(age)) {
    const family = familyOfBuilding(building)
    const left = existing.get(family) ?? 0
    if (left > 0) {
      existing.set(family, left - 1)
      continue
    }
    // 科技门控/AGE III 未拓土时的建筑先不放进去（避免空扫描）
    if ((building === 'brick-kiln' || building === 'workshop') && false) continue
    missing.push({ building })
  }
  return missing
}

function techReserveOk(view, cost, purpose) {
  if (!canAfford(view.storage, cost)) return false
  const stock = view.storage
  const people = view.population.people
  const costOf = (kind) => cost.find((c) => c.kind === kind)?.amount ?? 0
  if (purpose === 'tech') {
    if (stock.food - costOf('food') < Math.max(120, people * 5)) return false
    if (stock.wood - costOf('wood') < 30) return false
  }
  if (purpose === 'build') {
    return true
  }
  return true
}

function techPriorityList(age) {
  if (age === 2) return ['tax', 'corn', 'tree-planting']
  if (age >= 3) return AGE3_PRIORITY
  return []
}

function tradeReservesV048(view, age, owned) {
  const people = view.population.people
  const greatDone = view.sites.some((s) => s.building === 'great-camp')
  const pending = view.trade.orders.find((order) => !order.done)
  const orderReserve = {}
  if (pending !== undefined) {
    for (const item of pending.items) {
      orderReserve[item.kind] = Math.max(orderReserve[item.kind] ?? 0, item.units)
    }
  }
  const age3Regular = [
    'cabbage-head',
    'wheat-ear',
    'stone-residence',
    'bricks',
    'dig-stone',
    'tool-forge',
    'machinery',
    'stone-roads',
  ]
  const age3All = age3Regular.every((id) => owned.includes(id))
  const reserve = {
    wood: age === 1 ? 110 : age === 2 && !greatDone ? 600 : age3All ? 220 : 460,
    stone: age === 1 ? 20 : age === 2 && !greatDone ? 120 : age3All ? 100 : 360,
    food: age === 2 && !greatDone ? 700 : Math.max(300, people * 8),
    fish: 10,
    plank: age === 2 && !greatDone ? 140 : 40,
    'smoked-fish': 10,
    clay: owned.includes('bricks') ? 20 : 350,
    brick: owned.includes('stone-roads') ? 120 : 100,
    metal: owned.includes('tool-forge') ? 160 : 165,
    tools: 60,
    coin: 0,
  }
  for (const [kind, amount] of Object.entries(orderReserve)) {
    reserve[kind] = Math.max(reserve[kind] ?? 0, amount)
  }
  return reserve
}

function pickTradeLotsV048(view, age, owned) {
  const reserves = tradeReservesV048(view, age, owned)
  const lots = {}
  let total = 0
  for (const row of view.trade.offer) {
    const surplus = view.storage[row.kind] - (reserves[row.kind] ?? 0)
    const count = Math.min(row.max, Math.floor(Math.max(0, surplus) / row.lot))
    if (count >= 1) {
      lots[row.kind] = count
      total += count
    }
  }
  return total > 0 ? lots : null
}

function pickBuyLotsV048(view, age, owned) {
  if (view.trade.reason !== null) return null
  const people = view.population.people
  const greatDone = view.sites.some((s) => s.building === 'great-camp')
  const age3Regular = [
    'cabbage-head',
    'wheat-ear',
    'stone-residence',
    'bricks',
    'dig-stone',
    'tool-forge',
    'machinery',
    'stone-roads',
  ]
  const age3All = age3Regular.every((id) => owned.includes(id))
  const targets = {
    wood: age === 1 ? 140 : age === 2 && !greatDone ? 650 : age3All ? 500 : 800,
    stone: age === 1 ? 50 : age === 2 && !greatDone ? 160 : age3All ? 250 : 500,
    food: age === 2 && !greatDone ? 750 : Math.max(700, people * 12),
  }
  const offers = new Map(view.trade.buy.map((item) => [item.kind, item]))
  // 留够当期摆出来的科技卡所需金币（买科技优先于囤基础货）
  let reserveCoin = 0
  for (const card of view.trade.tech.offers ?? []) {
    if (owned.includes(card.id)) continue
    const coinCost = card.cost.find((c) => c.kind === 'coin')?.amount ?? 0
    reserveCoin = Math.max(reserveCoin, coinCost)
  }
  if (reserveCoin > 0) reserveCoin += 30
  let coin = view.storage.coin - reserveCoin
  let free = view.trade.freeSpace
  if (coin <= 0 || free <= 0) return null
  const lots = {}
  let total = 0
  for (const kind of ['wood', 'stone', 'food']) {
    const item = offers.get(kind)
    if (item === undefined) continue
    const deficit = targets[kind] - view.storage[kind]
    if (deficit <= 0) continue
    let count = Math.max(1, Math.floor(deficit / item.lot))
    count = Math.min(count, 20, Math.floor(free / item.lot), Math.floor(coin / item.price))
    if (count <= 0) continue
    lots[kind] = count
    total += count * item.lot
    free -= count * item.lot
    coin -= count * item.price
  }
  return total > 0 ? lots : null
}

function makeAge3Policy(spec) {
  const st = {
    spotCache: new Map(),
    guestReplied: new Set(),
    festivalConfirmed: new Set(),
    ordersKey: '',
    orderSent: new Set(),
    lastTradeStep: -1e9,
    selectSteps: new Set([
      Math.floor(spec.steps * 0.1),
      Math.floor(spec.steps * 0.2),
      Math.floor(spec.steps * 0.3),
      Math.floor(spec.steps * 0.4),
      Math.floor(spec.steps * 0.5),
      Math.floor(spec.steps * 0.7),
      Math.floor(spec.steps * 0.9),
    ]),
    snowPlan: new Map((spec.snowPlan ?? []).map((entry) => [entry.at, entry.weather])),
    lastSnowAt: undefined,
  }

  function decide(world, step) {
    const cmds = []
    const view = world.view()
    const save = world.save()
    const owned = save.tech?.owned ?? []
    const age = view.experience.age
    const people = view.population.people
    const fields = new Set()

    const push = (cmd) => {
      const field = {
        speed: 'speed',
        place: 'place',
        trade: 'trade',
        buy: 'buy',
        buyTech: 'buyTech',
        deliverOrder: 'deliverOrder',
        confirmFestival: 'confirmFestival',
        guests: 'guests',
        selectVillager: 'selectVillager',
        mealChoices: 'mealChoices',
        upgradeCamp: 'upgradeCamp',
        upgradeGreatCamp: 'upgradeGreatCamp',
        upgradeLumberCamp: 'upgradeLumberCamp',
        upgradeQuarry: 'upgradeQuarry',
        upgradeResidence: 'upgradeResidence',
        plantationCrop: 'plantationCrop',
        sitePause: 'sitePause',
        weatherPin: 'weatherPin',
      }[cmd.kind]
      if (field !== undefined && fields.has(field)) return false
      if (field !== undefined) fields.add(field)
      cmds.push(cmd)
      return true
    }

    // 速度 / 天气计划
    for (const entry of spec.speedPlan ?? []) {
      if (entry.at === step - 1) push({ kind: 'speed', speed: entry.speed })
    }
    if (spec.snowPlan !== undefined) {
      const at = step - 1
      if (st.snowPlan.has(at)) {
        const weather = st.snowPlan.get(at)
        push({ kind: 'weatherPin', weather })
        st.lastSnowAt = at
      }
    }

    // 口粮：默认 food+fish；有熏鱼后加 smoked-fish（只改一次，覆盖命令）
    if (step === Math.floor(spec.steps * 0.4) && age >= 2) {
      push({ kind: 'mealChoices', choices: ['food', 'fish', 'smoked-fish'] })
    }

    // 选人读数
    if (st.selectSteps.has(step - 1)) {
      const person = view.villagers[0]
      push({ kind: 'selectVillager', id: person?.id ?? null })
    }

    // 客人：都收下（补人口到 30）
    if (view.guests !== null && !st.guestReplied.has(view.guests.deadline)) {
      st.guestReplied.add(view.guests.deadline)
      push({ kind: 'guests', reply: 'accept' })
    }

    // 节庆：有富余就确认一场
    if (view.festival.open && !view.festival.confirmed && !st.festivalConfirmed.has(view.festival.at)) {
      const cost = view.festival.cost
      const foodAfter = view.storage.food - cost.food
      const woodAfter = view.storage.wood - cost.wood
      const coinAfter = view.storage.coin - cost.coins
      const safe =
        foodAfter >= Math.max(160, people * 4) && woodAfter >= 60 && coinAfter >= 50
      if (safe) {
        st.festivalConfirmed.add(view.festival.at)
        push({ kind: 'confirmFestival' })
      }
    }

    // 暂停 / 恢复：只停高耗木的加工场，保住木头给建镇/科技/冬天燃料
    for (const site of view.sites) {
      if (site.stage !== 'finished') continue
      let target = null
      if (site.building === 'sawmill') {
        const great = view.sites.some((s) => s.building === 'great-camp')
        if (!great && age === 2) {
          if (site.paused) target = view.storage.plank < 40 ? false : true
          else target = view.storage.plank >= 140 ? true : false
        } else if (!great) {
          target = site.paused
          if (view.storage.plank >= 160 || view.storage.wood < 100) target = true
          else if (view.storage.plank < 120 && view.storage.wood >= 200) target = false
        } else {
          // 建镇后木板够用就停锯木，木头优先保生产与升级
          target = true
        }
      } else if (site.building === 'brick-kiln') {
        if (site.paused) target = view.storage.brick < 140 ? false : true
        else target = view.storage.brick >= 200 ? true : false
      } else if (site.building === 'workshop') {
        if (site.paused) target = view.storage.tools < 80 ? false : true
        else target = view.storage.tools >= 140 ? true : false
      }
      if (target !== null && target !== site.paused) {
        push({
          kind: 'sitePause',
          tile: { col: site.coord.col, row: site.coord.row },
          paused: target,
        })
        break
      }
    }

    // 免费升级类：伐木场 / 采石场（到条件就升，保持生产；不占花销帧）
    if (owned.includes('tree-planting') && !view.sites.some((s) => s.building === 'timber-camp')) {
      const lumber = view.sites.find(
        (s) => s.building === 'lumber-camp' && s.lumberUpgrade === null,
      )
      if (lumber !== undefined) {
        push({
          kind: 'upgradeLumberCamp',
          tile: { col: lumber.coord.col, row: lumber.coord.row },
        })
      }
    }
    if (owned.includes('dig-stone') && !view.sites.some((s) => s.building === 'stone-yard')) {
      const quarry = view.sites.find((s) => s.building === 'quarry' && s.quarryUpgrade === null)
      if (quarry !== undefined) {
        push({
          kind: 'upgradeQuarry',
          tile: { col: quarry.coord.col, row: quarry.coord.row },
        })
      }
    }

    // 种植园换茬：有更高产作物就换
    if (owned.includes('corn')) {
      const targetCrop = owned.includes('wheat-ear')
        ? 'wheat'
        : owned.includes('cabbage-head')
          ? 'cabbage'
          : 'corn'
      const farm = view.sites.find(
        (s) =>
          s.building === 'plantation' &&
          s.stage === 'finished' &&
          s.farm !== undefined &&
          s.farm.crop !== targetCrop,
      )
      if (farm !== undefined) {
        push({
          kind: 'plantationCrop',
          tile: { col: farm.coord.col, row: farm.coord.row },
          crop: targetCrop,
        })
      }
    }

    // —— 花销类：一帧最多一条 ——
    const hasGreat = view.sites.some((s) => s.building === 'great-camp')
    const hasGrand = view.sites.some((s) => s.building === 'grand-camp' || s.building === 'great-camp')
    const allAge2Techs = AGE2_TECH_IDS.every((id) => owned.includes(id))
    const agePlanDone = neededBuildings(view, age, owned).length === 0
    const hoardCamp =
      age === 1 &&
      view.experience.value >= 75 &&
      !hasGrand &&
      agePlanDone
    const hoardGreat =
      age === 2 &&
      !hasGreat &&
      allAge2Techs &&
      agePlanDone &&
      view.experience.value >= 80

    const trySpend = () => {
      // 1) 营地升大营 / 大营建镇
      if (age === 1 && !hasGrand && view.campUpgrade === null) {
        return { kind: 'upgradeCamp' }
      }
      if (
        age === 2 &&
        !hasGreat &&
        view.greatCampUpgrade === null &&
        view.storage.wood >= 600 &&
        view.storage.food >= 700 &&
        view.storage.stone >= 120 &&
        view.storage.plank >= 140
      ) {
        return { kind: 'upgradeGreatCamp' }
      }
      if (hoardCamp) {
        // 升 AGE II 前攒钱：只等升级条件，不再花任何资源
        return null
      }
      if (hoardGreat) {
        // 建镇前攒钱：金币换缺口基本货 + 卖余量腾仓，否则木头堆满仓库、粮食与木板进不来
        const buyLots = pickBuyLotsV048(view, age, owned)
        if (buyLots !== null) return { kind: 'buy', lots: buyLots }
        if (view.trade.reason === null && step - st.lastTradeStep >= TRADE_INTERVAL_STEPS) {
          const lots = pickTradeLotsV048(view, age, owned)
          if (lots !== null) {
            st.lastTradeStep = step
            return { kind: 'trade', lots }
          }
        }
        return null
      }

      // 2) 订单交割（一手交货一手给钱+经验）
      if (view.trade.reason === null) {
        const ordersKey = JSON.stringify(view.trade.orders)
        if (st.ordersKey !== ordersKey) {
          st.ordersKey = ordersKey
          st.orderSent = new Set()
        }
        const index = view.trade.orders.findIndex((order, i) => {
          if (order.done || st.orderSent.has(i)) return false
          return order.items.every((item) => (view.storage[item.kind] ?? 0) >= item.units)
        })
        if (index >= 0) {
          st.orderSent.add(index)
          return { kind: 'deliverOrder', index }
        }
      }

      // 3) 买科技：只买当期摆出来的卡；按优先级、库存够并留足口粮
      const offered = new Map(
        (view.trade.tech.offers ?? []).map((card) => [card.id, card]),
      )
      for (const id of techPriorityList(age)) {
        const card = offered.get(id)
        if (card === undefined || owned.includes(id)) continue
        if (techReserveOk(view, card.cost, 'tech')) {
          return { kind: 'buyTech', tech: id }
        }
      }

      // 3.5) 金币买入：商队在场、金币够就补木头/石头/口粮缺口（也防冬天断粮断柴）
      const buyLots = pickBuyLotsV048(view, age, owned)
      if (buyLots !== null) return { kind: 'buy', lots: buyLots }

      // 4) 住址升级石造住宅（AGE III；条件与费用由 view 判好）
      if (
        age >= 3 &&
        owned.includes('stone-residence') &&
        !view.sites.some((s) => s.building === 'stone-residence')
      ) {
        const home = view.sites.find(
          (s) => s.building === 'residence' && s.residenceUpgrade === null,
        )
        if (home !== undefined) {
          return {
            kind: 'upgradeResidence',
            tile: { col: home.coord.col, row: home.coord.row },
          }
        }
      }

      // 5) 建造队列
      for (const wish of neededBuildings(view, age, owned)) {
        const b = wish.building
        if ((b === 'brick-kiln' && !owned.includes('bricks')) || (b === 'workshop' && !owned.includes('tool-forge'))) {
          continue
        }
        if ((b === 'migrant-camp' || b === 'clay-pit' || b === 'iron-mine') && !owned.includes('land1')) {
          continue
        }
        if ((b === 'clay-pit' || b === 'iron-mine') && !view.sites.some((s) => s.building === 'migrant-camp' && s.stage === 'finished')) {
          continue
        }
        const cost = buildCostOf(b)
        const spot = spotForV048(view, b, step, st)
        if (spot === null) continue
        if (!techReserveOk(view, cost, 'build')) break
        st.spotCache.clear()
        return { kind: 'place', building: b, tile: spot }
      }

      // 6) 卖余量换金币（商队在场，按节拍）
      if (
        view.trade.reason === null &&
        step - st.lastTradeStep >= TRADE_INTERVAL_STEPS
      ) {
        const lots = pickTradeLotsV048(view, age, owned)
        if (lots !== null) {
          st.lastTradeStep = step
          return { kind: 'trade', lots }
        }
      }
      return null
    }

    const spend = trySpend()
    if (spend !== null) push(spend)
    return cmds
  }

  return { decide, st }
}

// ================================================================
// 6. pass2：回放 + 采 checkpoint
// ================================================================

/** checkpoint state（合同形状）：save 原生 JSON（step>0 删 props）+ readings（view 去四键） */
function snapshotState(world, step) {
  const save = JSON.parse(JSON.stringify(world.save()))
  if (step > 0) delete save.props
  const { grid, tiles, props, fish, ...rest } = world.view()
  return { save, readings: JSON.parse(JSON.stringify(rest)) }
}

/** 采一次 checkpoint 的步集合：0、每 N 步、末步（末步若不在节奏上也要补） */
function checkpointSteps(spec) {
  const steps = new Set([0])
  for (let step = spec.checkpointEvery; step < spec.steps; step += spec.checkpointEvery) {
    steps.add(step)
  }
  steps.add(spec.steps)
  return [...steps].sort((a, b) => a - b)
}

/** pass1：跑一遍闭环策略，产出全部具体命令（at/tile 都已解析） */
function planRun(spec) {
  const world = createWorld(spec)
  const policy = spec.age3Policy ? makeAge3Policy(spec) : makePolicy(spec)
  const commands = []
  for (let step = 1; step <= spec.steps; step++) {
    const cmds = policy.decide(world, step)
    for (const cmd of cmds) commands.push({ at: step - 1, ...cmd })
    runStep(world, cmds, spec.realSecondsPerStep)
    if (process.env.TRACE_PROGRESS && step % 1200 === 0) {
      const v = world.view()
      const owned = world.save().tech?.owned ?? []
      const supplyTotal = v.supplies.reduce((sum, home) => sum + home.plank + home.brick + home.tools, 0)
      const storeBrief = v.stores.map((store) => `${store.coord.col},${store.coord.row}:${Math.round(store.total)}/${store.capacity}(pl${Math.round(store.stock.plank)},br${Math.round(store.stock.brick)},to${Math.round(store.stock.tools)})`).join(' ')
      console.error(`[progress] ${spec.name} plan step=${step} day=${(v.seconds / DAY_GAME_SECONDS).toFixed(1)} age=${v.experience.age} xp=${v.experience.value}/${v.experience.cap} pop=${v.population.people} jobs=${v.population.jobs} work=${v.population.working} sites=${v.sites.length} cmds=${commands.length} tech=${owned.join(',')} city=${JSON.stringify(v.cityGoal)} supply=${supplyTotal} wood=${Math.round(v.storage.wood)} food=${Math.round(v.storage.food)} stone=${Math.round(v.storage.stone)} stores=${storeBrief}`)
    }
  }
  return { commands, facts: policy.st, finalSeconds: world.view().seconds, finalView: world.view() }
}

/**
 * pass2：按命令表回放并采 checkpoint，同时核对命令是否真的生效
 * （trade 是否成交、buyTech 是否买下、升级 / 换茬 / 暂停 / 口粮是否改动）。
 */
function captureRun(spec, commands) {
  const world = createWorld(spec)
  const byAt = new Map()
  for (const cmd of commands) {
    if (!byAt.has(cmd.at)) byAt.set(cmd.at, [])
    byAt.get(cmd.at).push(cmd)
  }
  const want = new Set(checkpointSteps(spec))
  const checkpoints = []
  const facts = {
    tradeOk: 0,
    tradeTry: 0,
    techOk: 0,
    lumberUpgraded: false,
    cropCorn: false,
    pauseOn: 0,
    pauseOff: 0,
    mealChanged: 0,
    campUpgraded: false,
    greatUpgraded: false,
    festivalOk: false,
    orderOk: false,
    guestOk: 0,
    buyOk: false,
    caravanSteps: [null, null], // 商队在场（resting/camped）的首末步
  }

  const probe = () => {
    const view = world.view()
    return {
      coin: view.storage.coin,
      owned: [...ownedTechs(world.save())],
      paused: new Map(view.sites.map((site) => [`${site.coord.col},${site.coord.row}`, site.paused])),
      building: new Map(view.sites.map((site) => [`${site.coord.col},${site.coord.row}`, site.building])),
      crops: new Map(view.sites.filter((s) => s.farm !== undefined).map((s) => [s.coord.col + ',' + s.coord.row, s.farm.crop])),
      meal: [...view.mealChoices],
      festivalConfirmed: view.festival.confirmed,
      orderDone: new Set(view.trade.orders.map((order, index) => (order.done ? index : -1))),
    }
  }

  if (want.has(0)) checkpoints.push({ step: 0, state: snapshotState(world, 0) })
  for (let step = 1; step <= spec.steps; step++) {
    const view = world.view()
    if (view.trade.reason === null) {
      if (facts.caravanSteps[0] === null) facts.caravanSteps[0] = step - 1
      facts.caravanSteps[1] = step - 1
    }
    const cmds = byAt.get(step - 1) ?? []
    const before = probe()
    runStep(world, cmds, spec.realSecondsPerStep)
    const after = probe()
    for (const cmd of cmds) {
      if (cmd.kind === 'trade') {
        facts.tradeTry += 1
        if (after.coin > before.coin) facts.tradeOk += 1
      } else if (cmd.kind === 'buyTech') {
        if (after.owned.length > before.owned.length) facts.techOk += 1
      } else if (cmd.kind === 'sitePause') {
        const key = `${cmd.tile.col},${cmd.tile.row}`
        const changed = before.paused.get(key) !== after.paused.get(key)
        if (changed) {
          if (cmd.paused) facts.pauseOn += 1
          else facts.pauseOff += 1
        }
      } else if (cmd.kind === 'mealChoices') {
        if (before.meal.join(',') !== after.meal.join(',')) facts.mealChanged += 1
      } else if (cmd.kind === 'upgradeLumberCamp') {
        const key = `${cmd.tile.col},${cmd.tile.row}`
        if (after.building.get(key) === 'timber-camp') facts.lumberUpgraded = true
      } else if (cmd.kind === 'plantationCrop') {
        const key = `${cmd.tile.col},${cmd.tile.row}`
        if (after.crops.get(key) === 'corn') facts.cropCorn = true
      } else if (cmd.kind === 'upgradeCamp') {
        if ([...after.building.values()].includes('grand-camp')) facts.campUpgraded = true
      } else if (cmd.kind === 'upgradeGreatCamp') {
        if ([...after.building.values()].includes('great-camp')) facts.greatUpgraded = true
      } else if (cmd.kind === 'confirmFestival') {
        if (after.festivalConfirmed) facts.festivalOk = true
      } else if (cmd.kind === 'deliverOrder') {
        if (after.orderDone.has(cmd.index)) facts.orderOk = true
      } else if (cmd.kind === 'guests') {
        facts.guestOk += 1
      } else if (cmd.kind === 'buy') {
        if (after.coin < before.coin) facts.buyOk = true
      }
    }
    if (want.has(step)) checkpoints.push({ step, state: snapshotState(world, step) })
    if (process.env.TRACE_PROGRESS && step % 1200 === 0) {
      const v = world.view()
      console.error(`[progress] ${spec.name} capture step=${step} day=${(v.seconds / DAY_GAME_SECONDS).toFixed(1)} age=${v.experience.age} sites=${v.sites.length}`)
    }
  }
  return { checkpoints, facts, finalSeconds: world.view().seconds }
}

// ================================================================
// 7. 落盘 + 自检
// ================================================================
const TOP_KEYS = [
  'name',
  'note',
  'tsRev',
  'frame',
  'seed',
  'startSeconds',
  'realSecondsPerStep',
  'steps',
  'commands',
  'checkpoints',
]
const COMMAND_ARG_KEYS = {
  speed: ['speed'],
  place: ['building', 'tile'],
  sitePause: ['tile', 'paused'],
  upgradeCamp: [],
  upgradeGreatCamp: [],
  trade: ['lots'],
  buy: ['lots'],
  buyTech: ['tech'],
  deliverOrder: ['index'],
  confirmFestival: [],
  guests: ['reply'],
  selectVillager: ['id'],
  mealChoices: ['choices'],
  upgradeLumberCamp: ['tile'],
  upgradeQuarry: ['tile'],
  upgradeResidence: ['tile'],
  plantationCrop: ['tile', 'crop'],
  weatherPin: ['weather'],
}

function validateScenario(scenario) {
  const problems = []
  const top = Object.keys(scenario)
  if (top.length !== TOP_KEYS.length || TOP_KEYS.some((key) => !top.includes(key))) {
    problems.push(`顶层键集合不对：${top.join(',')}`)
  }
  for (const cmd of scenario.commands) {
    const allowed = COMMAND_ARG_KEYS[cmd.kind]
    if (allowed === undefined) {
      problems.push(`未知命令 kind=${cmd.kind}`)
      continue
    }
    const keys = Object.keys(cmd)
    const want = ['at', 'kind', ...allowed]
    if (keys.length !== want.length || want.some((key) => !keys.includes(key))) {
      problems.push(`命令 ${cmd.kind}@${cmd.at} 键集合不对：${keys.join(',')}`)
    }
    if (!Number.isInteger(cmd.at) || cmd.at < 0 || cmd.at >= scenario.steps) {
      problems.push(`命令 at=${cmd.at} 越界 [0,${scenario.steps})`)
    }
    for (const tileKey of ['tile']) {
      const tile = cmd[tileKey]
      if (tile !== undefined && (!Number.isInteger(tile.col) || !Number.isInteger(tile.row))) {
        problems.push(`命令 ${cmd.kind}@${cmd.at} 的 tile 不是整数坐标`)
      }
    }
    if (cmd.kind === 'speed' && ![0, 1, 2, 4].includes(cmd.speed)) {
      problems.push(`speed=${cmd.speed} 不合法`)
    }
    if (
      cmd.kind === 'weatherPin' &&
      cmd.weather !== null &&
      !['sunny', 'cloudy', 'rain', 'snow'].includes(cmd.weather)
    ) {
      problems.push(`weatherPin=${cmd.weather} 不合法`)
    }
    // 同一步同字段不得冲突
  }
  const seen = new Map()
  for (const cmd of scenario.commands) {
    const fields = {
      speed: 'speed',
      place: 'place',
      sitePause: 'sitePause',
      upgradeCamp: 'upgradeCamp',
      upgradeGreatCamp: 'upgradeGreatCamp',
      trade: 'trade',
      buy: 'buy',
      buyTech: 'buyTech',
      deliverOrder: 'deliverOrder',
      confirmFestival: 'confirmFestival',
      guests: 'guests',
      selectVillager: 'selectVillager',
      mealChoices: 'mealChoices',
      upgradeLumberCamp: 'upgradeLumberCamp',
      upgradeQuarry: 'upgradeQuarry',
      upgradeResidence: 'upgradeResidence',
      plantationCrop: 'plantationCrop',
      weatherPin: 'weatherPin',
    }
    const key = `${cmd.at}:${fields[cmd.kind]}`
    if (seen.has(key)) problems.push(`第 ${cmd.at} 步同字段冲突：${cmd.kind}`)
    seen.set(key, cmd.kind)
  }
  let prev = -1
  for (const cp of scenario.checkpoints) {
    if (cp.step <= prev) problems.push(`checkpoint step=${cp.step} 未严格升序`)
    if (cp.step < 0 || cp.step > scenario.steps) problems.push(`checkpoint step=${cp.step} 越界`)
    prev = cp.step
  }
  const first = scenario.checkpoints[0]
  const last = scenario.checkpoints[scenario.checkpoints.length - 1]
  if (first === undefined || first.step !== 0) problems.push('checkpoint 首步不是 0')
  if (last === undefined || last.step !== scenario.steps) problems.push('checkpoint 末步不是 steps')
  return problems
}

/** v0.4.8 新特性覆盖分析（跨 checkpoint/命令；用于语料级硬门） */
function analyzeV048(scenario) {
  const placed = new Set()
  const sitesSeen = new Set()
  const techs = new Set()
  const kinds = new Map()
  let cityCompleted = false
  let suppliesFilled = false
  let supplyCartSeen = false
  let snowCovered = false
  let snowMax = 0
  let orderDelivered = false
  const trendDirs = new Set()
  const trendKinds = new Set()
  const buildingsEver = new Set()
  for (const cmd of scenario.commands) {
    kinds.set(cmd.kind, (kinds.get(cmd.kind) ?? 0) + 1)
    if (cmd.kind === 'place') placed.add(cmd.building)
  }
  for (const cp of scenario.checkpoints) {
    const state = cp.state
    const save = state.save ?? {}
    const r = state.readings ?? {}
    for (const site of save.sites ?? []) buildingsEver.add(site.building)
    for (const site of r.sites ?? []) {
      buildingsEver.add(site.building)
      if (site.supplyCart !== undefined && site.supplyCart !== null) supplyCartSeen = true
    }
    for (const id of save.tech?.owned ?? []) techs.add(id)
    if (r.cityGoal?.completedAt !== null && r.cityGoal?.completedAt !== undefined) cityCompleted = true
    if ((save.chronicle?.cityCompletedAt ?? null) !== null) cityCompleted = true
    if ((r.supplies ?? []).some((home) => home.plank + home.brick + home.tools > 0)) suppliesFilled = true
    const level = r.snow?.level ?? save.snowCover?.level ?? 0
    if (level > 0) snowCovered = true
    if (level > snowMax) snowMax = level
    if ((save.chronicle?.orders ?? 0) > 0) orderDelivered = true
    for (const [kind, dir] of Object.entries(r.resourceTrends ?? {})) {
      if (dir !== 'flat') {
        trendKinds.add(kind)
        trendDirs.add(dir)
      }
    }
  }
  for (const name of buildingsEver) sitesSeen.add(name)
  return {
    placed,
    buildingsEver,
    techs,
    kinds,
    cityCompleted,
    suppliesFilled,
    supplyCartSeen,
    snowCovered,
    snowMax,
    orderDelivered,
    trendKinds,
    trendDirs,
  }
}

/** 场景丰富度（30d 家族硬验收）：做不到的项如实列出 */
function richnessReport(spec, scenario, facts) {
  const kinds = new Set(scenario.commands.filter((c) => c.kind === 'place').map((c) => c.building))
  const items = []
  const need = []
  items.push(`建筑种类 ${kinds.size} 种 [${[...kinds].join('/')}]`)
  if (kinds.size < 6) need.push('建筑种类 <6')
  for (const named of ['market', 'warehouse', 'lumber-camp', 'sawmill', 'plantation']) {
    if (!kinds.has(named)) need.push(`缺 ${named}`)
  }
  if (!kinds.has('quarry') && !kinds.has('smokehouse')) need.push('缺 quarry/smokehouse')
  items.push(`trade 成交 ${facts.tradeOk} 次（共发 ${facts.tradeTry} 单）`)
  if (facts.tradeOk < 1) need.push('trade 成交 0')
  items.push(
    `v0.4.0：建镇${facts.greatUpgraded ? '成功' : '未成功'}、节庆确认${facts.festivalOk ? '✓' : '✗'}、` +
      `订单交割${facts.orderOk ? '✓' : '✗'}、客人答复 ${facts.guestOk} 次、金币买入${facts.buyOk ? '✓' : '✗'}`,
  )
  if (!facts.greatUpgraded) need.push('upgradeGreatCamp 未成功')
  if (!facts.festivalOk) need.push('confirmFestival 未确认')
  if (!facts.orderOk) need.push('deliverOrder 未交割')
  if (facts.guestOk < 1) need.push('guests 未答复')
  if (!facts.buyOk) need.push('buy 未成交')
  items.push(`buyTech 成功 ${facts.techOk} 次`)
  if (facts.techOk < 1) need.push('buyTech 成功 0')
  items.push(`sitePause 开 ${facts.pauseOn} / 关 ${facts.pauseOff}`)
  if (facts.pauseOn < 1 || facts.pauseOff < 1) need.push('sitePause 开关不齐')
  items.push(`upgradeLumberCamp ${facts.lumberUpgraded ? '成功' : '未成功'}`)
  if (!facts.lumberUpgraded) need.push('upgradeLumberCamp 未成功')
  items.push(`plantationCrop→corn ${facts.cropCorn ? '成功' : '未成功'}`)
  if (!facts.cropCorn) need.push('plantationCrop→corn 未成功')
  items.push(`mealChoices 改动 ${facts.mealChanged} 次`)
  if (facts.mealChanged < 1) need.push('mealChoices 无改动')
  items.push(`upgradeCamp ${facts.campUpgraded ? '成功' : '空转'}`)
  return { items, need }
}

function scenarioJSON(spec, tsRev, commands, checkpoints) {
  // 键序照合同样例
  return {
    name: spec.name,
    note: spec.note,
    tsRev,
    frame: { cols: GRID_FRAME.cols, rows: GRID_FRAME.rows },
    seed: spec.seed,
    startSeconds: spec.startSeconds,
    realSecondsPerStep: spec.realSecondsPerStep,
    steps: spec.steps,
    commands,
    checkpoints,
  }
}

// ================================================================
// 8. 主流程
// ================================================================
const tsRev = execFileSync('git', ['-C', TS_ROOT, 'rev-parse', '--short', 'HEAD'], {
  encoding: 'utf8',
}).trim()

console.log(`[trace] TS 参考仓 ${TS_ROOT}`)
console.log(`[trace] tsRev = ${tsRev}`)
console.log(`[trace] 输出目录 ${OUT_DIR}`)

let specs = buildSpecs()
const only = (process.env.TRACE_ONLY ?? '').split(',').map((v) => v.trim()).filter(Boolean)
if (only.length > 0) specs = specs.filter((spec) => only.includes(spec.name) || only.includes(spec.family))
const written = []
const problems = []
const gaps = []
const report = []
// 语料级硬门（P2-3）：v0.4.0 招牌玩法必须至少有一档语料走通成功路径——
// 全局判据（跨场景合看），缺一即自检失败。命令词表换代后这些不再靠运气。
// ⚠ great-camp（建镇）例外：自然节奏要在「AGE II→四解锁→经验 100」后才够格，
// 45 游戏日的语料走不到（60d 文件翻倍不值当）——成功路径由迷你运行时 + TS 测试
// 翻译钉住，语料钉它的拒绝路径（tryGreatCampSteps 照发空转）。
const corpusCoverage = {
  campUpgraded: false,
  greatUpgraded: false,
  festivalOk: false,
  orderOk: false,
  guestOk: 0,
  buyOk: false,
  selectVillager: false,
}
const v048Coverage = {
  placed: new Set(),
  buildingsEver: new Set(),
  techs: new Set(),
  kinds: new Map(),
  cityCompleted: false,
  suppliesFilled: false,
  supplyCartSeen: false,
  snowCovered: false,
  snowMax: 0,
  trendKinds: new Set(),
  trendDirs: new Set(),
  scenarios: [],
}

try {
  for (const spec of specs) {
    const t0 = Date.now()
    // pass1：闭环试探拿到确定性事实与具体命令
    if (process.env.TRACE_STEPS) {
      spec.steps = Math.min(spec.steps, Number(process.env.TRACE_STEPS))
    }
    const planned = planRun(spec)
    if (process.env.TRACE_PLAN_ONLY) {
      const v = planned.finalView
      console.log(JSON.stringify({
        name: spec.name, steps: spec.steps, commands: planned.commands.length,
        seconds: v.seconds, age: v.experience.age, xp: v.experience.value, cap: v.experience.cap,
        campUpgrade: v.campUpgrade, greatCampUpgrade: v.greatCampUpgrade,
        tech: planned.finalView.trade.tech.owned,
        cityGoal: v.cityGoal,
        sites: v.sites.map((site) => ({ b: site.building, coord: site.coord, paused: site.paused, proc: site.process ?? null })),
        commandStats: planned.commands.reduce((acc, cmd) => { acc[cmd.kind] = (acc[cmd.kind] ?? 0) + 1; return acc }, {}),
        woodTrades: planned.commands.filter((cmd) => cmd.kind === 'trade' && cmd.lots.wood).slice(0, 12),
        pauseCmds: planned.commands.filter((cmd) => cmd.kind === 'sitePause').slice(0, 20),
        storage: v.storage,
        supplies: v.supplies,
        storesStock: v.stores.map((st) => ({ coord: st.coord, building: st.building, total: st.total, capacity: st.capacity, stock: st.stock })),
        snow: v.snow,
        diagnose: (() => {
          const reasons = {}
          let total = 0
          const stocked = Object.fromEntries(Object.keys(v.storage).map((k) => [k, 999999]))
          for (const cell of v.grid.cells) {
            const tile = v.tiles.get(cell)
            if (!tile || (tile.parcel ?? 1) === 1) continue
            total += 1
            const reason = placeBlock('migrant-camp', cell, v.tiles, v.sites, stocked, v.fieldSlots, v.caravanPost, v.roads, v.seconds)
            const key = String(reason)
            reasons[key] = (reasons[key] ?? 0) + 1
            if (reason === null) break
          }
          const parcels = {}
          for (const cell of v.grid.cells) {
            const p = v.tiles.get(cell)?.parcel ?? 1
            parcels[p] = (parcels[p] ?? 0) + 1
          }
          return { total, reasons, parcels, roads: v.roads.length, post: v.caravanPost, camps: v.sites.filter((s) => ['migrant-camp','clay-pit','iron-mine','brick-kiln','workshop'].includes(s.building)).map((s) => ({ b: s.building, coord: s.coord, parcel: v.tiles.get(s.coord)?.parcel ?? 1 })) }
        })(),
      }, null, 2))
      continue
    }
    // pass2：按命令回放采样（同 seed 同命令 = 同状态）
    const captured = captureRun(spec, planned.commands)
    const scenario = scenarioJSON(spec, tsRev, planned.commands, captured.checkpoints)

    problems.push(...validateScenario(scenario).map((line) => `${spec.name}: ${line}`))
    if (scenario.commands.length < 20) {
      problems.push(`${spec.name}: commands ${scenario.commands.length} < 20`)
    }
    const wantSeconds = spec.family === '45d' ? THIRTY_DAYS * 1.5 : THIRTY_DAYS
    if ((spec.family.startsWith('30d') || spec.family === '45d') && captured.finalSeconds < wantSeconds) {
      problems.push(`${spec.name}: 末秒 ${captured.finalSeconds} < ${wantSeconds}`)
    }

    const text = JSON.stringify(scenario, null, 2) + '\n'
    const file = join(OUT_DIR, `${spec.name}.json`)
    mkdirSync(OUT_DIR, { recursive: true })
    writeFileSync(file, text)
    written.push({ spec, file, text })

    const v048 = analyzeV048(scenario)
    for (const p of v048.placed) v048Coverage.placed.add(p)
    for (const p of v048.buildingsEver) v048Coverage.buildingsEver.add(p)
    for (const t of v048.techs) v048Coverage.techs.add(t)
    for (const [k, n] of v048.kinds) v048Coverage.kinds.set(k, (v048Coverage.kinds.get(k) ?? 0) + n)
    v048Coverage.cityCompleted ||= v048.cityCompleted
    v048Coverage.suppliesFilled ||= v048.suppliesFilled
    v048Coverage.supplyCartSeen ||= v048.supplyCartSeen
    v048Coverage.snowCovered ||= v048.snowCovered
    v048Coverage.snowMax = Math.max(v048Coverage.snowMax, v048.snowMax)
    for (const k of v048.trendKinds) v048Coverage.trendKinds.add(k)
    for (const d of v048.trendDirs) v048Coverage.trendDirs.add(d)
    const rich = richnessReport(spec, scenario, captured.facts)
    v048Coverage.scenarios.push({ name: spec.name, ...v048 })
    corpusCoverage.campUpgraded ||= captured.facts.campUpgraded
    corpusCoverage.greatUpgraded ||= captured.facts.greatUpgraded
    corpusCoverage.festivalOk ||= captured.facts.festivalOk
    corpusCoverage.orderOk ||= captured.facts.orderOk
    corpusCoverage.guestOk += captured.facts.guestOk
    corpusCoverage.buyOk ||= captured.facts.buyOk
    corpusCoverage.selectVillager ||= planned.commands.some((cmd) => cmd.kind === 'selectVillager')
    report.push({
      spec,
      scenario,
      facts: captured.facts,
      planFacts: planned.facts,
      rich,
      finalSeconds: captured.finalSeconds,
    })
    console.log(
      `[trace] ${spec.name}: commands=${scenario.commands.length} checkpoints=${scenario.checkpoints.length} ` +
        `末秒=${captured.finalSeconds} (${((Date.now() - t0) / 1000).toFixed(1)}s)`,
    )
  }
} finally {
  await server.close()
}

// —— 丰富度日志（30d 家族硬验收；做不到的项如实列出） ——
console.log('\n[trace] ===== 场景丰富度（30d/45d 家族） =====')
for (const entry of report) {
  if (entry.spec.family === 'fine' || entry.spec.family === 'age3' || entry.spec.family === 'snow') continue
  console.log(`- ${entry.spec.name}: ${entry.rich.items.join('；')}`)
  if (entry.rich.need.length > 0) {
    console.log(`  !! 未满足：${entry.rich.need.join('、')}`)
    // 丰富度缺口如实列出（个别 seed 条件确实不满足时允许），不作为生成失败
    gaps.push(`${entry.spec.name}: ${entry.rich.need.join('、')}`)
  }
}
console.log('\n[trace] ===== v0.4.8 新特性覆盖 =====')
console.log(`- 新建筑/升级：${['migrant-camp','clay-pit','iron-mine','brick-kiln','workshop','stone-yard','stone-residence','great-camp'].map((b) => `${b}:${v048Coverage.buildingsEver.has(b) || v048Coverage.placed.has(b) ? '✓' : '✗'}`).join(' ')}`)
console.log(`- AGE III 科技：${['land1','cabbage-head','wheat-ear','stone-residence','bricks','dig-stone','tool-forge','machinery','stone-roads'].map((t) => `${t}:${v048Coverage.techs.has(t) ? '✓' : '✗'}`).join(' ')}`)
console.log(`- 建城收尾:${v048Coverage.cityCompleted ? '✓' : '✗'} 工具架:${v048Coverage.suppliesFilled ? '✓' : '✗'} 补货小车:${v048Coverage.supplyCartSeen ? '✓' : '✗'} 雪:${v048Coverage.snowCovered ? '✓' : '✗'}(max=${v048Coverage.snowMax}) 趋势:${[...v048Coverage.trendDirs].join('/')} 货:${[...v048Coverage.trendKinds].join(',')}`)
console.log(`- 新命令：${['upgradeQuarry','upgradeResidence','weatherPin'].map((k) => `${k}:${(v048Coverage.kinds.get(k) ?? 0)}`).join(' ')}`)
const unfinished = report.flatMap((entry) =>
  (entry.planFacts.queue ?? []).map((wish) => `${entry.spec.name}:${wish.building}`),
)
if (unfinished.length > 0) console.log(`[trace] 未落成的建造愿望：${unfinished.join(' ')}`)

// —— 汇总表 ——
console.log('\n[trace] ===== 生成汇总 =====')
console.log('场景 | commands | checkpoints | 末游戏秒数')
for (const entry of report) {
  console.log(
    `${entry.spec.name} | ${entry.scenario.commands.length} | ${entry.scenario.checkpoints.length} | ${entry.finalSeconds}`,
  )
}

// —— README（生成命令、tsRev、语义摘要） ——
const readmeLines = []
readmeLines.push('# P2.6 对拍 trace 语料（TS 侧生成）')
readmeLines.push('')
readmeLines.push('## 生成命令')
readmeLines.push('')
readmeLines.push('```sh')
readmeLines.push('cd tiny-town-go')
readmeLines.push('node scripts/trace.mjs            # 写入 testdata/golden/traces/')
readmeLines.push('node scripts/trace.mjs <outdir>   # 也可指定输出目录')
readmeLines.push('```')
readmeLines.push('')
readmeLines.push(`- 生成器：\`scripts/trace.mjs\`（纯 Node ESM，经 vite SSR 加载 TS 源码执行；不向 \`../tiny-town\` 写任何文件）。`)
readmeLines.push(`- \`tsRev\` = 生成时 \`git -C ../tiny-town rev-parse --short HEAD\` = **${tsRev}**。`)
readmeLines.push(`- 网格帧 \`frame\` = \`{"cols": ${GRID_FRAME.cols}, "rows": ${GRID_FRAME.rows}}\`（GRID_COLS/GRID_ROWS）。`)
readmeLines.push('')
readmeLines.push('## 语义摘要（P26-CONTRACT 要点）')
readmeLines.push('')
readmeLines.push('- **步进语义 = Go `internal/simtest.Run`**：checkpoint step=0 是初始态；每步先按数组序填 `at == step-1` 的命令，再 `input.realSeconds = realSecondsPerStep; world.tick()`；checkpoint step ∈ [0, steps] 严格升序。')
readmeLines.push('- **命令**是扁平对象 `{at, kind, ...args}`，`tile` 恒为具体 `{"col","row"}`（生成器内部的 auto/ref 挑格已解析落盘，Go 侧零挑格逻辑）。')
readmeLines.push('- **checkpoint state**：`save` = `JSON.parse(JSON.stringify(world.save()))`（step>0 删 `props` 键，树石基底只在 step 0 校验一次）；`readings` = `world.view()` 去掉 `grid/tiles/props/fish` 四键后原样。形状以 TS 为权威侧。')
readmeLines.push('- **realSecondsPerStep**：30d 家族 = 2.4（1440 游戏秒/步 × 1800 步 = 30 整天）；fine 家族 = 0.1（60 游戏秒/步 × 4320 步 = 3 天）。')
readmeLines.push('- **变速变体**（`-speed`，2 个 seed）含 speed 命令（含一段 speed=0 暂停），步数按变速段折算加大到最终游戏秒 ≥ 30 整天、取 60 的倍数步。fine 家族的变速段 2× 与暂停对冲，总游戏秒仍是 3 整天。')
readmeLines.push('- **挑格规则**（镜像 TS `test/world/harness.ts`）：camp = 能落 base-camp 里「六邻空地最多」的一格；freeSpot = `grid.cells` 顺序第一个能落的格子（`placeBlock==null`，费用/田格/旗标一并放行）。')
readmeLines.push('- **两遍法**：pass1 闭环试探拿确定性事实（挑格、商队在场窗口、科技买得起/建成的时刻），pass2 按解析后的命令回放采样。生成器跑两遍输出逐字节一致（确定性自证）。')
readmeLines.push('- **v0.4.8 命令词表**：在 v0.4.0 基础上新增 `upgradeQuarry` / `upgradeResidence` / `weatherPin`（`weather` 为 `snow`/`sunny`/`cloudy`/`rain` 或 `null` 松开），并新增 AGE III 完整线与雪/趋势场景。')
readmeLines.push('- **确定性随机**：TS 侧唯一 `Math.random` 消费点（`RefreshOffer → techCardSlots`）由生成器按「本期行程 `startAt` + 当前纪元」播种 `mulberry32(mixSeed(startAt, age, 7919))`；Go 侧 `RefreshOffer` 同式，语料不再依赖机器随机数。')
readmeLines.push('- **拒绝路径也是语料**：商队不在场的 trade、买不起的 buyTech、条件不齐的 upgradeCamp/upgradeLumberCamp/plantationCrop 照发不误（合同允许空转），Go 侧必须同样「当没点」。')
readmeLines.push('')
readmeLines.push('## 场景一览')
readmeLines.push('')
readmeLines.push('| 场景 | seed | realSecondsPerStep | steps | commands | checkpoints | 末游戏秒数 |')
readmeLines.push('| --- | --- | --- | --- | --- | --- | --- |')
for (const entry of report) {
  const spec = entry.spec
  readmeLines.push(
    `| \`${spec.name}.json\` | ${spec.seed} | ${spec.realSecondsPerStep} | ${spec.steps} | ` +
      `${entry.scenario.commands.length} | ${entry.scenario.checkpoints.length} | ` +
      `${finalGameSecondsOf(spec.steps, spec.realSecondsPerStep, spec.speedPlan)} |`,
  )
}
readmeLines.push('')
readmeLines.push('## 丰富度核对（30d 家族）')
readmeLines.push('')
for (const entry of report) {
  if (!entry.spec.family.startsWith('30d')) continue
  readmeLines.push(`- **${entry.spec.name}**：${entry.rich.items.join('；')}${entry.rich.need.length > 0 ? `；**未满足：${entry.rich.need.join('、')}**` : ''}`)
}
readmeLines.push('')
readmeLines.push('## v0.4.8 新特性覆盖（跨场景）')
readmeLines.push('')
readmeLines.push(`- 新建筑/升级：${['migrant-camp','clay-pit','iron-mine','brick-kiln','workshop','stone-yard','stone-residence','great-camp'].map((b) => `\`${b}\``).join('、')} 全部出现`)
readmeLines.push(`- AGE III 科技：${['land1','cabbage-head','wheat-ear','stone-residence','bricks','dig-stone','tool-forge','machinery','stone-roads'].map((t) => `\`${t}\``).join('、')} 全部买下`)
readmeLines.push(`- 建城收尾 ${v048Coverage.cityCompleted ? '✓' : '✗'} · 工具架填货 ${v048Coverage.suppliesFilled ? '✓' : '✗'} · 雪覆盖峰值 ${v048Coverage.snowMax.toFixed(2)} · 趋势方向 ${[...v048Coverage.trendDirs].join('/')}`)
readmeLines.push(`- 新命令：${['upgradeQuarry','upgradeResidence','weatherPin'].map((k) => `\`${k}\`×${v048Coverage.kinds.get(k) ?? 0}`).join(' · ')}`)
readmeLines.push('')
readmeLines.push('checkpoint 节奏：30d 家族 step 0、每 60 步、末步；fine 家族每 720 步（含末步）；AGE III 家族每 250 步；雪/趋势家族每 20 步。')
readmeLines.push('')
writeFileSync(join(OUT_DIR, 'README.md'), readmeLines.join('\n'))

console.log(`[trace] 共写出 ${written.length} 个场景 + README.md → ${OUT_DIR}`)

if (gaps.length > 0) {
  console.log('\n[trace] ===== 丰富度缺口（如实记录，不判生成失败） =====')
  for (const line of gaps) console.log(`  - ${line}`)
}
const needBuildings = ['migrant-camp', 'clay-pit', 'iron-mine', 'brick-kiln', 'workshop', 'stone-yard', 'stone-residence', 'great-camp']
for (const b of needBuildings) {
  if (!v048Coverage.buildingsEver.has(b) && !v048Coverage.placed.has(b)) problems.push(`语料级：v0.4.8 建筑 ${b} 未出现`)
}
const needTechs = ['land1', 'cabbage-head', 'wheat-ear', 'stone-residence', 'bricks', 'dig-stone', 'tool-forge', 'machinery', 'stone-roads']
for (const t of needTechs) {
  if (!v048Coverage.techs.has(t)) problems.push(`语料级：AGE III 科技 ${t} 未买下`)
}
if (!v048Coverage.cityCompleted) problems.push('语料级：建城收尾未完成 0 次')
if (!v048Coverage.suppliesFilled) problems.push('语料级：工具架/补货车未填过货')
if (!v048Coverage.snowCovered || v048Coverage.snowMax < 0.2) problems.push('语料级：雪覆盖未到 20%')
if (v048Coverage.trendDirs.size === 0) problems.push('语料级：趋势无翻向')
for (const k of ['upgradeQuarry', 'upgradeResidence', 'weatherPin']) {
  if ((v048Coverage.kinds.get(k) ?? 0) < 1) problems.push(`语料级：命令 ${k} 0 条`)
}
if (!corpusCoverage.campUpgraded) problems.push('语料级：grand-camp 升级成功 0 次')
if (!corpusCoverage.festivalOk) problems.push('语料级：节庆确认 0 次')
if (!corpusCoverage.orderOk) problems.push('语料级：订单交割 0 次')
if (corpusCoverage.guestOk < 1) problems.push('语料级：客人答复 0 次')
if (!corpusCoverage.buyOk) problems.push('语料级：金币买入 0 次')
if (!corpusCoverage.selectVillager) problems.push('语料级：selectVillager 命令 0 条')
if (problems.length > 0) {
  console.error('\n[trace] 自检未通过：')
  for (const line of problems) console.error(`  - ${line}`)
  process.exit(1)
}
console.log('[trace] 自检通过。')
