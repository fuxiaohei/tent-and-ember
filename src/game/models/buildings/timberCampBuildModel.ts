/**
 * 林场（伐木场升级）的扩建动画：从建好的伐木场扩成两格林场的施工骨架
 * （素材页「林场扩建」样张用）。
 *
 * 起手就是建成的伐木场 —— 主格的帐篷、木栏、锯棚、木料、树全部保留，升级按真实工序分五拍：
 *   ① 放线备料（新院沿栏线插放线桩拉绳 → 修栏木料送到 → 院里踩实的泥地斑铺开）
 *   ② 立架（院栏桩沿折线一根根插 → 育苗床的木框床身与拌土案的架子搭起来）
 *   ③ 上件（院栏横杆落下 → 苗床填土、苗一株株冒出来；案上摆湿土盘与木箱、苗捆与水桶落位 →
 *      主帐的帆布卷与踏架送到）
 *   ④ 铺布（旧帐在换布起手时退场 → 新主帐骨架立起，深一档苔绿的帆布从卷布落点铺开、
 *      沿揭开线撑上骨架）
 *   ⑤ 落成（踏架拆走、放线与木料清场 → 挖定植坑、插三根撑桩、铲子进土 → 散石落位，
 *      三棵院树按长势种下：两棵松、坑里那棵幼树）
 *
 * 建完停一拍，拆场把新院与换上的主帐帆布按进场**倒序**收回；最后旧浅绿主帐原地长回来
 * —— 循环闭合回到起手的伐木场。
 * 揭开线（`BuildEnter.reveal`）与素材页同一机制：帆布在线下才画、骨架在线上才画。
 *
 * 位置、比例、配色与建成态同一份（`timberCampStyle.ts` / `lumberCampStyle.ts`），
 * 件的画法在各自的模型文件里 —— 这里只排顺序与时间窗。
 */
import type { BuildEnter } from '@src/game/core/buildMotion'
import type { BuildBone } from '@src/game/models/types'
import { BASE_Y, GLOW_Y, PALETTE } from '@src/game/models/kit/palette'
import { pushBeam, pushCone, pushLog } from '@src/game/models/kit/primitives'
import { fenceLinePosts, pushFenceLinePost, pushFenceLineRails } from '@src/game/models/kit/fence'
import { buildingGeometryOf, localFrame } from '@src/game/models/kit/geometry'
import {
  skeletonBoneFactory,
  shadowGeometryOf,
  type ShadowSpot,
} from '@src/game/models/buildings/buildSkeletonKit'
import {
  LUMBER_SHADOW,
  pushLumberCampYard,
} from '@src/game/models/buildings/lumberCampModel'
import {
  LUMBER_TENT,
  TENT,
  TREES as CAMP_TREES,
} from '@src/game/models/buildings/lumberCampStyle'
import {
  ANNEX_X,
  BED,
  BENCH,
  BUNDLE,
  PEBBLES,
  PIT,
  SPADE,
  TIMBER_TENT,
  YARD_FENCE,
  YARD_GROUND,
  YARD_TREES,
} from '@src/game/models/buildings/timberCampStyle'
import {
  TIMBER_SHADOW,
  pushPlantingPit,
  pushPottingBenchCrate,
  pushPottingBenchFrame,
  pushPottingBenchTray,
  pushSaplingBundle,
  pushSaplingStakes,
  pushSeedBedBox,
  pushSeedBedSeedlings,
  pushSeedBedSoil,
  pushSpade,
  pushTimberClods,
  pushTimberPebble,
  pushYardBarrel,
  pushYardDirtPatch,
} from '@src/game/models/buildings/timberCampModel'
import {
  pushCanvasRoll,
  pushTent,
  pushTentFrame,
  pushTentGlow,
  tentRadius,
  tentSwayRanges,
} from '@src/game/models/parts/tentModel'
import type { TentFabric } from '@src/game/models/parts/tentPalette'

const C = PALETTE

/** 起手就在、扩建全程不动的件：窗开在 0、零时长落定 */
const STATIC: BuildEnter = { kind: 'grow', at: 0, span: 0 }
/** 起手就有、开工后换走的旧件：零时长落定，到 `until` 硬切退场 */
const OLD_PRESENT = (until: number): BuildEnter => ({ kind: 'grow', at: 0, span: 0, until })

/** 帆布卷搁在帐篷脚边的角度（弧度）：与伐木场施工同一处 */
const ROLL_ANGLE = 0.35
/** 帆布卷的落点：铺开的布就从这儿往帐篷的位置展开 */
const ROLL_SPOT = {
  x: TENT.x + Math.cos(ROLL_ANGLE) * (tentRadius(TENT, 0) * 1.05 + 0.12),
  z: TENT.z + Math.sin(ROLL_ANGLE) * (tentRadius(TENT, 0) * 1.05 + 0.12),
}
/** 施工踏架（马凳 + 跳板）搁在帐篷左前：换布时垫脚，布撑完拆走 */
const SCAFFOLD = { x: TENT.x - 0.19, z: TENT.z + 0.39 } as const
/** 修栏与搭床的木料码在院子入口内侧：开工送到，落成前清走 */
const KIT_SPOT = { x: ANNEX_X - 0.56, z: -0.02, yaw: 0.25 } as const

/** 新院栏桩总数：插桩与拆场按这个顺序排队 */
const YARD_POST_TOTAL = fenceLinePosts(YARD_FENCE).length

/** 错帧：栏桩 / 泥地斑 / 散石 / 院树各隔多久 */
const POST_STAGGER = 0.009
const DIRT_STAGGER = 0.006
const PEBBLE_STAGGER = 0.006
const TREE_STAGGER = 0.012
const PEBBLE_SPAN = 0.04

/** 拆场：新院与换上的主帐按进场倒序收回；旧浅绿主帐在最后长回来 */
const TEAR_FIRST = 1.012
const TEAR_LAST = 1.112
const RESTORE_AT = 1.116
const RESTORE_SPAN = 0.015

/** 给错帧排队的骨：在基准时间窗上往后挪 `offset` */
function shifted(enter: BuildEnter, offset: number): BuildEnter {
  return offset === 0 ? enter : { ...enter, at: enter.at + offset }
}

/** 给已经存在、要退场的骨补上拆场时刻 */
function withUntil(bone: BuildBone, until: number): BuildBone {
  const enter = { ...bone.enter, until }
  if (bone.kind === 'parts') return { ...bone, enter }
  if (bone.kind === 'flag') return { ...bone, enter }
  return { ...bone, enter }
}

/**
 * 时间窗（施工进度 0~1，拆场段越过 1）：五拍之间各留 0.02~0.03 空当，一拍一个主意。
 * 工地件的 `until` 落在清场拍；拆场段（1 之后）的 `until` 在最后统一按进场倒序分配。
 */
const TIMELINE = {
  // ① 放线备料
  layout: { kind: 'grow', at: 0.04, span: 0.06, until: 0.88 },
  kit: { kind: 'fall', at: 0.07, span: 0.06, drop: 0.25, tilt: 0.1, until: 0.9 },
  dirt: { kind: 'pop', at: 0.09, span: 0.035 },
  // ② 立架
  post: { kind: 'grow', at: 0.2, span: 0.05 },
  bedBox: { kind: 'grow', at: 0.31, span: 0.08 },
  benchFrame: { kind: 'grow', at: 0.33, span: 0.08 },
  // ③ 上件
  rails: { kind: 'fall', at: 0.44, span: 0.05, drop: 0.2, tilt: 0.12 },
  bedSoil: { kind: 'fall', at: 0.46, span: 0.045, drop: 0.1, tilt: 0.04 },
  clods: { kind: 'fall', at: 0.48, span: 0.04, drop: 0.08 },
  bedSeedlings: { kind: 'grow', at: 0.5, span: 0.07 },
  benchTray: { kind: 'fall', at: 0.5, span: 0.045, drop: 0.12, tilt: 0.05 },
  benchCrate: { kind: 'fall', at: 0.53, span: 0.04, drop: 0.15, tilt: 0.08 },
  bundle: { kind: 'fall', at: 0.55, span: 0.05, drop: 0.22, tilt: 0.15 },
  barrel: { kind: 'fall', at: 0.57, span: 0.045, drop: 0.15 },
  roll: { kind: 'fall', at: 0.61, span: 0.045, drop: 0.3, tilt: 0.12, until: 0.76 },
  scaffold: { kind: 'fall', at: 0.63, span: 0.045, drop: 0.3, until: 0.87 },
  scaffoldPlank: { kind: 'fall', at: 0.645, span: 0.045, drop: 0.3, tilt: 0.15, until: 0.885 },
  // ④ 铺布：主帐原位换深一档的帆布（旧帐在换布起手时退场）
  frame: { kind: 'grow', at: 0.68, span: 0.08, reveal: 'above' },
  tent: { kind: 'unfurl', at: 0.68, span: 0.17, from: ROLL_SPOT, reveal: 'below' },
  // ⑤ 落成
  pit: { kind: 'pop', at: 0.88, span: 0.04 },
  pebble: { kind: 'fall', at: 0.88, span: PEBBLE_SPAN, drop: 0.1 },
  stakes: { kind: 'grow', at: 0.9, span: 0.05 },
  spade: { kind: 'grow', at: 0.905, span: 0.05 },
  yardTrees: { kind: 'grow', at: 0.91, span: 0.05 },
} as const satisfies Record<string, BuildEnter>

const boneOf = skeletonBoneFactory('timber-camp-build')
const shadowGeometry = (name: string, spots: readonly ShadowSpot[]) =>
  shadowGeometryOf(`timber-camp-build-${name}-shadow`, spots)

/** 放线：新院栏线转折点各插一根小木桩、桩间拉一道细绳 */
function pushLayoutStakes(positions: number[], colors: number[]): void {
  for (const [index, peg] of YARD_FENCE.points.entries()) {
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
  for (let index = 0; index < YARD_FENCE.points.length - 1; index++) {
    const from = YARD_FENCE.points[index]!
    const to = YARD_FENCE.points[index + 1]!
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

/** 修栏与搭床的木料：三根原木码成两层，搁在院子入口内侧 */
function pushTimberStack(positions: number[], colors: number[]): void {
  const at = localFrame(KIT_SPOT.x, KIT_SPOT.z, KIT_SPOT.yaw)
  for (const [across, lift] of [
    [-0.045, 0],
    [0.045, 0],
    [0, 0.048],
  ] as const) {
    const [fromX, fromZ] = at(-0.18, across)
    const [toX, toZ] = at(0.18, across)
    pushLog(
      positions,
      colors,
      [fromX, BASE_Y + 0.026 + lift, fromZ],
      [toX, BASE_Y + 0.026 + lift, toZ],
      0.026,
      7,
      across === 0 ? C.bark : C.woodLight,
      false,
    )
  }
}

/** 施工踏架的马凳：两条 A 字腿顶一根横杠 —— 换布时垫脚，布撑完拆走 */
function pushScaffoldTrestle(positions: number[], colors: number[]): void {
  const { x, z } = SCAFFOLD
  for (const side of [-1, 1]) {
    pushBeam(
      positions,
      colors,
      [x - 0.06, BASE_Y * 0.6, z + side * 0.15],
      [x, BASE_Y + 0.26, z + side * 0.05],
      0.016,
      side < 0 ? C.wood : C.bark,
      6,
      C.endGrain,
    )
    pushBeam(
      positions,
      colors,
      [x + 0.1, BASE_Y * 0.6, z + side * 0.15],
      [x + 0.03, BASE_Y + 0.26, z + side * 0.05],
      0.016,
      side < 0 ? C.bark : C.wood,
      6,
      C.endGrain,
    )
  }
  pushBeam(
    positions,
    colors,
    [x, BASE_Y + 0.27, z - 0.1],
    [x + 0.03, BASE_Y + 0.27, z + 0.1],
    0.014,
    C.woodLight,
    6,
    C.endGrain,
  )
}

/** 跳板：从马凳顶斜靠到帐篷的裙边上，人踩着够得着布 */
function pushScaffoldPlank(positions: number[], colors: number[]): void {
  pushLog(
    positions,
    colors,
    [SCAFFOLD.x, BASE_Y + 0.28, SCAFFOLD.z],
    [SCAFFOLD.x + 0.12, BASE_Y + 0.44, SCAFFOLD.z - 0.18],
    0.026,
    4,
    C.woodLight,
    false,
  )
}

/** 主帐的整顶帆布骨：本体（吃风区间）、脚下软阴影与门洞暖光 */
function tentPartsBone(enter: BuildEnter, name: string, fabric: TentFabric): BuildBone {
  const positions: number[] = []
  const colors: number[] = []
  const sway = pushTent(positions, colors, TENT, 'work1', fabric)
  const glowPositions: number[] = []
  const glowColors: number[] = []
  pushTentGlow(glowPositions, glowColors, TENT, sway, { floorY: GLOW_Y })
  return {
    kind: 'parts',
    parts: {
      body: buildingGeometryOf(
        positions,
        colors,
        `timber-camp-build-${name}`,
        tentSwayRanges(sway, TENT),
      ),
      shadow: shadowGeometry(name, [LUMBER_SHADOW.tent]),
      doorGlow: buildingGeometryOf(glowPositions, glowColors, `timber-camp-build-${name}-door-glow`),
    },
    enter,
  }
}

/** 建林场的扩建骨架：骨按扩建顺序排，位置都以主格格心为原点（新院在 ANNEX_X） */
export function buildTimberCampBuildSkeleton(): readonly BuildBone[] {
  const bones: BuildBone[] = []

  // —— 起手就有的建成伐木场：主格除帐篷外的家当、旧浅绿主帐、三棵主格松树，全程不动 ——
  bones.push(
    boneOf(STATIC, 'main-camp', pushLumberCampYard, [
      ...LUMBER_SHADOW.sawmill,
      LUMBER_SHADOW.logStack,
    ]),
  )
  bones.push(tentPartsBone(OLD_PRESENT(TIMELINE.tent.at), 'old-tent', LUMBER_TENT))
  bones.push({ kind: 'trees', trees: CAMP_TREES, enter: STATIC })

  // ① 放线备料：新院沿栏线放线桩拉绳、木料送到，院里的泥地斑一块块铺开
  bones.push(boneOf(TIMELINE.layout, 'layout', pushLayoutStakes, []))
  bones.push(boneOf(TIMELINE.kit, 'kit', pushTimberStack, [{ ...KIT_SPOT, radius: 0.28 }]))
  for (let index = 0; index < YARD_GROUND.length; index++) {
    bones.push(
      boneOf(
        shifted(TIMELINE.dirt, index * DIRT_STAGGER),
        `dirt-${index}`,
        (positions, colors) => pushYardDirtPatch(positions, colors, index),
        [],
      ),
    )
  }

  // ② 立架：院栏桩沿折线一根根插；苗床木框与拌土案的架子搭起来
  for (let index = 0; index < YARD_POST_TOTAL; index++) {
    bones.push(
      boneOf(
        shifted(TIMELINE.post, index * POST_STAGGER),
        `yard-post-${index}`,
        (positions, colors) => pushFenceLinePost(positions, colors, YARD_FENCE, index),
        [],
      ),
    )
  }
  bones.push(
    boneOf(
      TIMELINE.bedBox,
      'seed-bed-box',
      (positions, colors) => pushSeedBedBox(positions, colors, BED),
      [TIMBER_SHADOW.bed],
    ),
  )
  bones.push(
    boneOf(
      TIMELINE.benchFrame,
      'bench-frame',
      (positions, colors) => pushPottingBenchFrame(positions, colors, BENCH),
      [TIMBER_SHADOW.bench],
    ),
  )

  // ③ 上件：横杆落上院栏桩顶；苗床填土、苗冒出来；案上摆湿土盘与木箱、苗捆和水桶落位；帆布卷与踏架送到
  bones.push(
    boneOf(
      TIMELINE.rails,
      'yard-rails',
      (positions, colors) => pushFenceLineRails(positions, colors, YARD_FENCE),
      [],
    ),
  )
  bones.push(
    boneOf(
      TIMELINE.bedSoil,
      'seed-bed-soil',
      (positions, colors) => pushSeedBedSoil(positions, colors, BED),
      [],
    ),
  )
  bones.push(boneOf(TIMELINE.clods, 'clods', pushTimberClods, []))
  bones.push(
    boneOf(
      TIMELINE.bedSeedlings,
      'seed-bed-seedlings',
      (positions, colors) => pushSeedBedSeedlings(positions, colors, BED),
      [],
    ),
  )
  bones.push(
    boneOf(
      TIMELINE.benchTray,
      'bench-tray',
      (positions, colors) => pushPottingBenchTray(positions, colors, BENCH),
      [],
    ),
  )
  bones.push(
    boneOf(
      TIMELINE.benchCrate,
      'bench-crate',
      (positions, colors) => pushPottingBenchCrate(positions, colors, BENCH),
      [],
    ),
  )
  bones.push(
    boneOf(
      TIMELINE.bundle,
      'sapling-bundle',
      (positions, colors) => pushSaplingBundle(positions, colors, BUNDLE),
      [TIMBER_SHADOW.bundle],
    ),
  )
  bones.push(boneOf(TIMELINE.barrel, 'yard-barrel', pushYardBarrel, [TIMBER_SHADOW.barrel]))
  bones.push(
    boneOf(
      TIMELINE.roll,
      'roll',
      (positions, colors) => pushCanvasRoll(positions, colors, TENT, ROLL_ANGLE, TIMBER_TENT),
      [{ ...ROLL_SPOT, radius: 0.16 }],
    ),
  )
  bones.push(
    boneOf(TIMELINE.scaffold, 'scaffold', pushScaffoldTrestle, [
      { x: SCAFFOLD.x, z: SCAFFOLD.z, radius: 0.22 },
    ]),
  )
  bones.push(boneOf(TIMELINE.scaffoldPlank, 'scaffold-plank', pushScaffoldPlank, []))

  // ④ 铺布：旧帐退场；新主帐骨架立起，深色帆布从卷布落点铺开、沿揭开线撑上骨架
  bones.push(
    boneOf(
      TIMELINE.frame,
      'frame',
      (positions, colors) => pushTentFrame(positions, colors, TENT),
      [],
    ),
  )
  bones.push(tentPartsBone(TIMELINE.tent, 'main-tent', TIMBER_TENT))

  // ⑤ 落成：挖坑、插撑桩、铲子进土；散石落位；三棵院树按长势种下
  bones.push(
    boneOf(TIMELINE.pit, 'pit', (positions, colors) => pushPlantingPit(positions, colors, PIT), []),
  )
  for (let index = 0; index < PEBBLES.length; index++) {
    bones.push(
      boneOf(
        shifted(TIMELINE.pebble, index * PEBBLE_STAGGER),
        `pebble-${index}`,
        (positions, colors) => pushTimberPebble(positions, colors, index),
        [],
      ),
    )
  }
  bones.push(
    boneOf(
      TIMELINE.stakes,
      'sapling-stakes',
      (positions, colors) => pushSaplingStakes(positions, colors, PIT),
      [],
    ),
  )
  bones.push(
    boneOf(TIMELINE.spade, 'spade', (positions, colors) => pushSpade(positions, colors, SPADE), []),
  )
  for (let index = 0; index < YARD_TREES.length; index++) {
    bones.push({
      kind: 'trees',
      trees: [YARD_TREES[index]!],
      enter: shifted(TIMELINE.yardTrees, index * TREE_STAGGER),
    })
  }

  // —— 拆场收尾：旧浅绿主帐原地长回来，循环闭合回到起手的伐木场 ——
  const restore: BuildEnter = { kind: 'grow', at: RESTORE_AT, span: RESTORE_SPAN }
  bones.push(tentPartsBone(restore, 'old-tent-back', LUMBER_TENT))

  // —— 骨按进场时刻排序（同刻保持先后）；新院与换上的主帐按进场倒序统一分配退场窗 ——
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
