/**
 * 最小 GLB（glTF 2.0 binary）写出与读回。
 *
 * 只覆盖烘焙用到的形态：非索引三角形、float32 顶点属性、每个部件一个节点、
 * 无材质 / 贴图 / 节点变换。要加索引、交错或量化时改这里，导出器不各写一份。
 */

/** glTF 头：magic 'glTF'、版本 2 */
const MAGIC = 0x46546c67
const VERSION = 2
const CHUNK_JSON = 0x4e4f534a
const CHUNK_BIN = 0x004e4942
/** 顶点属性 bufferView 的 target：ARRAY_BUFFER */
const TARGET_ARRAY_BUFFER = 34962
/** 图元模式：三角形 */
export const MODE_TRIANGLES = 4
const COMPONENT_FLOAT = 5126

/** 顶点属性分量数 → accessor 的 type */
export const TYPE_OF_ITEM_SIZE = { 1: 'SCALAR', 2: 'VEC2', 3: 'VEC3', 4: 'VEC4' }

/** 顶点数组的逐分量最小 / 最大（POSITION 的 accessor 必带） */
export function boundsOf(array, itemSize) {
  const min = new Array(itemSize).fill(Infinity)
  const max = new Array(itemSize).fill(-Infinity)
  for (let index = 0; index < array.length; index += itemSize) {
    for (let component = 0; component < itemSize; component++) {
      const value = array[index + component]
      if (value < min[component]) min[component] = value
      if (value > max[component]) max[component] = value
    }
  }
  return { min, max }
}

/**
 * 写一份 GLB：每个部件一个节点一个 mesh 一个图元，属性各占一个 bufferView（不交错）。
 *
 * @param {string} sceneName 场景名（= 文件名去扩展名）
 * @param {readonly {node: string, name: string, attributes: readonly {semantic: string, itemSize: number, array: Float32Array}[]}[]} parts
 * @returns {Buffer}
 */
export function writeGlb(sceneName, parts) {
  if (parts.length === 0) throw new Error(`[glb] ${sceneName}: 没有部件可写`)
  for (const part of parts) {
    for (const { semantic, itemSize, array } of part.attributes) {
      if (array.length / itemSize < 1) throw new Error(`[glb] ${sceneName}.${part.node}.${semantic}: 空 accessor（count 0）`)
    }
  }
  const chunks = []
  const bufferViews = []
  const accessors = []
  const meshes = []
  const nodes = []
  let byteLength = 0

  for (const part of parts) {
    const primitive = { attributes: {}, mode: MODE_TRIANGLES }
    for (const { semantic, itemSize, array } of part.attributes) {
      const type = TYPE_OF_ITEM_SIZE[itemSize]
      if (type === undefined) throw new Error(`[glb] ${part.node}.${semantic}: 不支持的 itemSize ${itemSize}`)
      const bytes = Buffer.from(array.buffer, array.byteOffset, array.byteLength)
      bufferViews.push({
        buffer: 0,
        byteOffset: byteLength,
        byteLength: bytes.byteLength,
        target: TARGET_ARRAY_BUFFER,
      })
      chunks.push(bytes)
      byteLength += bytes.byteLength
      const accessor = { bufferView: bufferViews.length - 1, componentType: COMPONENT_FLOAT, count: array.length / itemSize, type }
      if (semantic === 'POSITION') Object.assign(accessor, boundsOf(array, itemSize))
      accessors.push(accessor)
      primitive.attributes[semantic] = accessors.length - 1
    }
    meshes.push({ name: part.name, primitives: [primitive] })
    nodes.push({ name: part.node, mesh: meshes.length - 1 })
  }

  const bin = Buffer.concat(chunks)
  const jsonText = JSON.stringify({
    asset: { version: '2.0', generator: 'tiny-town-go tools/export-gltf' },
    scene: 0,
    scenes: [{ name: sceneName, nodes: nodes.map((_, index) => index) }],
    nodes,
    meshes,
    accessors,
    bufferViews,
    buffers: [{ byteLength: bin.byteLength }],
  })
  const json = padTo4(Buffer.from(jsonText, 'utf8'), 0x20)
  const binPadded = padTo4(bin, 0x00)
  const total = 12 + 8 + json.byteLength + 8 + binPadded.byteLength

  const header = Buffer.alloc(12)
  header.writeUInt32LE(MAGIC, 0)
  header.writeUInt32LE(VERSION, 4)
  header.writeUInt32LE(total, 8)
  return Buffer.concat([header, chunkHeader(json, CHUNK_JSON), json, chunkHeader(binPadded, CHUNK_BIN), binPadded])
}

function chunkHeader(body, kind) {
  const header = Buffer.alloc(8)
  header.writeUInt32LE(body.byteLength, 0)
  header.writeUInt32LE(kind, 4)
  return header
}

function padTo4(buffer, fill) {
  const pad = (4 - (buffer.byteLength % 4)) % 4
  return pad === 0 ? buffer : Buffer.concat([buffer, Buffer.alloc(pad, fill)])
}

/**
 * 读回一份 GLB，返回 `{ json, bin }`；结构不对（magic / 版本 / 长度 / 对齐 / chunk 顺序）直接抛错。
 * 读回只用于自检，不做宽容解析。
 */
export function readGlb(bytes) {
  if (bytes.byteLength < 20) throw new Error('[glb] 长度不足一个头')
  if (bytes.readUInt32LE(0) !== MAGIC) throw new Error('[glb] magic 不是 glTF')
  if (bytes.readUInt32LE(4) !== VERSION) throw new Error(`[glb] 版本 ${bytes.readUInt32LE(4)} ≠ 2`)
  if (bytes.readUInt32LE(8) !== bytes.byteLength) throw new Error('[glb] 头里的总长与实际长度不符')
  let json = null
  let bin = null
  let offset = 12
  while (offset < bytes.byteLength) {
    const length = bytes.readUInt32LE(offset)
    const kind = bytes.readUInt32LE(offset + 4)
    if (length % 4 !== 0) throw new Error('[glb] chunk 未 4 字节对齐')
    const body = bytes.subarray(offset + 8, offset + 8 + length)
    if (kind === CHUNK_JSON) {
      if (json !== null) throw new Error('[glb] 多个 JSON chunk')
      json = JSON.parse(body.toString('utf8'))
    } else if (kind === CHUNK_BIN) {
      if (json === null) throw new Error('[glb] BIN chunk 出现在 JSON chunk 之前')
      if (bin !== null) throw new Error('[glb] 多个 BIN chunk')
      bin = body
    } else {
      throw new Error(`[glb] 未知 chunk 0x${kind.toString(16)}`)
    }
    offset += 8 + length
  }
  if (json === null) throw new Error('[glb] 缺 JSON chunk')
  return { json, bin: bin ?? Buffer.alloc(0) }
}

/** 一个 accessor 的原始字节（本项目一个 accessor 独占一个不交错的 bufferView） */
export function accessorBytes(json, bin, accessorIndex) {
  const view = json.bufferViews[json.accessors[accessorIndex].bufferView]
  return bin.subarray(view.byteOffset, view.byteOffset + view.byteLength)
}
