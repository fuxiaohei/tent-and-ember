/**
 * 大帐的扩建动画：从建好的两格大营扩成三格大帐的施工骨架（素材页「大帐扩建」样张用）。
 *
 * 起手就是建成的大营 —— 主格营地与东邻附属院，拆旧与新三格同步推进：
 *   ① 拆旧放线：旧木栏横杆先落、桩后拔；旧旗 / 旗杆 / 图腾 / 火堆先撤，附属院的帐、
 *      草堆、货摊、石火塘跟着退场；主帐与附属小松拆掉；新石栏放线、木料送到
 *   ② 立架：石栏桩沿三格外沿一根根插（后线 → 南线 → 东沿短栏 → 西沿短栏）；主帐、
 *      帐院中帐与两顶小圆帐立骨架；门廊立柱、新旗杆、新图腾桩、晾衣绳立桩拉绳
 *   ③ 上件：石栏横杆落下；主格门前景塘与火塘院的泥地、围石、柴垛、坐木、鼓、
 *      晒肉架、柴垛、水桶落位；帐院的长凳、水桶、石塘、散石落位；帆布卷送到各帐脚边
 *   ④ 铺布：主帐、门廊天幕、帐院三顶帐与晾衣绳布条一起铺开，揭开线沿骨架升起
 *   ⑤ 落成：踏石路铺下、杆帽与图腾顶落位、主旗与门廊双幡升起、大篝火点着、小松种下
 *
 * 建完停一拍，拆场把新三格按进场**倒序**收回；最后一根石栏桩拔掉后，旧大营原地长回来
 * —— 循环闭合回到起手的两格大营。
 * 揭开线（`BuildEnter.reveal`）与素材页同一机制：帆布在线下才画、骨架在线上才画。
 *
 * 位置、比例、配色与建成态同一份（`greatCampStyle.ts` / `grandCampStyle.ts` / `campStyle.ts`），
 * 件的画法在各自的模型文件里 —— 这里只排顺序与时间窗。
 */
import type { BuildEnter } from '@src/game/core/buildMotion'
import type { BuildBone } from '@src/game/models/types'
import { flameGeometryOf, pushFlame, pushGlow } from '@src/game/models/parts/fire'
import { BASE_Y, GLOW_Y, PALETTE } from '@src/game/models/kit/palette'
import {
  fenceLinePosts,
  pushFenceLinePost,
  pushFenceLineRails,
} from '@src/game/models/kit/fence'
import { pushBeam, pushCone, pushLog } from '@src/game/models/kit/primitives'
import { buildingGeometryOf, localFrame } from '@src/game/models/kit/geometry'
import {
  skeletonBoneFactory,
  shadowGeometryOf,
  type ShadowSpot,
} from '@src/game/models/buildings/buildSkeletonKit'
import {
  pushFireplace,
  pushFireplaceUnlit,
  pushFireRing,
  pushFirewood,
} from '@src/game/models/buildings/campModel'
import {
  CAMP_TENT,
  FIRE as CAMP_FIRE,
  FLAGPOLE as CAMP_FLAGPOLE,
  TENT as CAMP_TENT_SHAPE,
  TOTEM as CAMP_TOTEM,
} from '@src/game/models/buildings/campStyle'
import {
  BACK_FENCE as GRAND_BACK_FENCE,
  FRONT_FENCE as GRAND_FRONT_FENCE,
  HAY as GRAND_HAY,
  HEARTH2 as GRAND_HEARTH2,
  STALL as GRAND_STALL,
  STUB_FENCE as GRAND_STUB_FENCE,
  TENT2 as GRAND_TENT2,
  TREES as GRAND_TREES,
} from '@src/game/models/buildings/grandCampStyle'
import {
  buildGrandCampGeometry,
  pushHayStack,
  pushHearthLogs,
  pushStallFrame,
  pushStallRoof,
  pushYardPebbles,
} from '@src/game/models/buildings/grandCampModel'
import {
  BACK_FENCE,
  BENCH,
  BONFIRE,
  BUCKET,
  CLOTHESLINE,
  DRUM,
  FIRE_BUCKET,
  FLAGPOLE,
  HEARTH,
  HEARTH_LOGS,
  PENNANTS,
  PORCH,
  RACK,
  SAPLINGS,
  SOUTH_FENCE,
  STONE_FENCE,
  STUB_EAST_FENCE,
  STUB_WEST_FENCE,
  STUMPS,
  TENT,
  TOTEM,
  WING_TREES,
  WOOD_PILE,
  YARD_HEARTH,
  YARD_MINIS,
  YARD_TENT,
  YARD_TREES,
} from '@src/game/models/buildings/greatCampStyle'
import {
  pushBench,
  pushBonfireAsh,
  pushBonfireBed,
  pushBonfireFlame,
  pushBonfireGlow,
  pushBonfireLogs,
  pushBonfireStone,
  pushBucket,
  pushClotheslineCloths,
  pushClotheslineFrame,
  pushDrum,
  pushHoop,
  pushLogPile,
  pushPorchCanopy,
  pushPorchPosts,
  pushPorchRigging,
  pushRack,
  pushStones,
  pushStump,
} from '@src/game/models/buildings/greatCampModel'
import {
  buildFlagGeometry,
  pushFlagpoleBase,
  pushFlagpoleCap,
  type FlagpoleShape,
} from '@src/game/models/parts/flagModel'
import {
  pushCanvasRoll,
  pushTent,
  pushTentFrame,
  pushTentGlow,
  tentRadius,
  tentSwayRanges,
  type TentShape,
  type TentVariant,
} from '@src/game/models/parts/tentModel'
import {
  pushTotem,
  pushTotemRough,
  pushTotemTop,
} from '@src/game/models/parts/totemModel'

const C = PALETTE

/** 起手就在、扩建全程不动的件：窗开在 0、零时长落定 */
const STATIC: BuildEnter = { kind: 'grow', at: 0, span: 0 }
/** 起手就在、开工后拆走的旧大营件：零时长落定，到 `until` 硬切退场 */
const OLD_PRESENT = (until: number): BuildEnter => ({ kind: 'grow', at: 0, span: 0, until })

/** 新栏四条折线与桩位：后线 → 南线 → 东沿短栏 → 西沿短栏 */
const LINES = [BACK_FENCE, SOUTH_FENCE, STUB_EAST_FENCE, STUB_WEST_FENCE] as const
const LINE_POSTS = LINES.map((line) => fenceLinePosts(line))

/** 栏桩、横杆与围石的错帧：一根 / 一排 / 一块隔多久 */
const POST_STAGGER = 0.006
const RAIL_STAGGER = 0.02
const STONE_STAGGER = 0.008
const STUMP_STAGGER = 0.02

/** 新石栏每条的起桩序号 */
let postCursor = 0
const POST_STARTS = LINE_POSTS.map((posts) => {
  const start = postCursor
  postCursor += posts.length
  return start
})

/** 新石栏第 `lineIndex` 条第 `index` 根桩的进场时刻：旧木桩在这个时刻让位 */
const postAt = (lineIndex: number, index: number): number =>
  0.17 + (POST_STARTS[lineIndex]! + index) * POST_STAGGER
/** 新石栏第 `lineIndex` 条横杆落定的时刻：旧木横杆在这个时刻退场 */
const RAIL_AT = 0.45
const RAIL_SPAN = 0.05
const railEnd = (lineIndex: number): number => RAIL_AT + lineIndex * RAIL_STAGGER + RAIL_SPAN

/** 旧后线与东沿短栏和新石栏同一道线：旧桩逐根让给新石桩 */
const OLD_SWAPPED_FENCES = [
  { line: GRAND_BACK_FENCE, stoneLine: 0 },
  { line: GRAND_STUB_FENCE, stoneLine: 2 },
] as const

/** 帆布卷搁在帐篷脚边的角度（弧度）：与工地态同一处 */
const ROLL_MAIN = 0.3
const ROLL_YARD = 0.2
const ROLL_MINI = [0.1, 0.16] as const

/** 帆布卷的落点：铺开的布就从这儿往帐篷的位置展开 */
function rollSpotOf(tent: TentShape, angle: number): { readonly x: number; readonly z: number } {
  const distance = tentRadius(tent, 0) * 1.05 + 0.12
  return {
    x: tent.x + Math.cos(angle) * distance,
    z: tent.z + Math.sin(angle) * distance,
  }
}

const MAIN_ROLL_SPOT = rollSpotOf(TENT, ROLL_MAIN)
const YARD_ROLL_SPOT = rollSpotOf(YARD_TENT, ROLL_YARD)
const MINI_ROLL_SPOTS = YARD_MINIS.map((tent, index) => rollSpotOf(tent, ROLL_MINI[index]!))

/** 修栏的木料码在主格北沿院外：开工送到，落成前清走 */
const KIT_SPOT = { x: -0.35, z: -0.85, yaw: 0.5 } as const

/**
 * 旧大营的件不在开工一把拆走：留到新件接替或占地时才退场 ——
 * 旧主帐留在新帐布里（布扫完退）、旧火留到大篝火点着、旧旗杆 / 图腾在新件起手时让位；
 * 旧附属院家当随火塘院家当落位逐件让位。
 */
const OLD_UNTIL = {
  flag: 0.3,
  pole: 0.3,
  totem: 0.32,
  frontFence: 0.22,
  annexTent: 0.47,
  stall: 0.5,
  hay: 0.52,
  hearth2: 0.54,
  annexTrees: [0.575, 0.6, 0.56],
  mainTent: 0.88,
  fire: 0.935,
  pebbles: 0.88,
} as const

/** 拆场：新三格按进场倒序退场；旧大营在最后一根石栏桩拔掉后长回来 */
const RESTORE_AT = 1.116
const RESTORE_SPAN = 0.015
const TEAR_FIRST = 1.012
const TEAR_LAST = RESTORE_AT - 0.004

/**
 * 时间窗（施工进度 0~1，拆场段越过 1）：五拍之间各留 0.02 空当，一拍一个主意。
 * 拆场段（1 之后）的 `until` 在最后统一按进场倒序分配 —— 建完停一拍，新三格倒序收回，
 * 旧大营在最后长回来，循环正好接回起手的两格大营。
 */
const TIMELINE = {
  // ① 拆旧放线
  layout: { kind: 'grow', at: 0.06, span: 0.05, until: 0.88 },
  kit: { kind: 'fall', at: 0.1, span: 0.05, drop: 0.25, tilt: 0.1, until: 0.9 },
  // ② 立架
  mainFrame: { kind: 'grow', at: 0.25, span: 0.1, reveal: 'above' },
  porchPosts: { kind: 'grow', at: 0.28, span: 0.07 },
  flagpole: { kind: 'grow', at: 0.3, span: 0.07 },
  yardFrame: { kind: 'grow', at: 0.3, span: 0.09, reveal: 'above' },
  totemStake: { kind: 'grow', at: 0.32, span: 0.07 },
  miniFrameA: { kind: 'grow', at: 0.33, span: 0.08, reveal: 'above' },
  miniFrameB: { kind: 'grow', at: 0.35, span: 0.08, reveal: 'above' },
  clotheslineFrame: { kind: 'grow', at: 0.36, span: 0.06 },
  // ③ 上件
  porchRigging: { kind: 'fall', at: 0.46, span: 0.045, drop: 0.2, tilt: 0.1 },
  mainHearth: { kind: 'pop', at: 0.48, span: 0.045 },
  mainHearthLogs: { kind: 'fall', at: 0.5, span: 0.04, drop: 0.15 },
  bonfireBed: { kind: 'pop', at: 0.5, span: 0.04 },
  drum: { kind: 'fall', at: 0.55, span: 0.045, drop: 0.15 },
  rack: { kind: 'fall', at: 0.56, span: 0.045, drop: 0.2, tilt: 0.08 },
  bench: { kind: 'fall', at: 0.57, span: 0.045, drop: 0.15 },
  woodPile: { kind: 'fall', at: 0.575, span: 0.04, drop: 0.15, tilt: 0.08 },
  yardHearth: { kind: 'pop', at: 0.57, span: 0.045 },
  yardLogs: { kind: 'fall', at: 0.59, span: 0.04, drop: 0.15 },
  fireBucket: { kind: 'fall', at: 0.6, span: 0.04, drop: 0.15 },
  yardBucket: { kind: 'fall', at: 0.61, span: 0.04, drop: 0.15 },
  bonfireLogs: { kind: 'fall', at: 0.62, span: 0.045, drop: 0.2, tilt: 0.12 },
  // ④ 铺布（各帐与门廊天幕共用同一条揭开线；帆布卷送到脚边）
  rollMain: { kind: 'fall', at: 0.69, span: 0.04, drop: 0.25, tilt: 0.1, until: 0.81 },
  rollYard: { kind: 'fall', at: 0.695, span: 0.04, drop: 0.25, tilt: 0.1, until: 0.81 },
  rollMiniA: { kind: 'fall', at: 0.7, span: 0.04, drop: 0.25, tilt: 0.1, until: 0.81 },
  rollMiniB: { kind: 'fall', at: 0.705, span: 0.04, drop: 0.25, tilt: 0.1, until: 0.81 },
  tentUnfurl: { kind: 'unfurl', at: 0.71, span: 0.17, reveal: 'below' },
  // ⑤ 落成
  stones: { kind: 'fall', at: 0.9, span: 0.035, drop: 0.15 },
  mainFlag: { kind: 'lift', at: 0.905, span: 0.045 },
  flagpoleCap: { kind: 'fall', at: 0.91, span: 0.035, drop: 0.2 },
  pennantA: { kind: 'lift', at: 0.915, span: 0.04 },
  totemTop: { kind: 'fall', at: 0.92, span: 0.035, drop: 0.2 },
  pennantB: { kind: 'lift', at: 0.925, span: 0.04 },
  wingTrees: { kind: 'grow', at: 0.93, span: 0.045 },
  bonfireFire: { kind: 'pop', at: 0.935, span: 0.045 },
  yardTrees: { kind: 'grow', at: 0.94, span: 0.045 },
} as const satisfies Record<string, BuildEnter>

const boneOf = skeletonBoneFactory('great-camp-build')
const shadowGeometry = (name: string, spots: readonly ShadowSpot[]) =>
  shadowGeometryOf(`great-camp-build-${name}-shadow`, spots)

/** 放线：新石栏折线的转折点各插一根小木桩、桩间拉一道细绳 */
function pushLayoutStakes(positions: number[], colors: number[]): void {
  const pegs = LINES.flatMap((line) => line.points)
  for (const [index, peg] of pegs.entries()) {
    pushBeam(
      positions,
      colors,
      [peg.x, BASE_Y * 0.5, peg.z],
      [peg.x, BASE_Y + 0.14, peg.z],
      0.012,
      index % 2 === 0 ? C.wood : C.woodLight,
      5,
      C.endGrain,
    )
    pushCone(positions, colors, peg.x, peg.z, 0.014, BASE_Y + 0.135, 0.018, 5, C.endGrain)
  }
  for (const line of LINES) {
    for (let index = 0; index < line.points.length - 1; index++) {
      const from = line.points[index]!
      const to = line.points[index + 1]!
      pushBeam(
        positions,
        colors,
        [from.x, BASE_Y + 0.1, from.z],
        [to.x, BASE_Y + 0.1, to.z],
        0.005,
        C.rope,
        4,
      )
    }
  }
}

/** 修栏的木料：三根原木码成两层，搁在主格北沿的院外 */
function pushTimberStack(positions: number[], colors: number[]): void {
  const at = localFrame(KIT_SPOT.x, KIT_SPOT.z, KIT_SPOT.yaw)
  for (const [across, lift] of [
    [-0.055, 0],
    [0.055, 0],
    [0, 0.05],
  ] as const) {
    const [fromX, fromZ] = at(-0.26, across)
    const [toX, toZ] = at(0.26, across)
    pushLog(
      positions,
      colors,
      [fromX, BASE_Y + 0.028 + lift, fromZ],
      [toX, BASE_Y + 0.028 + lift, toZ],
      0.028,
      7,
      across === 0 ? C.bark : C.woodLight,
      false,
    )
  }
}

/** 一顶帐篷的骨架骨：立架阶段长起来，揭开线扫上去时在线上让位 */
function tentFrameBone(
  enter: BuildEnter,
  name: string,
  shape: TentShape,
  shadows: readonly ShadowSpot[],
): BuildBone {
  return boneOf(enter, name, (positions, colors) => pushTentFrame(positions, colors, shape), shadows)
}

/** 一顶帐篷的帆布骨：铺开时从卷布落点撑起来，带上自己的门洞暖光 */
function tentCanvasBone(
  enter: BuildEnter,
  name: string,
  shape: TentShape,
  variant: TentVariant,
  shadows: readonly ShadowSpot[],
  extra?: (positions: number[], colors: number[]) => void,
): BuildBone {
  const positions: number[] = []
  const colors: number[] = []
  const sway = pushTent(positions, colors, shape, variant, CAMP_TENT)
  extra?.(positions, colors)
  const glowPositions: number[] = []
  const glowColors: number[] = []
  pushTentGlow(glowPositions, glowColors, shape, sway, { floorY: GLOW_Y })
  return {
    kind: 'parts',
    parts: {
      body: buildingGeometryOf(
        positions,
        colors,
        `great-camp-build-${name}`,
        tentSwayRanges(sway, shape),
      ),
      shadow: shadowGeometry(name, shadows),
      doorGlow: buildingGeometryOf(glowPositions, glowColors, `great-camp-build-${name}-door-glow`),
    },
    enter,
  }
}

/** 一面旗的骨 */
function flagBone(enter: BuildEnter, pole: FlagpoleShape): BuildBone {
  return { kind: 'flag', flag: buildFlagGeometry(pole), enter }
}

/** 旧大营的火堆：主格那把烧着的火（火焰与光池在点火那一下一起退场） */
function oldFireBone(enter: BuildEnter): BuildBone {
  const positions: number[] = []
  const colors: number[] = []
  pushFireplace(positions, colors, CAMP_FIRE)
  pushFirewood(positions, colors, CAMP_FIRE)
  const flamePositions: number[] = []
  const flameHeights: number[] = []
  const flameCores: number[] = []
  pushFlame(flamePositions, flameHeights, flameCores)
  const glowPositions: number[] = []
  const glowColors: number[] = []
  pushGlow(glowPositions, glowColors, CAMP_FIRE.x, CAMP_FIRE.z, 0.6, GLOW_Y)
  return {
    kind: 'parts',
    parts: {
      body: buildingGeometryOf(positions, colors, 'great-camp-build-old-fire', []),
      shadow: shadowGeometry('old-fire', []),
      flame: flameGeometryOf(flamePositions, flameHeights, flameCores, 'great-camp-build-old-flame'),
      flameAt: { x: CAMP_FIRE.x, y: CAMP_FIRE.baseY, z: CAMP_FIRE.z },
      glow: buildingGeometryOf(glowPositions, glowColors, 'great-camp-build-old-glow'),
    },
    enter,
  }
}

/** 大篝火的火：灰床 + 火焰 + 光池，点火那一下弹出来 */
function bonfireFireBone(enter: BuildEnter): BuildBone {
  const ashPositions: number[] = []
  const ashColors: number[] = []
  pushBonfireAsh(ashPositions, ashColors)
  const flamePositions: number[] = []
  const flameHeights: number[] = []
  const flameCores: number[] = []
  pushBonfireFlame(flamePositions, flameHeights, flameCores)
  const glowPositions: number[] = []
  const glowColors: number[] = []
  pushBonfireGlow(glowPositions, glowColors)
  return {
    kind: 'parts',
    parts: {
      body: buildingGeometryOf(ashPositions, ashColors, 'great-camp-build-bonfire-fire', []),
      shadow: shadowGeometry('bonfire-fire', []),
      flame: flameGeometryOf(flamePositions, flameHeights, flameCores, 'great-camp-build-bonfire-flame'),
      flameAt: { x: BONFIRE.x, y: BONFIRE.baseY, z: BONFIRE.z },
      glow: buildingGeometryOf(glowPositions, glowColors, 'great-camp-build-bonfire-glow'),
    },
    enter,
  }
}

/** 给已经存在、要退场的骨补上拆场时刻 */
function withUntil(bone: BuildBone, until: number): BuildBone {
  const enter = { ...bone.enter, until }
  if (bone.kind === 'parts') return { ...bone, enter }
  if (bone.kind === 'flag') return { ...bone, enter }
  return { ...bone, enter }
}

/** 建大帐的扩建骨架：骨按扩建顺序排，位置都以主格格心为原点 */
export function buildGreatCampBuildSkeleton(): readonly BuildBone[] {
  const bones: BuildBone[] = []

  // —— 起手：建成的大营（主格营地 + 东邻附属院）与全程不动的幼树 ——
  bones.push({ kind: 'trees', trees: SAPLINGS, enter: STATIC })
  bones.push(
    tentCanvasBone(OLD_PRESENT(OLD_UNTIL.mainTent), 'old-main-tent', CAMP_TENT_SHAPE, 'living', [
      { x: CAMP_TENT_SHAPE.x, z: CAMP_TENT_SHAPE.z, radius: 1 },
    ]),
  )
  bones.push(
    tentCanvasBone(OLD_PRESENT(OLD_UNTIL.annexTent), 'old-annex-tent', GRAND_TENT2, 'work1', [
      { x: GRAND_TENT2.x, z: GRAND_TENT2.z, radius: 0.85 },
    ]),
  )
  bones.push(oldFireBone(OLD_PRESENT(OLD_UNTIL.fire)))
  bones.push(
    boneOf(
      OLD_PRESENT(OLD_UNTIL.pole),
      'old-pole',
      (positions, colors) => {
        pushFlagpoleBase(positions, colors, CAMP_FLAGPOLE)
        pushFlagpoleCap(positions, colors, CAMP_FLAGPOLE)
      },
      [{ x: CAMP_FLAGPOLE.x, z: CAMP_FLAGPOLE.z, radius: 0.3 }],
    ),
  )
  bones.push(
    boneOf(
      OLD_PRESENT(OLD_UNTIL.totem),
      'old-totem',
      (positions, colors) => pushTotem(positions, colors, CAMP_TOTEM),
      [{ x: CAMP_TOTEM.x, z: CAMP_TOTEM.z, radius: 0.34 }],
    ),
  )
  // 旧后线与东沿短栏：每根旧木桩在新石桩起手时让位；旧横杆留到新石横杆落地时再退
  OLD_SWAPPED_FENCES.forEach(({ line, stoneLine }) => {
    bones.push(
      boneOf(
        OLD_PRESENT(railEnd(stoneLine)),
        `old-fence-rails-${stoneLine}`,
        (positions, colors) => pushFenceLineRails(positions, colors, line),
        [],
      ),
    )
    fenceLinePosts(line).forEach((_, index) => {
      bones.push(
        boneOf(
          OLD_PRESENT(postAt(stoneLine, index)),
          `old-fence-post-${stoneLine}-${index}`,
          (positions, colors) => pushFenceLinePost(positions, colors, line, index),
          [],
        ),
      )
    })
  })
  // 旧前线（大帐正门那条边不在了）：新南线石栏起桩前整条退场
  bones.push(
    boneOf(
      OLD_PRESENT(OLD_UNTIL.frontFence),
      'old-front-rails',
      (positions, colors) => pushFenceLineRails(positions, colors, GRAND_FRONT_FENCE),
      [],
    ),
  )
  {
    const posts = fenceLinePosts(GRAND_FRONT_FENCE)
    bones.push(
      boneOf(
        OLD_PRESENT(OLD_UNTIL.frontFence),
        'old-front-posts',
        (positions, colors) => {
          for (let index = 0; index < posts.length; index++) {
            pushFenceLinePost(positions, colors, GRAND_FRONT_FENCE, index)
          }
        },
        [],
      ),
    )
  }
  bones.push(flagBone(OLD_PRESENT(OLD_UNTIL.flag), CAMP_FLAGPOLE))
  GRAND_TREES.forEach((tree, index) => {
    bones.push({
      kind: 'trees',
      trees: [tree],
      enter: OLD_PRESENT(OLD_UNTIL.annexTrees[index]!),
    })
  })
  bones.push(
    boneOf(
      OLD_PRESENT(OLD_UNTIL.hay),
      'old-hay',
      (positions, colors) => pushHayStack(positions, colors, GRAND_HAY),
      [{ x: GRAND_HAY.x, z: GRAND_HAY.z, radius: 0.3 }],
    ),
  )
  bones.push(
    boneOf(
      OLD_PRESENT(OLD_UNTIL.stall),
      'old-stall',
      (positions, colors) => {
        pushStallFrame(positions, colors, GRAND_STALL)
        pushStallRoof(positions, colors, GRAND_STALL)
      },
      [{ x: GRAND_STALL.x, z: GRAND_STALL.z, radius: 0.5 }],
    ),
  )
  bones.push(
    boneOf(
      OLD_PRESENT(OLD_UNTIL.hearth2),
      'old-hearth2',
      (positions, colors) => {
        pushFireRing(positions, colors, GRAND_HEARTH2)
        pushHearthLogs(positions, colors)
      },
      [{ x: GRAND_HEARTH2.x, z: GRAND_HEARTH2.z, radius: 0.3 }],
    ),
  )
  bones.push(boneOf(OLD_PRESENT(OLD_UNTIL.pebbles), 'old-pebbles', pushYardPebbles, []))

  // —— ① 拆旧放线：石栏放线桩与绳，修栏木料送到 ——
  bones.push(boneOf(TIMELINE.layout, 'layout', pushLayoutStakes, []))
  bones.push(boneOf(TIMELINE.kit, 'kit', pushTimberStack, [{ ...KIT_SPOT, radius: 0.35 }]))

  // —— ② 立架：石栏桩沿三格外沿一根根插，四顶帐篷立骨架，门廊柱与旗杆、图腾桩立起来 ——
  let postIndex = 0
  LINE_POSTS.forEach((posts, lineIndex) => {
    posts.forEach((_, at) => {
      const index = postIndex++
      bones.push(
        boneOf(
          {
            kind: 'grow',
            at: postAt(lineIndex, at),
            span: 0.045,
          },
          `stone-post-${index}`,
          (positions, colors) => pushFenceLinePost(positions, colors, LINES[lineIndex]!, at, STONE_FENCE),
          [],
        ),
      )
    })
  })
  // 主帐骨架套在旧帐外面长：旧帐影子还压在地上，骨架先不带影子
  bones.push(tentFrameBone(TIMELINE.mainFrame, 'main-frame', TENT, []))
  bones.push(boneOf(TIMELINE.porchPosts, 'porch-posts', pushPorchPosts, []))
  bones.push(
    boneOf(
      TIMELINE.flagpole,
      'flagpole-base',
      (positions, colors) => pushFlagpoleBase(positions, colors, FLAGPOLE),
      [{ x: FLAGPOLE.x, z: FLAGPOLE.z, radius: 0.3 }],
    ),
  )
  bones.push(tentFrameBone(TIMELINE.yardFrame, 'yard-frame', YARD_TENT, [{ x: YARD_TENT.x, z: YARD_TENT.z, radius: 0.8 }]))
  bones.push(
    boneOf(
      TIMELINE.totemStake,
      'totem-stake',
      (positions, colors) => pushTotemRough(positions, colors, TOTEM),
      [{ x: TOTEM.x, z: TOTEM.z, radius: 0.36 }],
    ),
  )
  bones.push(
    tentFrameBone(TIMELINE.miniFrameA, 'mini-frame-a', YARD_MINIS[0]!, [
      { x: YARD_MINIS[0]!.x, z: YARD_MINIS[0]!.z, radius: 0.6 },
    ]),
  )
  bones.push(
    tentFrameBone(TIMELINE.miniFrameB, 'mini-frame-b', YARD_MINIS[1]!, [
      { x: YARD_MINIS[1]!.x, z: YARD_MINIS[1]!.z, radius: 0.6 },
    ]),
  )
  bones.push(
    boneOf(TIMELINE.clotheslineFrame, 'clothesline-frame', pushClotheslineFrame, [
      {
        x: (CLOTHESLINE.ax + CLOTHESLINE.bx) / 2,
        z: (CLOTHESLINE.az + CLOTHESLINE.bz) / 2,
        radius: 0.36,
      },
    ]),
  )

  // —— ③ 上件：石栏横杆、门廊拉绳、火塘院与帐院家当落位，帆布卷送到各帐脚边 ——
  LINES.forEach((line, lineIndex) => {
    bones.push(
      boneOf(
        {
          kind: 'fall',
          at: RAIL_AT + lineIndex * RAIL_STAGGER,
          span: RAIL_SPAN,
          drop: 0.2,
          tilt: 0.12,
        },
        `stone-rails-${lineIndex}`,
        (positions, colors) => pushFenceLineRails(positions, colors, line, STONE_FENCE),
        [],
      ),
    )
  })
  bones.push(boneOf(TIMELINE.porchRigging, 'porch-rigging', pushPorchRigging, []))
  bones.push(
    boneOf(
      TIMELINE.mainHearth,
      'main-hearth',
      (positions, colors) => pushFireplaceUnlit(positions, colors, HEARTH),
      [{ x: HEARTH.x, z: HEARTH.z, radius: 0.32 }],
    ),
  )
  bones.push(
    boneOf(
      TIMELINE.mainHearthLogs,
      'main-hearth-logs',
      (positions, colors) => pushLogPile(positions, colors, HEARTH_LOGS.x, HEARTH_LOGS.z, HEARTH_LOGS.yaw),
      [],
    ),
  )
  bones.push(
    boneOf(TIMELINE.bonfireBed, 'bonfire-bed', pushBonfireBed, [
      { x: BONFIRE.x, z: BONFIRE.z, radius: 0.5 },
    ]),
  )
  for (let index = 0; index < 10; index++) {
    bones.push(
      boneOf(
        {
          kind: 'fall',
          at: 0.52 + index * STONE_STAGGER,
          span: 0.04,
          drop: 0.12,
        },
        `bonfire-stone-${index}`,
        (positions, colors) => pushBonfireStone(positions, colors, index),
        [],
      ),
    )
  }
  STUMPS.forEach((stump, index) => {
    bones.push(
      boneOf(
        {
          kind: 'fall',
          at: 0.54 + index * STUMP_STAGGER,
          span: 0.04,
          drop: 0.15,
        },
        `stump-${index}`,
        (positions, colors) => pushStump(positions, colors, stump),
        [],
      ),
    )
  })
  bones.push(
    boneOf(TIMELINE.drum, 'drum', pushDrum, [{ x: DRUM.x, z: DRUM.z, radius: 0.26 }]),
  )
  bones.push(
    boneOf(TIMELINE.rack, 'rack', pushRack, [{ x: RACK.x, z: RACK.z, radius: 0.34 }]),
  )
  bones.push(
    boneOf(TIMELINE.bench, 'bench', pushBench, [{ x: BENCH.x, z: BENCH.z, radius: 0.26 }]),
  )
  bones.push(
    boneOf(
      TIMELINE.woodPile,
      'wood-pile',
      (positions, colors) => pushLogPile(positions, colors, WOOD_PILE.x, WOOD_PILE.z, WOOD_PILE.yaw),
      [],
    ),
  )
  bones.push(
    boneOf(
      TIMELINE.yardHearth,
      'yard-hearth',
      (positions, colors) => pushFireRing(positions, colors, YARD_HEARTH),
      [{ x: YARD_HEARTH.x, z: YARD_HEARTH.z, radius: 0.3 }],
    ),
  )
  bones.push(
    boneOf(
      TIMELINE.yardLogs,
      'yard-hearth-logs',
      (positions, colors) =>
        pushLogPile(positions, colors, YARD_HEARTH.x - 0.3, YARD_HEARTH.z + 0.16, 0.6),
      [],
    ),
  )
  bones.push(
    boneOf(
      TIMELINE.fireBucket,
      'fire-bucket',
      (positions, colors) => pushBucket(positions, colors, FIRE_BUCKET),
      [{ x: FIRE_BUCKET.x, z: FIRE_BUCKET.z, radius: 0.2 }],
    ),
  )
  bones.push(
    boneOf(
      TIMELINE.yardBucket,
      'yard-bucket',
      (positions, colors) => pushBucket(positions, colors),
      [{ x: BUCKET.x, z: BUCKET.z, radius: 0.2 }],
    ),
  )
  bones.push(boneOf(TIMELINE.bonfireLogs, 'bonfire-logs', pushBonfireLogs, []))

  // —— ④ 铺布：帆布卷送到各帐脚边，四顶帐篷、门廊天幕与晾衣绳布条沿揭开线撑起来 ——
  const rolls: readonly { readonly enter: BuildEnter; readonly name: string; readonly shape: TentShape; readonly angle: number; readonly spot: { readonly x: number; readonly z: number } }[] = [
    { enter: TIMELINE.rollMain, name: 'roll-main', shape: TENT, angle: ROLL_MAIN, spot: MAIN_ROLL_SPOT },
    { enter: TIMELINE.rollYard, name: 'roll-yard', shape: YARD_TENT, angle: ROLL_YARD, spot: YARD_ROLL_SPOT },
    { enter: TIMELINE.rollMiniA, name: 'roll-mini-a', shape: YARD_MINIS[0]!, angle: ROLL_MINI[0], spot: MINI_ROLL_SPOTS[0]! },
    { enter: TIMELINE.rollMiniB, name: 'roll-mini-b', shape: YARD_MINIS[1]!, angle: ROLL_MINI[1], spot: MINI_ROLL_SPOTS[1]! },
  ]
  for (const roll of rolls) {
    bones.push(
      boneOf(
        roll.enter,
        roll.name,
        (positions, colors) => pushCanvasRoll(positions, colors, roll.shape, roll.angle, CAMP_TENT),
        [{ ...roll.spot, radius: 0.16 }],
      ),
    )
  }
  bones.push(
    tentCanvasBone(
      { ...TIMELINE.tentUnfurl, from: MAIN_ROLL_SPOT },
      'main-tent',
      TENT,
      'living',
      [{ x: TENT.x, z: TENT.z, radius: 1.15 }],
      pushHoop,
    ),
  )
  bones.push(
    boneOf(
      { ...TIMELINE.tentUnfurl, from: { x: PORCH.x, z: PORCH.backZ } },
      'porch-canopy',
      pushPorchCanopy,
      [],
    ),
  )
  bones.push(
    tentCanvasBone(
      { ...TIMELINE.tentUnfurl, from: YARD_ROLL_SPOT },
      'yard-tent',
      YARD_TENT,
      'work1',
      [{ x: YARD_TENT.x, z: YARD_TENT.z, radius: 0.8 }],
    ),
  )
  bones.push(
    tentCanvasBone(
      { ...TIMELINE.tentUnfurl, from: MINI_ROLL_SPOTS[0]! },
      'mini-tent-a',
      YARD_MINIS[0]!,
      'mini',
      [{ x: YARD_MINIS[0]!.x, z: YARD_MINIS[0]!.z, radius: 0.6 }],
    ),
  )
  bones.push(
    tentCanvasBone(
      { ...TIMELINE.tentUnfurl, from: MINI_ROLL_SPOTS[1]! },
      'mini-tent-b',
      YARD_MINIS[1]!,
      'mini',
      [{ x: YARD_MINIS[1]!.x, z: YARD_MINIS[1]!.z, radius: 0.6 }],
    ),
  )
  {
    const positions: number[] = []
    const colors: number[] = []
    const ranges = pushClotheslineCloths(positions, colors)
    bones.push({
      kind: 'parts',
      parts: {
        body: buildingGeometryOf(
          positions,
          colors,
          'great-camp-build-clothesline-cloths',
          ranges,
        ),
        shadow: shadowGeometry('clothesline-cloths', []),
      },
      enter: {
        ...TIMELINE.tentUnfurl,
        from: { x: CLOTHESLINE.ax, z: CLOTHESLINE.az },
      },
    })
  }

  // —— ⑤ 落成：踏石路、杆帽、图腾顶、旗与双幡、大篝火、小松 ——
  bones.push(boneOf(TIMELINE.stones, 'stones', pushStones, []))
  bones.push(flagBone(TIMELINE.mainFlag, FLAGPOLE))
  bones.push(
    boneOf(
      TIMELINE.flagpoleCap,
      'flagpole-cap',
      (positions, colors) => pushFlagpoleCap(positions, colors, FLAGPOLE),
      [],
    ),
  )
  bones.push(flagBone(TIMELINE.pennantA, PENNANTS[0]!))
  bones.push(
    boneOf(
      TIMELINE.totemTop,
      'totem-top',
      (positions, colors) => pushTotemTop(positions, colors, TOTEM),
      [],
    ),
  )
  bones.push(flagBone(TIMELINE.pennantB, PENNANTS[1]!))
  bones.push({ kind: 'trees', trees: WING_TREES, enter: TIMELINE.wingTrees })
  bones.push(bonfireFireBone(TIMELINE.bonfireFire))
  bones.push({ kind: 'trees', trees: YARD_TREES, enter: TIMELINE.yardTrees })

  // —— 拆场收尾：旧大营原地长回来，循环闭合回到起手的两格大营 ——
  const restore: BuildEnter = { kind: 'grow', at: RESTORE_AT, span: RESTORE_SPAN }
  bones.push({ kind: 'parts', parts: buildGrandCampGeometry().parts, enter: restore })
  bones.push(flagBone(restore, CAMP_FLAGPOLE))
  bones.push({ kind: 'trees', trees: GRAND_TREES, enter: restore })

  // —— 骨按进场时刻排序（同刻保持先后）；新三格的退场窗按进场倒序统一分配 ——
  bones.sort((a, b) => a.enter.at - b.enter.at)
  const builtIndices: number[] = []
  bones.forEach((bone, index) => {
    if (bone.enter.at > 0 && bone.enter.at <= 1 && bone.enter.until === undefined) {
      builtIndices.push(index)
    }
  })
  const span = Math.max(1, builtIndices.length - 1)
  builtIndices.forEach((boneIndex, rank) => {
    const until = TEAR_LAST - (rank / span) * (TEAR_LAST - TEAR_FIRST)
    bones[boneIndex] = withUntil(bones[boneIndex]!, until)
  })
  return bones
}
