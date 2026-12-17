/**
 * 施工动画的时间轴：一根骨在施工进度（0~1）上怎么进场、什么时候退场。
 *
 * 只算姿态（可见性、抬升、缩放），不碰 three / DOM ——
 * 骨的数据（`BuildBone`）在 `models/buildings/campBuildModel.ts`，
 * 按姿态摆节点是渲染层（`render/assetScene.ts`）的事。
 */

/** 进场动作：grow 从地面长起来 / fall 从空中落下来 / lift 从地面升上去 / pop 缩放弹出 / unfurl 铺开再撑起来 */
export type BuildEnterKind = 'grow' | 'fall' | 'lift' | 'pop' | 'unfurl'

/** 一根骨的进场：时间窗都在施工进度轴（0~1）上 */
export interface BuildEnter {
  readonly kind: BuildEnterKind
  /** 起步时刻 */
  readonly at: number
  /** 进场时长 */
  readonly span: number
  /** 退场时刻：被落成件换掉的工地件在这之后不再画 */
  readonly until?: number
  /** 进场锚点（格心坐标）：铺开从哪儿起、弹出绕哪儿缩；没给就是件自己的中心 */
  readonly from?: { readonly x: number; readonly z: number }
}

/** 一根骨在某一进度上的姿态 */
export interface BonePose {
  readonly visible: boolean
  /** 落 / 升的高度差（地面长起与弹出是 0） */
  readonly lift: number
  /** 三向缩放（弹出用） */
  readonly scale: number
  /** 竖向缩放（地面长起用） */
  readonly scaleY: number
}

/** 落下的起点高度（世界单位） */
const FALL_HEIGHT = 0.55
/** 升起的起点深度（世界单位）：升旗从杆腰起步 */
const LIFT_HEIGHT = 0.34
/** 铺开的布压得多扁（0~1 的竖向缩放） */
const FLAT_SCALE_Y = 0.08
/** 铺开占进场窗的前四成半，其余时间是撑起来 */
const SPREAD_PORTION = 0.45

const SETTLED: BonePose = { visible: true, lift: 0, scale: 1, scaleY: 1 }
const HIDDEN: BonePose = { visible: false, lift: 0, scale: 1, scaleY: 1 }

/** 落定：前快后慢 */
const easeOut = (u: number): number => 1 - (1 - u) ** 3
/** 弹出：落定前冲过头一点再收回来 */
const easeBack = (u: number): number => {
  const c1 = 1.2
  return 1 + (c1 + 1) * (u - 1) ** 3 + c1 * (u - 1) ** 2
}

/** 施工进度 0~1 转一根骨的姿态：窗前与退场后不可见，窗内按动作插值，窗后落定 */
export function bonePoseAt(enter: BuildEnter, progress: number): BonePose {
  if (progress < enter.at) return HIDDEN
  if (enter.until !== undefined && progress >= enter.until) return HIDDEN
  const u = enter.span > 0 ? Math.min(1, (progress - enter.at) / enter.span) : 1
  if (u >= 1) return SETTLED
  switch (enter.kind) {
    case 'grow':
      return { visible: true, lift: 0, scale: 1, scaleY: easeOut(u) }
    case 'fall':
      return { visible: true, lift: (1 - easeOut(u)) * FALL_HEIGHT, scale: 1, scaleY: 1 }
    case 'lift':
      return { visible: true, lift: -(1 - easeOut(u)) * LIFT_HEIGHT, scale: 1, scaleY: 1 }
    case 'pop': {
      const scale = easeBack(u)
      return { visible: true, lift: 0, scale, scaleY: scale }
    }
    case 'unfurl': {
      // 先铺：摊平的布从锚点往外展开；再撑：布沿竖向拉上骨架
      if (u < SPREAD_PORTION) {
        return { visible: true, lift: 0, scale: easeOut(u / SPREAD_PORTION), scaleY: FLAT_SCALE_Y }
      }
      const hoist = easeOut((u - SPREAD_PORTION) / (1 - SPREAD_PORTION))
      return { visible: true, lift: 0, scale: 1, scaleY: FLAT_SCALE_Y + (1 - FLAT_SCALE_Y) * hoist }
    }
  }
}

/** 施工动画一轮的节奏：建 9 秒、停 3 秒再重来 */
const BUILD_SECONDS = 9
const HOLD_SECONDS = 3

/** 走过的现实秒转施工进度 0~1：建完停一会儿，循环重来 */
export function buildProgressOf(elapsedSeconds: number): number {
  const t = elapsedSeconds % (BUILD_SECONDS + HOLD_SECONDS)
  return Math.min(1, t / BUILD_SECONDS)
}
