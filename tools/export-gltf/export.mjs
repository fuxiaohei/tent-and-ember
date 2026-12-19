#!/usr/bin/env node
/**
 * P3 资产烘焙：TS `src/game/models` → `cmd/tiny-town/resources/models/`（+ 对拍基准 `testdata/golden/models/`）。
 *
 * 用法：`node tools/export-gltf/export.mjs [outdir]`，缺省写
 * `<tiny-town-go>/cmd/tiny-town/resources/models`；`TINY_TOWN_TS_ROOT` 可覆盖 TS 参考仓
 * （缺省上两级 `../tiny-town`，v0.4.16 @a6b4819 冻结拷贝）。
 *
 * 机制同 `scripts/trace.mjs`：经 vite SSR 加载 TS 源码执行，**不向 TS 仓写任何文件**
 * （vite 至多写 `node_modules/.vite` 缓存）。几何是 TS 侧的权威数据，这里只搬字节 + 记元数据。
 *
 * 产物（约定见 README.md / ADR-002）：
 *   building.<id>.<stage>.glb · building.foundation.glb · building.json   P3.1 建筑
 *   field.<id>.<stage>.glb · field.json                                  P3.2 田地
 *   tree.<variant>.<tone>.glb · shadow.disc-<n>.glb · nature.json        P3.2 树套件 / 影圆盘 / 石模板
 *   villager.*.glb · donkey.<seed>.glb · caravan*.glb · villager.json    P3.2 村民套件 / 工具 / 车 / 驴 / 商队
 *   testdata/golden/models/*.json                                        P3.2 Go 侧移植的对拍基准（只在缺省输出目录时写）
 *   testdata/golden/render/terrain-seasons.json                          P3.3 地面 / 湖面换季色板的对拍基准（同上）
 *   resources/render/terrain-seasons.json                                P4.2 运行时色板（与 golden 同一份字节，随包发布）
 */
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createBaker } from './bake.mjs'
import { bakeBuildings } from './buildings.mjs'
import { bakeBuildSkeletons } from './skeletons.mjs'
import { bakeFields } from './fields.mjs'
import { bakeNature } from './nature.mjs'
import { bakeTerrain } from './terrain.mjs'
import { bakeVillagers } from './villagers.mjs'

// —— 路径 ——
const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(SCRIPT_DIR, '..', '..')
const TS_ROOT = process.env.TINY_TOWN_TS_ROOT
  ? resolve(process.env.TINY_TOWN_TS_ROOT)
  : resolve(REPO_ROOT, '..', 'tiny-town')
const OUT_DIR = process.argv[2] ? resolve(process.argv[2]) : join(REPO_ROOT, 'cmd', 'tiny-town', 'resources', 'models')
const GOLDEN_DIR = join(REPO_ROOT, 'testdata', 'golden', 'models')
const RENDER_GOLDEN_DIR = join(REPO_ROOT, 'testdata', 'golden', 'render')
const RENDER_RESOURCES_DIR = join(REPO_ROOT, 'cmd', 'tiny-town', 'resources', 'render')

if (!existsSync(join(TS_ROOT, 'package.json'))) {
  throw new Error(`[bake] 找不到 TS 参考仓：${TS_ROOT}（可用环境变量 TINY_TOWN_TS_ROOT 覆盖）`)
}

// TINY_TOWN_BAKE_KINDS 限定本轮烘哪些 kind（逗号分隔，缺省全烘）：models 层分批换代时用——
// P9.2 先烘建筑与施工骨架（骨架与静态几何同一套 kit/配色，必须同批），树/石/矿重组适配与
// 田/村民换代归后续步；非本轮 kind 的产物不动（clean 只清本 kind 的僵尸）。
const KINDS = process.env.TINY_TOWN_BAKE_KINDS
  ? new Set(process.env.TINY_TOWN_BAKE_KINDS.split(',').filter(Boolean))
  : new Set(['buildings', 'skeletons', 'fields', 'nature', 'villagers', 'terrain'])
const hasKind = (kind) => KINDS.has(kind)
/** kind → 产物文件前缀（clean 的归属判定；同 kind 的僵尸才清） */
const KIND_PREFIXES = {
  buildings: ['building.'],
  skeletons: ['build.', 'build-skeletons.json'],
  fields: ['field.'],
  nature: ['tree.', 'shadow.', 'nature.json'],
  villagers: ['villager', 'donkey.', 'caravan'],
}
const keepOf = (name) =>
  Object.entries(KIND_PREFIXES).some(
    ([kind, prefixes]) => hasKind(kind) && prefixes.some((prefix) => name.startsWith(prefix)),
  )

/** golden 的 JSON 文本：对象 / 嵌套数组缩进，纯数字数组压成一行（大片浮点数组一行一个才读得动） */
function goldenText(value, indent = '') {
  if (Array.isArray(value)) {
    if (value.every((item) => typeof item === 'number')) {
      for (const item of value) {
        if (!Number.isFinite(item)) throw new Error(`golden 里有非有限数 ${item}（JSON.stringify 会写出非法 JSON）`)
      }
      return `[${value.join(', ')}]`
    }
    const items = value.map((item) => `${indent}  ${goldenText(item, `${indent}  `)}`).join(',\n')
    return `[\n${items}\n${indent}]`
  }
  if (value !== null && typeof value === 'object') {
    const body = Object.entries(value)
      .filter(([, item]) => item !== undefined)
      .map(([key, item]) => `${indent}  ${JSON.stringify(key)}: ${goldenText(item, `${indent}  `)}`)
      .join(',\n')
    return `{\n${body}\n${indent}}`
  }
  if (typeof value === 'number' && !Number.isFinite(value)) {
    throw new Error(`golden 里有非有限数 ${value}（JSON.stringify 会写出非法 JSON）`)
  }
  return JSON.stringify(value)
}

// ================================================================
// 经 vite SSR 加载 TS 源码（@src 别名由 TS 自己的 vite.config.ts 提供）
// ================================================================
const require = createRequire(join(TS_ROOT, 'package.json'))
const { createServer } = await import(pathToFileURL(require.resolve('vite')).href)
const { Color, SRGBColorSpace } = await import(pathToFileURL(require.resolve('three/webgpu')).href)

const server = await createServer({
  root: TS_ROOT,
  configFile: join(TS_ROOT, 'vite.config.ts'),
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'error',
})

try {
  const load = (path) => server.ssrLoadModule(path)
  const tsRev = execFileSync('git', ['-C', TS_ROOT, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim()
  console.log(`[bake] tsRev = ${tsRev} · 输出 ${OUT_DIR}`)

  const baker = createBaker(OUT_DIR)
  const context = { load, baker, tsRoot: TS_ROOT, header: { version: 1, generator: 'tools/export-gltf/export.mjs', tsRev }, Color, SRGBColorSpace }
  const modelGoldens = {}
  const renderGoldens = {}

  if (hasKind('buildings')) baker.writeJson('building.json', await bakeBuildings(context))
  if (hasKind('skeletons')) {
    const built = await bakeBuildSkeletons(context)
    baker.writeJson('build-skeletons.json', built.index)
    Object.assign(modelGoldens, built.goldens)
  }
  if (hasKind('fields')) baker.writeJson('field.json', await bakeFields(context))
  if (hasKind('nature')) {
    const nature = await bakeNature(context)
    baker.writeJson('nature.json', nature.index)
    Object.assign(modelGoldens, nature.goldens)
  }
  if (hasKind('villagers')) {
    const villagers = await bakeVillagers(context)
    baker.writeJson('villager.json', villagers.index)
    Object.assign(modelGoldens, villagers.goldens)
  }
  // 地面 / 湖面的换季色板没有可烘的网格，只落对拍基准
  if (hasKind('terrain')) renderGoldens['terrain-seasons.json'] = (await bakeTerrain(context)).golden

  baker.clean(keepOf)

  // 对拍基准跟着正式产物走：给了自定义 outdir 就是试烘，不动 testdata
  if (!process.argv[2]) {
    for (const [dir, entries] of [
      [GOLDEN_DIR, modelGoldens],
      [RENDER_GOLDEN_DIR, renderGoldens],
    ]) {
      mkdirSync(dir, { recursive: true })
      for (const [name, value] of Object.entries(entries)) {
        writeFileSync(join(dir, name), `${goldenText(value)}\n`)
      }
    }
    // 运行时色板随包发布：internal/render 从 resources/render/ 装载（与 golden 同一份字节，
    // 漂移由 internal/render 的对拍测试钉）
    mkdirSync(RENDER_RESOURCES_DIR, { recursive: true })
    for (const [name, value] of Object.entries(renderGoldens)) {
      writeFileSync(join(RENDER_RESOURCES_DIR, name), `${goldenText(value)}\n`)
    }
  }

  const { count, bytes } = baker.summary()
  console.log(
    `[bake] ${count} 个 GLB · ${(bytes / 1024 / 1024).toFixed(2)} MB · 索引 building/field/nature/villager/build-skeletons.json` +
      (process.argv[2]
        ? ''
        : ` · golden ${Object.keys(modelGoldens).join(' / ')} + render/${Object.keys(renderGoldens).join(' / ')}`),
  )
} finally {
  await server.close()
}
