/**
 * 图腾柱：一根短木桩顶一件雕刻，脚下压一圈石头 —— 营地地界的记号，不是主角。
 *
 * 顶上那件五档：兽骨（带角的羊头骨）/ 面具 / 鸟 / 幡 / 石环。
 * 全部尺寸都由 `height`（地面到顶）按份数算：改一个数整根跟着长，比例不乱。
 * 雕刻只用帆布那三档奶白加一档深骨色（最亮 `trim`、深一档 `canvasDeep`、
 * 再深一档 `boneDeep`）与木色 —— 跟帐篷同色系但逐档压深，压在帐篷前面也分得出主次。
 * 眼窝是门洞那档深棕。
 *
 * 建造中的那一态只有桩与压脚石（`pushTotemRough`）：桩立齐了，顶雕还没挂。
 *
 * 与营地其余构件同一套做法：明暗按三角形法线做一次假光照烘进顶点色，不依赖灯光；
 * 只往调用方给的数组里推，不建几何、不含材质。
 */
import { BASE_Y, PALETTE } from '@src/game/models/kit/palette'
import { pushBeam, pushPebble, pushPlaneDisc, pushStoneFoot } from '@src/game/models/kit/primitives'
import { TAU, localFrame, type Vec3 } from '@src/game/models/kit/geometry'

const C = PALETTE

/** 顶上那件是哪一档：兽骨 / 面具 / 鸟 / 幡 / 石环 */
export type TotemVariant = 'skull' | 'mask' | 'bird' | 'ribbons' | 'ring'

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
 * 桩：到全高的 0.42，半径占全高的 4.5% —— 顶上那件才是主角，桩只是根杆。
 * 下面这些份数都是「屏幕上看得见」定的：柱与角细到三四个像素就没了，
 * 宁可不写实也要把剪影留住 —— 兽骨读得出靠的是那对角与两个黑眼窝。
 */
const POST = { top: 0.42, radius: 0.045, binding: 0.055 } as const
/** 颅骨：宽出桩一倍多，往后仰一点 —— 比角窄才能看出角是从两侧长出来的 */
const SKULL = { from: 0.36, top: 0.72, radius: 0.112, lean: 0.07 } as const
/** 吻部：比颅骨深两档，从前面探出去、梢头低 —— 拉长下探才读得出「兽」 */
const MUZZLE = { y: 0.44, out: 0.08, tipY: 0.3, tipOut: 0.24, radius: 0.06 } as const
/**
 * 角：三段接起来 —— 先从颅骨两侧朝外探，再往上收，梢头更细。
 * 整副骨头比桩宽出一大截，但不越出 `height` —— 它是地界的记号，不是第二主角。
 */
const HORN = {
  rootY: 0.63,
  rootOut: 0.09,
  elbow1Y: 0.75,
  elbow1Out: 0.195,
  elbow2Y: 0.87,
  elbow2Out: 0.28,
  tipY: 0.97,
  tipOut: 0.315,
  rootRadius: 0.055,
  midRadius: 0.038,
  tipRadius: 0.022,
} as const
/** 眼窝：两枚深棕圆牌贴在颅骨前面 —— 隔三个屏幕宽也读得出「这是个头骨」 */
const EYE = { y: 0.58, off: 0.06, out: 0.08, radius: 0.05 } as const

/** 脚下压的那圈石头：桩立起来就该有，两种状态共用；几笔就够，不撒一圈 */
export function pushTotemFoot(positions: number[], colors: number[], shape: TotemShape): void {
  const h = shape.height
  pushStoneFoot(positions, colors, shape.x, shape.z, h * 0.22, h * 0.05, 5, 0.4)
}

/** 柱身局部坐标 (lx, lz) 高 `y`（全高的几成）处的一点 */
function frameOf(shape: TotemShape): (lx: number, y: number, lz: number) => Vec3 {
  const h = shape.height
  const place = localFrame(shape.x, shape.z, shape.yaw)
  return (lx, y, lz) => {
    const [x, z] = place(lx * h, lz * h)
    return [x, BASE_Y + y * h, z]
  }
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
  const at = frameOf(shape)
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

/**
 * 面具：宽脸板 + 横眉 + 两个眼窝 + 一道齿缝嘴 + 顶上一根冠梁。
 * 脸板比颅骨宽一倍，眼窝嘴缝都用深色 —— 远看是一张方脸。
 */
const MASK = {
  face: { from: 0.42, top: 0.82, radius: 0.135, lean: 0.07 },
  brow: { y: 0.72, half: 0.11, out: 0.09, radius: 0.026 },
  eye: { y: 0.64, off: 0.065, out: 0.1, radius: 0.045 },
  mouth: { y: 0.55, half: 0.075, out: 0.118, radius: 0.024 },
  tooth: { y: 0.5, off: 0.035, out: 0.124, radius: 0.013 },
  crown: { y: 0.87, half: 0.17, radius: 0.028 },
} as const

function pushMask(positions: number[], colors: number[], shape: TotemShape): void {
  const h = shape.height
  const at = frameOf(shape)
  const front = at(0, 0, 1)
  const origin = at(0, 0, 0)
  const normal: Vec3 = [front[0] - origin[0], 0, front[2] - origin[2]]
  // 脸板：往后仰一点，顶面亮一档 —— 雕出来的面，不是一块方砖
  pushBeam(
    positions,
    colors,
    at(0, MASK.face.from, 0),
    at(0, MASK.face.top, -MASK.face.lean),
    MASK.face.radius * h,
    C.canvasDeep,
    6,
    C.canvasShade,
  )
  // 横眉与嘴缝：两道深木横在脸前，嘴缝下再吐两颗浅色的齿
  pushBeam(
    positions,
    colors,
    at(-MASK.brow.half, MASK.brow.y, MASK.brow.out),
    at(MASK.brow.half, MASK.brow.y, MASK.brow.out),
    MASK.brow.radius * h,
    C.woodDark,
    5,
  )
  pushBeam(
    positions,
    colors,
    at(-MASK.mouth.half, MASK.mouth.y, MASK.mouth.out),
    at(MASK.mouth.half, MASK.mouth.y, MASK.mouth.out),
    MASK.mouth.radius * h,
    C.door,
    5,
  )
  for (const side of [-1, 1] as const) {
    pushPlaneDisc(
      positions,
      colors,
      at(side * MASK.eye.off, MASK.eye.y, MASK.eye.out),
      normal,
      MASK.eye.radius * h,
      6,
      C.door,
    )
    pushBeam(
      positions,
      colors,
      at(side * MASK.tooth.off, MASK.mouth.y - 0.006, MASK.tooth.out),
      at(side * MASK.tooth.off, MASK.tooth.y, MASK.tooth.out),
      MASK.tooth.radius * h,
      C.trim,
      4,
    )
  }
  // 冠梁：一根横木压住顶面，像戴了顶平顶冠
  pushBeam(
    positions,
    colors,
    at(-MASK.crown.half, MASK.crown.y, 0),
    at(MASK.crown.half, MASK.crown.y, 0),
    MASK.crown.radius * h,
    C.woodDark,
    5,
    C.endGrain,
  )
}

/**
 * 鸟：身子前倾的粗短锥 + 小脑袋 + 探出去的尖喙 + 两片收拢的翅 + 一杆尾羽，
 * 眼睛是两枚小黑圆牌 —— 远看就是一只蹲在桩顶的鸟。
 */
const BIRD = {
  body: { from: 0.42, top: 0.78, out: 0.045, radius: 0.125 },
  head: { from: 0.7, top: 0.92, out: 0.12, radius: 0.082 },
  beak: { y: 0.87, out: 0.19, tipY: 0.76, tipOut: 0.36, radius: 0.03 },
  eye: { y: 0.89, off: 0.05, out: 0.185, radius: 0.024 },
  wing: { y: 0.66, off: 0.08, tipY: 0.46, tipOff: 0.18, tipOut: -0.09, radius: 0.032 },
  tail: { y: 0.54, out: -0.075, tipY: 0.38, tipOut: -0.33, radius: 0.035 },
} as const

function pushBird(positions: number[], colors: number[], shape: TotemShape): void {
  const h = shape.height
  const at = frameOf(shape)
  const front = at(0, 0, 1)
  const origin = at(0, 0, 0)
  const normal: Vec3 = [front[0] - origin[0], 0, front[2] - origin[2]]
  // 身子：最亮的一块，往前倾；脑袋小一号压在前上方
  pushBeam(positions, colors, at(0, BIRD.body.from, 0), at(0, BIRD.body.top, BIRD.body.out), BIRD.body.radius * h, C.trim, 6, C.canvas)
  pushBeam(positions, colors, at(0, BIRD.head.from, BIRD.head.out), at(0, BIRD.head.top, BIRD.head.out * 0.8), BIRD.head.radius * h, C.canvasShade, 6, C.trim)
  // 尖喙：从脑袋前探出去、梢头低
  pushBeam(positions, colors, at(0, BIRD.beak.y, BIRD.beak.out), at(0, BIRD.beak.tipY, BIRD.beak.tipOut), BIRD.beak.radius * h, C.boneDeep, 4)
  for (const side of [-1, 1] as const) {
    // 收拢的翅：斜搭在身侧、梢头往后下方去
    pushBeam(
      positions,
      colors,
      at(side * BIRD.wing.off, BIRD.wing.y, 0.01),
      at(side * BIRD.wing.tipOff, BIRD.wing.tipY, BIRD.wing.tipOut),
      BIRD.wing.radius * h,
      C.canvasDeep,
      4,
    )
    pushPlaneDisc(
      positions,
      colors,
      at(side * BIRD.eye.off, BIRD.eye.y, BIRD.eye.out),
      normal,
      BIRD.eye.radius * h,
      5,
      C.door,
    )
  }
  // 尾羽：一杆从身后下探
  pushBeam(positions, colors, at(0, BIRD.tail.y, BIRD.tail.out), at(0, BIRD.tail.tipY, BIRD.tail.tipOut), BIRD.tail.radius * h, C.canvasDeep, 4)
}

/**
 * 幡：高杆到全高的 0.88，两道绳箍，杆腰垂三条布幡（一条赤陶、一条琥珀、一条素白，长短不一、
 * 梢头略往外飘），顶上一颗绳结 —— 唯一剪影带「软」的一根。
 */
const RIBBONS = {
  post: 0.88,
  bindings: [0.52, 0.8] as const,
  knot: { y: 0.93, radius: 0.065 },
  streams: [
    { off: -0.07, from: 0.76, to: 0.3, tipOff: -0.09, ink: 'flag' },
    { off: 0, from: 0.76, to: 0.2, tipOff: 0.025, ink: 'trim' },
    { off: 0.07, from: 0.76, to: 0.36, tipOff: 0.12, ink: 'pennant' },
  ] as const,
} as const

function pushRibbons(positions: number[], colors: number[], shape: TotemShape): void {
  const h = shape.height
  const at = frameOf(shape)
  for (const y of RIBBONS.bindings) {
    pushBeam(positions, colors, at(0, y - 0.03, 0), at(0, y + 0.03, 0), POST.binding * h, C.woodDark, 6)
  }
  for (const stream of RIBBONS.streams) {
    pushBeam(
      positions,
      colors,
      at(stream.off, stream.from, 0.02),
      at(stream.tipOff, stream.to, 0.03),
      0.034 * h,
      C[stream.ink],
      4,
    )
  }
  pushPebble(positions, colors, shape.x, shape.z, RIBBONS.knot.radius * h, RIBBONS.knot.radius * h * 1.2, C.rope, BASE_Y + RIBBONS.knot.y * h)
}

/**
 * 石环：桩顶立起一圈石环（八段短石接成，深浅石皮交替），环心空着 ——
 * 全场唯一带「洞」的剪影，隔多远都认得出。
 */
const RING = {
  post: 0.5,
  binding: 0.46,
  hoop: { y: 0.75, radius: 0.2, segments: 8, thick: 0.034 },
} as const

function pushRing(positions: number[], colors: number[], shape: TotemShape): void {
  const h = shape.height
  const at = frameOf(shape)
  pushBeam(positions, colors, at(0, RING.binding - 0.03, 0), at(0, RING.binding + 0.03, 0), POST.binding * h, C.woodDark, 6)
  for (let index = 0; index < RING.hoop.segments; index++) {
    const angle = (index / RING.hoop.segments) * TAU
    const next = ((index + 1) / RING.hoop.segments) * TAU
    pushBeam(
      positions,
      colors,
      at(Math.cos(angle) * RING.hoop.radius, RING.hoop.y + Math.sin(angle) * RING.hoop.radius, 0),
      at(Math.cos(next) * RING.hoop.radius, RING.hoop.y + Math.sin(next) * RING.hoop.radius, 0),
      RING.hoop.thick * h,
      index % 2 === 0 ? C.stone : C.stoneDark,
      5,
    )
  }
}

/** 整根图腾柱：压脚石、桩、绑绳、顶雕（`variant` 选哪一档） */
export function pushTotem(
  positions: number[],
  colors: number[],
  shape: TotemShape,
  variant: TotemVariant = 'skull',
): void {
  pushTotemFoot(positions, colors, shape)
  if (variant === 'ribbons') {
    pushPost(positions, colors, shape, RIBBONS.post)
    pushRibbons(positions, colors, shape)
    return
  }
  if (variant === 'ring') {
    pushPost(positions, colors, shape, RING.post)
    pushRing(positions, colors, shape)
    return
  }
  pushPost(positions, colors, shape, POST.top)
  pushBinding(positions, colors, shape)
  if (variant === 'mask') pushMask(positions, colors, shape)
  else if (variant === 'bird') pushBird(positions, colors, shape)
  else pushSkull(positions, colors, shape)
}

/** 还没挂骨头的图腾柱：桩立齐了、压脚石围好了，就等骨头 */
export function pushTotemRough(positions: number[], colors: number[], shape: TotemShape): void {
  pushTotemFoot(positions, colors, shape)
  pushPost(positions, colors, shape, POST.top)
}

/** 图腾柱的顶雕：桩立好之后挂上去的绑绳与兽骨（`pushTotem` 那一档） */
export function pushTotemTop(positions: number[], colors: number[], shape: TotemShape): void {
  pushBinding(positions, colors, shape)
  pushSkull(positions, colors, shape)
}
