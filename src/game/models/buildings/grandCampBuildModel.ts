/**
 * 大营的扩建动画：从建好的基础营地扩成两格大营的施工骨架（素材页「大营扩建」样张用）。
 *
 * 起手就是建成的营地 —— 帐篷、火堆、旗、图腾柱、幼树从头到尾都在，扩建按真实工序分五拍
 * （时间窗在 `TIMELINE`）：
 *   ① 拆栏放线（旧圆栏的横杆先落、桩一根根拔 → 新栏线插放线桩拉绳 → 木料送到）
 *   ② 立架（折线栏的桩沿两格外沿一根根插 → 附属帐立骨架 → 货摊的柱与筐、石火塘落位）
 *   ③ 上件（折线栏上横杆 → 干草堆、火塘的柴、货摊棚板落下）
 *   ④ 铺布（帆布卷送到附属帐脚边 → 布从卷的落点铺开，沿揭开线撑上骨架）
 *   ⑤ 落成（散石落下、小松种下，放线与木料清走）
 *
 * 建完停一拍，拆场把扩建按进场**倒序**收回，旧圆栏在最后长回来 —— 循环闭合回到建成的营地。
 * 揭开线（`BuildEnter.reveal`）与素材页同一机制：帆布在线下才画、骨架在线上才画。
 *
 * 位置、比例、配色与建成态同一份（`grandCampStyle.ts` / `campStyle.ts`），件的画法在各自的
 * 模型文件里 —— 这里只排顺序与时间窗；姿态插值在 `core/buildMotion.ts`，挂节点在 `render/assetScene.ts`。
 */
import type { BuildEnter } from '@src/game/core/buildMotion'
import type { BuildBone } from '@src/game/models/types'
import { flameGeometryOf, pushFlame, pushGlow } from '@src/game/models/parts/fire'
import { BASE_Y, GLOW_Y, PALETTE } from '@src/game/models/kit/palette'
import {
  pushFence,
  pushFenceLinePost,
  pushFenceLineRails,
  pushFencePostAt,
  pushFenceRails,
  fenceLinePosts,
  type FenceShape,
} from '@src/game/models/kit/fence'
import { pushBeam, pushCone, pushLog } from '@src/game/models/kit/primitives'
import { pushSoftShadow } from '@src/game/models/kit/shadow'
import { buildingGeometryOf, localFrame, polarPoint } from '@src/game/models/kit/geometry'
import { pushFireRing, pushFireplace, pushFirewood } from '@src/game/models/buildings/campModel'
import {
  CAMP_TENT,
  FENCE,
  FIRE,
  FLAGPOLE,
  SAPLINGS,
  TENT,
  TOTEM,
} from '@src/game/models/buildings/campStyle'
import {
  BACK_FENCE,
  FRONT_FENCE,
  HAY,
  HEARTH2,
  STALL,
  STUB_FENCE,
  TENT2,
  TREES,
  ANNEX_X,
} from '@src/game/models/buildings/grandCampStyle'
import {
  pushHayStack,
  pushHearthLogs,
  pushStallFrame,
  pushStallRoof,
  pushYardPebbles,
} from '@src/game/models/buildings/grandCampModel'
import {
  buildFlagGeometry,
  pushFlagpoleBase,
  pushFlagpoleCap,
} from '@src/game/models/parts/flagModel'
import {
  pushCanvasRoll,
  pushTent,
  pushTentFrame,
  pushTentGlow,
  tentRadius,
  tentSwayRanges,
} from '@src/game/models/parts/tentModel'
import { pushTotem } from '@src/game/models/parts/totemModel'

const C = PALETTE

/** 起手就在、扩建全程不动的件：窗开在 0、零时长落定 */
const STATIC: BuildEnter = { kind: 'grow', at: 0, span: 0 }

/** 帆布卷搁在附属帐脚边的角度（弧度）：与工地态同一处 */
const ROLL_ANGLE = 0.2
/** 帆布卷的落点：铺开的布就从这儿往附属帐的位置展开 */
const ROLL_SPOT = {
  x: TENT2.x + Math.cos(ROLL_ANGLE) * (tentRadius(TENT2, 0) * 1.05 + 0.12),
  z: TENT2.z + Math.sin(ROLL_ANGLE) * (tentRadius(TENT2, 0) * 1.05 + 0.12),
}
/** 修栏的木料码在附属院北沿（院外）：开工送到，落成前清走 */
const KIT_SPOT = { x: ANNEX_X - 0.53, z: -0.85, yaw: 0.5 } as const

/** 新栏的三条折线与桩位：后线 → 前线 → 东沿短栏，扩建从主格那头长出去 */
const LINES = [BACK_FENCE, FRONT_FENCE, STUB_FENCE] as const
const LINE_POSTS = LINES.map((line) => fenceLinePosts(line))
const POST_TOTAL = LINE_POSTS.reduce((total, posts) => total + posts.length, 0)

/** 旧圆栏八根桩的角度（度）：与营地施工的插桩同序，拆场按它的倒序拔 */
const POST_ANGLES = FENCE.sections.flatMap((section) =>
  Array.from({ length: section.posts }, (_, index) =>
    section.from + ((section.to - section.from) * index) / (section.posts - 1),
  ),
)

/**
 * 时间窗（施工进度 0~1，拆场段越过 1）：拍与拍之间留 0.02~0.03 的空当，一拍一个主意。
 * 拆场段（1 之后）的 `until` 按进场**倒序**排 —— 建完停一拍，扩建按进场倒序收回，
 * 旧圆栏在最后长回来，循环正好接回建成的营地。
 */
const TIMELINE = {
  // ① 拆栏放线：旧圆栏横杆先落、桩后拔（错帧见下），放线与木料进场
  layout: { kind: 'grow', at: 0.05, span: 0.06, until: 0.9 },
  kit: { kind: 'fall', at: 0.1, span: 0.06, drop: 0.25, tilt: 0.1, until: 0.92 },
  // ② 立架：折线栏的桩一根根插（错帧见下），附属帐立骨架，货摊、石火塘落位
  tentFrame: { kind: 'grow', at: 0.38, span: 0.1, reveal: 'above', until: 1.098 },
  stall: { kind: 'fall', at: 0.42, span: 0.05, drop: 0.2, until: 1.094 },
  hearth: { kind: 'fall', at: 0.45, span: 0.045, drop: 0.15, until: 1.09 },
  // ③ 上件：折线栏上横杆（错帧见下），干草堆、火塘的柴、货摊棚板落下
  hay: { kind: 'fall', at: 0.54, span: 0.05, drop: 0.25, tilt: 0.1, until: 1.07 },
  hearthLogs: { kind: 'fall', at: 0.57, span: 0.045, drop: 0.15, tilt: 0.1, until: 1.062 },
  stallRoof: { kind: 'fall', at: 0.6, span: 0.05, drop: 0.25, tilt: 0.12, until: 1.052 },
  // ④ 铺布：帆布卷送到，布从卷的落点铺开、沿揭开线撑上骨架
  roll: { kind: 'fall', at: 0.63, span: 0.045, drop: 0.3, tilt: 0.12, until: 0.78 },
  tent: { kind: 'unfurl', at: 0.67, span: 0.17, from: ROLL_SPOT, reveal: 'below', until: 1.04 },
  // ⑤ 落成：散石落下、小松种下；放线与木料的 `until` 在上面，落成前清走
  pebbles: { kind: 'fall', at: 0.87, span: 0.04, drop: 0.15, until: 1.026 },
  trees: { kind: 'grow', at: 0.91, span: 0.05, until: 1.012 },
  // 拆场收尾：旧圆栏长回来，循环闭合回到建成的营地
  fenceBack: { kind: 'grow', at: 1.105, span: 0.03 },
} as const satisfies Record<string, BuildEnter>

/** 栏桩与横杆的错帧：一根 / 一排隔多久 */
const POST_STAGGER = 0.009
const RAIL_STAGGER = 0.02
/** 拔旧栏的错帧：横杆先落、桩再一根根拔 */
const TEAR_RAIL_STAGGER = 0.015
const TEAR_POST_STAGGER = 0.011
/** 拆场拔折线栏的错帧：桩比横杆细碎 */
const TEAR_LINE_POST_STAGGER = 0.0012
const TEAR_LINE_RAIL_STAGGER = 0.004

interface ShadowSpot {
  readonly x: number
  readonly z: number
  readonly radius: number
}

/** 一份软阴影几何：按影点撒；没影子的件给空表（BuildingParts 的 shadow 必填） */
function shadowGeometry(name: string, spots: readonly ShadowSpot[]): ReturnType<typeof buildingGeometryOf> {
  const positions: number[] = []
  pushSoftShadow(positions, spots)
  return buildingGeometryOf(positions, [], `grand-camp-build-${name}-shadow`)
}

/** 一份静件骨：本体一份、脚下软阴影一份；没有影子的件给空阴影 */
function boneOf(
  enter: BuildEnter,
  name: string,
  push: (positions: number[], colors: number[]) => void,
  shadows: readonly ShadowSpot[],
): BuildBone {
  const positions: number[] = []
  const colors: number[] = []
  push(positions, colors)
  return {
    kind: 'parts',
    parts: {
      body: buildingGeometryOf(positions, colors, `grand-camp-build-${name}`, []),
      shadow: shadowGeometry(name, shadows),
    },
    enter,
  }
}

/** 旧圆栏一根桩的影点 */
function postSpot(angle: number): ShadowSpot {
  const [x, , z] = polarPoint(0, 0, FENCE.radius, (angle * Math.PI) / 180, 0)
  return { x, z, radius: 0.09 }
}

/** 旧圆栏一段的影点：贴着栏线撒三小团 */
function fenceSpots(section: FenceShape['sections'][number]): readonly ShadowSpot[] {
  return [0, 1, 2].map((step) =>
    postSpot(section.from + ((section.to - section.from) * step) / 2),
  )
}

/**
 * 放线：新栏线的转折点各插一根小木桩、桩间拉一道细绳 ——
 * 栏要修到哪儿先标出来；旧栏拔完了，地界靠它撑着。
 */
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

/** 修栏的木料：三根原木码成两层，搁在附属院北沿的院外 */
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

/** 建大营的扩建骨架：骨按扩建顺序排，位置都以主格格心为原点 */
export function buildGrandCampBuildSkeleton(): readonly BuildBone[] {
  const bones: BuildBone[] = []

  // —— 起手就有的建成营地：帐篷 / 火堆 / 旗杆 / 图腾柱 / 旗 / 幼树，扩建全程不动 ——
  {
    const positions: number[] = []
    const colors: number[] = []
    const sway = pushTent(positions, colors, TENT, 'living', CAMP_TENT)
    const glowPositions: number[] = []
    const glowColors: number[] = []
    pushTentGlow(glowPositions, glowColors, TENT, sway, { floorY: GLOW_Y })
    bones.push({
      kind: 'parts',
      parts: {
        body: buildingGeometryOf(
          positions,
          colors,
          'grand-camp-build-camp-tent',
          tentSwayRanges(sway, TENT),
        ),
        shadow: shadowGeometry('camp-tent', [{ x: TENT.x, z: TENT.z, radius: 1 }]),
        doorGlow: buildingGeometryOf(glowPositions, glowColors, 'grand-camp-build-camp-door-glow'),
      },
      enter: STATIC,
    })
  }
  {
    const positions: number[] = []
    const colors: number[] = []
    pushFireplace(positions, colors, FIRE)
    pushFirewood(positions, colors, FIRE)
    const flamePositions: number[] = []
    const flameHeights: number[] = []
    const flameCores: number[] = []
    pushFlame(flamePositions, flameHeights, flameCores)
    const glowPositions: number[] = []
    const glowColors: number[] = []
    pushGlow(glowPositions, glowColors, FIRE.x, FIRE.z, 0.6, GLOW_Y)
    bones.push({
      kind: 'parts',
      parts: {
        body: buildingGeometryOf(positions, colors, 'grand-camp-build-camp-fire', []),
        shadow: shadowGeometry('camp-fire', [
          { x: FIRE.x, z: FIRE.z, radius: 0.24 },
          { x: FIRE.x - 0.28, z: FIRE.z + 0.13, radius: 0.18 },
        ]),
        flame: flameGeometryOf(flamePositions, flameHeights, flameCores, 'grand-camp-build-flame'),
        flameAt: { x: FIRE.x, y: FIRE.baseY, z: FIRE.z },
        glow: buildingGeometryOf(glowPositions, glowColors, 'grand-camp-build-camp-glow'),
      },
      enter: STATIC,
    })
  }
  bones.push(
    boneOf(
      STATIC,
      'camp-pole',
      (positions, colors) => {
        pushFlagpoleBase(positions, colors, FLAGPOLE)
        pushFlagpoleCap(positions, colors, FLAGPOLE)
      },
      [{ x: FLAGPOLE.x, z: FLAGPOLE.z, radius: 0.3 }],
    ),
  )
  bones.push(
    boneOf(STATIC, 'camp-totem', (positions, colors) => pushTotem(positions, colors, TOTEM), [
      { x: TOTEM.x, z: TOTEM.z, radius: 0.34 },
    ]),
  )
  bones.push({ kind: 'flag', flag: buildFlagGeometry(FLAGPOLE), enter: STATIC })
  bones.push({ kind: 'trees', trees: SAPLINGS, enter: STATIC })

  // —— ① 拆栏放线：旧圆栏横杆先落、桩一根根拔（后插的先拔）——
  FENCE.sections.forEach((section, index) => {
    bones.push(
      boneOf(
        { kind: 'grow', at: 0, span: 0, until: 0.1 + index * TEAR_RAIL_STAGGER },
        `fence-rails-${section.from}`,
        (positions, colors) => pushFenceRails(positions, colors, { ...FENCE, sections: [section] }),
        fenceSpots(section),
      ),
    )
  })
  POST_ANGLES.forEach((angle, index) => {
    bones.push(
      boneOf(
        {
          kind: 'grow',
          at: 0,
          span: 0,
          until: 0.13 + (POST_ANGLES.length - 1 - index) * TEAR_POST_STAGGER,
        },
        `fence-post-${index}`,
        (positions, colors) => pushFencePostAt(positions, colors, FENCE, index),
        [postSpot(angle)],
      ),
    )
  })
  bones.push(boneOf(TIMELINE.layout, 'layout', pushLayoutStakes, []))
  bones.push(boneOf(TIMELINE.kit, 'kit', pushTimberStack, [{ ...KIT_SPOT, radius: 0.35 }]))

  // —— ② 立架：折线栏的桩沿两格外沿一根根插，从主格那头长出去 ——
  let postIndex = 0
  LINE_POSTS.forEach((posts, lineIndex) => {
    posts.forEach((post, at) => {
      const index = postIndex++
      bones.push(
        boneOf(
          {
            kind: 'grow',
            at: 0.22 + index * POST_STAGGER,
            span: 0.05,
            // 拆场按插桩的倒序：后插的先拔
            until: 1.102 + (POST_TOTAL - 1 - index) * TEAR_LINE_POST_STAGGER,
          },
          `fence-line-post-${index}`,
          (positions, colors) => pushFenceLinePost(positions, colors, LINES[lineIndex]!, at),
          [{ x: post.x, z: post.z, radius: 0.07 }],
        ),
      )
    })
  })
  bones.push(
    boneOf(
      TIMELINE.tentFrame,
      'tent-frame',
      (positions, colors) => pushTentFrame(positions, colors, TENT2),
      [{ x: TENT2.x, z: TENT2.z, radius: 0.85 }],
    ),
  )
  bones.push(boneOf(TIMELINE.stall, 'stall', (positions, colors) => pushStallFrame(positions, colors, STALL), [
    { x: STALL.x, z: STALL.z, radius: 0.5 },
  ]))
  bones.push(boneOf(TIMELINE.hearth, 'hearth', (positions, colors) => pushFireRing(positions, colors, HEARTH2), [
    { x: HEARTH2.x, z: HEARTH2.z, radius: 0.3 },
  ]))

  // —— ③ 上件：折线栏上横杆，干草堆、火塘的柴、货摊棚板落下 ——
  LINES.forEach((line, index) => {
    bones.push(
      boneOf(
        {
          kind: 'fall',
          at: 0.48 + index * RAIL_STAGGER,
          span: 0.05,
          drop: 0.2,
          tilt: 0.12,
          // 拆场后上的先落：与插桩的倒序一致
          until: 1.078 + (LINES.length - 1 - index) * TEAR_LINE_RAIL_STAGGER,
        },
        `fence-line-rails-${index}`,
        (positions, colors) => pushFenceLineRails(positions, colors, line),
        [],
      ),
    )
  })
  bones.push(boneOf(TIMELINE.hay, 'hay', (positions, colors) => pushHayStack(positions, colors, HAY), [
    { x: HAY.x, z: HAY.z, radius: 0.3 },
  ]))
  bones.push(boneOf(TIMELINE.hearthLogs, 'hearth-logs', pushHearthLogs, []))
  bones.push(boneOf(TIMELINE.stallRoof, 'stall-roof', (positions, colors) => pushStallRoof(positions, colors, STALL), []))

  // —— ④ 铺布：帆布卷送到附属帐脚边，布从卷的落点铺开、沿揭开线撑上骨架 ——
  bones.push(
    boneOf(
      TIMELINE.roll,
      'roll',
      (positions, colors) => pushCanvasRoll(positions, colors, TENT2, ROLL_ANGLE, CAMP_TENT),
      [{ ...ROLL_SPOT, radius: 0.16 }],
    ),
  )
  {
    const positions: number[] = []
    const colors: number[] = []
    const sway = pushTent(positions, colors, TENT2, 'work1', CAMP_TENT)
    const glowPositions: number[] = []
    const glowColors: number[] = []
    pushTentGlow(glowPositions, glowColors, TENT2, sway, { floorY: GLOW_Y })
    bones.push({
      kind: 'parts',
      parts: {
        body: buildingGeometryOf(
          positions,
          colors,
          'grand-camp-build-tent',
          tentSwayRanges(sway, TENT2),
        ),
        shadow: shadowGeometry('tent', [{ x: TENT2.x, z: TENT2.z, radius: 0.85 }]),
        doorGlow: buildingGeometryOf(glowPositions, glowColors, 'grand-camp-build-door-glow'),
      },
      enter: TIMELINE.tent,
    })
  }

  // —— ⑤ 落成：散石落下、小松种下；放线与木料在上面清走 ——
  bones.push(boneOf(TIMELINE.pebbles, 'pebbles', pushYardPebbles, []))
  bones.push({ kind: 'trees', trees: TREES, enter: TIMELINE.trees })

  // —— 拆场收尾：旧圆栏长回来，循环闭合回到建成的营地 ——
  bones.push(
    boneOf(TIMELINE.fenceBack, 'fence-back', (positions, colors) => pushFence(positions, colors, FENCE), [
      ...POST_ANGLES.map(postSpot),
      ...FENCE.sections.flatMap(fenceSpots),
    ]),
  )
  return bones
}
