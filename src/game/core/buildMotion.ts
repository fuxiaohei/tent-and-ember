/**
 * 施工动画的时间轴：一根骨在施工进度（0~1，拆场段越过 1）上怎么进场、什么时候退场。
 *
 * 只算姿态（可见性、抬升、缩放、倾斜、揭开线），不碰 three / DOM ——
 * 骨的数据（`BuildBone`）在 `models/buildings/campBuildModel.ts`，
 * 按姿态摆节点是渲染层（`render/assetScene.ts`）的事。
 *
 * 动作口径（对齐真实施工）：立杆插桩是长起来、料与帽是落下来放到地上、
 * 旗是升上去、点火是窜起来、帆布是铺开再沿高度扫上去 ——
 * 落下的都带落地回弹，长条的件落地前还带着倾角、落定时摆正。
 * 建完停一拍，然后按进场**倒序**逐件退场（拆场），拆完正好接下一轮放线。
 */

/** 进场动作：grow 从地面长起来 / fall 落下来放到地上 / lift 从地面升上去 / pop 缩放弹出 / unfurl 铺开再撑起来 */
export type BuildEnterKind = 'grow' | 'fall' | 'lift' | 'pop' | 'unfurl'

/** 一根骨的进场：时间窗都在施工进度轴（0~1）上 */
export interface BuildEnter {
  readonly kind: BuildEnterKind
  /** 起步时刻 */
  readonly at: number
  /** 进场时长 */
  readonly span: number
  /** 退场时刻：被换掉 / 被拆走的件在这之后不画（拆场段的窗在 1 之后） */
  readonly until?: number
  /** 落下的起点高度（世界单位）：fall 用，缺省 `FALL_HEIGHT` */
  readonly drop?: number
  /** 吊货随 lift 升起时，吊索上端固定，下端跟着货物收起。 */
  readonly cable?: { readonly top: number; readonly bottom: number }
  /** 落下时的倾角（弧度）：落地前歪着、落定时摆正 —— 长条的件才给 */
  readonly tilt?: number
  /** 落地回弹的幅度（0~1，缺省 1）：0 是落地即停不回弹 —— 轻的装饰件用，别像重料那样砸一下 */
  readonly settle?: number
  /** 进场锚点（格心坐标）：铺开从哪儿起、弹出绕哪儿缩；没给就是件自己的中心 */
  readonly from?: { readonly x: number; readonly z: number }
  /**
   * 被同一条上升的揭开线裁：'below' 线下才画（帆布）、'above' 线上才画（骨架）。
   * 线的高度由 unfurl 骨的 `reveal` 推进，扫完骨架正好让位给布。
   */
  readonly reveal?: 'below' | 'above'
}

/** 一根骨在某一进度上的姿态 */
export interface BonePose {
  readonly visible: boolean
  /** 落 / 升的高度差（地面长起与弹出是 0） */
  readonly lift: number
  /** 三向缩放（铺开用） */
  readonly scale: number
  /** 竖向缩放（地面长起与落地回弹用） */
  readonly scaleY: number
  /** 落下的倾角（弧度，绕锚点）：落地时归零 */
  readonly tilt: number
  /** 揭开线的高度（0 地面 ~ 1 件顶）：unfurl 推进它，其余动作不裁 */
  readonly reveal: number
}

/** 落下的起点高度（世界单位） */
const FALL_HEIGHT = 0.55
/** 升起的起点深度（世界单位）：升旗从杆腰起步 */
const LIFT_HEIGHT = 0.34
/** 下落段占进场窗的比例：剩下的时间留给落地回弹 */
const FALL_PORTION = 0.62
/** 落地回弹的第一下压多扁 */
const SETTLE_SQUASH = 0.16
/** 铺开的布压在多高（揭开线的 0~1 分数）：铺完从这里开始往上扫 */
const FLAT_REVEAL = 0.08
/** 铺开占进场窗的前四成半，其余时间是往上扫 */
const SPREAD_PORTION = 0.45

const SETTLED: BonePose = { visible: true, lift: 0, scale: 1, scaleY: 1, tilt: 0, reveal: 1 }

/** 落定：前快后慢 */
const easeOut = (u: number): number => 1 - (1 - u) ** 3
/** 下落：越掉越快 */
const easeIn = (u: number): number => u * u
/** 弹出：落定前冲过头一点再收回来 */
const easeBack = (u: number): number => {
  const c1 = 1.2
  return 1 + (c1 + 1) * (u - 1) ** 3 + c1 * (u - 1) ** 2
}

/** 施工进度 0~1 转一根骨的姿态：窗前与退场后不可见，窗内按动作插值，窗后落定 */
export function bonePoseAt(enter: BuildEnter, progress: number): BonePose {
  const started = progress >= enter.at
  const u = !started
    ? 0
    : enter.span > 0
      ? Math.min(1, (progress - enter.at) / enter.span)
      : 1
  // 揭开线只往前走：退场不把线放回去（布拆了，骨架也不重新露出来）
  const reveal =
    enter.kind === 'unfurl' && started && u < 1
      ? u < SPREAD_PORTION
        ? FLAT_REVEAL
        : FLAT_REVEAL + (1 - FLAT_REVEAL) * easeOut((u - SPREAD_PORTION) / (1 - SPREAD_PORTION))
      : started
        ? 1
        : 0
  if (!started || (enter.until !== undefined && progress >= enter.until)) {
    return { visible: false, lift: 0, scale: 1, scaleY: 1, tilt: 0, reveal }
  }
  if (u >= 1) return SETTLED
  switch (enter.kind) {
    case 'grow':
      return { visible: true, lift: 0, scale: 1, scaleY: easeOut(u), tilt: 0, reveal }
    case 'fall': {
      const height = enter.drop ?? FALL_HEIGHT
      if (u < FALL_PORTION) {
        // 越掉越快：从起点高度落到地上，落下的途中倾角慢慢摆正
        const v = u / FALL_PORTION
        const lift = height * (1 - easeIn(v))
        return {
          visible: true,
          lift,
          scale: 1,
          scaleY: 1,
          tilt: (enter.tilt ?? 0) * (lift / height),
          reveal,
        }
      }
      // 落地回弹：压扁 → 弹起一点 → 落定；`settle` 调回弹幅度，轻件调小就柔落不弹
      const v = (u - FALL_PORTION) / (1 - FALL_PORTION)
      const squash = (enter.settle ?? 1) * SETTLE_SQUASH * (1 - v) ** 2 * Math.cos(v * 3 * Math.PI)
      return { visible: true, lift: 0, scale: 1, scaleY: 1 - squash, tilt: 0, reveal }
    }
    case 'lift': {
      const lift = -(1 - easeOut(u)) * LIFT_HEIGHT
      if (!enter.cable || enter.cable.top <= enter.cable.bottom) return { ...SETTLED, lift }
      const { top, bottom } = enter.cable
      const scaleY = 1 - lift / (top - bottom)
      return { ...SETTLED, lift: top * (1 - scaleY), scaleY }
    }
    case 'pop': {
      const scale = easeBack(u)
      return { visible: true, lift: 0, scale, scaleY: scale, tilt: 0, reveal }
    }
    case 'unfurl': {
      // 先铺：摊开的布从锚点往外铺，揭开线压在最低处；再撑：线往上扫，布沿骨架揭开
      if (u < SPREAD_PORTION) {
        return { visible: true, lift: 0, scale: easeOut(u / SPREAD_PORTION), scaleY: 1, tilt: 0, reveal }
      }
      return { visible: true, lift: 0, scale: 1, scaleY: 1, tilt: 0, reveal }
    }
  }
}

/** 施工动画一轮的节奏：建 5.5 秒、停 2.5 秒、再拆 0.75 秒 */
const BUILD_SECONDS = 5.5
const HOLD_SECONDS = 2.5
const TEAR_SECONDS = 0.75

/** 拆场段在进度轴上的宽度：拆场进度按建造的速率越过 1 */
export const TEAR_DOWN = TEAR_SECONDS / BUILD_SECONDS

/** 走过的现实秒转施工进度：建 0~1、停在 1、拆场越过 1，一轮之后从头再来 */
export function buildProgressOf(elapsedSeconds: number): number {
  const t = elapsedSeconds % (BUILD_SECONDS + HOLD_SECONDS + TEAR_SECONDS)
  if (t <= BUILD_SECONDS) return Math.min(1, t / BUILD_SECONDS)
  if (t <= BUILD_SECONDS + HOLD_SECONDS) return 1
  return 1 + (t - BUILD_SECONDS - HOLD_SECONDS) / BUILD_SECONDS
}

/** 给错帧排队的骨：在基准时间窗上往后挪 `offset` */
export function shifted(enter: BuildEnter, offset: number): BuildEnter {
  return offset === 0 ? enter : { ...enter, at: enter.at + offset }
}
