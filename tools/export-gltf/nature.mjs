/**
 * P3.2 自然：树套件、贴地影圆盘、石模板与常量，以及树 / 石 / 路的对拍基准。
 *
 * 树 / 石 / 路都是「按实例 / 按整张地图现算」的资产，烘不出静态网格：
 *   - 树：烘 6 棵单位树（variant × tone；模型坐标 + 四季色 + 风摆柔度 + 裙边标记），
 *     Go 侧按实例摆放并重算光照（`recomposeTrees` 是这套算法的参考实现）；
 *   - 石：烘 icosphere 模板 + 常量，Go 侧照 `rockModel.ts` 移植；
 *   - 路：没有可烘的东西，Go 侧照 `roadModel.ts` 移植。
 * 后两者与树一起落 golden（`testdata/golden/models/`），Go 侧移植完逐 float 对拍。
 */
import { partOf, writeModel } from './bake.mjs'

const SEASONS = ['spring', 'summer', 'autumn', 'winter']
const TREE_VARIANTS = [0, 1, 2]
/** tone 决定树冠色阶起点：`base = clamp(round(tone), 0, TREE_TIER_COUNT - 4)`，只有两档 */
const TREE_TONES = [0, 1]

/** treeModel.ts 的 TREE_BASE_Y（模块私有）：树根高度，树干这一截不参与风摆 */
// TREE_SHAPES 的 sides 表（treeModel.ts）：裙边三角形的层分段与 hint 极角要用。
// pushBough 的相位 = 层号 × 0.54 + swayPhase × 0.2（对拍 items 的 swayPhase 归 0）。
const BOUGH_SIDES = [[12, 10, 8, 8], [10, 8, 8], []]

// layers.ts 的 SHADOW_LAYER_Y 与 kit/light.ts 的 SKY_LIFT / GROUND_DROP（模块私有，与 TS 同值）
const SHADOW_LAYER_Y = 0.006
const SKY_LIFT = { gain: 0.05, cool: 0.035 }
const GROUND_DROP = { gain: 0.04, warm: 0.035 }
export const TREE_BASE_Y = SHADOW_LAYER_Y + 0.002
/** kit/light.ts 的 MODEL_LIGHT（模块私有，已归一化）：假光照的定向光 */
const MODEL_LIGHT = (() => {
  const raw = [-0.45, 0.85, -0.3]
  const length = Math.hypot(...raw)
  return raw.map((value) => value / length)
})()
/** treeModel.ts 的 `makeShading(0.62, 0.48)`（模块私有） */
const TREE_SHADING = { ambient: 0.54, diffuse: 0.52 }
/** treeModel.ts 的 pushTreeShadow：影心偏置（朝背光侧）、半径、边数 */
const TREE_SHADOW = { offset: [0.06, 0.045], radius: 0.46, segments: 12 }
/** 近似方案的位置 / 颜色偏差上限（实测 0.038 / 0.045；见 README「树套件的近似」）；超了说明套件或算法错了 */
const TREE_TOLERANCE = { position: 0.05, color: 0.06 }

/**
 * rockModel.ts 的常量（多数模块私有，抄录于此；Go 侧移植读这份，不各抄一遍）。
 * 抖动都是 `base + rng() * spread`；lean / facet 是 `(rng() - 0.5) * spread`。
 */
// v0.4.16 rockModel：断口削平 + 斜顶 + 地衣（rockModel.ts 的硬编码参数随表搬）
const ROCK = {
  baseY: 0.008,
  topTint: '#c6cbc4',
  foot: '#3f3e4d',
  lichen: '#8fa85f',
  cornerJitter: { base: 0.9, spread: 0.18 },
  midJitter: { base: 0.92, spread: 0.09 },
  lean: { spread: 0.25 },
  floorFactor: 0.55,
  roofFactor: 0.6,
  facet: { spread: 0.1 },
  shading: { ambient: 0.6, diffuse: 0.46 },
  shadowRadii: [0.8, 0.61],
  shadowSegments: 12,
}

/** rockModel.ts 的二十面体（模块私有）：12 角 + 20 面，细分一次得 42 顶点 / 80 面 */
const PHI = (1 + Math.sqrt(5)) / 2
const ICOSAHEDRON_VERTICES = [
  [-1, PHI, 0], [1, PHI, 0], [-1, -PHI, 0], [1, -PHI, 0],
  [0, -1, PHI], [0, 1, PHI], [0, -1, -PHI], [0, 1, -PHI],
  [PHI, 0, -1], [PHI, 0, 1], [-PHI, 0, -1], [-PHI, 0, 1],
]
const ICOSAHEDRON_FACES = [
  [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
  [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
  [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
  [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
]

/** 细分一次的二十面体：每条棱取中点再推回球面；角点序号 < cornerCount */
function rockTemplate() {
  const radius = Math.hypot(1, PHI)
  const vertices = ICOSAHEDRON_VERTICES.map((v) => [v[0] / radius, v[1] / radius, v[2] / radius])
  const cache = new Map()
  const midpoint = (a, b) => {
    const key = a < b ? `${a}-${b}` : `${b}-${a}`
    const cached = cache.get(key)
    if (cached !== undefined) return cached
    const va = vertices[a]
    const vb = vertices[b]
    const m = [(va[0] + vb[0]) / 2, (va[1] + vb[1]) / 2, (va[2] + vb[2]) / 2]
    const length = Math.hypot(...m) || 1
    vertices.push([m[0] / length, m[1] / length, m[2] / length])
    cache.set(key, vertices.length - 1)
    return vertices.length - 1
  }
  const faces = []
  for (const [a, b, c] of ICOSAHEDRON_FACES) {
    const ab = midpoint(a, b)
    const bc = midpoint(b, c)
    const ca = midpoint(c, a)
    faces.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca])
  }
  return { vertices, faces, cornerCount: ICOSAHEDRON_VERTICES.length }
}

/** 模板自检：42 顶点都在单位球面上、80 面、欧拉示性数 2 —— 抄错表这里就会炸 */
function checkRockTemplate(template) {
  const { vertices, faces } = template
  if (vertices.length !== 42 || faces.length !== 80) throw new Error(`[bake] 石模板 ${vertices.length} 顶点 / ${faces.length} 面 ≠ 42 / 80`)
  for (const [x, y, z] of vertices) {
    if (Math.abs(Math.hypot(x, y, z) - 1) > 1e-9) throw new Error('[bake] 石模板顶点不在单位球面上')
  }
  const edges = new Set()
  for (const [a, b, c] of faces) {
    for (const [from, to] of [[a, b], [b, c], [c, a]]) {
      if (from >= vertices.length || to >= vertices.length) throw new Error('[bake] 石模板面索引越界')
      edges.add(from < to ? `${from}-${to}` : `${to}-${from}`)
    }
  }
  if (vertices.length - edges.size + faces.length !== 2) throw new Error('[bake] 石模板不是闭合曲面（欧拉示性数 ≠ 2）')
}

/** 一棵单位树：原点、不弯、不转、scale 1 —— 套件的规范形态 */
const unitItem = (variant, tone, yaw = 0) => ({
  x: 0, z: 0, scale: 1, yaw, tone, variant, bendX: 0, bendZ: 0, swayPhase: 0, swayAmp: 0, swayRate: 0,
})

const rotateY = (x, z, angle) => [x * Math.cos(angle) - z * Math.sin(angle), x * Math.sin(angle) + z * Math.cos(angle)]

/** 模型坐标 → 世界：TS `pushTree` 的 place（弯 → 转 → 缩 → 平移） */
export function placeTree(item, x, y, z) {
  const cos = Math.cos(item.yaw)
  const sin = Math.sin(item.yaw)
  const bx = x + item.bendX * y
  const bz = z + item.bendZ * y
  return [item.x + (bx * cos - bz * sin) * item.scale, TREE_BASE_Y + y * item.scale, item.z + (bx * sin + bz * cos) * item.scale]
}

/**
 * 裙边标记：TS 的 `pushBough` 把相位写成 `yaw + 层号 * 0.4`，所以裙边顶点在模型空间里
 * 还要先跟着 yaw 转一次（树干与圆冠树没有这一层）。逐顶点用两个探测 yaw 判定「先转」还是「不转」。
 */
export function detectBough(buildBatch, palette, variant, tone, model) {
  const flags = new Float32Array(model.length / 3)
  for (const yaw of [0.7, 2.3]) {
    const item = unitItem(variant, tone, yaw)
    const ts = buildBatch([item], palette).geometry.getAttribute('position').array
    for (let vertex = 0; vertex < flags.length; vertex++) {
      const x = model[vertex * 3]
      const y = model[vertex * 3 + 1]
      const z = model[vertex * 3 + 2]
      const plain = placeTree(item, x, y, z)
      const [rx, rz] = rotateY(x, z, yaw)
      const turned = placeTree(item, rx, y, rz)
      const plainError = Math.hypot(ts[vertex * 3] - plain[0], ts[vertex * 3 + 1] - plain[1], ts[vertex * 3 + 2] - plain[2])
      const turnedError = Math.hypot(ts[vertex * 3] - turned[0], ts[vertex * 3 + 1] - turned[1], ts[vertex * 3 + 2] - turned[2])
      // 裙边半径带 `1 + 0.06·sin(i·2.3 + 5.1·phase)`，相位跟着 yaw 走 —— 「先转」只是近似（半径差 ≤ 0.12 × 半径）
      const hit = plainError < 1e-6 ? 0 : turnedError < plainError && turnedError < 0.06 ? 1 : -1
      if (hit === -1) throw new Error(`[bake] 树 ${variant}/${tone} 顶点 ${vertex}: 两个假设都不吻合`)
      if (plainError < 1e-6 && turnedError < 1e-6) continue // 在轴上的顶点（裙尖），转不转都一样
      if (yaw === 0.7) flags[vertex] = hit
      else if (flags[vertex] !== hit) throw new Error(`[bake] 树 ${variant}/${tone} 顶点 ${vertex}: 两个探测 yaw 结论不一致`)
    }
  }
  return flags
}

/** 一批树 → 顶点 / 颜色 / 风摆：套件 + 实例参数的参考实现（Go 侧照此写） */
export function recomposeTrees(kits, items, season, nextSeason) {
  const positions = []
  const colors = []
  const colorsNext = []
  const flex = []
  const phase = []
  const amp = []
  const rate = []
  const seasonAt = SEASONS.indexOf(season)
  const nextAt = SEASONS.indexOf(nextSeason)
  for (const item of items) {
    const key = `${item.variant}/${Math.max(0, Math.min(1, Math.round(item.tone)))}`
    const kit = kits.get(key)
    const count = kit.model.length / 3
    const world = new Array(count)
    for (let vertex = 0; vertex < count; vertex++) {
      let x = kit.model[vertex * 3]
      const y = kit.model[vertex * 3 + 1]
      let z = kit.model[vertex * 3 + 2]
      if (kit.bough[vertex] === 1) [x, z] = rotateY(x, z, item.yaw)
      world[vertex] = placeTree(item, x, y, z)
      positions.push(...world[vertex])
      flex.push(kit.flex[vertex])
      phase.push(item.swayPhase)
      amp.push(item.swayAmp * item.scale)
      rate.push(item.swayRate)
    }
    // 裙边三角形（pushBough）带 hint（tri 翻法线到枝条侧）：hint 的极角 a 精确按
    // `phase + (i + side·0.5)·step`（i = 2·⌊j/6⌋、side = ⌊j/3⌋ 奇偶、j 层内三角形序）——
    // 松树树干 pushTapered(6 边)=12 三角形在最前且无 hint；圆冠（variant 2）的
    // pushRoundCanopy 无 hint。翻转是几何属性，实例 / 规范两次光照同翻。
    const sidesTable = BOUGH_SIDES[item.variant] ?? []
    const trunkTris = item.variant === 2 ? 0 : 12
    // hint 极角（模型空间）：裙边三角形才有；TS `tri` 的翻转判定是「法线 · hint」——
    // **hint 不随姿态变换**（place 后的世界法线 · 模型 hint），所以实例姿态（now）与
    // 规范姿态（was）要各自判定翻转，不是同翻。
    const hintOf = (t) => {
      const tri = t / 3
      if (tri < trunkTris || item.variant === 2) return null
      let j = tri - trunkTris
      for (let layer = 0; layer < sidesTable.length; layer++) {
        const sides = sidesTable[layer]
        const layerTris = sides * 3
        if (j < layerTris) {
          const step = (Math.PI * 2) / sides
          const i = 2 * Math.floor(j / 6)
          const side = Math.floor(j / 3) % 2 === 0 ? -1 : 1
          // swayPhase=0：pushBough 相位 = 层号 × 0.54
          const a = layer * 0.54 + (i + side * 0.5) * step
          return [Math.cos(a), 0.6, Math.sin(a)]
        }
        j -= layerTris
      }
      return null
    }
    const flipOf = (a, b, c, hint) => {
      if (hint === null) return false
      const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
      const e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
      const nx = e1[1] * e2[2] - e1[2] * e2[1]
      const ny = e1[2] * e2[0] - e1[0] * e2[2]
      const nz = e1[0] * e2[1] - e1[1] * e2[0]
      return nx * hint[0] + ny * hint[1] + nz * hint[2] < 0
    }
    for (let t = 0; t < count; t += 3) {
      // 假光照按三角形法线算：实例姿态与规范姿态各算一次明暗，取比值乘到烘好的四季色上
      const modelTri = (i) => [kit.model[(t + i) * 3], kit.model[(t + i) * 3 + 1], kit.model[(t + i) * 3 + 2]]
      const hint = hintOf(t)
      const now = shadingOf(world[t], world[t + 1], world[t + 2], flipOf(world[t], world[t + 1], world[t + 2], hint))
      const was = shadingOf(modelTri(0), modelTri(1), modelTri(2), flipOf(modelTri(0), modelTri(1), modelTri(2), hint))
      for (let corner = 0; corner < 3; corner++) {
        for (let channel = 0; channel < 3; channel++) {
          const ratio = now[channel] / was[channel]
          colors.push(kit.colors[seasonAt][(t + corner) * 3 + channel] * ratio)
          colorsNext.push(kit.colors[nextAt][(t + corner) * 3 + channel] * ratio)
        }
      }
    }
  }
  return { positions, colors, colorsNext, flex, phase, amp, rate }
}

/**
 * 一档假光照的 RGB 乘子：与 `kit/light.ts` 的 makeShading 同式（树那一档）。
 * flip = TS `tri` 的 hint 翻法线（把法线翻到枝条朝向那侧）：翻转是三角形的几何属性，
 * 实例姿态与规范姿态要同翻，比值才对消。
 */
function shadingOf(a, b, c, flip = false) {
  const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
  const e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
  let nx = e1[1] * e2[2] - e1[2] * e2[1]
  let ny = e1[2] * e2[0] - e1[0] * e2[2]
  let nz = e1[0] * e2[1] - e1[1] * e2[0]
  const length = Math.hypot(nx, ny, nz) || 1
  nx /= length
  ny /= length
  nz /= length
  if (flip) {
    nx = -nx
    ny = -ny
    nz = -nz
  }
  const light = Math.max(0, nx * MODEL_LIGHT[0] + ny * MODEL_LIGHT[1] + nz * MODEL_LIGHT[2])
  const up = Math.max(0, ny)
  const down = Math.max(0, -ny)
  const shade = TREE_SHADING.ambient + TREE_SHADING.diffuse * light
  const gain = 1 + SKY_LIFT.gain * up - GROUND_DROP.gain * down
  return [
    shade * gain * (1 + GROUND_DROP.warm * down - SKY_LIFT.cool * up),
    shade * gain,
    shade * gain * (1 + SKY_LIFT.cool * up - GROUND_DROP.warm * down),
  ]
}

const worst = (a, b) => {
  if (a.length !== b.length) throw new Error(`[bake] 对拍长度不一致：${a.length} ≠ ${b.length}`)
  let max = 0
  for (let index = 0; index < a.length; index++) max = Math.max(max, Math.abs(a[index] - b[index]))
  return max
}

const hexOf = (color) => `#${color.getHexString()}`
const rgbOf = (color) => [color.r, color.g, color.b]

export async function bakeNature({ load, baker, header, Color }) {
  const tree = await load('/src/game/models/nature/treeModel.ts')
  const { TREE_SEASON_COLORS } = await load('/src/game/render/treeSeasons.ts')
  const light = await load('/src/game/models/kit/light.ts')
  const layers = await load('/src/game/models/layers.ts')
  const shadow = await load('/src/game/models/kit/shadow.ts')
  const rock = await load('/src/game/models/nature/rockModel.ts')
  const road = await load('/src/game/models/nature/roadModel.ts')
  const deposit = await load('/src/game/models/nature/depositModel.ts')
  const { PALETTE } = await load('/src/game/models/kit/palette.ts')

  // —— 树套件 ——
  const kits = new Map()
  const kitEntries = []
  for (const variant of TREE_VARIANTS) {
    for (const tone of TREE_TONES) {
      const perSeason = SEASONS.map((season) => tree.buildTreeBatch([unitItem(variant, tone)], TREE_SEASON_COLORS[season]))
      const raw = perSeason[0].geometry.getAttribute('position').array
      for (const batch of perSeason) {
        if (worst(batch.geometry.getAttribute('position').array, raw) !== 0) {
          throw new Error(`[bake] 树 ${variant}/${tone}: 四季几何不一致`)
        }
      }
      // 导出用模型坐标：y 减掉 TREE_BASE_Y（TS 的 place 是 TREE_BASE_Y + y × scale）
      const model = new Float32Array(raw.length)
      for (let index = 0; index < raw.length; index++) model[index] = index % 3 === 1 ? raw[index] - TREE_BASE_Y : raw[index]
      const flex = perSeason[0].geometry.getAttribute('swayFlex').array
      const bough = detectBough(tree.buildTreeBatch, TREE_SEASON_COLORS.spring, variant, tone, model)
      const colors = perSeason.map((batch) => batch.geometry.getAttribute('color').array)
      // 雪盖顶点标：palette snow 0→1 时颜色变化的顶点（松树尖顶 / 圆冠顶），Go 侧按标 lerp 雪色
      // 雪盖色（树冠顶往雪色 lerp 0.8，含各自 bias / 假光照）：Go 侧按实例雪标在普通色与雪盖色间 lerp 再乘光照比
      const snowColors = SEASONS.map((season) =>
        tree.buildTreeBatch([unitItem(variant, tone)], { ...TREE_SEASON_COLORS[season], snow: 1 })
          .geometry.getAttribute('color').array)
      const part = partOf(
        'tree',
        `tree-${variant}-${tone}`,
        [
          { semantic: 'POSITION', itemSize: 3, array: model },
          ...SEASONS.map((season, index) => ({ semantic: `_COLOR_${season.toUpperCase()}`, itemSize: 3, array: colors[index] })),
          ...SEASONS.map((season, index) => ({ semantic: `_COLOR_${season.toUpperCase()}_SNOW`, itemSize: 3, array: snowColors[index] })),
          { semantic: '_SWAYFLEX', itemSize: 1, array: flex },
          { semantic: '_BOUGH', itemSize: 1, array: bough },
        ],
        `tree.${variant}.${tone}`,
      )
      kits.set(`${variant}/${tone}`, { model, flex, bough, colors, snowColors })
      kitEntries.push({ variant, tone, ...writeModel(baker, `tree.${variant}.${tone}.glb`, [part]) })
    }
  }
  console.log(`[bake] 树套件 ${kitEntries.length} 棵 · 裙边顶点 ${[...kits].map(([key, kit]) => `${key}=${kit.bough.reduce((sum, flag) => sum + flag, 0)}`).join(' ')}`)

  // —— 贴地影圆盘（单位半径、y = 0；树影 12 边、石影 8 边，Go 侧缩放平移） ——
  const discs = {}
  // 影圆盘两档（8 / 12 边）：树冠影与石影 12 边、接触影 8 边（TS pushTreeShadow / pushRockShadow）
  for (const segments of [8, 12]) {
    const positions = []
    shadow.pushShadowDisc(positions, 0, 0, 0, 1, segments)
    const part = partOf('disc', `shadow-disc-${segments}`, [{ semantic: 'POSITION', itemSize: 3, array: new Float32Array(positions) }])
    discs[segments] = writeModel(baker, `shadow.disc-${segments}.glb`, [part])
  }

  // —— 石模板 ——
  const template = rockTemplate()
  checkRockTemplate(template)

  const snowColor = new Color('#e8eef2')
  const index = {
    ...header,
    snow: { hex: hexOf(snowColor), rgb: rgbOf(snowColor) },
    trees: {
      variants: TREE_VARIANTS,
      tones: TREE_TONES,
      kits: kitEntries,
      baseY: TREE_BASE_Y,
      topY: tree.TREE_TOP_Y,
      seasons: SEASONS,
      shading: { ...TREE_SHADING, light: MODEL_LIGHT, sky: light.SKY_LIFT, ground: light.GROUND_DROP },
      shadow: {
        color: tree.TREE_SHADOW_COLOR,
        opacity: tree.TREE_SHADOW_OPACITY,
        offset: TREE_SHADOW.offset,
        radius: TREE_SHADOW.radius,
        segments: TREE_SHADOW.segments,
        y: layers.SHADOW_LAYER_Y,
      },
      palettes: Object.fromEntries(
        SEASONS.map((season) => [
          season,
          {
            tiers: TREE_SEASON_COLORS[season].tiers.map((color) => ({ hex: hexOf(color), rgb: rgbOf(color) })),
            trunk: { hex: hexOf(TREE_SEASON_COLORS[season].trunk), rgb: rgbOf(TREE_SEASON_COLORS[season].trunk) },
            tip: { hex: hexOf(TREE_SEASON_COLORS[season].tip), rgb: rgbOf(TREE_SEASON_COLORS[season].tip) },
          },
        ]),
      ),
    },
    shadowDiscs: discs,
    rock: {
      template,
      constants: {
        ...ROCK,
        topTint: { hex: ROCK.topTint, rgb: rgbOf(new Color(ROCK.topTint)) },
        foot: { hex: ROCK.foot, rgb: rgbOf(new Color(ROCK.foot)) },
        lichen: { hex: ROCK.lichen, rgb: rgbOf(new Color(ROCK.lichen)) },
        colors: rock.ROCK_COLORS.map((color) => ({ hex: hexOf(color), rgb: rgbOf(color) })),
        shadow: {
          color: rock.ROCK_SHADOW_COLOR,
          opacity: rock.ROCK_SHADOW_OPACITY,
          radii: ROCK.shadowRadii,
          segments: ROCK.shadowSegments,
          y: layers.SHADOW_LAYER_Y,
        },
      },
    },
  }

  // —— 对拍基准 + 树套件自检 ——
  // swayPhase 归 0：v0.4.16 起 pushBough 的锯齿相位含 `tree.swayPhase * 0.2`（裙边随风摆相位
  // 错开），单位树套件是 swayPhase=0 烘的 —— 重组只搬套件顶点，忽略这一相位差（近似，见 README
  // 「树套件的近似」）；对拍 items 归 0 才能逐位验「摆放 + 光照比」这层不变量。
  const treeItems = [
    { x: 0.3, z: -0.2, scale: 0.44, yaw: 0.8, tone: 1, variant: 1, bendX: 0.03, bendZ: -0.02, swayPhase: 0, swayAmp: 0.045, swayRate: 2.4 },
    { x: -1.7, z: 2.4, scale: 1.15, yaw: 2.9, tone: 0, variant: 0, bendX: -0.05, bendZ: 0.04, swayPhase: 0, swayAmp: 0.05, swayRate: 2.2 },
    { x: 5.2, z: 1.1, scale: 0.9, yaw: -1.3, tone: 0.4, variant: 2, bendX: 0.02, bendZ: 0.01, swayPhase: 0, swayAmp: 0.03, swayRate: 2.8 },
    { x: -3.3, z: -4.1, scale: 0.62, yaw: 5.5, tone: 1, variant: 0, bendX: 0, bendZ: 0, swayPhase: 0, swayAmp: 0.04, swayRate: 2.6 },
    { x: 0, z: 0, scale: 1, yaw: 0, tone: 0, variant: 0, bendX: 0, bendZ: 0, swayPhase: 0, swayAmp: 0.04, swayRate: 2.5 },
    { x: 2.2, z: 3.7, scale: 0.5, yaw: 3.9, tone: 1, variant: 2, bendX: -0.03, bendZ: 0.05, swayPhase: 0, swayAmp: 0.035, swayRate: 2.7 },
    { x: -6.1, z: 0.4, scale: 1.3, yaw: 1.1, tone: 0.6, variant: 1, bendX: 0.06, bendZ: -0.04, swayPhase: 0, swayAmp: 0.05, swayRate: 2.3 },
    { x: 4.4, z: -2.8, scale: 0.75, yaw: 4.7, tone: 0, variant: 1, bendX: -0.01, bendZ: -0.02, swayPhase: 0, swayAmp: 0.04, swayRate: 2.6 },
  ]
  const batch = tree.buildTreeBatch(treeItems, TREE_SEASON_COLORS.spring)
  const geometry = batch.geometry
  // 四季轮着对一遍：每季都当一次「现在」和一次「换之后」，颜色偏差取四季里最差的那一季
  let positionError = 0
  let colorError = 0
  let flexError = 0
  for (let index = 0; index < SEASONS.length; index++) {
    const season = SEASONS[index]
    const nextSeason = SEASONS[(index + 1) % SEASONS.length]
    const mine = recomposeTrees(kits, treeItems, season, nextSeason)
    positionError = Math.max(positionError, worst(geometry.getAttribute('position').array, mine.positions))
    colorError = Math.max(
      colorError,
      worst(tree.collectTreeColors(treeItems, TREE_SEASON_COLORS[season]), mine.colors),
      worst(tree.collectTreeColors(treeItems, TREE_SEASON_COLORS[nextSeason]), mine.colorsNext),
    )
    flexError = Math.max(flexError, worst(geometry.getAttribute('swayFlex').array, mine.flex))
  }
  if (positionError > TREE_TOLERANCE.position || colorError > TREE_TOLERANCE.color || flexError !== 0) {
    throw new Error(`[bake] 树套件自检超差：位置 ${positionError} 颜色 ${colorError} 柔度 ${flexError}`)
  }
  console.log(
    `[bake] 树套件自检 ${treeItems.length} 棵 × 四季：位置 ≤ ${positionError.toFixed(4)}（≈ ${(positionError * 720 / 46).toFixed(2)} px）` +
      ` · 颜色 ≤ ${colorError.toFixed(4)} · 风摆柔度逐位一致`,
  )

  /** 换季重算的顶点色：TS 写进 Float32Array 才是渲染用的值，golden 也取 float32 */
  const seasonColors = (season) => Array.from(new Float32Array(tree.collectTreeColors(treeItems, TREE_SEASON_COLORS[season])))
  const snowItems = treeItems.map((item, index) => (index % 2 === 0 ? { ...item, snow: 1 } : item))
  const snowColorArray = (season) =>
    Array.from(new Float32Array(tree.collectTreeColors(snowItems, TREE_SEASON_COLORS[season])))
  const goldens = {
    'trees.json': {
      note:
        'buildTreeBatch(items, spring) 的几何 / 风摆 / 影 + collectTreeColors(items, 四季) 的顶点色（原样输出）；' +
        'snowItems / snowColorsBySeason 为逐件雪盖用例；Go 侧按 nature.json 的树套件重摆放后逐 float 对拍',
      seasons: SEASONS,
      items: treeItems,
      positions: Array.from(geometry.getAttribute('position').array),
      colorsBySeason: Object.fromEntries(SEASONS.map((season) => [season, seasonColors(season)])),
      swayFlex: Array.from(geometry.getAttribute('swayFlex').array),
      swayPhase: Array.from(geometry.getAttribute('swayPhase').array),
      swayAmp: Array.from(geometry.getAttribute('swayAmp').array),
      swayRate: Array.from(geometry.getAttribute('swayRate').array),
      shadowPositions: Array.from(batch.shadowPositions),
      snowItems,
      snowColorsBySeason: Object.fromEntries(SEASONS.map((season) => [season, snowColorArray(season)])),
    },
  }

  // 石：几种摆放（色档 0~3、平顶与尖棱、大小）各跑一遍 pushRock + pushRockShadow
  const rockPlacements = [
    { col: 3, row: 5, x: 0.4, z: -0.3, scale: 0.42, yaw: 0.3, colorIndex: 0, variant: 1, stone: 0 },
    { col: 3, row: 5, x: -0.2, z: 0.5, scale: 0.55, yaw: 2.1, colorIndex: 1, variant: 7, stone: 1 },
    { col: 4, row: 6, x: 1.1, z: 0.2, scale: 0.38, yaw: 4.2, colorIndex: 2, variant: 12345, stone: 0 },
    { col: 4, row: 6, x: -0.6, z: -0.4, scale: 0.7, yaw: 5.9, colorIndex: 3, variant: 987654321, stone: 2 },
    { col: 5, row: 7, x: 0, z: 0, scale: 0.48, yaw: 0, colorIndex: 1, variant: 20261113, stone: 0 },
    { col: 5, row: 7, x: 0.25, z: 0.25, scale: 0.44, yaw: 3.3, colorIndex: 2, variant: 42, stone: 1 },
  ]
  const rockPositions = []
  const rockColors = []
  const rockShadows = []
  for (const placement of rockPlacements) {
    rock.pushRock(rockPositions, rockColors, placement)
    rock.pushRockShadow(rockShadows, placement.x, placement.z, layers.SHADOW_LAYER_Y, placement.scale)
  }
  const rockSnowPositions = []
  const rockSnowColors = []
  for (const placement of rockPlacements) rock.pushRock(rockSnowPositions, rockSnowColors, placement, 1)
  goldens['rocks.json'] = {
    note: 'pushRock + pushRockShadow 的原样输出（含 snow=1 颜色）；Go 侧照 rockModel.ts 移植（模板与常量见 nature.json）后逐 float 对拍',
    placements: rockPlacements,
    positions: rockPositions,
    colors: rockColors,
    shadowPositions: rockShadows,
    snowPositions: rockSnowPositions,
    snowColors: rockSnowColors,
  }

  // 路：直链 / 中间有院子 / 三岔口 / 混合四种路网
  const link = (fromCol, fromRow, toCol, toRow) => ({ from: { col: fromCol, row: fromRow }, to: { col: toCol, row: toRow } })
  const roadCases = [
    { name: 'chain', seed: 20261113, roads: [link(3, 5, 4, 5), link(4, 5, 5, 5), link(5, 5, 6, 5)], yards: [] },
    { name: 'yard', seed: 42, roads: [link(3, 5, 4, 5), link(4, 5, 5, 5), link(5, 5, 6, 5)], yards: [{ col: 4, row: 5 }] },
    { name: 'junction', seed: 7, roads: [link(5, 5, 6, 5), link(5, 5, 4, 5), link(5, 5, 5, 6), link(5, 5, 5, 4)], yards: [] },
    {
      name: 'mixed',
      seed: 999,
      roads: [link(2, 3, 3, 3), link(3, 3, 4, 3), link(4, 3, 4, 4), link(4, 4, 5, 4), link(4, 4, 3, 4), link(5, 4, 6, 4), link(6, 4, 6, 5), link(4, 3, 5, 3)],
      yards: [{ col: 4, row: 4 }, { col: 6, row: 4 }],
    },
  ]
  goldens['roads.json'] = {
    note: 'buildRoadBatch(roads, yards, seed, stone) 的原样输出（土路 + 石板路）；Go 侧照 roadModel.ts 移植后逐 float 对拍',
    cases: roadCases.flatMap((one) =>
      [false, true].map((stone) => {
        const geometryOfRoad = road.buildRoadBatch(one.roads, one.yards, one.seed, stone)
        return {
          ...one,
          name: stone ? `${one.name}-stone` : one.name,
          stone,
          positions: Array.from(geometryOfRoad.getAttribute('position').array),
          colors: Array.from(geometryOfRoad.getAttribute('color').array),
        }
      }),
    ),
  }

  // 矿点：黏土 / 铁矿各两种摆位、雪盖 0 / 1，本体 + 影
  const depositPlacements = [
    { col: 3, row: 5, kind: 'clay', x: 0.4, z: -0.3, scale: 0.42, yaw: 0.3, variant: 12345, amount: 314 },
    { col: 4, row: 6, kind: 'clay', x: -0.6, z: 0.5, scale: 0.55, yaw: 2.1, variant: 987654321, amount: 280 },
    { col: 5, row: 7, kind: 'iron-ore', x: 0.2, z: 0.4, scale: 0.48, yaw: 0.8, variant: 20261113, amount: 685 },
    { col: 6, row: 8, kind: 'iron-ore', x: -0.3, z: -0.2, scale: 0.62, yaw: 4.2, variant: 42, amount: 512 },
  ]
  const depositColorsAt = (snow) => {
    const positions = []
    const colors = []
    const shadows = []
    for (const placement of depositPlacements) {
      const item = { ...placement, x: placement.x, z: placement.z }
      deposit.pushDeposit(positions, colors, item, placement.kind === 'iron-ore' ? snow : 0)
      deposit.pushDepositShadow(shadows, item, layers.SHADOW_LAYER_Y)
    }
    return { positions, colors, shadows }
  }
  const depositDry = depositColorsAt(0)
  const depositSnow = depositColorsAt(1)
  goldens['deposits.json'] = {
    note: 'pushDeposit / pushDepositShadow 的原样输出（黏土不参与雪盖，铁矿 snow=0/1）；Go 侧照 depositModel.ts 移植后逐 float 对拍',
    placements: depositPlacements,
    positions: depositDry.positions,
    colors: depositDry.colors,
    shadowPositions: depositDry.shadows,
    snowColors: depositSnow.colors,
    constants: {
      snow: { hex: hexOf(snowColor), rgb: rgbOf(snowColor) },
      shadow: { color: deposit.DEPOSIT_SHADOW_COLOR, opacity: deposit.DEPOSIT_SHADOW_OPACITY },
    },
  }

  return { index, goldens }
}
