/**
 * 树木几何：从 little-hometown 的 `models/nature/treeModel.ts` 搬入，
 * 只保留单棵树的本体（雪盖、按格区间那些玩法层的东西这里不需要）；
 * 风摆只在这里按高度算好每个顶点的「柔度」，位移交给材质（见 `hexGridScene.ts`）。
 *
 * 树 = 外撇的细树干 + 四层下垂的锯齿枝叶（暗裙边 + 亮尖顶）；
 * 明暗按三角形法线做一次假光照烘进顶点色，不依赖灯光，也不需要法线属性。
 *
 * 对外只有 `buildTreeBatch`：一批树进去，一份能直接挂树材质的几何 + 一份阴影位置出来 ——
 * 整片林子合成一个 geometry，一个 draw call。
 */
import { BufferGeometry, Color, Float32BufferAttribute, Vector3 } from 'three/webgpu'
import { SHADOW_LAYER_Y } from '@src/game/render/layers'

/** 树冠色阶数量：密林偏深、疏林偏浅 */
export const TREE_TIER_COUNT = 5

/** 一棵树用到的颜色 */
export interface TreeColors {
  readonly tiers: readonly Color[]
  readonly trunk: Color
  readonly tip: Color
}

/** 春季树色，取自 little-hometown `models/nature/seasonPalette.ts` 的 spring.tree */
export const TREE_COLORS: TreeColors = {
  tiers: ['#3f6b45', '#4a7b4e', '#568a54', '#63965c', '#6f9f63'].map((hex) => new Color(hex)),
  trunk: new Color('#6b5942'),
  tip: new Color('#a8c983'),
}

/** 树干根部的高度（模型坐标）：树长在地里，这一截不参与风摆 */
const TREE_BASE_Y = 0.03
/** 树冠顶尖的高度（模型坐标）：风摆的柔度按它归一，素材页取景也用它 */
export const TREE_TOP_Y = 1.24

/** 假光照的定向光（与 little-hometown 同一束，已归一化） */
const MODEL_LIGHT = new Vector3(-0.45, 0.85, -0.3).normalize()
/** 环境光下限 / 直射强度：松针的明暗跨度靠这两项定 */
const AMBIENT = 0.62
const DIFFUSE = 0.48

type Vec3 = readonly [number, number, number]

/** 一个三角形：按法线算明暗，三个顶点写同一个颜色 */
function tri(
  positions: number[],
  colors: number[],
  a: Vec3,
  b: Vec3,
  c: Vec3,
  base: Color,
  bias = 1,
): void {
  const e1x = b[0] - a[0]
  const e1y = b[1] - a[1]
  const e1z = b[2] - a[2]
  const e2x = c[0] - a[0]
  const e2y = c[1] - a[1]
  const e2z = c[2] - a[2]
  let nx = e1y * e2z - e1z * e2y
  let ny = e1z * e2x - e1x * e2z
  let nz = e1x * e2y - e1y * e2x
  const length = Math.hypot(nx, ny, nz) || 1
  const light = Math.max(
    0,
    (nx / length) * MODEL_LIGHT.x + (ny / length) * MODEL_LIGHT.y + (nz / length) * MODEL_LIGHT.z,
  )
  const shade = (AMBIENT + DIFFUSE * light) * bias
  positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2])
  for (let vertex = 0; vertex < 3; vertex++) {
    colors.push(base.r * shade, base.g * shade, base.b * shade)
  }
}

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
 * 一层枝叶：锯齿裙边 → 收腰环 → 尖顶。收腰环比直线圆锥更靠里，
 * 剖面是先陡后缓的下垂弧线；裙边比上半截暗一档，读出「背光的下沿 + 受光的上面」。
 */
function pushBough(
  positions: number[],
  colors: number[],
  place: (x: number, y: number, z: number) => Vec3,
  radius: number,
  yBottom: number,
  yTop: number,
  sides: number,
  color: Color,
  shadeBias: number,
  serration: number,
  yJitter: number,
  phase: number,
): void {
  const step = (Math.PI * 2) / sides
  const waistY = yBottom + (yTop - yBottom) * 0.34
  const rim = (i: number): Vec3 => {
    const a = phase + i * step
    const notch = i % 2 === 1
    const wobble = 1 + Math.sin(i * 2.3 + phase * 5.1) * 0.06
    const r = radius * wobble * (notch ? 1 - serration : 1)
    return place(Math.cos(a) * r, notch ? yBottom + yJitter : yBottom, Math.sin(a) * r)
  }
  const waist = (i: number): Vec3 => {
    const a = phase + i * step
    const r = radius * 0.5
    return place(Math.cos(a) * r, waistY, Math.sin(a) * r)
  }
  const apex = place(0, yTop, 0)
  for (let i = 0; i < sides; i++) {
    const r0 = rim(i)
    const r1 = rim(i + 1)
    const w0 = waist(i)
    const w1 = waist(i + 1)
    tri(positions, colors, r0, w0, w1, color, shadeBias * 0.92)
    tri(positions, colors, r0, w1, r1, color, shadeBias * 0.92)
    tri(positions, colors, apex, w1, w0, color, shadeBias * 1.08)
  }
}

/** 一层枝叶的体型：越往上越窄，色阶也越往上越亮 */
interface BoughShape {
  readonly radius: number
  readonly yBottom: number
  readonly yTop: number
  readonly sides: number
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
    { radius: 0.36, yBottom: 0.12, yTop: 0.6, sides: 10, serration: 0.14, jitter: 0.03, tier: 0, bias: 0.9 },
    { radius: 0.3, yBottom: 0.36, yTop: 0.83, sides: 9, serration: 0.14, jitter: 0.036, tier: 1, bias: 0.96 },
    { radius: 0.23, yBottom: 0.58, yTop: 1.04, sides: 7, serration: 0.16, jitter: 0.032, tier: 2, bias: 1.04 },
    { radius: 0.16, yBottom: 0.78, yTop: TREE_TOP_Y, sides: 6, serration: 0.15, jitter: 0.028, tier: 3, bias: 1.1 },
  ],
  [
    { radius: 0.3, yBottom: 0.12, yTop: 0.58, sides: 7, serration: 0.14, jitter: 0.026, tier: 0, bias: 0.92 },
    { radius: 0.22, yBottom: 0.44, yTop: 0.86, sides: 6, serration: 0.15, jitter: 0.026, tier: 2, bias: 1 },
    { radius: 0.15, yBottom: 0.7, yTop: 1.12, sides: 5, serration: 0.14, jitter: 0.024, tier: 3, bias: 1.08 },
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
  bias: number,
): void {
  const at = (x: number, y: number, z: number): Vec3 => place(cx + x, cy + y, cz + z)
  pushTapered(positions, colors, at, radius * 0.62, radius, 0, height * 0.38, 8, color, bias * 0.92)
  pushTapered(positions, colors, at, radius, radius * 0.86, height * 0.38, height * 0.74, 8, color, bias)
  pushTapered(positions, colors, at, radius * 0.86, 0, height * 0.74, height, 8, color, bias * 1.08)
}

/** 圆冠：`ROUND_CANOPY` 的球逐团画出，色阶与松树同一套 */
function pushRoundCanopy(
  positions: number[],
  colors: number[],
  place: (x: number, y: number, z: number) => Vec3,
  tierColor: (tier: number) => Color,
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
      blob.bias,
    )
  }
}

/**
 * 一棵树：树干下粗上细、根部略外撇，枝叶一层层往上收小（`TREE_SHAPES[variant]`）。
 *
 * `tone` 决定树冠色阶（0 密林深、1 疏林浅）：各层取 5 档色阶里连续的几档，整体滑一格；
 * `bendX / bendZ` 让树干带一点朝风弯的弧度，整片林子不至于像复制粘贴；
 * `palette` 缺省是春季色，素材页换季时传当季的 `TREE_SEASON_COLORS`。
 */
function pushTree(
  positions: number[],
  colors: number[],
  ox: number,
  oz: number,
  scale: number,
  yaw: number,
  tone: number,
  bendX: number,
  bendZ: number,
  variant = 0,
  palette: TreeColors = TREE_COLORS,
): void {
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
  const base = Math.max(0, Math.min(TREE_TIER_COUNT - 4, Math.round(tone)))
  // 层间比原模型拉得更开（0.10 → 0.46）：几层枝叶在素材页尺寸上才分得出来
  const tierColor = (tier: number): Color =>
    palette.tiers[base + tier]!.clone().lerp(palette.tip, 0.1 + tier * 0.12)

  // 圆冠树：高干 + 两三团圆球，不走松树的层叠枝叶
  if (variant === 2) {
    pushTapered(positions, colors, place, 0.075, 0.04, 0, 0.46, 6, palette.trunk, 0.9)
    pushRoundCanopy(positions, colors, place, tierColor)
    return
  }
  // 树干一整根锥（不再分两段）：分段接口的顶面在地面以上会露成一块平躺的褐色
  pushTapered(positions, colors, place, 0.085, 0.038, 0, 0.3, 6, palette.trunk, 0.9)
  const shape = TREE_SHAPES[variant] ?? TREE_SHAPES[0]!
  shape.forEach((bough, index) => {
    // 每层错开一点相位：缺口不对齐，剪影才不是一圈同心锯齿
    pushBough(
      positions,
      colors,
      place,
      bough.radius,
      bough.yBottom,
      bough.yTop,
      bough.sides,
      tierColor(bough.tier),
      bough.bias,
      bough.serration,
      bough.jitter,
      yaw + index * 0.4,
    )
  })
}

/**
 * 一棵树要摆起来的那几个数：地图生成的 `TreePlacement` 与建筑旁手摆的树都满足它。
 * 位置以「所占那格的中心」为原点。
 */
export interface TreeItem {
  readonly x: number
  readonly z: number
  readonly scale: number
  readonly yaw: number
  readonly tone: number
  readonly variant: number
  readonly bendX: number
  readonly bendZ: number
  readonly swayPhase: number
  readonly swayAmp: number
  readonly swayRate: number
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
    pushTree(
      positions,
      colors,
      tree.x,
      tree.z,
      tree.scale,
      tree.yaw,
      tree.tone,
      tree.bendX,
      tree.bendZ,
      tree.variant,
      palette,
    )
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
  for (const tree of trees) {
    pushTree(
      positions,
      colors,
      tree.x,
      tree.z,
      tree.scale,
      tree.yaw,
      tree.tone,
      tree.bendX,
      tree.bendZ,
      tree.variant,
      palette,
    )
  }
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
  const height = (TREE_TOP_Y - TREE_BASE_Y) * tree.scale
  for (let vertex = from; vertex < positions.length / 3; vertex++) {
    const y = positions[vertex * 3 + 1]!
    sway.flex.push(Math.max(0, Math.min(1, (y - TREE_BASE_Y) / height)))
    sway.phase.push(tree.phase)
    sway.amp.push(tree.amp * tree.scale)
    sway.rate.push(tree.rate)
  }
}

/** 树影颜色与透明度（little-hometown 的值）：地图与素材页共用 */
export const TREE_SHADOW_COLOR = '#3d5a45'
export const TREE_SHADOW_OPACITY = 0.15

/**
 * 树底软阴影：一层同色圆盘（压在格子面片之上、网格线之下）。
 * 阴影只有位置，颜色/透明度由材质给。
 *
 * 半径按「树冠外圈 0.36」收：比冠幅大一圈（0.46），再大就成一滩水渍；
 * 偏置朝背光侧（光从 -x -z 来），但收得比半径小 —— 影心不该飘到树外面。
 */
function pushTreeShadow(
  positions: number[],
  ox: number,
  oz: number,
  y: number,
  scale: number,
): void {
  // 素材页只留一层圆盘：三角形预算压在原模型的 60%–70%
  const segments = 12
  const radius = 0.46 * scale
  const cx = ox + 0.06 * scale
  const cz = oz + 0.045 * scale
  for (let index = 0; index < segments; index++) {
    const a0 = (index / segments) * Math.PI * 2
    const a1 = ((index + 1) / segments) * Math.PI * 2
    positions.push(cx, y, cz)
    positions.push(cx + Math.cos(a1) * radius, y, cz + Math.sin(a1) * radius)
    positions.push(cx + Math.cos(a0) * radius, y, cz + Math.sin(a0) * radius)
  }
}
