/**
 * 石院居所（居所升级）的扩建动画：从建好的居所扩成两格石院居所的施工骨架
 * （素材页「石院居所扩建」样张用）。
 *
 * 起手就是建成的居所 —— 主格的两顶帐篷、晾衣绳、水桶、长凳、火塘与三棵松全程不动；
 * 木栏换石栏、新院新建，按真实工序分五拍：
 *   ① 放线备料（新院沿栏线插放线桩拉绳 → 修栏与搭菜圃的木料送到 → 院里踩实的泥地斑铺开）
 *   ② 立架（旧木栏退场，主格换插石栏桩 → 新院栏桩沿折线一根根插 → 中帐与小帐立骨架）
 *   ③ 上件（主格石栏横杆落上桩顶、新院栏横杆落下 → 菜圃木框与土、晾架、石凳、水缸、坐木落位 →
 *      两卷帆布送到院中两顶帐篷脚边）
 *   ④ 铺布（院中两顶帐篷的石灰帆布从各自卷布落点铺开、沿揭开线撑上骨架）
 *   ⑤ 落成（放线木料清场 → 菜圃里两行菜长出来 → 两棵院树按长势种下）
 *
 * 建完停一拍，拆场把新院与石栏按进场**倒序**收回；最后旧木栏原地长回来
 * —— 循环闭合回到起手的居所。
 * 揭开线（`BuildEnter.reveal`）与素材页同一机制：帆布在线下才画、骨架在线上才画。
 *
 * 位置、比例、配色与建成态同一份（`stoneResidenceStyle.ts` / `residenceStyle.ts`），
 * 件的画法在各自的模型文件里 —— 这里只排顺序与时间窗。
 */
import type { BuildEnter } from '@src/game/core/buildMotion'
import type { BuildBone } from '@src/game/models/types'
import { BASE_Y, GLOW_Y, PATCH_Y, PALETTE } from '@src/game/models/kit/palette'
import { pushBeam, pushCone, pushLog } from '@src/game/models/kit/primitives'
import {
  fenceLinePosts,
  pushFence,
  pushFenceLinePost,
  pushFenceLineRails,
  pushFencePostAt,
  pushFenceRails,
} from '@src/game/models/kit/fence'
import { buildingGeometryOf, localFrame } from '@src/game/models/kit/geometry'
import {
  skeletonBoneFactory,
  shadowGeometryOf,
  type ShadowSpot,
} from '@src/game/models/buildings/buildSkeletonKit'
import { flameGeometryOf, pushFlame, pushGlow } from '@src/game/models/parts/fire'
import { STONE_FENCE } from '@src/game/models/buildings/greatCampStyle'
import { pushStump } from '@src/game/models/buildings/greatCampModel'
import { RESIDENCE_SHADOW, pushResidenceYard } from '@src/game/models/buildings/residenceModel'
import {
  FENCE,
  HEARTH,
  RESIDENCE_TENT,
  SMALL_TENT as MAIN_SMALL_TENT,
  TENT,
  TREES as MAIN_TREES,
} from '@src/game/models/buildings/residenceStyle'
import {
  ANNEX_BENCH,
  ANNEX_JAR,
  ANNEX_RACK,
  ANNEX_TREES,
  ANNEX_X,
  MID_TENT,
  SMALL_TENT as ANNEX_SMALL_TENT,
  STONE_RESIDENCE_TENT,
  STUMP,
  YARD_GROUND,
} from '@src/game/models/buildings/stoneResidenceStyle'
import {
  STONE_RESIDENCE_SHADOW,
  pushCornerBench,
  pushDryingRack,
  pushPlotCrops,
  pushPlotFrame,
  pushPlotSoil,
  pushStoneResidenceGroundPatch,
  pushWaterJar,
} from '@src/game/models/buildings/stoneResidenceModel'
import { YARD_FENCE } from '@src/game/models/buildings/timberCampStyle'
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
import type { TentFabric } from '@src/game/models/parts/tentPalette'

const C = PALETTE

/** 起手就在、扩建全程不动的件：窗开在 0、零时长落定 */
const STATIC: BuildEnter = { kind: 'grow', at: 0, span: 0 }
/** 起手就有、开工后换走的旧件：零时长落定，到 `until` 硬切退场 */
const OLD_PRESENT = (until: number): BuildEnter => ({ kind: 'grow', at: 0, span: 0, until })

/** 帆布卷的落点：离帐篷脚边多远、朝哪个方向 */
function rollSpotOf(shape: TentShape, angle: number): { readonly x: number; readonly z: number } {
  const distance = tentRadius(shape, 0) * 1.05 + 0.12
  return {
    x: shape.x + Math.cos(angle) * distance,
    z: shape.z + Math.sin(angle) * distance,
  }
}

/** 两卷帆布各搁在院中帐篷脚边的角度与落点 */
const ROLL_ANGLE_MID = -2.88
const ROLL_SPOT_MID = rollSpotOf(MID_TENT, ROLL_ANGLE_MID)
const ROLL_ANGLE_ANNEX_SMALL = -1.6
const ROLL_SPOT_ANNEX_SMALL = rollSpotOf(ANNEX_SMALL_TENT, ROLL_ANGLE_ANNEX_SMALL)
/** 修栏与搭菜圃的木料码在院子入口内侧：开工送到，落成前清走 */
const KIT_SPOT = { x: ANNEX_X - 0.68, z: -0.02, yaw: 0.2 } as const
/** 主格栏桩数 / 新院栏桩数：插桩与拆场按这个顺序排队 */
const MAIN_POST_COUNT = FENCE.sections.reduce((total, section) => total + section.posts, 0)
const YARD_POST_TOTAL = fenceLinePosts(YARD_FENCE).length

/** 错帧：主格栏桩 / 新院栏桩 / 泥地斑 / 院树各隔多久 */
const MAIN_POST_STAGGER = 0.009
const YARD_POST_STAGGER = 0.008
const DIRT_STAGGER = 0.006
const TREE_STAGGER = 0.012

/** 拆场：新院与石栏按进场倒序收回；旧木栏在最后长回来 */
const TEAR_FIRST = 1.012
const TEAR_LAST = 1.112
const RESTORE_AT = 1.116
const RESTORE_SPAN = 0.015

const boneOf = skeletonBoneFactory('stone-residence-build')
const shadowGeometry = (name: string, spots: readonly ShadowSpot[]) =>
  shadowGeometryOf(`stone-residence-build-${name}-shadow`, spots)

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
  // ② 立架：旧木栏退场，主格换石栏桩；新院栏桩沿折线插；两顶院帐立骨架
  mainPost: { kind: 'grow', at: 0.2, span: 0.05 },
  annexPost: { kind: 'grow', at: 0.27, span: 0.05 },
  frameMid: { kind: 'grow', at: 0.32, span: 0.08, reveal: 'above' },
  frameAnnexSmall: { kind: 'grow', at: 0.34, span: 0.08, reveal: 'above' },
  // ③ 上件
  railsMainLeft: { kind: 'fall', at: 0.43, span: 0.05, drop: 0.2, tilt: 0.12 },
  railsMainRight: { kind: 'fall', at: 0.45, span: 0.05, drop: 0.2, tilt: 0.12 },
  annexRails: { kind: 'fall', at: 0.47, span: 0.05, drop: 0.2, tilt: 0.12 },
  plotFrame: { kind: 'fall', at: 0.48, span: 0.05, drop: 0.1, tilt: 0.05 },
  plotSoil: { kind: 'fall', at: 0.5, span: 0.04, drop: 0.06 },
  rack: { kind: 'fall', at: 0.51, span: 0.045, drop: 0.18, tilt: 0.12 },
  cornerBench: { kind: 'fall', at: 0.52, span: 0.045, drop: 0.15, tilt: 0.1 },
  waterJar: { kind: 'fall', at: 0.54, span: 0.045, drop: 0.12, tilt: 0.05 },
  stump: { kind: 'fall', at: 0.56, span: 0.04, drop: 0.12, tilt: 0.08 },
  rollMid: { kind: 'fall', at: 0.61, span: 0.045, drop: 0.3, tilt: 0.12, until: 0.76 },
  rollAnnexSmall: { kind: 'fall', at: 0.62, span: 0.045, drop: 0.3, tilt: 0.12, until: 0.76 },
  // ④ 铺布：院中两顶帐篷的帆布同时铺开，揭开线沿骨架升起
  tentMid: { kind: 'unfurl', at: 0.68, span: 0.17, from: ROLL_SPOT_MID, reveal: 'below' },
  tentAnnexSmall: { kind: 'unfurl', at: 0.68, span: 0.17, from: ROLL_SPOT_ANNEX_SMALL, reveal: 'below' },
  // ⑤ 落成
  crops: { kind: 'grow', at: 0.885, span: 0.07 },
  tree: { kind: 'grow', at: 0.9, span: 0.05 },
} as const satisfies Record<string, BuildEnter>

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

/** 修栏与搭菜圃的木料：三根原木码成两层，搁在院子入口内侧 */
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

/** 一顶帐篷的整顶帆布骨：本体（吃风区间）、脚下软阴影与门洞暖光 */
function tentPartsBone(
  enter: BuildEnter,
  name: string,
  shape: TentShape,
  variant: TentVariant,
  fabric: TentFabric,
  shadows: readonly ShadowSpot[],
): BuildBone {
  const positions: number[] = []
  const colors: number[] = []
  const sway = pushTent(positions, colors, shape, variant, fabric)
  const glowPositions: number[] = []
  const glowColors: number[] = []
  pushTentGlow(glowPositions, glowColors, shape, sway, { floorY: GLOW_Y })
  return {
    kind: 'parts',
    parts: {
      body: buildingGeometryOf(
        positions,
        colors,
        `stone-residence-build-${name}`,
        tentSwayRanges(sway, shape),
      ),
      shadow: shadowGeometry(name, shadows),
      doorGlow: buildingGeometryOf(glowPositions, glowColors, `stone-residence-build-${name}-door-glow`),
    },
    enter,
  }
}

/** 主格原地不动的家当：晾衣绳、水桶、长凳与烧着的火塘（两顶主帐与木栏之外的全部） */
function mainYardBone(): BuildBone {
  const positions: number[] = []
  const colors: number[] = []
  pushResidenceYard(positions, colors)
  const flamePositions: number[] = []
  const flameHeights: number[] = []
  const flameCores: number[] = []
  pushFlame(flamePositions, flameHeights, flameCores)
  const glowPositions: number[] = []
  const glowColors: number[] = []
  pushGlow(glowPositions, glowColors, HEARTH.x, HEARTH.z, 0.42, GLOW_Y)
  return {
    kind: 'parts',
    parts: {
      body: buildingGeometryOf(positions, colors, 'stone-residence-build-main-yard', []),
      shadow: shadowGeometry('main-yard', [
        RESIDENCE_SHADOW.lineFrom,
        RESIDENCE_SHADOW.lineTo,
        RESIDENCE_SHADOW.barrel,
        RESIDENCE_SHADOW.bench,
        RESIDENCE_SHADOW.hearth,
      ]),
      flame: flameGeometryOf(flamePositions, flameHeights, flameCores, 'stone-residence-build-main-flame'),
      flameAt: { x: HEARTH.x, y: PATCH_Y + 0.05, z: HEARTH.z },
      glow: buildingGeometryOf(glowPositions, glowColors, 'stone-residence-build-main-glow'),
    },
    enter: STATIC,
  }
}

/** 建石院居所的扩建骨架：骨按扩建顺序排，位置都以主格格心为原点（新院在 ANNEX_X） */
export function buildStoneResidenceBuildSkeleton(): readonly BuildBone[] {
  const bones: BuildBone[] = []

  // —— 起手就有的建成居所：主格家当与火塘、两顶主帐、旧木栏、三棵主格松树 ——
  bones.push(mainYardBone())
  bones.push(
    tentPartsBone(STATIC, 'main-tent', TENT, 'home', RESIDENCE_TENT, [RESIDENCE_SHADOW.tent]),
  )
  bones.push(
    tentPartsBone(
      STATIC,
      'main-tent-small',
      MAIN_SMALL_TENT,
      'mini',
      RESIDENCE_TENT,
      [RESIDENCE_SHADOW.smallTent],
    ),
  )
  bones.push(
    boneOf(OLD_PRESENT(TIMELINE.mainPost.at), 'old-main-fence', (positions, colors) => {
      pushFence(positions, colors, FENCE)
    }, []),
  )
  bones.push({ kind: 'trees', trees: MAIN_TREES, enter: STATIC })

  // ① 放线备料：新院沿栏线放线桩拉绳、木料送到，院里的泥地斑一块块铺开
  bones.push(boneOf(TIMELINE.layout, 'layout', pushLayoutStakes, []))
  bones.push(boneOf(TIMELINE.kit, 'kit', pushTimberStack, [{ ...KIT_SPOT, radius: 0.28 }]))
  for (let index = 0; index < YARD_GROUND.length; index++) {
    bones.push(
      boneOf(
        shifted(TIMELINE.dirt, index * DIRT_STAGGER),
        `dirt-${index}`,
        (positions, colors) => pushStoneResidenceGroundPatch(positions, colors, index),
        [],
      ),
    )
  }

  // ② 立架：主格旧木栏退场后石栏桩一根根插；新院石栏桩沿折线插；两顶院帐立骨架
  for (let index = 0; index < MAIN_POST_COUNT; index++) {
    bones.push(
      boneOf(
        shifted(TIMELINE.mainPost, index * MAIN_POST_STAGGER),
        `main-post-${index}`,
        (positions, colors) => pushFencePostAt(positions, colors, FENCE, index, STONE_FENCE),
        [],
      ),
    )
  }
  for (let index = 0; index < YARD_POST_TOTAL; index++) {
    bones.push(
      boneOf(
        shifted(TIMELINE.annexPost, index * YARD_POST_STAGGER),
        `yard-post-${index}`,
        (positions, colors) => pushFenceLinePost(positions, colors, YARD_FENCE, index, STONE_FENCE),
        [],
      ),
    )
  }
  bones.push(
    boneOf(
      TIMELINE.frameMid,
      'mid-frame',
      (positions, colors) => pushTentFrame(positions, colors, MID_TENT),
      [STONE_RESIDENCE_SHADOW.mid],
    ),
  )
  bones.push(
    boneOf(
      TIMELINE.frameAnnexSmall,
      'annex-small-frame',
      (positions, colors) => pushTentFrame(positions, colors, ANNEX_SMALL_TENT),
      [STONE_RESIDENCE_SHADOW.small],
    ),
  )

  // ③ 上件：主格与新院石栏横杆落上桩顶；菜圃木框与土、晾架、石凳、水缸、坐木落位；四卷帆布与踏架送到
  for (const [enter, section, name] of [
    [TIMELINE.railsMainLeft, FENCE.sections[0]!, 'main-rails-left'],
    [TIMELINE.railsMainRight, FENCE.sections[1]!, 'main-rails-right'],
  ] as const) {
    bones.push(
      boneOf(
        enter,
        name,
        (positions, colors) =>
          pushFenceRails(positions, colors, { ...FENCE, sections: [section] }, STONE_FENCE),
        [],
      ),
    )
  }
  bones.push(
    boneOf(
      TIMELINE.annexRails,
      'yard-rails',
      (positions, colors) => pushFenceLineRails(positions, colors, YARD_FENCE, STONE_FENCE),
      [],
    ),
  )
  bones.push(
    boneOf(TIMELINE.plotFrame, 'plot-frame', pushPlotFrame, [STONE_RESIDENCE_SHADOW.plot]),
  )
  bones.push(boneOf(TIMELINE.plotSoil, 'plot-soil', pushPlotSoil, []))
  bones.push(
    boneOf(
      TIMELINE.rack,
      'drying-rack',
      (positions, colors) => pushDryingRack(positions, colors, ANNEX_RACK),
      [STONE_RESIDENCE_SHADOW.rack],
    ),
  )
  bones.push(
    boneOf(
      TIMELINE.cornerBench,
      'corner-bench',
      (positions, colors) => pushCornerBench(positions, colors, ANNEX_BENCH),
      [STONE_RESIDENCE_SHADOW.bench],
    ),
  )
  bones.push(
    boneOf(
      TIMELINE.waterJar,
      'water-jar',
      (positions, colors) => pushWaterJar(positions, colors, ANNEX_JAR),
      [STONE_RESIDENCE_SHADOW.jar],
    ),
  )
  bones.push(
    boneOf(TIMELINE.stump, 'stump', (positions, colors) => pushStump(positions, colors, STUMP), []),
  )
  bones.push(
    boneOf(
      TIMELINE.rollMid,
      'roll-mid',
      (positions, colors) => pushCanvasRoll(positions, colors, MID_TENT, ROLL_ANGLE_MID, STONE_RESIDENCE_TENT),
      [{ ...ROLL_SPOT_MID, radius: 0.16 }],
    ),
  )
  bones.push(
    boneOf(
      TIMELINE.rollAnnexSmall,
      'roll-annex-small',
      (positions, colors) =>
        pushCanvasRoll(positions, colors, ANNEX_SMALL_TENT, ROLL_ANGLE_ANNEX_SMALL, STONE_RESIDENCE_TENT),
      [{ ...ROLL_SPOT_ANNEX_SMALL, radius: 0.16 }],
    ),
  )
  // ④ 铺布：院中两顶帐篷的帆布同时从各自卷布落点铺开、沿揭开线撑上骨架（骨架在线上让位）
  bones.push(
    tentPartsBone(
      TIMELINE.tentMid,
      'mid-tent',
      MID_TENT,
      'mini',
      STONE_RESIDENCE_TENT,
      [STONE_RESIDENCE_SHADOW.mid],
    ),
  )
  bones.push(
    tentPartsBone(
      TIMELINE.tentAnnexSmall,
      'annex-small-tent',
      ANNEX_SMALL_TENT,
      'mini',
      STONE_RESIDENCE_TENT,
      [STONE_RESIDENCE_SHADOW.small],
    ),
  )

  // ⑤ 落成：菜圃里两行菜长出来；两棵院树按长势种下
  bones.push(boneOf(TIMELINE.crops, 'plot-crops', pushPlotCrops, []))
  for (let index = 0; index < ANNEX_TREES.length; index++) {
    bones.push({
      kind: 'trees',
      trees: [ANNEX_TREES[index]!],
      enter: shifted(TIMELINE.tree, index * TREE_STAGGER),
    })
  }

  // —— 拆场收尾：旧木栏原地长回来，循环闭合回到起手的居所 ——
  const restore: BuildEnter = { kind: 'grow', at: RESTORE_AT, span: RESTORE_SPAN }
  bones.push(boneOf(restore, 'old-fence-back', (positions, colors) => pushFence(positions, colors, FENCE), []))

  // —— 骨按进场时刻排序（同刻保持先后）；新院与石栏按进场倒序统一分配退场窗 ——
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
