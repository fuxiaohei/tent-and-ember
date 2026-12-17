/**
 * 地基：所有建筑共用的**最早一阶段** —— 一块夯平的地、开好的基槽、一圈放线桩与绳、四角压着的定位石。
 *
 * 它不属于哪一座建筑：营地、伐木场、采石场、种植园都从这一块地开始（渔场落在水上，
 * 地基是它自己的木台，见 `fisheryFoundationModel.ts`），所以这里不画帐篷、不画围栏、
 * 不画任何一座自己的家当 —— 那是各自「建造中」那一态才有的。
 * 它也不按 3,000 三角形的口径做：最早的一步本来就没几件东西，画面越干净越像「还没开工」。
 *
 * 四件东西，每件都对应一件具体的事：
 * - **夯土场地**：先得把这块地踩平，房子才有地方起；
 * - **基槽**：沿着场地边缘挖下去的一道沟，墙脚落在这道沟里；
 * - **放线桩 + 绳**：桩钉在场地边上、绳拉一圈 —— 这是「照图放线」，最早期的那条线；
 * - **四角定位石**：四角各压一块石头，定住方向；也是场上唯一几件「搬过来了」的东西。
 *
 * 不要什么：火、旗、帐篷、材料堆、工具、脚印。夜里全暗（`stages` 只有建造这一态，pill 里不出现切换）。
 *
 * 与其它建筑同一套做法：明暗按三角形法线做一次假光照烘进顶点色，不依赖灯光。
 * 只产出两份几何 —— 本体与阴影。
 */
import { BufferGeometry, Color } from 'three/webgpu'
import { quadSide, tri } from '@src/game/models/kit/light'
import { BASE_Y, PATCH_Y, PALETTE } from '@src/game/models/kit/palette'
import {
  pushBeam,
  pushCone,
  pushLog,
  pushPebble,
  pushPlaneDisc,
  pushRingBand,
} from '@src/game/models/kit/primitives'
import { pushSoftShadow } from '@src/game/models/kit/shadow'
import {
  TAU,
  buildingGeometryOf,
  localFrame,
  polarPoint,
  wobble,
  type Vec3,
} from '@src/game/models/kit/geometry'
import { FOUNDATION } from '@src/game/models/buildings/foundationStyle'

const C = PALETTE



/** 夯实的土：比营地的泥地（`C.dirt`）深一档；基槽与挖出来的土堆是挖开的新土，再深一档 */
const EARTH = new Color('#c2a578')
const EARTH_DUG = new Color('#9a7b53')
/** 刚翻上来的湿土：比基槽还深一点，土堆跟场地才分得开 */
const EARTH_FRESH = new Color('#8a6a43')

/** 场地边上的一点：`radius` 按十二边、带一点手工抖动的半径 */
function padPoint(radius: number, index: number, y: number, seed: number): Vec3 {
  const angle = (index / FOUNDATION.sides) * TAU
  const wob = 1 + (wobble(index % FOUNDATION.sides, seed) - 0.5) * 0.02
  return polarPoint(0, 0, radius * wob, angle, y)
}

/** 场地的高度：压在草地上一点点，不跟草面打架 */
const PAD_Y = PATCH_Y + 0.001

/**
 * 场地与基槽：一块十二边的夯土场地，沿边缘挖下去一道沟（墙脚就落在这道沟里）。
 * 沟是平着挖的 —— 做个抬高的台子好看，但沟会被台沿挡住，只从远侧看得见；平的才四面都看得到。
 */
function pushPad(positions: number[], colors: number[]): void {
  const { radius, sides, trenchOuter, trenchWidth } = FOUNDATION
  const rOuter = radius - trenchOuter
  const rInner = rOuter - trenchWidth
  const ring = (r: number, index: number): Vec3 => padPoint(r, index, PAD_Y, 3)

  /** 朝上的水平环带：内圈 → 外圈（两块三角形拼一个环段） */
  const band = (inner: number, outer: number, base: Color, bias: number): void => {
    for (let index = 0; index < sides; index++) {
      const next = index + 1
      tri(positions, colors, ring(inner, index), ring(outer, next), ring(outer, index), base, bias, [0, 1, 0])
      tri(positions, colors, ring(inner, index), ring(inner, next), ring(outer, next), base, bias, [0, 1, 0])
    }
  }

  // 夯实的场地：从格心铺到沟的内沿
  for (let index = 0; index < sides; index++) {
    tri(
      positions,
      colors,
      [0, PAD_Y, 0],
      ring(rInner, index + 1),
      ring(rInner, index),
      EARTH,
      index % 2 === 0 ? 1 : 0.985,
      [0, 1, 0],
    )
  }
  // 基槽：挖开的新土（深一档），槽外再留一窄条场地收口
  band(rInner, rOuter, EARTH_DUG, 0.9)
  band(rOuter, radius, EARTH, 1.02)

  // 夯痕：绕着场心压出来的两道浅印 —— 地是一圈一圈夯实的，不是一块抹平的色板
  for (const [tampRadius, width] of [
    [0.2, 0.012],
    [0.33, 0.014],
  ] as const) {
    pushRingBand(positions, colors, 0, 0, tampRadius - width / 2, tampRadius + width / 2, PAD_Y, sides, EARTH, 0.955)
  }
}

/**
 * 放线桩：一圈削细的矮桩，桩间拉一道绳。
 *
 * 桩头刷一段赤陶 —— 工地上的桩都刷了记号才看得见（**这座建筑唯一的点缀色，只给这一处**），
 * 桩往场地里侧歪一点点：手钉的桩不会笔直。
 */
function pushLayoutStakes(positions: number[], colors: number[]): void {
  const { stakes, stakeRing, stakeHeight, stringY } = FOUNDATION
  const ring = stakeRing
  const at = (index: number): Vec3 =>
    polarPoint(0, 0, ring, (index / stakes) * TAU + 0.12, 0)

  for (let index = 0; index < stakes; index++) {
    const [x, , z] = at(index)
    // 跟着场地边歪一点，桩头略朝里
    const lean = (wobble(index, 9) - 0.5) * 0.02
    const height = stakeHeight + (wobble(index, 3) - 0.5) * 0.018
    const topX = x - x * lean * 2
    const topZ = z - z * lean * 2
    pushBeam(
      positions,
      colors,
      [x, BASE_Y - 0.01, z],
      [topX, BASE_Y + height, topZ],
      0.011,
      index % 2 === 0 ? C.wood : C.woodLight,
      8,
      C.endGrain,
    )
    // 桩头刷的一段赤陶记号：高出绳一截，放线的时候一眼看得见
    const bandBottom = BASE_Y + height - 0.038
    const bandTop = BASE_Y + height - 0.012
    pushBeam(
      positions,
      colors,
      [x - x * lean * 2 * 0.72, bandBottom, z - z * lean * 2 * 0.72],
      [x - x * lean * 2 * 0.9, bandTop, z - z * lean * 2 * 0.9],
      0.0115,
      C.band,
      8,
    )
    // 桩顶削圆：木桩是削过的，不是锯断的
    pushCone(positions, colors, topX, topZ, 0.012, BASE_Y + height - 0.002, 0.015, 8, C.woodLight)
  }

  // 放线绳：桩与桩之间拉一道细绳，绳心比桩头低一截（绳是挂在桩腰上的）
  for (let index = 0; index < stakes; index++) {
    const [ax, , az] = at(index)
    const [bx, , bz] = at(index + 1)
    pushBeam(positions, colors, [ax, BASE_Y + stringY, az], [bx, BASE_Y + stringY, bz], 0.006, C.rope, 6)
  }
}

/**
 * 四块定位石：压在场地四角（斜对角上），定住方向 —— 也是两道路基线拉出来要扣住的两头。
 */
function pushCornerStones(positions: number[], colors: number[]): void {
  const { stones, stoneRing, stoneSize } = FOUNDATION
  for (let index = 0; index < stones; index++) {
    const angle = (index / stones) * TAU + Math.PI / 4
    const [x, , z] = polarPoint(0, 0, stoneRing, angle, 0)
    const size = stoneSize * (0.9 + wobble(index, 21) * 0.25)
    pushPebble(positions, colors, x, z, size, size * 0.8, index % 2 === 0 ? C.stone : C.stoneDark, PAD_Y + 0.002)
    // 旁边再压一块小的：定位石是一对，不是随便搁一颗
    const side = angle + (index % 2 === 0 ? 0.24 : -0.24)
    const [sideX, , sideZ] = polarPoint(0, 0, stoneRing + 0.075, side, 0)
    pushPebble(
      positions,
      colors,
      sideX,
      sideZ,
      size * 0.52,
      size * 0.42,
      C.stoneDark,
      PAD_Y + 0.002,
    )
  }

  // 两道路基线：对角两两扣在定位石上，交叉在场地中心 —— 这是「照线起墙」的那两条线
  for (let index = 0; index < 2; index++) {
    const from = (index / stones) * TAU + Math.PI / 4
    const to = from + Math.PI
    pushBeam(
      positions,
      colors,
      polarPoint(0, 0, stoneRing, from, PAD_Y + 0.006),
      polarPoint(0, 0, stoneRing, to, PAD_Y + 0.006),
      0.0045,
      C.rope,
      5,
    )
  }

  // 场心桩：两根道基线在这一点上扣住 —— 桩头同样刷一段赤陶
  const pegHeight = 0.095
  pushBeam(
    positions,
    colors,
    [0, PAD_Y, 0],
    [0, PAD_Y + pegHeight, 0],
    0.014,
    C.wood,
    8,
    C.endGrain,
  )
  pushBeam(positions, colors, [0, PAD_Y + pegHeight - 0.036, 0], [0, PAD_Y + pegHeight - 0.012, 0], 0.0145, C.band, 8)
  pushCone(positions, colors, 0, 0, 0.014, PAD_Y + pegHeight - 0.002, 0.016, 8, C.woodLight)
}

/**
 * 挖出来的土堆：基槽里挖上来的土就手堆在场地边上，堆尖上还搁着几块土坷垃。
 * 它跟基槽是一件事的两半 —— 有沟就该有这堆土，不然沟像是画上去的。
 */
function pushSoilPile(positions: number[], colors: number[]): void {
  const { x, z, radius, height } = FOUNDATION.soilPile
  const sides = 10
  /** 堆的一圈：底最宽、越往上收得越快，顶不是尖的，是塌下来的一点 */
  const levels = [
    { t: 0, scale: 1 },
    { t: 0.3, scale: 0.9 },
    { t: 0.62, scale: 0.62 },
    { t: 0.88, scale: 0.34 },
  ] as const
  const point = (level: number, index: number): Vec3 => {
    const { t, scale } = levels[level]!
    const angle = (index / sides) * TAU + 0.2
    const wob = 0.86 + wobble((index % sides) + level * 7, 31) * 0.3
    return polarPoint(x, z, radius * scale * wob, angle, PAD_Y + height * t)
  }
  for (let level = 0; level < levels.length - 1; level++) {
    for (let index = 0; index < sides; index++) {
      const angle = ((index + 0.5) / sides) * TAU
      quadSide(
        positions,
        colors,
        point(level, index),
        point(level, index + 1),
        point(level + 1, index + 1),
        point(level + 1, index),
        EARTH_FRESH,
        level === 0 ? 0.94 : 1,
        [Math.cos(angle), 0.7, Math.sin(angle)],
      )
    }
  }
  // 堆顶：塌下来的一小片，不是一根尖
  const capY = PAD_Y + height * 0.92
  const capRadius = radius * 0.34
  pushPlaneDisc(positions, colors, [x, capY, z], [0, 1, 0], capRadius, sides, EARTH_FRESH)

  // 拍在堆边与堆顶的土坷垃：土是散的，不是一团橡皮泥
  for (const [dx, dz, size, lift] of [
    [-0.16, 0.04, 0.034, 0],
    [0.13, 0.12, 0.027, 0],
    [0.06, -0.15, 0.023, 0],
    [-0.03, 0.02, 0.026, 0.062],
    [0.05, -0.03, 0.022, 0.07],
  ] as const) {
    pushPebble(positions, colors, x + dx, z + dz, size, size * 0.7, EARTH_FRESH, PAD_Y + 0.002 + lift)
  }
}

/**
 * 备好的木料：一垛削好的方木（两层，各两根），底下垫两根横木。
 *
 * 与伐木场的原木堆分开读：那边是带树皮的圆木、年轮与木节，是「砍下来的树」；
 * 这边是削过棱的料、端头锯得平，是「运到工地、等着往上砌」的东西。
 */
function pushTimber(positions: number[], colors: number[]): void {
  const { x, z, yaw } = FOUNDATION.timber
  const place = localFrame(x, z, yaw)

  // 垫木：两根横木把整垛垫起来，木头不直接泡在地上
  for (const u of [-0.09, 0.09]) {
    pushBeam(
      positions,
      colors,
      [place(u, -0.13)[0], PAD_Y + 0.024, place(u, -0.13)[1]],
      [place(u, 0.13)[0], PAD_Y + 0.024, place(u, 0.13)[1]],
      0.021,
      C.woodDark,
      8,
      C.endGrain,
    )
  }

  // 两层：底下一层两根、上面一层两根，错开半根 —— 码的是料，不是砖
  const layers = [
    { y: PAD_Y + 0.056, spread: 0.05, count: 3 },
    { y: PAD_Y + 0.1, spread: 0.032, count: 2 },
  ] as const
  let seed = 0
  for (const layer of layers) {
    const offset = ((layer.count - 1) * layer.spread) / 2
    for (let index = 0; index < layer.count; index++) {
      seed += 1
      const v = index * layer.spread - offset
      const length = 0.26 + wobble(seed, 47) * 0.03
      const shift = (wobble(seed, 53) - 0.5) * 0.03
      const [fromX, fromZ] = place(shift - length / 2, v)
      const [toX, toZ] = place(shift + length / 2, v)
      const lift = layer.y + (wobble(seed, 59) - 0.5) * 0.004
      pushLog(
        positions,
        colors,
        [fromX, lift, fromZ],
        [toX, lift, toZ],
        0.026,
        8,
        C.woodLight,
      )
    }
  }
}

/**
 * 一捆放线用的麻绳：四圈绳盘在场地里，中间甩出一道绳头 —— 放线放完了，绳就搁在这儿。
 * 只用扁环画（不拿圆柱绕圈），一团绳不该比场地本身还费面数。
 */
function pushRopeCoil(positions: number[], colors: number[]): void {
  const { x, z } = FOUNDATION.ropeCoil
  const sides = 9
  for (const [radius, lift] of [
    [0.072, 0],
    [0.062, 0.009],
    [0.052, 0.018],
    [0.042, 0.027],
  ] as const) {
    // 每一圈盘得错开一点，四圈看下去才是一团绳，不是四个同心圆
    pushRingBand(positions, colors, x, z, radius - 0.009, radius, PAD_Y + 0.006 + lift, sides, C.rope)
  }

  // 绳头：从盘里甩出来的一截，压在地上 —— 认得出这是「一捆绳」，不是一只圈
  pushBeam(
    positions,
    colors,
    [x + 0.03, PAD_Y + 0.008, z - 0.02],
    [x + 0.11, PAD_Y + 0.006, z - 0.07],
    0.0055,
    C.rope,
    5,
  )
}

/** 地基整体的贴地阴影：四角定位石、土堆、木料各一片 */
function pushFoundationShadow(positions: number[]): void {
  pushSoftShadow(positions, [
    ...Array.from({ length: FOUNDATION.stones }, (_, index) => {
      const angle = (index / FOUNDATION.stones) * TAU + Math.PI / 4
      return {
        x: Math.cos(angle) * FOUNDATION.stoneRing,
        z: Math.sin(angle) * FOUNDATION.stoneRing,
        radius: 0.2,
      }
    }),
    { x: FOUNDATION.soilPile.x, z: FOUNDATION.soilPile.z, radius: 0.36 },
    { x: FOUNDATION.timber.x, z: FOUNDATION.timber.z, radius: 0.4 },
  ])
}

/**
 * 地基分步（素材页施工动画用）：先放线桩与绳，再夯土场坪与基槽，最后摆定位石、土堆、木料、绳圈。
 * 三步合起来就是一块地基；阴影只有整体那一份。
 */
export interface FoundationStages {
  /** 放线桩与绳 */
  readonly layout: BufferGeometry
  /** 夯土场地 + 基槽 */
  readonly pad: BufferGeometry
  /** 四角定位石 + 土堆 + 木料 + 绳圈 */
  readonly kit: BufferGeometry
  /** 整体的贴地阴影 */
  readonly shadow: BufferGeometry
}

export function buildFoundationStages(): FoundationStages {
  const layoutPositions: number[] = []
  const layoutColors: number[] = []
  pushLayoutStakes(layoutPositions, layoutColors)

  const padPositions: number[] = []
  const padColors: number[] = []
  pushPad(padPositions, padColors)

  const kitPositions: number[] = []
  const kitColors: number[] = []
  pushCornerStones(kitPositions, kitColors)
  pushSoilPile(kitPositions, kitColors)
  pushTimber(kitPositions, kitColors)
  pushRopeCoil(kitPositions, kitColors)

  const shadowPositions: number[] = []
  pushFoundationShadow(shadowPositions)

  return {
    layout: buildingGeometryOf(layoutPositions, layoutColors, 'foundation-layout', []),
    pad: buildingGeometryOf(padPositions, padColors, 'foundation-pad', []),
    kit: buildingGeometryOf(kitPositions, kitColors, 'foundation-kit', []),
    shadow: buildingGeometryOf(shadowPositions, [], 'foundation-shadow'),
  }
}

export interface FoundationGeometry {
  /** 场地 + 基槽 + 放线桩与绳 + 四角定位石 + 土堆 + 木料：一份静态几何 */
  readonly body: BufferGeometry
  /** 贴地阴影（只有位置，颜色由材质给） */
  readonly shadow: BufferGeometry
}

/** 铺一块地基：两份几何，位置都以格心为原点 */
export function buildFoundationGeometry(): FoundationGeometry {
  const bodyPositions: number[] = []
  const bodyColors: number[] = []
  pushPad(bodyPositions, bodyColors)
  pushLayoutStakes(bodyPositions, bodyColors)
  pushCornerStones(bodyPositions, bodyColors)
  pushSoilPile(bodyPositions, bodyColors)
  pushTimber(bodyPositions, bodyColors)
  pushRopeCoil(bodyPositions, bodyColors)

  const shadowPositions: number[] = []
  pushFoundationShadow(shadowPositions)

  return {
    // 地基不吹风：柔度全 0，但属性留着，好跟建成态共用同一份风摆材质
    body: buildingGeometryOf(bodyPositions, bodyColors, 'foundation-body', []),
    shadow: buildingGeometryOf(shadowPositions, [], 'foundation-shadow'),
  }
}
