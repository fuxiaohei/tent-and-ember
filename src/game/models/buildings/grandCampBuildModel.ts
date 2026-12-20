/**
 * 大营的扩建动画：从建好的基础营地扩成两格大营的施工骨架（素材页「大营扩建」样张用）。
 *
 * 起手就是建成的营地 —— 帐篷、火堆、旗、图腾柱、幼树从头到尾都在，扩建按真实工序分五拍
 * （时间窗在 `TIMELINE`）：
 *   ① 拆栏放线（旧圆栏的横杆先落、桩一根根拔 → 新栏线插放线桩拉绳 → 木料送到）
 *   ② 立架（折线栏的桩沿两格外沿一根根插 → 附属帐立骨架 → 货摊的柱与筐、石火塘落位）
 *   ③ 上件（折线栏上横杆 → 干草堆、火塘的柴、果摊布棚落下）
 *   ④ 铺布（帆布卷送到附属帐脚边 → 布从卷的落点铺开，沿揭开线撑上骨架）
 *   ⑤ 落成（逐块铺踏石、小松种下，放线与木料清走）
 *
 * 建完停一拍，拆场把扩建按进场**倒序**收回，旧圆栏在最后长回来 —— 循环闭合回到建成的营地。
 * 揭开线（`BuildEnter.reveal`）与素材页同一机制：帆布在线下才画、骨架在线上才画。
 *
 * 位置、比例、配色与建成态同一份（`grandCampStyle.ts` / `campStyle.ts`），件的画法在各自的
 * 模型文件里 —— 这里只排顺序与时间窗；姿态插值在 `core/buildMotion.ts`，挂节点在 `render/assetScene.ts`。
 */
import type { BuildEnter } from '@src/game/core/buildMotion'
import type { BuildBone } from '@src/game/models/types'
import {
  pushFence,
  pushFenceLinePost,
  pushFenceLineRails,
  pushFencePostAt,
  pushFenceRails,
  fenceLinePosts,
} from '@src/game/models/kit/fence'
import {
  pushPlanStakes,
  pushTimberKit,
  skeletonBoneFactory,
  STATIC_ENTER,
  tentCanvasBoneFactory,
} from '@src/game/models/buildings/buildSkeletonKit'
import { buildCampGeometry, pushFireRing } from './campModel'
import { BASE_FENCE_TONE, FENCE } from './campStyle'
import {
  ANNEX_FABRIC,
  ANNEX_VARIANT,
  HAY,
  HEARTH2,
  LINES,
  PEBBLES,
  ROLL_ANGLE,
  STALL,
  TENT2,
  TREES,
  ANNEX_X,
} from '@src/game/models/buildings/grandCampStyle'
import {
  pushHayStack,
  pushHearthLogs,
  pushStallFrame,
  pushStallRoof,
  pushYardPebble,
} from '@src/game/models/buildings/grandCampModel'
import {
  pushCanvasRoll,
  pushTentFrame,
  tentRadius,
} from '@src/game/models/parts/tentModel'

/** 帆布卷的落点：铺开的布就从这儿往附属帐的位置展开 */
const ROLL_SPOT = {
  x: TENT2.x + Math.cos(ROLL_ANGLE) * (tentRadius(TENT2, 0) * 1.05 + 0.12),
  z: TENT2.z + Math.sin(ROLL_ANGLE) * (tentRadius(TENT2, 0) * 1.05 + 0.12),
}
/** 木料沿附属院的西边码放。 */
const KIT_SPOT = { x: ANNEX_X - 0.66, z: -0.24, yaw: Math.PI / 2 } as const

/** 新栏的三条折线与桩位：后线 → 前线 → 东沿短栏，扩建从主格那头长出去 */
const LINE_POSTS = LINES.map((line) => fenceLinePosts(line))
const POST_TOTAL = LINE_POSTS.reduce((total, posts) => total + posts.length, 0)

/** 旧圆栏的桩数：拆旧栏按后插的先拔 */
const POST_COUNT = FENCE.sections.reduce((total, section) => total + section.posts, 0)

/** 栏桩与横杆的错帧：一根 / 一排隔多久 */
const POST_STAGGER = 0.009
const RAIL_STAGGER = 0.02
/** 拔旧栏的错帧：横杆先落、桩再一根根拔 */
const TEAR_RAIL_STAGGER = 0.015
const TEAR_POST_STAGGER = 0.011
/** 拆场拔折线栏的错帧：桩比横杆细碎 */
const TEAR_LINE_POST_STAGGER = 0.0008
const TEAR_LINE_RAIL_STAGGER = 0.004
/** 折线栏最后一根桩拔掉的时刻：旧圆栏等它清完再长回来 */
const LINE_POSTS_TEAR_END = 1.102 + (POST_TOTAL - 1) * TEAR_LINE_POST_STAGGER
/** 旧圆栏回补：让过最后一根折线栏桩，在拆场段内落定 */
const RESTORE_AT = LINE_POSTS_TEAR_END + 0.004
const RESTORE_SPAN = 0.015

/**
 * 时间窗（施工进度 0~1，拆场段越过 1）：五拍之间各留 0.02 空当，一拍一个主意。
 * 拆场段（1 之后）的 `until` 按进场**倒序**排 —— 建完停一拍，扩建按进场倒序收回，
 * 旧圆栏在最后一根折线栏桩拔掉后长回来，循环正好接回建成的营地。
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
  hay: { kind: 'fall', at: 0.56, span: 0.05, drop: 0.25, tilt: 0.1, until: 1.07 },
  hearthLogs: { kind: 'fall', at: 0.58, span: 0.045, drop: 0.15, tilt: 0.1, until: 1.062 },
  stallRoof: { kind: 'fall', at: 0.61, span: 0.05, drop: 0.25, tilt: 0.12, until: 1.052 },
  // ④ 铺布：帆布卷送到，布从卷的落点铺开、沿揭开线撑上骨架
  roll: { kind: 'fall', at: 0.68, span: 0.045, drop: 0.3, tilt: 0.12, until: 0.8 },
  tent: { kind: 'unfurl', at: 0.7, span: 0.17, from: ROLL_SPOT, reveal: 'below', until: 1.04 },
  // ⑤ 落成：踏石由主院铺向附属院，最后栽树
  pebble: { kind: 'fall', at: 0.88, span: 0.04, drop: 0.1, until: 1.026 },
  trees: { kind: 'grow', at: 0.94, span: 0.06, until: 1.012 },
  // 拆场收尾：旧圆栏长回来，循环闭合回到建成的营地
  fenceBack: { kind: 'grow', at: RESTORE_AT, span: RESTORE_SPAN },
} as const satisfies Record<string, BuildEnter>

const boneOf = skeletonBoneFactory('grand-camp-build')
const tentBone = tentCanvasBoneFactory('grand-camp-build')

/** 建大营的扩建骨架：骨按扩建顺序排，位置都以主格格心为原点 */
export function buildGrandCampBuildSkeleton(): readonly BuildBone[] {
  const camp = buildCampGeometry(false)
  const bones: BuildBone[] = [
    { kind: 'parts', parts: camp.parts, enter: STATIC_ENTER },
    { kind: 'flag', flag: camp.flags[0]!, enter: STATIC_ENTER },
    { kind: 'trees', trees: camp.trees, enter: STATIC_ENTER },
  ]

  // —— ① 拆栏放线：旧圆栏横杆先落、桩一根根拔（后插的先拔）——
  FENCE.sections.forEach((section, index) => {
    bones.push(
      boneOf(
        { kind: 'grow', at: 0, span: 0, until: 0.1 + index * TEAR_RAIL_STAGGER },
        `fence-rails-${section.from}`,
        (positions, colors) => pushFenceRails(positions, colors, { ...FENCE, sections: [section] }, BASE_FENCE_TONE),
        [],
      ),
    )
  })
  for (let index = 0; index < POST_COUNT; index++) {
    bones.push(
      boneOf(
        {
          kind: 'grow',
          at: 0,
          span: 0,
          until: 0.13 + (POST_COUNT - 1 - index) * TEAR_POST_STAGGER,
        },
        `fence-post-${index}`,
        (positions, colors) => pushFencePostAt(positions, colors, FENCE, index, BASE_FENCE_TONE),
        [],
      ),
    )
  }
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

  // —— ② 立架：折线栏的桩沿两格外沿一根根插，从主格那头长出去 ——
  let postIndex = 0
  LINE_POSTS.forEach((posts, lineIndex) => {
    posts.forEach((_, at) => {
      const index = postIndex++
      bones.push(
        boneOf(
          {
            kind: 'grow',
            at: 0.227 + index * POST_STAGGER,
            span: 0.05,
            // 拆场按插桩的倒序：后插的先拔
            until: 1.102 + (POST_TOTAL - 1 - index) * TEAR_LINE_POST_STAGGER,
          },
          `fence-line-post-${index}`,
          (positions, colors) => pushFenceLinePost(positions, colors, LINES[lineIndex]!, at, BASE_FENCE_TONE),
          [],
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
  bones.push(boneOf(TIMELINE.stall, 'stall', pushStallFrame, [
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
          at: 0.515 + index * RAIL_STAGGER,
          span: 0.05,
          drop: 0.2,
          tilt: 0.12,
          // 拆场后上的先落：与插桩的倒序一致
          until: 1.078 + (LINES.length - 1 - index) * TEAR_LINE_RAIL_STAGGER,
        },
        `fence-line-rails-${index}`,
        (positions, colors) => pushFenceLineRails(positions, colors, line, BASE_FENCE_TONE),
        [],
      ),
    )
  })
  bones.push(boneOf(TIMELINE.hay, 'hay', pushHayStack, [
    { x: HAY.x, z: HAY.z, radius: 0.3 },
  ]))
  bones.push(boneOf(TIMELINE.hearthLogs, 'hearth-logs', pushHearthLogs, []))
  bones.push(boneOf(TIMELINE.stallRoof, 'stall-roof', pushStallRoof, []))

  // —— ④ 铺布：帆布卷送到附属帐脚边，布从卷的落点铺开、沿揭开线撑上骨架 ——
  bones.push(
    boneOf(
      TIMELINE.roll,
      'roll',
      (positions, colors) => pushCanvasRoll(positions, colors, TENT2, ROLL_ANGLE, ANNEX_FABRIC),
      [{ ...ROLL_SPOT, radius: 0.16 }],
    ),
  )
  bones.push(
    tentBone(TIMELINE.tent, 'tent', TENT2, ANNEX_VARIANT, ANNEX_FABRIC, [
      { x: TENT2.x, z: TENT2.z, radius: 0.85 },
    ]),
  )

  PEBBLES.forEach((_, index) => {
    const { at, until } = TIMELINE.pebble
    bones.push(boneOf(
      { ...TIMELINE.pebble, at: at + index * 0.014, until: until - index * 0.002 },
      `stone-${index}`, (positions, colors) => pushYardPebble(positions, colors, index), [],
    ))
  })
  bones.push({ kind: 'trees', trees: TREES, enter: TIMELINE.trees })

  // —— 拆场收尾：旧圆栏长回来，循环闭合回到建成的营地 ——
  bones.push(
    boneOf(TIMELINE.fenceBack, 'fence-back', (positions, colors) => pushFence(positions, colors, FENCE, BASE_FENCE_TONE), []),
  )
  return bones
}
