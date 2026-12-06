#!/usr/bin/env node
/**
 * P3.1 建筑烘焙：TS `src/game/models/buildings` → `cmd/tiny-town/resources/models/`。
 *
 * 用法：`node tools/export-gltf/export.mjs [outdir]`，缺省写
 * `<tiny-town-go>/cmd/tiny-town/resources/models`；环境变量 `TINY_TOWN_TS_ROOT` 可覆盖 TS 参考仓
 * （缺省上两级 `../tiny-town`，v0.2.16 冻结拷贝）。
 *
 * 机制同 `scripts/trace.mjs`：经 vite SSR 加载 TS 源码执行，**不向 TS 仓写任何文件**
 * （vite 至多写 `node_modules/.vite` 缓存）。几何是 TS 侧的权威数据，这里只搬字节 + 记元数据。
 *
 * 产物（约定见 README.md / ADR-002）：
 *   building.<id>.<stage>.glb   一座建筑一个阶段一份，部件各一个节点；共用夯土台只有
 *                               building.foundation.glb 一份
 *   building.json               全部建筑的索引：文件、部件属性表、锚点、旗、树位、占地格
 */
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { MODE_TRIANGLES, TYPE_OF_ITEM_SIZE, accessorBytes, boundsOf, readGlb, writeGlb } from './glb.mjs'

// —— 路径 ——
const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(SCRIPT_DIR, '..', '..')
const TS_ROOT = process.env.TINY_TOWN_TS_ROOT
  ? resolve(process.env.TINY_TOWN_TS_ROOT)
  : resolve(REPO_ROOT, '..', 'tiny-town')
const OUT_DIR = process.argv[2]
  ? resolve(process.argv[2])
  : join(REPO_ROOT, 'cmd', 'tiny-town', 'resources', 'models')

if (!existsSync(join(TS_ROOT, 'package.json'))) {
  throw new Error(`[export] 找不到 TS 参考仓：${TS_ROOT}（可用环境变量 TINY_TOWN_TS_ROOT 覆盖）`)
}

/** three 属性名 → glTF 语义；表外的属性直接报错，免得悄悄烘出一份没人认得的 `_FOO` */
const SEMANTIC_OF = {
  position: 'POSITION',
  color: 'COLOR_0',
  flagFlex: '_FLAGFLEX',
  flameH: '_FLAMEH',
  flameCore: '_FLAMECORE',
  smokeT: '_SMOKET',
}

/** 逐实例属性：TS 渲染层按每簇火的落点回写（`buildingBatch.ts` 的 flamePieces），烘焙时恒为 0，不进 GLB */
const PER_INSTANCE = new Set(['flameBase'])

/** 一份几何里要导出的部件，顺序即节点顺序 */
const PART_KEYS = ['body', 'shadow', 'doorGlow', 'flame', 'glow', 'smoke']

/** 一份几何 → 导出部件描述（节点名 + 属性表 + 统计），顺手把不能烘的东西拦下 */
function describePart(node, geometry) {
  const attributes = []
  for (const [name, attribute] of Object.entries(geometry.attributes)) {
    if (PER_INSTANCE.has(name)) continue
    const semantic = SEMANTIC_OF[name]
    if (semantic === undefined) throw new Error(`[export] ${node}: 未知属性 ${name}（补进 SEMANTIC_OF 再烘）`)
    const array = attribute.array
    if (!(array instanceof Float32Array) || attribute.normalized) {
      throw new Error(`[export] ${node}.${name}: 只烘 float32 非归一化属性`)
    }
    for (let index = 0; index < array.length; index++) {
      if (!Number.isFinite(array[index])) throw new Error(`[export] ${node}.${name}[${index}] 不是有限数`)
    }
    attributes.push({ semantic, itemSize: attribute.itemSize, array })
  }
  const position = attributes.find((one) => one.semantic === 'POSITION')
  if (position === undefined) throw new Error(`[export] ${node}: 没有 position`)
  const vertices = position.array.length / position.itemSize
  if (vertices % 3 !== 0) throw new Error(`[export] ${node}: ${vertices} 个顶点不是 3 的倍数（三角形汤）`)
  for (const { semantic, itemSize, array } of attributes) {
    if (array.length / itemSize !== vertices) throw new Error(`[export] ${node}.${semantic}: 顶点数与 position 不齐`)
  }
  return {
    node,
    name: geometry.name,
    attributes,
    vertices,
    triangles: vertices / 3,
    bbox: boundsOf(position.array, position.itemSize),
  }
}

/** 导出部件 → `building.json` 里的部件条目 */
function partMeta(part) {
  const attributes = {}
  for (const { semantic, itemSize } of part.attributes) attributes[semantic] = TYPE_OF_ITEM_SIZE[itemSize]
  const meta = {
    node: part.node,
    name: part.name,
    vertices: part.vertices,
    triangles: part.triangles,
    attributes,
    bbox: part.bbox,
  }
  if (part.at !== undefined) meta.at = part.at
  if (part.anchor !== undefined) {
    meta.anchor = part.anchor
    meta.yaw = part.yaw
  }
  return meta
}

/** 一个阶段（地基 / 建造中 / 建成）的部件：TS 的 `FinishedBuilding` 包一层 `parts`，其余直接是部件表 */
function stageParts(value, label) {
  const parts = 'parts' in value ? value.parts : value
  const out = []
  for (const key of PART_KEYS) {
    const geometry = key === 'smoke' ? parts.smoke?.geometry : parts[key]
    if (geometry === undefined) continue
    const part = describePart(key, geometry)
    if (part.vertices === 0) {
      console.log(`[export] ${label}.${key}: 空几何，跳过`)
      continue
    }
    if (key === 'flame') {
      if (parts.flameAt === undefined) throw new Error(`[export] ${label}: 有 flame 却没有 flameAt`)
      part.at = parts.flameAt
    }
    if (key === 'smoke') part.at = parts.smoke.at
    out.push(part)
  }
  return out
}

/**
 * 旗：几何以旗杆为原点，按 `anchor` / `yaw` 摆出去（`buildingBatch.ts` 的 flagPieces）。
 * 节点名不带点号：three 的 GLTFLoader 会把 `.` sanitize 掉（`flag.0` → `flag0`），
 * 节点名是 building.json 与 GLB 之间的契约，不能指望加载器原样保留。
 */
function stageFlags(value) {
  return (value.flags ?? []).map((flag, index) => ({
    ...describePart(`flag-${index}`, flag.geometry),
    anchor: flag.anchor,
    yaw: flag.yaw,
  }))
}

/** 读回刚写的 GLB，逐属性按字节与源数组对账 —— 写出与读回共用一套代码，所以只查得出搬运错误 */
function verifyGlb(bytes, file, parts) {
  const { json, bin } = readGlb(bytes)
  const nodeOf = new Map(json.nodes.map((node) => [node.name, node]))
  if (json.nodes.length !== parts.length) throw new Error(`[glb] ${file}: 节点数 ${json.nodes.length} ≠ 部件数 ${parts.length}`)
  for (const part of parts) {
    const node = nodeOf.get(part.node)
    if (node === undefined) throw new Error(`[glb] ${file}: 缺节点 ${part.node}`)
    const primitive = json.meshes[node.mesh].primitives[0]
    if (primitive.mode !== MODE_TRIANGLES) throw new Error(`[glb] ${file}: ${part.node} 不是三角形图元`)
    const semantics = Object.keys(primitive.attributes)
    if (semantics.length !== part.attributes.length) {
      throw new Error(`[glb] ${file}: ${part.node} 属性数 ${semantics.length} ≠ ${part.attributes.length}`)
    }
    for (const { semantic, itemSize, array } of part.attributes) {
      const accessorIndex = primitive.attributes[semantic]
      if (accessorIndex === undefined) throw new Error(`[glb] ${file}: ${part.node} 缺 ${semantic}`)
      const accessor = json.accessors[accessorIndex]
      if (accessor.type !== TYPE_OF_ITEM_SIZE[itemSize]) throw new Error(`[glb] ${file}: ${part.node}.${semantic} type 不符`)
      if (accessor.count !== array.length / itemSize) throw new Error(`[glb] ${file}: ${part.node}.${semantic} count 不符`)
      const expected = Buffer.from(array.buffer, array.byteOffset, array.byteLength)
      if (Buffer.compare(accessorBytes(json, bin, accessorIndex), expected) !== 0) {
        throw new Error(`[glb] ${file}: ${part.node}.${semantic} 字节与源几何不一致`)
      }
      if (semantic === 'POSITION') {
        const { min, max } = boundsOf(array, itemSize)
        if (accessor.min.some((value, index) => value !== min[index]) || accessor.max.some((value, index) => value !== max[index])) {
          throw new Error(`[glb] ${file}: ${part.node} 包围盒与顶点不一致`)
        }
      }
    }
  }
}

mkdirSync(OUT_DIR, { recursive: true })
const written = new Map()

/** 烘一个阶段：写 GLB + 自检 + 落一条索引；`flags` / `trees` 传数组才写进索引（建成态专属） */
function stageMeta(file, parts, flags = null, trees = null) {
  const all = flags === null ? parts : [...parts, ...flags]
  const bytes = writeGlb(file.slice(0, -'.glb'.length), all)
  verifyGlb(bytes, file, all)
  writeFileSync(join(OUT_DIR, file), bytes)
  written.set(file, bytes.byteLength)
  const meta = {
    file,
    bytes: bytes.byteLength,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    parts: {},
  }
  for (const part of parts) meta.parts[part.node] = partMeta(part)
  if (flags !== null) meta.flags = flags.map(partMeta)
  if (trees !== null) meta.trees = trees
  return meta
}

// ================================================================
// 经 vite SSR 加载 TS 源码（@src 别名由 TS 自己的 vite.config.ts 提供）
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

try {
  const load = (path) => server.ssrLoadModule(path)
  const { BUILDINGS } = await load('/src/game/models/buildings/registry.ts')
  const { buildFoundationGeometry } = await load('/src/game/models/buildings/foundationModel.ts')
  const tsRev = execFileSync('git', ['-C', TS_ROOT, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim()
  console.log(`[export] tsRev = ${tsRev} · 输出 ${OUT_DIR}`)

  // 陆上建筑共用的夯土台：注册表没登记 foundation 的建筑都指这一份，不按建筑复制
  const sharedFoundation = stageMeta(
    'building.foundation.glb',
    stageParts(buildFoundationGeometry(), 'foundation'),
  )

  const index = { version: 1, generator: 'tools/export-gltf/export.mjs', tsRev, buildings: {} }
  for (const [id, model] of Object.entries(BUILDINGS)) {
    const stages = {
      foundation: model.foundation
        ? stageMeta(`building.${id}.foundation.glb`, stageParts(model.foundation(), `${id}.foundation`))
        : sharedFoundation,
    }
    if (model.construction) {
      stages.construction = stageMeta(
        `building.${id}.construction.glb`,
        stageParts(model.construction(), `${id}.construction`),
      )
    }
    const finished = model.finished()
    stages.finished = stageMeta(
      `building.${id}.finished.glb`,
      stageParts(finished, `${id}.finished`),
      stageFlags(finished),
      finished.trees ?? [],
    )
    index.buildings[id] = { tiles: model.tiles ?? [{ col: 0, row: 0 }], stages }
    const triangles = Object.values(stages).reduce(
      (sum, stage) => sum + Object.values(stage.parts).reduce((partSum, part) => partSum + part.triangles, 0),
      0,
    )
    console.log(
      `[export] ${id.padEnd(13)} ${Object.keys(stages).join(' / ')} · ${triangles} 三角形 · ` +
        `${stages.finished.flags.length} 旗 · ${stages.finished.trees.length} 树`,
    )
  }

  writeFileSync(join(OUT_DIR, 'building.json'), `${JSON.stringify(index, null, 2)}\n`)

  // 清掉上一轮留下、本轮没写的产物（建筑从注册表删掉时不留僵尸文件）；只碰本导出器的命名形状
  const keep = new Set(written.keys()).add('building.json')
  for (const name of readdirSync(OUT_DIR)) {
    if (keep.has(name) || !/^building(\.[a-z0-9-]+)*\.(glb|json)$/.test(name)) continue
    rmSync(join(OUT_DIR, name))
    console.log(`[export] 清理陈旧产物 ${name}`)
  }

  const totalBytes = [...written.values()].reduce((sum, size) => sum + size, 0)
  console.log(
    `[export] ${Object.keys(index.buildings).length} 座建筑 · ${written.size} 个 GLB · ` +
      `${(totalBytes / 1024 / 1024).toFixed(2)} MB · building.json`,
  )
} finally {
  await server.close()
}
