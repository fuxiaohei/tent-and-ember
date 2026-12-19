/**
 * 烘焙公共件：几何 → 部件描述、GLB 写入 + 读回对账、索引条目、陈旧产物清理。
 * 各 kind（建筑 / 田 / 自然 / 村民）共用；属性语义一张表，表外属性报错。
 */
import { createHash } from 'node:crypto'
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { MODE_TRIANGLES, TYPE_OF_ITEM_SIZE, accessorBytes, boundsOf, readGlb, writeGlb } from './glb.mjs'

export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')

/** three 属性名 → glTF 语义；表外属性报错，免得悄悄烘出一份没人认得的 `_FOO` */
export const MODEL_SEMANTICS = {
  position: 'POSITION',
  color: 'COLOR_0',
  flagFlex: '_FLAGFLEX',
  flameH: '_FLAMEH',
  flameCore: '_FLAMECORE',
  smokeT: '_SMOKET',
}

/** 逐实例属性：TS 渲染层按每簇火的落点回写（`buildingBatch.ts` 的 flamePieces），烘焙时恒为 0，不进 GLB */
export const PER_INSTANCE = new Set(['flameBase'])

/** 一份几何里要导出的部件，顺序即节点顺序；表外的键一律报错（漏登记比多烘更要紧） */
export const PART_KEYS = ['body', 'shadow', 'doorGlow', 'flame', 'glow', 'smoke']

/** 一份 three 几何 → 部件描述（节点名 + 属性表 + 统计），顺手把不能烘的东西拦下 */
export function describeGeometry(node, geometry, label) {
  const attributes = []
  for (const [name, attribute] of Object.entries(geometry.attributes)) {
    if (PER_INSTANCE.has(name)) continue
    const semantic = MODEL_SEMANTICS[name]
    if (semantic === undefined) throw new Error(`[bake] ${label}.${node}: 未知属性 ${name}（补进 MODEL_SEMANTICS 再烘）`)
    if (!(attribute.array instanceof Float32Array) || attribute.normalized) {
      throw new Error(`[bake] ${label}.${node}.${name}: 只烘 float32 非归一化属性`)
    }
    attributes.push({ semantic, itemSize: attribute.itemSize, array: attribute.array })
  }
  return partOf(node, geometry.name, attributes, `${label}.${node}`)
}

/** 手工部件（套件 / 模板）：属性数组已备好 */
export function partOf(node, name, attributes, label = node) {
  const position = attributes.find((one) => one.semantic === 'POSITION')
  if (position === undefined) throw new Error(`[bake] ${label}: 没有 POSITION`)
  const vertices = position.array.length / position.itemSize
  if (vertices === 0) throw new Error(`[bake] ${label}: 0 顶点空几何（空几何不写节点）`)
  if (vertices % 3 !== 0) throw new Error(`[bake] ${label}: ${vertices} 个顶点不是 3 的倍数（三角形汤）`)
  for (const { semantic, itemSize, array } of attributes) {
    if (array.length / itemSize !== vertices) throw new Error(`[bake] ${label}.${semantic}: 顶点数与 POSITION 不齐`)
    for (let index = 0; index < array.length; index++) {
      if (!Number.isFinite(array[index])) throw new Error(`[bake] ${label}.${semantic}[${index}] 不是有限数`)
    }
  }
  return { node, name, attributes, vertices, triangles: vertices / 3, bbox: boundsOf(position.array, position.itemSize) }
}

/**
 * 一个阶段（地基 / 建造中 / 建成 / 一茬田）的部件：TS 的 `FinishedBuilding` 包一层 `parts`，
 * 其余直接是部件表。空几何不写节点（glTF 不允许 0 顶点的 accessor）。
 */
export function partsOf(value, label) {
  const parts = 'parts' in value ? value.parts : value
  for (const key of Object.keys(parts)) {
    if (!PART_KEYS.includes(key) && key !== 'flameAt') {
      throw new Error(`[bake] ${label}: 部件表里有没登记的键 ${key}（补进 PART_KEYS 再烘）`)
    }
  }
  const out = []
  for (const key of PART_KEYS) {
    const entry = parts[key]
    if (entry === undefined || entry === null) continue
    const geometry = key === 'smoke' ? entry.geometry : entry
    const position = geometry.attributes.position
    if (position === undefined) throw new Error(`[bake] ${label}.${key}: 没有 POSITION`)
    if (position.array.length / position.itemSize === 0) {
      // 空几何不写节点（glTF 不允许 0 顶点 accessor）；跳过要在 describeGeometry 之前
      console.log(`[bake] ${label}.${key}: 空几何，跳过`)
      continue
    }
    const part = describeGeometry(key, geometry, label)
    if (key === 'flame') {
      if (parts.flameAt === undefined) throw new Error(`[bake] ${label}: 有 flame 却没有 flameAt`)
      part.at = parts.flameAt
    }
    if (key === 'smoke') part.at = entry.at
    out.push(part)
  }
  return out
}

/** 部件 → 索引 JSON 里的部件条目 */
export function partMeta(part) {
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

/** 一组部件 → 索引里的 `parts` 表（键 = 节点名） */
export function partsMeta(parts) {
  const out = {}
  for (const part of parts) out[part.node] = partMeta(part)
  return out
}

/** 一份模型 → 索引条目：文件信息 + 部件表（+ 调用方给的额外键） */
export function writeModel(baker, file, parts, extra = {}) {
  return baker.write(file, parts, { parts: partsMeta(parts), ...extra })
}

/** 读回刚写的 GLB，逐属性按字节与源数组对账 —— 写出与读回共用一套代码，所以只查得出搬运错误 */
export function verifyGlb(bytes, file, parts) {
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

/**
 * 烘焙台账：写 GLB（写完即读回对账）、写索引 JSON、收尾清掉本轮没写的产物。
 * 输出目录只放烘焙产物（`resources/README.md`），所以没写到的 `*.glb` / `*.json` 一律清掉。
 */
export function createBaker(outDir) {
  mkdirSync(outDir, { recursive: true })
  /** 本轮写出的文件 → 字节数（GLB）或 null（索引 JSON） */
  const written = new Map()
  return {
    outDir,
    /** 写一份 GLB 并自检，返回索引条目（`extra` 原样并入） */
    write(file, parts, extra = {}) {
      const bytes = writeGlb(file.slice(0, -'.glb'.length), parts)
      verifyGlb(bytes, file, parts)
      writeFileSync(join(outDir, file), bytes)
      written.set(file, bytes.byteLength)
      return { file, bytes: bytes.byteLength, sha256: sha256(bytes), ...extra }
    },
    /** 写一份索引 JSON（2 空格缩进、结尾换行） */
    writeJson(name, value) {
      writeFileSync(join(outDir, name), `${JSON.stringify(value, null, 2)}\n`)
      written.set(name, null)
    },
    /** 清掉上一轮留下、本轮没写的产物（模型从注册表删掉时不留僵尸文件）。
     * keep(name) 返回 false 的不动——分批烘焙（TINY_TOWN_BAKE_KINDS）时不碰别批的产物。 */
    clean(keep = null) {
      for (const name of readdirSync(outDir).sort()) {
        if (written.has(name) || !/\.(glb|json)$/.test(name)) continue
        if (keep !== null && !keep(name)) continue
        rmSync(join(outDir, name))
        console.log(`[bake] 清理陈旧产物 ${name}`)
      }
    },
    /** 本轮写出的 GLB 个数与总字节 */
    summary() {
      let count = 0
      let bytes = 0
      for (const size of written.values()) {
        if (size === null) continue
        count += 1
        bytes += size
      }
      return { count, bytes }
    },
  }
}
