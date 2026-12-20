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
import { GLOW_Y } from '@src/game/models/kit/palette'
import {
  fenceLinePosts,
  pushFenceLinePost,
  pushFenceLineRails,
} from '@src/game/models/kit/fence'
import { buildingGeometryOf } from '@src/game/models/kit/geometry'
import {
  oldPresentEnter,
  pushPlanStakes,
  pushTimberKit,
  skeletonBoneFactory,
  shadowGeometryOf,
  tentCanvasBoneFactory,
  finishBuildSkeleton,
  type ShadowSpot,
} from '@src/game/models/buildings/buildSkeletonKit'
import {
  pushFireplace,
  pushFireplaceUnlit,
  pushFireRing,
  pushFirewood,
} from '@src/game/models/buildings/campModel'
import {
  FIRE as CAMP_FIRE,
  BASE_FABRIC,
  BASE_FENCE_TONE,
  BASE_POLE as CAMP_FLAGPOLE,
  BASE_TENT as CAMP_TENT_SHAPE,
  BASE_TREES,
  RAM_POST,
} from '@src/game/models/buildings/campStyle'
import { buildCampFlag, pushDoorMat, pushRam } from './campDetails'
import {
  ANNEX_FABRIC,
  ANNEX_VARIANT,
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
  LINE_SHADOWS,
  PENNANTS,
  PORCH,
  porchFrame,
  RACK,
  SAPLINGS,
  SOUTH_FENCE,
  STONE_FENCE,
  STUB_EAST_FENCE,
  STUB_WEST_FENCE,
  STUMPS,
  STUMP_RADIUS,
  TENT,
  TENTS,
  TOTEM,
  WING_TREES,
  WOOD_PILE,
  YARD_HEARTH,
  YARD_LOGS,
  YARD_TREES,
} from '@src/game/models/buildings/greatCampStyle'
import {
  buildPorchPennant,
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
  pushFlagpoleBase,
  pushFlagpoleCap,
} from '@src/game/models/parts/flagModel'
import {
  pushCanvasRoll,
  pushTentFrame,
  tentRadius,
  type TentShape,
} from '@src/game/models/parts/tentModel'
import { pushTotemRough } from '@src/game/models/parts/totemModel'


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

/** 帆布卷的落点：铺开的布就从这儿往帐篷的位置展开 */
function rollSpotOf(tent: TentShape, angle: number): { readonly x: number; readonly z: number } {
  const distance = tentRadius(tent, 0) * 1.05 + 0.12
  return {
    x: tent.x + Math.cos(angle) * distance,
    z: tent.z + Math.sin(angle) * distance,
  }
}

const KIT_SPOT = { x: -0.66, z: 0.016, yaw: Math.PI / 2 } as const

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
  woodPile: { kind: 'fall', at: 0.575, span: 0.04, drop: 0.15, tilt: 0.08 },
  fireBucket: { kind: 'fall', at: 0.6, span: 0.04, drop: 0.15 },
  bonfireLogs: { kind: 'fall', at: 0.62, span: 0.045, drop: 0.2, tilt: 0.12 },
  // ④ 铺布（各帐与门廊天幕共用同一条揭开线；帆布卷送到脚边）
  rollMain: { kind: 'fall', at: 0.69, span: 0.04, drop: 0.25, tilt: 0.1, until: 0.81 },
  rollYard: { kind: 'fall', at: 0.695, span: 0.04, drop: 0.25, tilt: 0.1, until: 0.81 },
  rollMiniA: { kind: 'fall', at: 0.7, span: 0.04, drop: 0.25, tilt: 0.1, until: 0.81 },
  rollMiniB: { kind: 'fall', at: 0.705, span: 0.04, drop: 0.25, tilt: 0.1, until: 0.81 },
  tentUnfurl: { kind: 'unfurl', at: 0.71, span: 0.17, reveal: 'below' },
  // 三卷布撤走后，院心才有位置摆石塘和家当。
  yardHearth: { kind: 'pop', at: 0.82, span: 0.045 },
  bench: { kind: 'fall', at: 0.835, span: 0.045, drop: 0.15 },
  yardLogs: { kind: 'fall', at: 0.85, span: 0.04, drop: 0.15 },
  yardBucket: { kind: 'fall', at: 0.865, span: 0.04, drop: 0.15 },
  // ⑤ 落成
  mat: { kind: 'fall', at: 0.88, span: 0.05, drop: 0.15, settle: 0 },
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

/** 一顶帐篷的骨架骨：立架阶段长起来，揭开线扫上去时在线上让位 */
function tentFrameBone(
  enter: BuildEnter,
  name: string,
  shape: TentShape,
  shadows: readonly ShadowSpot[],
): BuildBone {
  return boneOf(enter, name, (positions, colors) => pushTentFrame(positions, colors, shape), shadows)
}

const tentBone = tentCanvasBoneFactory('great-camp-build')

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

/** 建大帐的扩建骨架：骨按扩建顺序排，位置都以主格格心为原点 */
export function buildGreatCampBuildSkeleton(): readonly BuildBone[] {
  const bones: BuildBone[] = []

  // —— 起手：建成的大营（主格营地 + 东邻附属院）——
  bones.push({ kind: 'trees', trees: BASE_TREES, enter: oldPresentEnter(TIMELINE.wingTrees.at) })
  bones.push(
    tentBone(oldPresentEnter(OLD_UNTIL.mainTent), 'old-main-tent', CAMP_TENT_SHAPE, 'hearth', BASE_FABRIC, [
      { x: CAMP_TENT_SHAPE.x, z: CAMP_TENT_SHAPE.z, radius: 1 },
    ], { extra: pushDoorMat }),
  )
  bones.push(
    tentBone(oldPresentEnter(OLD_UNTIL.annexTent), 'old-annex-tent', GRAND_TENT2, ANNEX_VARIANT, ANNEX_FABRIC, [
      { x: GRAND_TENT2.x, z: GRAND_TENT2.z, radius: 0.85 },
    ]),
  )
  bones.push(oldFireBone(oldPresentEnter(OLD_UNTIL.fire)))
  bones.push(
    boneOf(
      oldPresentEnter(OLD_UNTIL.pole),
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
      oldPresentEnter(OLD_UNTIL.totem),
      'old-totem',
      (positions, colors) => {
        pushTotemRough(positions, colors, RAM_POST)
        pushRam(positions, colors)
      },
      [{ x: RAM_POST.x, z: RAM_POST.z, radius: 0.34 }],
    ),
  )
  // 旧后线与东沿短栏：每根旧木桩在新石桩起手时让位；旧横杆留到新石横杆落地时再退
  OLD_SWAPPED_FENCES.forEach(({ line, stoneLine }) => {
    bones.push(
      boneOf(
        oldPresentEnter(railEnd(stoneLine)),
        `old-fence-rails-${stoneLine}`,
        (positions, colors) => pushFenceLineRails(positions, colors, line, BASE_FENCE_TONE),
        [],
      ),
    )
    fenceLinePosts(line).forEach((_, index) => {
      bones.push(
        boneOf(
          oldPresentEnter(postAt(stoneLine, index)),
          `old-fence-post-${stoneLine}-${index}`,
          (positions, colors) => pushFenceLinePost(positions, colors, line, index, BASE_FENCE_TONE),
          [],
        ),
      )
    })
  })
  // 旧前线（大帐正门那条边不在了）：新南线石栏起桩前整条退场
  bones.push(
    boneOf(
      oldPresentEnter(OLD_UNTIL.frontFence),
      'old-front-rails',
      (positions, colors) => pushFenceLineRails(positions, colors, GRAND_FRONT_FENCE, BASE_FENCE_TONE),
      [],
    ),
  )
  {
    const posts = fenceLinePosts(GRAND_FRONT_FENCE)
    bones.push(
      boneOf(
        oldPresentEnter(OLD_UNTIL.frontFence),
        'old-front-posts',
        (positions, colors) => {
          for (let index = 0; index < posts.length; index++) {
            pushFenceLinePost(positions, colors, GRAND_FRONT_FENCE, index, BASE_FENCE_TONE)
          }
        },
        [],
      ),
    )
  }
  bones.push({ kind: 'flag', flag: buildCampFlag(), enter: oldPresentEnter(OLD_UNTIL.flag) })
  GRAND_TREES.forEach((tree, index) => {
    bones.push({
      kind: 'trees',
      trees: [tree],
      enter: oldPresentEnter(OLD_UNTIL.annexTrees[index]!),
    })
  })
  bones.push(
    boneOf(
      oldPresentEnter(OLD_UNTIL.hay),
      'old-hay',
      pushHayStack,
      [{ x: GRAND_HAY.x, z: GRAND_HAY.z, radius: 0.3 }],
    ),
  )
  bones.push(
    boneOf(
      oldPresentEnter(OLD_UNTIL.stall),
      'old-stall',
      (positions, colors) => {
        pushStallFrame(positions, colors)
        pushStallRoof(positions, colors)
      },
      [{ x: GRAND_STALL.x, z: GRAND_STALL.z, radius: 0.5 }],
    ),
  )
  bones.push(
    boneOf(
      oldPresentEnter(OLD_UNTIL.hearth2),
      'old-hearth2',
      (positions, colors) => {
        pushFireRing(positions, colors, GRAND_HEARTH2)
        pushHearthLogs(positions, colors)
      },
      [{ x: GRAND_HEARTH2.x, z: GRAND_HEARTH2.z, radius: 0.3 }],
    ),
  )
  bones.push(boneOf(oldPresentEnter(OLD_UNTIL.pebbles), 'old-pebbles', pushYardPebbles, []))

  // —— ① 拆旧放线：石栏放线桩与绳，修栏木料送到 ——
  bones.push(
    boneOf(
      TIMELINE.layout,
      'layout',
      (positions, colors) => pushPlanStakes(positions, colors, LINES),
      [],
    ),
  )
  bones.push(
    boneOf(
      TIMELINE.kit,
      'kit',
      (positions, colors) => pushTimberKit(positions, colors, KIT_SPOT, 'large'),
      [{ ...KIT_SPOT, radius: 0.35 }],
    ),
  )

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
  // 主帐骨架套着旧帐，揭开线扫完才接替旧帐的影子。
  const timing = {
    main: [TIMELINE.mainFrame, TIMELINE.rollMain],
    yard: [TIMELINE.yardFrame, TIMELINE.rollYard],
    miniA: [TIMELINE.miniFrameA, TIMELINE.rollMiniA],
    miniB: [TIMELINE.miniFrameB, TIMELINE.rollMiniB],
  } as const
  for (const { id, shape, variant, angle, fabric, shadow } of TENTS) {
    const [frame, roll] = timing[id]
    const spots = [{ x: shape.x, z: shape.z, radius: shadow }]
    const from = rollSpotOf(shape, angle)
    bones.push(tentFrameBone(frame, `${id}-frame`, shape, id === 'main' ? [] : spots))
    bones.push(boneOf(roll, `roll-${id}`,
      (positions, colors) => pushCanvasRoll(positions, colors, shape, angle, fabric),
      [{ ...from, radius: 0.16 }],
    ))
    bones.push(tentBone({ ...TIMELINE.tentUnfurl, from }, `${id}-tent`, shape, variant, fabric,
      spots, id === 'main' ? { extra: pushHoop } : {},
    ))
  }
  bones.push(boneOf(TIMELINE.porchPosts, 'porch-posts', pushPorchPosts, []))
  bones.push(
    boneOf(
      TIMELINE.flagpole,
      'flagpole-base',
      (positions, colors) => pushFlagpoleBase(positions, colors, FLAGPOLE),
      [{ x: FLAGPOLE.x, z: FLAGPOLE.z, radius: 0.3 }],
    ),
  )
  bones.push(
    boneOf(
      TIMELINE.totemStake,
      'totem-stake',
      (positions, colors) => pushTotemRough(positions, colors, TOTEM),
      [{ x: TOTEM.x, z: TOTEM.z, radius: 0.36 }],
    ),
  )
  bones.push(boneOf(TIMELINE.clotheslineFrame, 'clothesline-frame', pushClotheslineFrame, LINE_SHADOWS))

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
        (positions, colors) => pushStump(positions, colors, stump, STUMP_RADIUS),
        [],
      ),
    )
  })
  bones.push(
    boneOf(TIMELINE.drum, 'drum', pushDrum, [{ x: DRUM.x, z: DRUM.z, radius: 0.26 }]),
  )
  bones.push(
    boneOf(TIMELINE.rack, 'rack', pushRack, [{ x: RACK.x, z: RACK.z, radius: 0.16 }]),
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
        pushLogPile(positions, colors, YARD_LOGS.x, YARD_LOGS.z, YARD_LOGS.yaw),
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
  const [x, z] = porchFrame(0, PORCH.backZ)
  bones.push(boneOf({ ...TIMELINE.tentUnfurl, from: { x, z } }, 'porch-canopy', pushPorchCanopy, []))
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
  bones.push(boneOf(TIMELINE.mat, 'mat', (p, c) => pushDoorMat(p, c, TENT), []))
  bones.push(boneOf(TIMELINE.stones, 'stones', pushStones, []))
  bones.push({ kind: 'flag', flag: buildCampFlag(FLAGPOLE), enter: TIMELINE.mainFlag })
  bones.push(
    boneOf(
      TIMELINE.flagpoleCap,
      'flagpole-cap',
      (positions, colors) => pushFlagpoleCap(positions, colors, FLAGPOLE),
      [],
    ),
  )
  bones.push({ kind: 'flag', flag: buildPorchPennant(PENNANTS[0]!), enter: TIMELINE.pennantA })
  bones.push(
    boneOf(
      TIMELINE.totemTop,
      'totem-top',
      (positions, colors) => pushRam(positions, colors, TOTEM),
      [],
    ),
  )
  bones.push({ kind: 'flag', flag: buildPorchPennant(PENNANTS[1]!), enter: TIMELINE.pennantB })
  bones.push({ kind: 'trees', trees: [...SAPLINGS, ...WING_TREES], enter: TIMELINE.wingTrees })
  bones.push(bonfireFireBone(TIMELINE.bonfireFire))
  bones.push({ kind: 'trees', trees: YARD_TREES, enter: TIMELINE.yardTrees })

  // —— 拆场收尾：旧大营原地长回来，循环闭合回到起手的两格大营 ——
  const restore: BuildEnter = { kind: 'grow', at: RESTORE_AT, span: RESTORE_SPAN }
  const grand = buildGrandCampGeometry()
  bones.push({ kind: 'parts', parts: grand.parts, enter: restore })
  bones.push({ kind: 'flag', flag: grand.flags[0]!, enter: restore })
  bones.push({ kind: 'trees', trees: grand.trees, enter: restore })

  return finishBuildSkeleton(bones, TEAR_LAST)
}
