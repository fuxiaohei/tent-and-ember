/**
 * 渔场的施工动画：在水上搭木台、再起渔场的施工骨架（素材页「渔场施工」样张用）。
 *
 * 渔场落在水上，「场地」这一拍演的是搭木台（时间窗在 `TIMELINE`）：
 *   ① 场地（水面先落一圈暗印 → 八根墩子一根根打下去 → 桩腰上横撑 → 台面铺上去 → 爬梯搭上）
 *   ② 立架（主帐骨架长起来（揭开线上方） → 八根护栏桩一根根插 → 晾网架立柱上梁 → 晒鱼架立起）
 *   ③ 上件（两段护栏横杆落上桩顶 → 三只鱼箱错开落位 → 渔网挂上晾网架、鱼桶与系缆桩落位 →
 *      帆布卷与施工踏架送到）
 *   ④ 铺布（淡水蓝裙边的帆布从卷布落点铺开 → 揭开线往上升，布沿骨架撑起来）
 *   ⑤ 落成（踏架拆走 → 三条鱼倒挂上晒鱼架 → 四条渔获摊上台面）
 *
 * 建完停一拍，按进场倒序逐件退场，拆完正好接下一轮放线。
 * 揭开线（`BuildEnter.reveal`）与素材页同一机制：帆布在线下才画、骨架在线上才画。
 * 台面及其上的家当都按地面高度画、最后整块抬到墩子上（`liftVertices`）——
 * 每根骨自带这份抬升，落定帧与建成态同一个高度。
 *
 * 位置、比例、配色与建成态同一份（`fisheryStyle.ts`），件的画法在 `fisheryModel.ts` ——
 * 这里只排顺序与时间窗；姿态插值在 `core/buildMotion.ts`，挂节点在 `render/assetScene.ts`。
 */
import { shifted, type BuildEnter } from '@src/game/core/buildMotion'
import type { BuildBone } from '@src/game/models/types'
import { buildingGeometryOf } from '@src/game/models/kit/geometry'
import { pushSoftShadow } from '@src/game/models/kit/shadow'
import { pushFencePostAt, pushFenceRails } from '@src/game/models/kit/fence'
import {
  pushScaffoldPlank,
  pushScaffoldTrestle,
  skeletonBoneFactory,
  withUntil,
  type ShadowSpot,
} from '@src/game/models/buildings/buildSkeletonKit'
import {
  DECK_LIFT,
  DECK_TOP,
  FISHERY_SHADOW,
  liftVertices,
  pushBollardAt,
  pushCatchAt,
  pushDeck,
  pushDryRackFish,
  pushDryRackFrame,
  pushFishBarrel,
  pushFishBox,
  pushFisheryGlow,
  pushLadder,
  pushNetRackFrame,
  pushNetRackNet,
  pushPilingAt,
  pushPilingBraces,
  pushWaterShadow,
} from '@src/game/models/buildings/fisheryModel'
import {
  BARREL,
  BOXES,
  BOLLARDS,
  CATCH,
  DRY,
  FISHERY_TENT,
  NET,
  RAIL,
  TENT,
} from '@src/game/models/buildings/fisheryStyle'
import {
  pushCanvasRoll,
  pushTent,
  pushTentFrame,
  tentRadius,
  tentSwayRanges,
} from '@src/game/models/parts/tentModel'

/** 帆布卷搁在帐篷脚边的角度（弧度）：与工地态同一处 */
const ROLL_ANGLE = 0.35
/** 帆布卷的落点：铺开的布就从这儿往帐篷的位置展开 */
const ROLL_SPOT = {
  x: TENT.x + Math.cos(ROLL_ANGLE) * (tentRadius(TENT, 0) * 1.05 + 0.12),
  z: TENT.z + Math.sin(ROLL_ANGLE) * (tentRadius(TENT, 0) * 1.05 + 0.12),
}
/** 施工踏架（马凳 + 跳板）搁在帐篷左前的台面上：铺布时垫脚，布撑完拆走 */
const SCAFFOLD = { x: TENT.x - 0.22, z: TENT.z + 0.36 } as const
/** 护栏桩数：插桩与拆场按这个顺序排队 */
const POST_COUNT = RAIL.sections.reduce((total, section) => total + section.posts, 0)
/** 水下墩子数：打桩与拆场按这个顺序排队 */
const PILING_COUNT = 8
/** 墩子 / 护栏桩 / 鱼箱 / 系缆桩 / 晾鱼 / 渔获的错帧 */
const PILING_STAGGER = 0.01
const POST_STAGGER = 0.01
const BOX_STAGGER = 0.012
const BOLLARD_STAGGER = 0.01
const DRY_FISH_STAGGER = 0.01
const CATCH_STAGGER = 0.008

/** 拆场：按进场倒序逐件收回，全部落在 `1 + TEAR_DOWN` 内 */
const TEAR_FIRST = 1.012
const TEAR_LAST = 1.128

/**
 * 时间窗（施工进度 0~1，拆场段越过 1）：五拍之间各留 0.02~0.03 空当，一拍一个主意。
 * 带 `*_STAGGER` 的件从这里取基准窗，第 index 件往后错一段；工地件的 `until` 落在清场拍。
 */
const TIMELINE = {
  // ① 场地：水上搭木台
  waterShadow: { kind: 'pop', at: 0.015, span: 0.04 },
  piling: { kind: 'grow', at: 0.05, span: 0.045 },
  pilingBraces: { kind: 'fall', at: 0.15, span: 0.045, drop: 0.12, tilt: 0.1 },
  deck: { kind: 'fall', at: 0.185, span: 0.06, drop: 0.12 },
  ladder: { kind: 'fall', at: 0.235, span: 0.045, drop: 0.15, tilt: 0.2 },
  // ② 立架
  frame: { kind: 'grow', at: 0.28, span: 0.1, reveal: 'above' },
  post: { kind: 'grow', at: 0.3, span: 0.05 },
  netFrame: { kind: 'grow', at: 0.38, span: 0.06 },
  dryFrame: { kind: 'grow', at: 0.43, span: 0.05 },
  // ③ 上件
  railsLeft: { kind: 'fall', at: 0.5, span: 0.05, drop: 0.2, tilt: 0.12 },
  railsRight: { kind: 'fall', at: 0.52, span: 0.05, drop: 0.2, tilt: 0.12 },
  box: { kind: 'fall', at: 0.54, span: 0.05, drop: 0.15 },
  net: { kind: 'fall', at: 0.585, span: 0.05, drop: 0.15, settle: 0 },
  barrel: { kind: 'fall', at: 0.605, span: 0.045, drop: 0.15 },
  bollard: { kind: 'grow', at: 0.62, span: 0.045 },
  roll: { kind: 'fall', at: 0.63, span: 0.045, drop: 0.3, tilt: 0.12, until: 0.78 },
  scaffold: { kind: 'fall', at: 0.65, span: 0.045, drop: 0.3, until: 0.88 },
  scaffoldPlank: { kind: 'fall', at: 0.665, span: 0.045, drop: 0.3, tilt: 0.15, until: 0.895 },
  // ④ 铺布
  tent: { kind: 'unfurl', at: 0.7, span: 0.17, from: ROLL_SPOT, reveal: 'below' },
  // ⑤ 落成
  dryFish: { kind: 'fall', at: 0.9, span: 0.035, drop: 0.08, settle: 0 },
  catch: { kind: 'fall', at: 0.93, span: 0.035, drop: 0.06, settle: 0 },
} as const satisfies Record<string, BuildEnter>

/** 台面上的软阴影：压在台面往上一点，跟建成态同一个高度 */
function shadowGeometry(name: string, spots: readonly ShadowSpot[]): ReturnType<typeof buildingGeometryOf> {
  const positions: number[] = []
  pushSoftShadow(positions, spots, DECK_TOP + 0.002)
  return buildingGeometryOf(positions, [], `fishery-build-${name}-shadow`)
}

/** 一件台面上的骨：本体按地面高度画完，整块抬到墩子上，脚下软阴影压在台面上 */
function deckBone(
  enter: BuildEnter,
  name: string,
  push: (positions: number[], colors: number[]) => void,
  shadows: readonly ShadowSpot[],
): BuildBone {
  const positions: number[] = []
  const colors: number[] = []
  push(positions, colors)
  liftVertices(positions, 0, DECK_LIFT)
  return {
    kind: 'parts',
    parts: {
      body: buildingGeometryOf(positions, colors, `fishery-build-${name}`, []),
      shadow: shadowGeometry(name, shadows),
    },
    enter,
  }
}

/** 主帐帆布骨：本体抬到墩子上（吃风区间跟着抬），门洞暖光与脚下软阴影各一份 */
function tentBone(enter: BuildEnter): BuildBone {
  const positions: number[] = []
  const colors: number[] = []
  const sway = pushTent(positions, colors, TENT, 'work4', FISHERY_TENT)
  liftVertices(positions, 0, DECK_LIFT)
  const glowPositions: number[] = []
  const glowColors: number[] = []
  pushFisheryGlow(glowPositions, glowColors, sway)
  return {
    kind: 'parts',
    parts: {
      body: buildingGeometryOf(positions, colors, 'fishery-build-tent', tentSwayRanges(sway, TENT, DECK_LIFT)),
      shadow: shadowGeometry('tent', [FISHERY_SHADOW.tent]),
      doorGlow: buildingGeometryOf(glowPositions, glowColors, 'fishery-build-tent-door-glow'),
    },
    enter,
  }
}

/** 建一座渔场的施工骨架：骨按施工顺序排，位置都以格心为原点 */
export function buildFisheryBuildSkeleton(): readonly BuildBone[] {
  const bones: BuildBone[] = []
  const boneOf = skeletonBoneFactory('fishery-build')

  // ① 场地：水上搭木台 —— 先落水印，墩子一根根打下去，上横撑，铺台面，搭爬梯
  bones.push(boneOf(TIMELINE.waterShadow, 'water-shadow', pushWaterShadow, []))
  for (let index = 0; index < PILING_COUNT; index++) {
    bones.push(
      boneOf(
        shifted(TIMELINE.piling, index * PILING_STAGGER),
        `piling-${index}`,
        (positions, colors) => pushPilingAt(positions, colors, index),
        [],
      ),
    )
  }
  bones.push(boneOf(TIMELINE.pilingBraces, 'piling-braces', pushPilingBraces, []))
  bones.push(deckBone(TIMELINE.deck, 'deck', pushDeck, []))
  bones.push(boneOf(TIMELINE.ladder, 'ladder', pushLadder, []))

  // ② 立架：主帐骨架长起来（揭开线上方）；八根护栏桩一根根插；晾网架立柱上梁；晒鱼架立起
  bones.push(
    deckBone(
      TIMELINE.frame,
      'frame',
      (positions, colors) => pushTentFrame(positions, colors, TENT),
      [FISHERY_SHADOW.tent],
    ),
  )
  for (let index = 0; index < POST_COUNT; index++) {
    bones.push(
      deckBone(
        shifted(TIMELINE.post, index * POST_STAGGER),
        `rail-post-${index}`,
        (positions, colors) => pushFencePostAt(positions, colors, RAIL, index),
        [],
      ),
    )
  }
  bones.push(deckBone(TIMELINE.netFrame, 'net-frame', (positions, colors) => pushNetRackFrame(positions, colors, NET), [FISHERY_SHADOW.net]))
  bones.push(deckBone(TIMELINE.dryFrame, 'dry-frame', (positions, colors) => pushDryRackFrame(positions, colors, DRY), []))

  // ③ 上件：横杆落上桩顶；鱼箱、渔网、鱼桶与系缆桩错开落位；帆布卷与踏架送到
  for (const [enter, section, name] of [
    [TIMELINE.railsLeft, RAIL.sections[0]!, 'rails-left'],
    [TIMELINE.railsRight, RAIL.sections[1]!, 'rails-right'],
  ] as const) {
    bones.push(
      deckBone(
        enter,
        name,
        (positions, colors) => pushFenceRails(positions, colors, { ...RAIL, sections: [section] }),
        [],
      ),
    )
  }
  for (let index = 0; index < BOXES.length; index++) {
    bones.push(
      deckBone(
        shifted(TIMELINE.box, index * BOX_STAGGER),
        `box-${index}`,
        (positions, colors) => pushFishBox(positions, colors, BOXES[index]!),
        index === 0 ? [FISHERY_SHADOW.boxes] : [],
      ),
    )
  }
  bones.push(deckBone(TIMELINE.net, 'net', (positions, colors) => pushNetRackNet(positions, colors, NET), []))
  bones.push(deckBone(TIMELINE.barrel, 'barrel', (positions, colors) => pushFishBarrel(positions, colors, BARREL), []))
  for (let index = 0; index < BOLLARDS.length; index++) {
    bones.push(
      deckBone(
        shifted(TIMELINE.bollard, index * BOLLARD_STAGGER),
        `bollard-${index}`,
        (positions, colors) => pushBollardAt(positions, colors, index),
        [],
      ),
    )
  }
  bones.push(
    deckBone(
      TIMELINE.roll,
      'roll',
      (positions, colors) => pushCanvasRoll(positions, colors, TENT, ROLL_ANGLE, FISHERY_TENT),
      [{ ...ROLL_SPOT, radius: 0.16 }],
    ),
  )
  bones.push(
    deckBone(
      TIMELINE.scaffold,
      'scaffold',
      (positions, colors) => pushScaffoldTrestle(positions, colors, SCAFFOLD),
      [{ x: SCAFFOLD.x, z: SCAFFOLD.z, radius: 0.22 }],
    ),
  )
  bones.push(
    deckBone(
      TIMELINE.scaffoldPlank,
      'scaffold-plank',
      (positions, colors) => pushScaffoldPlank(positions, colors, SCAFFOLD, { x: SCAFFOLD.x + 0.12, z: SCAFFOLD.z - 0.18 }),
      [],
    ),
  )

  // ④ 铺布：帆布卷摊开到帐篷脚下，再沿揭开线撑上骨架（骨架在线上让位）
  bones.push(tentBone(TIMELINE.tent))

  // ⑤ 落成：三条鱼倒挂上晒鱼架；四条渔获摊上台面
  for (let index = 0; index < 3; index++) {
    bones.push(
      deckBone(
        shifted(TIMELINE.dryFish, index * DRY_FISH_STAGGER),
        `dry-fish-${index}`,
        (positions, colors) => pushDryRackFish(positions, colors, DRY, index),
        [],
      ),
    )
  }
  for (let index = 0; index < CATCH.length; index++) {
    bones.push(
      deckBone(
        shifted(TIMELINE.catch, index * CATCH_STAGGER),
        `catch-${index}`,
        (positions, colors) => pushCatchAt(positions, colors, index),
        [],
      ),
    )
  }

  // 骨按进场时刻排序（同刻保持先后）；退场窗按进场倒序统一分配：建完停一拍，从最后进的件往回拆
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
