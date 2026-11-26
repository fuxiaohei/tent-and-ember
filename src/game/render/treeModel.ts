/**
 * 树木几何：从 little-hometown 的 `models/nature/treeModel.ts` 搬入，
 * 只保留单棵树的本体（雪盖、按格区间那些玩法层的东西这里不需要）；
 * 风摆只在这里按高度算好每个顶点的「柔度」，位移交给材质（见 `hexGridScene.ts`）。
 *
 * 树 = 外撇的细树干 + 四层下垂的锯齿枝叶（暗裙边 + 亮尖顶）；
 * 明暗按三角形法线做一次假光照烘进顶点色，不依赖灯光，也不需要法线属性。
 * 所有树往同一组数组里推，最后合成一个 geometry —— 整片林子一个 draw call。
 */
import { BufferGeometry, Color, Float32BufferAttribute, Vector3 } from 'three/webgpu'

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
/** 树冠顶尖的高度（模型坐标）：风摆的柔度按它归一 */
const TREE_TOP_Y = 1.24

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
  snow: Color | null = null,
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

  // 雪盖：从裙边往里收一点、略高于裙边起坡到尖顶 ——
  // 冠边还露一道树色、收腰处也留着树色，雪是压在枝上的一层，不是把树刷白
  if (snow !== null) {
    const capRadius = radius * 0.8
    const capY = yBottom + (waistY - yBottom) * 0.45
    const capApex = place(0, yTop + 0.012, 0)
    for (let i = 0; i < sides; i++) {
      const a0 = phase + i * step
      const a1 = phase + (i + 1) * step
      tri(
        positions,
        colors,
        capApex,
        place(Math.cos(a1) * capRadius, capY, Math.sin(a1) * capRadius),
        place(Math.cos(a0) * capRadius, capY, Math.sin(a0) * capRadius),
        snow,
        1.02,
      )
    }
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
 * 两种剪影：老松四层、底盘宽；幼松三层、瘦高（顶也低一截）。
 * 同一片林子里混着长，才不会像同一棵树复制四遍 —— 差别只是数据，画法一套。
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

/** 一棵树的样子：剪影、四季配色、有没有雪 */
export interface TreeOptions {
  /** 剪影：0 老松（四层、底盘宽）→ 1 幼松（三层、瘦高） */
  readonly variant?: number
  /** 四季配色；不传就是春季那套 */
  readonly tint?: TreeColors
  /** 冬雪的颜色：给了才在树冠上层盖一层雪 */
  readonly snow?: Color
}

/**
 * 一棵树：树干下粗上细、根部略外撇，枝叶一层层往上收小（`TREE_SHAPES[variant]`）。
 *
 * `tone` 决定树冠色阶（0 密林深、1 疏林浅）：各层取 5 档色阶里连续的几档，整体滑一格；
 * `bendX / bendZ` 让树干带一点朝风弯的弧度，整片林子不至于像复制粘贴。
 */
export function pushTree(
  positions: number[],
  colors: number[],
  ox: number,
  oz: number,
  scale: number,
  yaw: number,
  tone: number,
  bendX: number,
  bendZ: number,
  options: TreeOptions = {},
): void {
  const variant = options.variant ?? 0
  const tint = options.tint ?? TREE_COLORS
  const snow = options.snow ?? null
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
    tint.tiers[base + tier]!.clone().lerp(tint.tip, 0.1 + tier * 0.12)

  // 树干一整根锥（不再分两段）：分段接口的顶面在地面以上会露成一块平躺的褐色
  pushTapered(positions, colors, place, 0.085, 0.038, 0, 0.3, 6, tint.trunk, 0.9)
  const shape = TREE_SHAPES[variant] ?? TREE_SHAPES[0]!
  shape.forEach((bough, index) => {
    // 最下面那一层不挂雪：雪积在冠上，也省下三成的雪三角形
    const boughSnow = snow !== null && index > 0 ? snow : null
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
      boughSnow,
    )
  })
}

/** 风摆四件套：逐顶点写一份，材质里按顶点算位移 */
export interface TreeSway {
  readonly flex: number[]
  readonly phase: number[]
  readonly amp: number[]
  readonly rate: number[]
}

export function createTreeSway(): TreeSway {
  return { flex: [], phase: [], amp: [], rate: [] }
}

/**
 * 给一份几何挂上树材质的协议：两套顶点色（`color` / `colorNext`）与风摆四件套。
 *
 * 地图的树与素材页的树都走这一处 —— 属性名改一次就全改，
 * 不会出现「几何挂了 swayFlex、材质却读 swayFlexX」这种瞎查半天的事。
 */
export function withTreeProtocol(
  geometry: BufferGeometry,
  colors: ArrayLike<number>,
  sway: TreeSway,
): BufferGeometry {
  const color = new Float32BufferAttribute(colors, 3)
  geometry.setAttribute('color', color)
  // 不换季的时候两套色相同，混出来就是原色
  geometry.setAttribute('colorNext', color)
  geometry.setAttribute('swayFlex', new Float32BufferAttribute(sway.flex, 1))
  geometry.setAttribute('swayPhase', new Float32BufferAttribute(sway.phase, 1))
  geometry.setAttribute('swayAmp', new Float32BufferAttribute(sway.amp, 1))
  geometry.setAttribute('swayRate', new Float32BufferAttribute(sway.rate, 1))
  return geometry
}

/**
 * 追一棵树的风摆属性：`from` 是这棵树第一个顶点的序号，写到 positions 尾部为止
 * （刚好是「这次 pushTree 新增的那一段」）。
 *
 * `flex` 0 = 树根不动、1 = 树冠摆到最大，按高度线性插值——同一棵树整体朝一个
 * 方向摇，越靠上摆幅越大；相位 / 幅度 / 频率整棵树共用一份。
 * 对齐 little-hometown 的 `appendSway`，高度上下限用本模型的 `TREE_BASE_Y` / `TREE_TOP_Y`。
 */
export function pushTreeSway(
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

/** 树影颜色与透明度（little-hometown 的值）：三层圆盘叠出软边；地图与素材页共用 */
export const TREE_SHADOW_COLOR = '#3d5a45'
export const TREE_SHADOW_OPACITY = 0.15

/**
 * 树底软阴影：三层同色圆盘叠出边缘渐隐的效果（压在格子面片之上、网格线之下）。
 * 阴影只有位置，颜色/透明度由材质给。
 *
 * 半径按「树冠外圈 0.36」收：最外一层只比冠幅大一圈（0.46），再大就成一滩水渍；
 * 偏置朝背光侧（光从 -x -z 来），但收得比半径小 —— 影心不该飘到树外面。
 */
export function pushTreeShadow(
  positions: number[],
  ox: number,
  oz: number,
  y: number,
  scale: number,
): void {
  // 素材页只留一层圆盘：三角形预算压在原模型的 60%–70%
  const segments = 12
  for (const radius of [0.46].map((r) => r * scale)) {
    for (let index = 0; index < segments; index++) {
      const a0 = (index / segments) * Math.PI * 2
      const a1 = ((index + 1) / segments) * Math.PI * 2
      const cx = ox + 0.06 * scale
      const cz = oz + 0.045 * scale
      positions.push(cx, y, cz)
      positions.push(cx + Math.cos(a1) * radius, y, cz + Math.sin(a1) * radius)
      positions.push(cx + Math.cos(a0) * radius, y, cz + Math.sin(a0) * radius)
    }
  }
}
