/**
 * 树木几何：从 little-hometown 的 `models/nature/treeModel.ts` 搬入，
 * 只保留单棵树的本体（按格区间那些玩法层的东西这里不需要）；
 * 风摆只在这里按高度算好每个顶点的「柔度」，位移交给材质（见 `hexGridScene.ts`）。
 *
 * 松树 = 外撇的细树干 + 三到四层下垂的扇形松枝（暗裙边 + 亮尖顶）；
 * 明暗按三角形法线做一次假光照烘进顶点色，不依赖灯光，也不需要法线属性。
 * 雪盖不加几何：枝叶顶面往雪色烘一点（`TreeColors.snow` 给强度，素材页的「冬雪」档提 1）。
 *
 * 对外只有 `buildTreeBatch`：一批树进去，一份能直接挂树材质的几何 + 一份阴影位置出来 ——
 * 整片林子合成一个 geometry，一个 draw call。
 */
import { BufferGeometry, Color, Float32BufferAttribute } from 'three/webgpu'
import { clamp, clamp01 } from '@src/game/core/math'
import { SHADOW_LAYER_Y } from '@src/game/models/layers'
import { makeShading } from '@src/game/models/kit/light'
import { PALETTE } from '@src/game/models/kit/palette'
import { pushShadowDisc } from '@src/game/models/kit/shadow'
import type { Vec3 } from '@src/game/models/kit/geometry'
import type { TreeItem } from '@src/game/models/types'

/**
 * 把工地局部坐标的树点摆到世界：位置与树干倾斜绕格子中心转 `yaw`，朝向反向叠同一个转角
 * （树的自转是数学向，挂载转角是 three.js 的 `rotation.y`）。
 * 院子里的树按世界坐标合成一批，几何就不用逐座克隆。
 */
export function worldTreesOf(
  items: readonly TreeItem[],
  x: number,
  z: number,
  yaw: number,
): TreeItem[] {
  const cos = Math.cos(yaw)
  const sin = Math.sin(yaw)
  return items.map((tree) => ({
    ...tree,
    x: x + tree.x * cos + tree.z * sin,
    z: z - tree.x * sin + tree.z * cos,
    yaw: tree.yaw - yaw,
    bendX: tree.bendX * cos + tree.bendZ * sin,
    bendZ: -tree.bendX * sin + tree.bendZ * cos,
  }))
}

/** 树冠色阶数量：密林偏深、疏林偏浅 */
export const TREE_TIER_COUNT = 5

/** 一棵树用到的颜色 */
export interface TreeColors {
  readonly tiers: readonly Color[]
  readonly trunk: Color
  readonly tip: Color
  /** 雪盖强度 0~1：枝叶顶面往雪色（`PALETTE.snow`）描的份额 */
  readonly snow: number
}

/** 春季树色：松针下层偏青，枝顶透黄绿。 */
export const TREE_COLORS: TreeColors = {
  tiers: ['#19634f', '#248159', '#429c56', '#65b747', '#8bcb4e'].map((hex) => new Color(hex)),
  trunk: PALETTE.bark,
  tip: new Color('#d2eb69'),
  snow: 0,
}

/** 树干根部的高度（模型坐标）：树长在地里，这一截不参与风摆 */
const TREE_BASE_Y = SHADOW_LAYER_Y + 0.002
/** 树冠顶尖的高度（模型坐标）：风摆的柔度按它归一，素材页取景也用它 */
export const TREE_TOP_Y = 1.24

/** 环境光下限 / 直射强度：松针的明暗跨度靠这两项定 */
const { tri } = makeShading(0.54, 0.52)

/** 圆台：radiusTop = 0 时收成圆锥（树干用） */
function pushTapered(
  positions: number[],
  colors: number[],
  place: (x: number, y: number, z: number) => Vec3,
  radiusBottom: number,
  radiusTop: number,
  yBottom: number,
  yTop: number,
  sides: number,
  color: Color,
  shadeBias: number,
): void {
  const step = (Math.PI * 2) / sides
  if (radiusTop === 0) {
    const apex = place(0, yTop, 0)
    for (let i = 0; i < sides; i++) {
      const a0 = i * step
      const a1 = (i + 1) * step
      const p0 = place(Math.cos(a0) * radiusBottom, yBottom, Math.sin(a0) * radiusBottom)
      const p1 = place(Math.cos(a1) * radiusBottom, yBottom, Math.sin(a1) * radiusBottom)
      tri(positions, colors, apex, p1, p0, color, shadeBias)
    }
    return
  }
  for (let i = 0; i < sides; i++) {
    const a0 = i * step
    const a1 = (i + 1) * step
    const b0 = place(Math.cos(a0) * radiusBottom, yBottom, Math.sin(a0) * radiusBottom)
    const b1 = place(Math.cos(a1) * radiusBottom, yBottom, Math.sin(a1) * radiusBottom)
    const t0 = place(Math.cos(a0) * radiusTop, yTop, Math.sin(a0) * radiusTop)
    const t1 = place(Math.cos(a1) * radiusTop, yTop, Math.sin(a1) * radiusTop)
    tri(positions, colors, b0, t0, t1, color, shadeBias)
    tri(positions, colors, b0, t1, b1, color, shadeBias)
  }
}

/**
 * 一枝从中脊向两侧折，末端展开成低垂的扇面。相邻两枝共用凹口，风摆时没有开缝。
 */
function pushBough(
  positions: number[],
  colors: number[],
  place: (x: number, y: number, z: number) => Vec3,
  bough: BoughShape,
  color: Color,
  capColor: Color,
  phase: number,
  snow: number,
): void {
  const from = positions.length
  const { radius, yBottom, yTop, branches, bias, serration, jitter } = bough
  const step = Math.PI * 2 / branches
  const waist = yBottom + (yTop - yBottom) * 0.39
  const apex = place(0, yTop, 0)
  const polar = (angle: number, r: number, y: number): Vec3 =>
    place(Math.cos(angle) * r, y, Math.sin(angle) * r)
  const valleys = Array.from({ length: branches }, (_, i) => {
    const a = phase + (i + 0.5) * step
    return {
      neck: polar(a, radius * 0.44, waist - 0.018),
      edge: polar(a, radius * (1 - serration), yBottom + jitter),
    }
  })
  for (let i = 0; i < branches; i++) {
    const mid = phase + i * step
    const wave = Math.sin(i * 4.6 + phase * 5.1)
    const r = radius * (1 + wave * 0.068)
    const y = yBottom + jitter * wave * 0.44
    const ridge = polar(mid, r * 0.61, waist + 0.024)
    const left = polar(mid - step * 0.13, r, y - wave * 0.018)
    const right = polar(mid + step * 0.13, r, y + wave * 0.018)
    tri(positions, colors, left, ridge, right, color, bias * 1.26, [Math.cos(mid), 0.6, Math.sin(mid)])
    for (const side of [-1, 1]) {
      const end = side < 0 ? left : right
      const valley = valleys[side < 0 ? (i + branches - 1) % branches : i]!
      const a = mid + side * 0.25 * step
      const hint: Vec3 = [Math.cos(a), 0.6, Math.sin(a)]
      tri(positions, colors, end, ridge, valley.neck, color, bias * (1 + wave * 0.09), hint)
      tri(positions, colors, end, valley.neck, valley.edge, color, bias * 0.76, hint)
      tri(positions, colors, apex, valley.neck, ridge, capColor, bias * 1.08, hint)
    }
  }
  // 每层的积雪沿枝面从亮顶渐退到露绿的梢头。
  if (snow > 0) {
    const low = place(0, yBottom + jitter * 0.5, 0)[1]
    const span = place(0, waist, 0)[1] - low
    for (let i = from; i < positions.length; i += 3) {
      const amount = clamp01((positions[i + 1]! - low) / span) * snow * 0.8
      colors[i] += (PALETTE.snow.r - colors[i]!) * amount
      colors[i + 1] += (PALETTE.snow.g - colors[i + 1]!) * amount
      colors[i + 2] += (PALETTE.snow.b - colors[i + 2]!) * amount
    }
  }
}

/** 一层枝叶的体型：越往上越窄，色阶也越往上越亮 */
interface BoughShape {
  readonly radius: number
  readonly yBottom: number
  readonly yTop: number
  readonly branches: number
  /** 锯齿缺口：外圈半径被咬掉的份额 */
  readonly serration: number
  /** 缺口比裙边抬高多少（锯齿才有前后，不是一个平面圆环） */
  readonly jitter: number
  /** 这一层取 5 档色阶里的第几档（0 最深） */
  readonly tier: number
  readonly bias: number
}

/**
 * 两种松树剪影：老松四层、底盘宽；幼松三层、瘦高（顶也低一截）。
 * 同一片林子里混着长，才不会像同一棵树复制四遍 —— 差别只是数据，画法一套。
 * 阔叶的圆冠树是第三种（`variant 2`），走 `pushRoundCanopy` 那一支。
 */
const TREE_SHAPES: readonly (readonly BoughShape[])[] = [
  [
    { radius: 0.402, yBottom: 0.096, yTop: 0.65, branches: 6, serration: 0.16, jitter: 0.055, tier: 0, bias: 0.96 },
    { radius: 0.354, yBottom: 0.33, yTop: 0.86, branches: 5, serration: 0.22, jitter: 0.083, tier: 1, bias: 0.98 },
    { radius: 0.283, yBottom: 0.562, yTop: 1.06, branches: 5, serration: 0.21, jitter: 0.078, tier: 2, bias: 1 },
    { radius: 0.198, yBottom: 0.799, yTop: TREE_TOP_Y, branches: 4, serration: 0.19, jitter: 0.062, tier: 3, bias: 1.04 },
  ],
  [
    { radius: 0.34, yBottom: 0.078, yTop: 0.64, branches: 5, serration: 0.14, jitter: 0.041, tier: 0, bias: 1.04 },
    { radius: 0.27, yBottom: 0.37, yTop: 0.9, branches: 4, serration: 0.2, jitter: 0.072, tier: 2, bias: 0.98 },
    { radius: 0.18, yBottom: 0.675, yTop: 1.12, branches: 4, serration: 0.18, jitter: 0.058, tier: 3, bias: 1.04 },
  ],
]

/** 圆冠树的冠：两三团圆球叠在短干上，球的错位让剪影不规则 */
const ROUND_CANOPY: readonly {
  readonly x: number
  readonly y: number
  readonly z: number
  readonly radius: number
  readonly height: number
  readonly tier: number
  readonly bias: number
}[] = [
  { x: 0, y: 0.42, z: 0, radius: 0.34, height: 0.52, tier: 1, bias: 0.98 },
  { x: 0.18, y: 0.56, z: 0.1, radius: 0.23, height: 0.36, tier: 2, bias: 1.03 },
  { x: -0.17, y: 0.52, z: -0.1, radius: 0.21, height: 0.32, tier: 0, bias: 0.94 },
]

/** 一团圆球：三段圆台拼的（下面收、赤道最宽、顶上收成尖） */
function pushBlob(
  positions: number[],
  colors: number[],
  place: (x: number, y: number, z: number) => Vec3,
  cx: number,
  cy: number,
  cz: number,
  radius: number,
  height: number,
  color: Color,
  /** 顶段那圈锥面用的色：雪盖的雪帽就烘在它上 */
  capColor: Color,
  bias: number,
): void {
  const at = (x: number, y: number, z: number): Vec3 => place(cx + x, cy + y, cz + z)
  pushTapered(positions, colors, at, radius * 0.62, radius, 0, height * 0.38, 8, color, bias * 0.92)
  pushTapered(positions, colors, at, radius, radius * 0.86, height * 0.38, height * 0.74, 8, color, bias)
  pushTapered(positions, colors, at, radius * 0.86, 0, height * 0.74, height, 8, capColor, bias * 1.08)
}

/** 圆冠：`ROUND_CANOPY` 的球逐团画出，色阶与松树同一套 */
function pushRoundCanopy(
  positions: number[],
  colors: number[],
  place: (x: number, y: number, z: number) => Vec3,
  tierColor: (tier: number) => Color,
  capColor: (tier: number) => Color,
): void {
  for (const blob of ROUND_CANOPY) {
    pushBlob(
      positions,
      colors,
      place,
      blob.x,
      blob.y,
      blob.z,
      blob.radius,
      blob.height,
      tierColor(blob.tier),
      capColor(blob.tier),
      blob.bias,
    )
  }
}

/**
 * 一棵树：树干下粗上细、根部略外撇，枝叶一层层往上收小（`TREE_SHAPES[variant]`）。
 *
 * `tone` 决定树冠色阶（0 密林深、1 疏林浅）：各层取 5 档色阶里连续的几档，整体滑一格；
 * `bendX / bendZ` 让树干带一点朝风弯的弧度，整片林子不至于像复制粘贴；
 * `palette` 是当季的 `TREE_SEASON_COLORS`。
 */
function pushTree(
  positions: number[],
  colors: number[],
  tree: TreeItem,
  palette: TreeColors,
): void {
  const { x: ox, z: oz, scale, yaw, tone, bendX, bendZ, variant } = tree
  const cos = Math.cos(yaw)
  const sin = Math.sin(yaw)
  const place = (x: number, y: number, z: number): Vec3 => {
    const bx = x + bendX * y
    const bz = z + bendZ * y
    return [
      ox + (bx * cos - bz * sin) * scale,
      TREE_BASE_Y + y * scale,
      oz + (bx * sin + bz * cos) * scale,
    ]
  }
  // 色阶起点：tone 0 从最深那档起、tone 1 整体浅一档（最多滑到最后一层仍取得到）
  const base = clamp(Math.round(tone), 0, TREE_TIER_COUNT - 4)
  const growth = 0.035 + 0.03 * Math.sin(tree.swayPhase)
  const tierColor = (tier: number): Color =>
    palette.tiers[base + tier]!.clone().lerp(palette.tip, growth + tier * tier * 0.018)
  const cover = Math.max(palette.snow, tree.snow ?? 0)

  // 圆冠树：高干 + 两三团圆球，不走松树的层叠枝叶
  if (variant === 2) {
    pushTapered(positions, colors, place, 0.075, 0.04, 0, 0.46, 6, palette.trunk, 0.9)
    pushRoundCanopy(positions, colors, place, tierColor, (tier) => tierColor(tier).lerp(PALETTE.snow, cover * 0.8))
    return
  }
  pushTapered(positions, colors, place, 0.08, 0.043, 0, 0.45, 6, palette.trunk, 1)
  const shape = TREE_SHAPES[variant] ?? TREE_SHAPES[0]!
  if (tree.cover) {
    const grass = tierColor(2).lerp(PALETTE.snow, cover * 0.6)
    for (const a of [0, 2.5]) {
      const x = Math.cos(a) * shape[0]!.radius * 0.92
      const z = Math.sin(a) * shape[0]!.radius * 0.92
      for (let i = 0; i < 5; i++) {
        const b = a + i * 2.4
        const dx = Math.cos(b)
        const dz = Math.sin(b)
        const tip = place(x + dx * 0.085, 0.12 + 0.04 * Math.sin(b), z + dz * 0.085)
        const left = place(x - dz * 0.035, 0, z + dx * 0.035)
        const right = place(x + dz * 0.035, 0, z - dx * 0.035)
        tri(positions, colors, left, right, tip, grass, 0.8 + i * 0.07, [0, 1, 0])
      }
    }
  }
  shape.forEach((bough, index) => {
    // 每层错开一点相位：缺口不对齐，剪影才不是一圈同心锯齿
    const color = tierColor(bough.tier)
    pushBough(
      positions,
      colors,
      place,
      bough,
      color,
      color.clone().lerp(palette.tip, bough.tier === 3 ? 0.32 : 0.075),
      index * 0.54 + tree.swayPhase * 0.2,
      cover,
    )
  })
}

/** 一批树的几何：本体一份（带树材质要的属性）+ 贴地阴影的位置数组 */
export interface TreeBatch {
  readonly geometry: BufferGeometry
  readonly shadowPositions: number[]
  /** 画了哪几棵树：换季重算「后」那一份色时按它算 */
  readonly items: readonly TreeItem[]
  /** 换季淡入淡出的两份顶点色：`colors` 是当前显示的，`colorsNext` 是「换之后」 */
  readonly colors: Float32BufferAttribute
  readonly colorsNext: Float32BufferAttribute
}

/**
 * 一批树 → 一份能直接挂上树材质的几何。
 *
 * 地图的林子、素材页的样张、营地边的幼树都走这一处：画一棵与画五十棵是同一道循环，
 * 风摆的柔度按顶点高度现算，材质要的属性名也只在这一处写。
 * 两份顶点色建出来时同色；换季由场景把 `colorsNext` 重算成「后」那一份。
 */
export function buildTreeBatch(trees: readonly TreeItem[], palette: TreeColors): TreeBatch {
  const positions: number[] = []
  const colors: number[] = []
  const shadowPositions: number[] = []
  const sway = createTreeSway()
  for (const tree of trees) {
    const firstVertex = positions.length / 3
    pushTree(positions, colors, tree, palette)
    pushTreeSway(sway, positions, firstVertex, {
      scale: tree.scale,
      phase: tree.swayPhase,
      amp: tree.swayAmp,
      rate: tree.swayRate,
    })
    pushTreeShadow(shadowPositions, tree.x, tree.z, SHADOW_LAYER_Y, tree.scale)
  }
  const geometry = new BufferGeometry().setAttribute(
    'position',
    new Float32BufferAttribute(positions, 3),
  )
  const colorsAttribute = new Float32BufferAttribute(colors, 3)
  const colorsNextAttribute = new Float32BufferAttribute(colors, 3)
  geometry.setAttribute('color', colorsAttribute)
  geometry.setAttribute('colorNext', colorsNextAttribute)
  geometry.setAttribute('swayFlex', new Float32BufferAttribute(sway.flex, 1))
  geometry.setAttribute('swayPhase', new Float32BufferAttribute(sway.phase, 1))
  geometry.setAttribute('swayAmp', new Float32BufferAttribute(sway.amp, 1))
  geometry.setAttribute('swayRate', new Float32BufferAttribute(sway.rate, 1))
  return {
    geometry,
    shadowPositions,
    items: trees,
    colors: colorsAttribute,
    colorsNext: colorsNextAttribute,
  }
}

/**
 * 一片树的顶点色：换季重算用。位置由 `pushTree` 一并写出来，这里写到临时数组里丢掉。
 */
export function collectTreeColors(
  trees: readonly TreeItem[],
  palette: TreeColors = TREE_COLORS,
): number[] {
  const positions: number[] = []
  const colors: number[] = []
  for (const tree of trees) pushTree(positions, colors, tree, palette)
  return colors
}

/** 风摆四件套：逐顶点写一份，材质里按顶点算位移 */
interface TreeSway {
  readonly flex: number[]
  readonly phase: number[]
  readonly amp: number[]
  readonly rate: number[]
}

function createTreeSway(): TreeSway {
  return { flex: [], phase: [], amp: [], rate: [] }
}

/**
 * 追一棵树的风摆属性：`from` 是这棵树第一个顶点的序号，写到 positions 尾部为止
 * （刚好是「这次 pushTree 新增的那一段」）。
 *
 * `flex` 0 = 树根不动、1 = 树冠摆到最大，按高度线性插值——同一棵树整体朝一个
 * 方向摇，越靠上摆幅越大；相位 / 幅度 / 频率整棵树共用一份。
 * 对齐 little-hometown 的 `appendSway`，高度上下限用本模型的 `TREE_BASE_Y` / `TREE_TOP_Y`。
 */
function pushTreeSway(
  sway: TreeSway,
  positions: readonly number[],
  from: number,
  tree: { readonly scale: number; readonly phase: number; readonly amp: number; readonly rate: number },
): void {
  const height = TREE_TOP_Y * tree.scale
  for (let vertex = from; vertex < positions.length / 3; vertex++) {
    const y = positions[vertex * 3 + 1]!
    sway.flex.push(clamp01((y - TREE_BASE_Y) / height))
    sway.phase.push(tree.phase)
    sway.amp.push(tree.amp * tree.scale)
    sway.rate.push(tree.rate)
  }
}

/** 树影颜色与透明度（绿暗，压得住草地的暖绿）：地图与素材页共用 */
export const TREE_SHADOW_COLOR = '#35523c'
export const TREE_SHADOW_OPACITY = 0.2

/**
 * 树底软阴影：偏光向的树冠影与贴住树根的接触影。
 * 阴影只有位置，颜色/透明度由材质给。
 *
 * 树冠影比最下层枝叶大一圈；
 * 偏置朝背光侧（光从 -x -z 来），但收得比半径小 —— 影心不该飘到树外面。
 */
function pushTreeShadow(
  positions: number[],
  ox: number,
  oz: number,
  y: number,
  scale: number,
): void {
  pushShadowDisc(positions, ox + 0.06 * scale, oz + 0.045 * scale, y, 0.46 * scale, 12)
  pushShadowDisc(positions, ox, oz, y, 0.19 * scale)
}
