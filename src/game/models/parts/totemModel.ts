/**
 * 图腾柱：一根短木桩顶一副带角的兽骨，脚下压一圈石头 —— 营地地界的记号，不是主角。
 *
 * 全部尺寸都由 `height`（地面到角尖）按份数算：改一个数整根跟着长，比例不乱。
 * 骨头只用帆布那三档奶白加一档深骨色：颅骨最亮（`trim`）、吻部深一档（`canvasDeep`）、
 * 角再深一档（`boneDeep`）—— 跟帐篷同色系但逐档压深，压在帐篷前面也分得出哪根是角。
 * 眼窝是门洞那档深棕。
 *
 * 建造中的那一态只有桩与压脚石（`pushTotemRough`）：桩立齐了，骨头还没挂。
 *
 * 与营地其余构件同一套做法：明暗按三角形法线做一次假光照烘进顶点色，不依赖灯光；
 * 只往调用方给的数组里推，不建几何、不含材质。
 */
import { BASE_Y, PALETTE } from '@src/game/models/kit/palette'
import { pushBeam, pushPlaneDisc, pushStoneFoot } from '@src/game/models/kit/primitives'
import { localFrame, type Vec3 } from '@src/game/models/kit/geometry'

const C = PALETTE

/** 图腾柱的占位与体量 */
export interface TotemShape {
  readonly x: number
  readonly z: number
  /** 地面到角尖的高度：粗细、角展、眼窝位置都按它取份 */
  readonly height: number
  /** 骨头脸朝哪儿（绕 y 轴）：与帐篷门同一侧才算对着营地正面 */
  readonly yaw: number
}

/**
 * 桩：到全高的 0.48，半径占全高的 5%。
 * 下面这些份数都是「屏幕上看得见」定的：柱与角细到三四个像素就没了，
 * 宁可不写实也要把剪影留住 —— 兽骨读得出靠的是那对角与两个黑眼窝。
 */
const POST = { top: 0.48, radius: 0.05, binding: 0.06 } as const
/** 颅骨：窄一点的一块六棱，往后仰一点 —— 比角窄才能看出角是从两侧长出来的 */
const SKULL = { from: 0.44, top: 0.68, radius: 0.075, lean: 0.06 } as const
/** 吻部：比颅骨深两档，从前面探出去、梢头低 —— 拉长下探才读得出「兽」 */
const MUZZLE = { y: 0.5, out: 0.055, tipY: 0.38, tipOut: 0.16, radius: 0.04 } as const
/**
 * 角：三段接起来 —— 先从颅骨两侧朝外探，再往上收，梢头更细。
 * 整副骨头（角尖到角尖）只及帐篷幅面的三分之一：它是地界的记号，不是第二主角。
 */
const HORN = {
  rootY: 0.62,
  rootOut: 0.06,
  elbow1Y: 0.7,
  elbow1Out: 0.13,
  elbow2Y: 0.8,
  elbow2Out: 0.185,
  tipY: 0.93,
  tipOut: 0.21,
  rootRadius: 0.038,
  midRadius: 0.026,
  tipRadius: 0.015,
} as const
/** 眼窝：两枚深棕圆牌贴在颅骨前面 —— 隔三个屏幕宽也读得出「这是个头骨」 */
const EYE = { y: 0.58, off: 0.04, out: 0.075, radius: 0.034 } as const

/** 脚下压的那圈石头：桩立起来就该有，两种状态共用；几笔就够，不撒一圈 */
export function pushTotemFoot(positions: number[], colors: number[], shape: TotemShape): void {
  const h = shape.height
  pushStoneFoot(positions, colors, shape.x, shape.z, h * 0.22, h * 0.05, 5, 0.4)
}

/** 桩身（到 `top` 那一段）：建成态与建造态只差上面有没有骨头 */
function pushPost(positions: number[], colors: number[], shape: TotemShape, top: number): void {
  const h = shape.height
  pushBeam(
    positions,
    colors,
    [shape.x, BASE_Y, shape.z],
    [shape.x, BASE_Y + h * top, shape.z],
    POST.radius * h,
    C.wood,
    6,
  )
}

/** 挂骨头的那道绑绳：一圈比桩粗一点的深木 */
function pushBinding(positions: number[], colors: number[], shape: TotemShape): void {
  const h = shape.height
  pushBeam(
    positions,
    colors,
    [shape.x, BASE_Y + POST.top * h - 0.03 * h, shape.z],
    [shape.x, BASE_Y + POST.top * h + 0.03 * h, shape.z],
    POST.binding * h,
    C.woodDark,
    6,
  )
}

/** 兽骨：颅骨 + 吻部 + 一对角 + 两个眼窝 */
function pushSkull(positions: number[], colors: number[], shape: TotemShape): void {
  const h = shape.height
  const place = localFrame(shape.x, shape.z, shape.yaw)
  /** 柱身局部坐标 (lx, lz) 高 `y`（全高的几成）处的一点 */
  const at = (lx: number, y: number, lz: number): Vec3 => {
    const [x, z] = place(lx * h, lz * h)
    return [x, BASE_Y + y * h, z]
  }
  const front = at(0, 0, 1)
  const origin = at(0, 0, 0)
  const normal: Vec3 = [front[0] - origin[0], 0, front[2] - origin[2]]

  // 颅骨：六棱块，往后仰一点；顶上平 —— 角就从这顶上长出来
  pushBeam(
    positions,
    colors,
    at(0, SKULL.from, 0),
    at(0, SKULL.top, -SKULL.lean),
    SKULL.radius * h,
    C.trim,
    6,
    C.canvas,
  )
  // 吻部：比颅骨深两档，从颅骨前下方探出去、梢头低 —— 两块浅白连成一片就没了形状
  pushBeam(
    positions,
    colors,
    at(0, MUZZLE.y, MUZZLE.out),
    at(0, MUZZLE.tipY, MUZZLE.tipOut),
    MUZZLE.radius * h,
    C.canvasDeep,
    5,
  )
  for (const side of [-1, 1] as const) {
    // 角：根粗梢细三段，先朝外再往上收；梢头往后收一点 —— 新月的弯儿靠三段接出来。
    // 角比吻部再压深一档（`boneDeep`），远看骨白也分得出哪根是角
    pushBeam(
      positions,
      colors,
      at(side * HORN.rootOut, HORN.rootY, -0.02),
      at(side * HORN.elbow1Out, HORN.elbow1Y, -0.05),
      HORN.rootRadius * h,
      C.boneDeep,
      5,
    )
    pushBeam(
      positions,
      colors,
      at(side * HORN.elbow1Out, HORN.elbow1Y, -0.05),
      at(side * HORN.elbow2Out, HORN.elbow2Y, -0.07),
      HORN.midRadius * h,
      C.boneDeep,
      5,
    )
    pushBeam(
      positions,
      colors,
      at(side * HORN.elbow2Out, HORN.elbow2Y, -0.07),
      at(side * HORN.tipOut, HORN.tipY, -0.1),
      HORN.tipRadius * h,
      C.boneDeep,
      5,
    )
    pushPlaneDisc(
      positions,
      colors,
      at(side * EYE.off, EYE.y, EYE.out),
      normal,
      EYE.radius * h,
      6,
      C.door,
    )
  }
}

/** 整根图腾柱：压脚石、桩、绑绳、兽骨 */
export function pushTotem(positions: number[], colors: number[], shape: TotemShape): void {
  pushTotemFoot(positions, colors, shape)
  pushPost(positions, colors, shape, POST.top)
  pushBinding(positions, colors, shape)
  pushSkull(positions, colors, shape)
}

/** 还没挂骨头的图腾柱：桩立齐了、压脚石围好了，就等骨头 */
export function pushTotemRough(positions: number[], colors: number[], shape: TotemShape): void {
  pushTotemFoot(positions, colors, shape)
  pushPost(positions, colors, shape, POST.top)
}
