/**
 * 居所的施工动画：从地基到建成的施工骨架（素材页「居所施工」样张用）。
 *
 * 按真实施工分五拍（时间窗在 `TIMELINE`）：
 *   ① 场地（放线桩与绳 → 夯土场坪与基槽 → 定位石、土堆、木料、绳圈落放）
 *   ② 立架（主帐骨架 → 八根栏桩从左右两侧一根根插 → 小帐骨架 → 晾衣绳立 T 柱拉绳）
 *   ③ 上件（两段栏横杆落上桩顶 → 火塘铺泥地、八块围石错开搬、码柴 → 水桶、长凳落位 →
 *      晾衣绳夹上三条毛巾 → 两卷帆布与施工踏架送到）
 *   ④ 铺布（主帐与小帐的帆布同时从各自卷布落点铺开 → 揭开线往上升，布沿骨架撑起来）
 *   ⑤ 落成（踏架拆走、地基清场 → 火塘换成一整块点着的灶（旧围石与柴同时让位）→
 *      三棵松错开种下）
 *
 * 建完停一拍，按进场倒序逐件退场，拆完正好接下一轮放线。
 * 揭开线（`BuildEnter.reveal`）与素材页同一机制：帆布在线下才画、骨架在线上才画。
 *
 * 位置、比例、配色与建成态同一份（`residenceStyle.ts`），件的画法在各自的模型文件里 ——
 * 这里只排顺序与时间窗；姿态插值在 `core/buildMotion.ts`，挂节点在 `render/assetScene.ts`。
 */
import type { BuildEnter } from '@src/game/core/buildMotion'
import type { BuildBone } from '@src/game/models/types'
import { BASE_Y, GLOW_Y, PATCH_Y, PALETTE } from '@src/game/models/kit/palette'
import { pushBeam, pushLog } from '@src/game/models/kit/primitives'
import { pushFencePostAt, pushFenceRails } from '@src/game/models/kit/fence'
import { buildingGeometryOf } from '@src/game/models/kit/geometry'
import {
  skeletonBoneFactory,
  shadowGeometryOf,
  type ShadowSpot,
} from '@src/game/models/buildings/buildSkeletonKit'
import { buildFoundationStages } from '@src/game/models/buildings/foundationModel'
import { flameGeometryOf, pushFlame, pushGlow } from '@src/game/models/parts/fire'
import {
  RESIDENCE_SHADOW,
  pushBench,
  pushClotheslineCloths,
  pushClotheslineFrame,
  pushHearth,
  pushHearthDirt,
  pushHearthLogs,
  pushHearthStone,
  pushWaterBarrel,
} from '@src/game/models/buildings/residenceModel'
import {
  BARREL,
  BENCH,
  FENCE,
  HEARTH,
  LINE,
  RESIDENCE_TENT,
  SMALL_TENT,
  TENT,
  TREES,
} from '@src/game/models/buildings/residenceStyle'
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

/** 帆布卷的落点：离帐篷脚边多远、朝哪个方向 */
function rollSpotOf(shape: TentShape, angle: number): { readonly x: number; readonly z: number } {
  const distance = tentRadius(shape, 0) * 1.05 + 0.12
  return {
    x: shape.x + Math.cos(angle) * distance,
    z: shape.z + Math.sin(angle) * distance,
  }
}

/** 主帐帆布卷搁在帐篷脚边的角度：与工地态同一处 */
const ROLL_ANGLE_MAIN = 0.35
const ROLL_SPOT_MAIN = rollSpotOf(TENT, ROLL_ANGLE_MAIN)
/** 小帐帆布卷的落点：搁在左后栏内的空地上 */
const ROLL_ANGLE_SMALL = -1.9
const ROLL_SPOT_SMALL = rollSpotOf(SMALL_TENT, ROLL_ANGLE_SMALL)
/** 施工踏架（马凳 + 跳板）搁在主帐后方：铺布时垫脚，布撑完拆走 */
const SCAFFOLD = { x: TENT.x + 0.1, z: TENT.z - 0.5 } as const
/** 栏桩数：插桩与拆场按这个顺序排队 */
const POST_COUNT = FENCE.sections.reduce((total, section) => total + section.posts, 0)
/** 火塘围石块数：与 `pushHearth` 的八块一致 */
const HEARTH_STONE_COUNT = 8

/** 错帧：栏桩 / 围石 / 松树各隔多久 */
const POST_STAGGER = 0.009
const STONE_STAGGER = 0.008
const TREE_STAGGER = 0.01

/** 拆场：按进场倒序逐件收回，全部落在 `1 + TEAR_DOWN` 内 */
const TEAR_FIRST = 1.012
const TEAR_LAST = 1.128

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
 * 带 `*_STAGGER` 的件从这里取基准窗，第 index 件往后错一段；工地件的 `until` 落在换件或清场拍。
 */
const TIMELINE = {
  // ① 场地
  layout: { kind: 'grow', at: 0, span: 0.06, until: 0.86 },
  pad: { kind: 'grow', at: 0.02, span: 0.08, until: 0.86 },
  kit: { kind: 'fall', at: 0.08, span: 0.07, drop: 0.25, tilt: 0.1, until: 0.86 },
  // ② 立架
  frameMain: { kind: 'grow', at: 0.18, span: 0.11, reveal: 'above' },
  post: { kind: 'grow', at: 0.21, span: 0.05 },
  frameSmall: { kind: 'grow', at: 0.28, span: 0.08, reveal: 'above' },
  clothesline: { kind: 'grow', at: 0.32, span: 0.08 },
  // ③ 上件
  railsLeft: { kind: 'fall', at: 0.43, span: 0.05, drop: 0.2, tilt: 0.12 },
  railsRight: { kind: 'fall', at: 0.45, span: 0.05, drop: 0.2, tilt: 0.12 },
  hearthDirt: { kind: 'pop', at: 0.47, span: 0.04, until: 0.91 },
  hearthStone: { kind: 'fall', at: 0.48, span: 0.04, drop: 0.12 },
  barrel: { kind: 'fall', at: 0.5, span: 0.045, drop: 0.15, tilt: 0.06 },
  bench: { kind: 'fall', at: 0.52, span: 0.045, drop: 0.15, tilt: 0.12 },
  cloths: { kind: 'fall', at: 0.53, span: 0.04, drop: 0.08, tilt: 0.08 },
  hearthLogs: { kind: 'fall', at: 0.55, span: 0.045, drop: 0.15, until: 0.91 },
  rollMain: { kind: 'fall', at: 0.61, span: 0.045, drop: 0.3, tilt: 0.12, until: 0.76 },
  rollSmall: { kind: 'fall', at: 0.62, span: 0.045, drop: 0.3, tilt: 0.12, until: 0.76 },
  scaffold: { kind: 'fall', at: 0.63, span: 0.045, drop: 0.3, until: 0.87 },
  scaffoldPlank: { kind: 'fall', at: 0.645, span: 0.045, drop: 0.3, tilt: 0.15, until: 0.885 },
  // ④ 铺布
  tentMain: { kind: 'unfurl', at: 0.68, span: 0.17, from: ROLL_SPOT_MAIN, reveal: 'below' },
  tentSmall: { kind: 'unfurl', at: 0.68, span: 0.17, from: ROLL_SPOT_SMALL, reveal: 'below' },
  // ⑤ 落成
  tree: { kind: 'grow', at: 0.9, span: 0.05 },
  fire: { kind: 'pop', at: 0.91, span: 0.05 },
} as const satisfies Record<string, BuildEnter>

/** 施工踏架的马凳：两条 A 字腿顶一根横杠 —— 铺布时垫脚，布撑完拆走 */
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

/** 跳板：从马凳顶斜靠到主帐后侧的裙边上，人踩着够得着布 */
function pushScaffoldPlank(positions: number[], colors: number[]): void {
  pushLog(
    positions,
    colors,
    [SCAFFOLD.x, BASE_Y + 0.28, SCAFFOLD.z],
    [TENT.x + 0.02, BASE_Y + 0.44, TENT.z - 0.2],
    0.026,
    4,
    C.woodLight,
    false,
  )
}

/** 一顶帐篷的整顶帆布骨：本体（吃风区间）、脚下软阴影与门洞暖光 */
function tentPartsBone(
  enter: BuildEnter,
  name: string,
  shape: TentShape,
  variant: TentVariant,
  fabric: TentFabric,
  shadowSpot: ShadowSpot,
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
        `residence-build-${name}`,
        tentSwayRanges(sway, shape),
      ),
      shadow: shadowGeometryOf(`residence-build-${name}-shadow`, [shadowSpot]),
      doorGlow: buildingGeometryOf(glowPositions, glowColors, `residence-build-${name}-door-glow`),
    },
    enter,
  }
}

/** 建一座居所的施工骨架：骨按施工顺序排，位置都以格心为原点 */
export function buildResidenceBuildSkeleton(): readonly BuildBone[] {
  const bones: BuildBone[] = []
  const boneOf = skeletonBoneFactory('residence-build')
  const shadowGeometry = (name: string, spots: readonly ShadowSpot[]) =>
    shadowGeometryOf(`residence-build-${name}-shadow`, spots)

  // ① 场地：先放线，再夯场坪与基槽，最后落定位石、土堆、木料与绳圈
  const foundation = buildFoundationStages()
  bones.push({
    kind: 'parts',
    parts: { body: foundation.layout, shadow: shadowGeometry('layout', []) },
    enter: TIMELINE.layout,
  })
  bones.push({
    kind: 'parts',
    parts: { body: foundation.pad, shadow: shadowGeometry('pad', []) },
    enter: TIMELINE.pad,
  })
  bones.push({
    kind: 'parts',
    parts: { body: foundation.kit, shadow: foundation.shadow },
    enter: TIMELINE.kit,
  })

  // ② 立架：主帐骨架长起来；栏桩从左右两侧一根根插；小帐骨架与晾衣绳立起来
  bones.push(
    boneOf(
      TIMELINE.frameMain,
      'frame-main',
      (positions, colors) => pushTentFrame(positions, colors, TENT),
      [RESIDENCE_SHADOW.tent],
    ),
  )
  for (let index = 0; index < POST_COUNT; index++) {
    bones.push(
      boneOf(
        shifted(TIMELINE.post, index * POST_STAGGER),
        `fence-post-${index}`,
        (positions, colors) => pushFencePostAt(positions, colors, FENCE, index),
        [],
      ),
    )
  }
  bones.push(
    boneOf(
      TIMELINE.frameSmall,
      'frame-small',
      (positions, colors) => pushTentFrame(positions, colors, SMALL_TENT),
      [RESIDENCE_SHADOW.smallTent],
    ),
  )
  bones.push(
    boneOf(
      TIMELINE.clothesline,
      'clothesline-frame',
      (positions, colors) => pushClotheslineFrame(positions, colors, LINE),
      [RESIDENCE_SHADOW.lineFrom, RESIDENCE_SHADOW.lineTo],
    ),
  )

  // ③ 上件：横杆落上桩顶；火塘铺泥地、围石与柴落位；水桶、长凳、晾衣绳布条落位；帆布卷与踏架送到
  for (const [enter, section, name] of [
    [TIMELINE.railsLeft, FENCE.sections[0]!, 'rails-left'],
    [TIMELINE.railsRight, FENCE.sections[1]!, 'rails-right'],
  ] as const) {
    bones.push(
      boneOf(
        enter,
        name,
        (positions, colors) => pushFenceRails(positions, colors, { ...FENCE, sections: [section] }),
        [],
      ),
    )
  }
  bones.push(
    boneOf(
      TIMELINE.hearthDirt,
      'hearth-dirt',
      (positions, colors) => pushHearthDirt(positions, colors, HEARTH),
      [RESIDENCE_SHADOW.hearth],
    ),
  )
  for (let index = 0; index < HEARTH_STONE_COUNT; index++) {
    bones.push(
      boneOf(
        shifted({ ...TIMELINE.hearthStone, until: TIMELINE.fire.at }, index * STONE_STAGGER),
        `hearth-stone-${index}`,
        (positions, colors) => pushHearthStone(positions, colors, HEARTH, index),
        [],
      ),
    )
  }
  bones.push(
    boneOf(
      TIMELINE.barrel,
      'water-barrel',
      (positions, colors) => pushWaterBarrel(positions, colors, BARREL),
      [RESIDENCE_SHADOW.barrel],
    ),
  )
  bones.push(
    boneOf(
      TIMELINE.bench,
      'bench',
      (positions, colors) => pushBench(positions, colors, BENCH),
      [RESIDENCE_SHADOW.bench],
    ),
  )
  bones.push(
    boneOf(
      TIMELINE.cloths,
      'clothesline-cloths',
      (positions, colors) => pushClotheslineCloths(positions, colors, LINE),
      [],
    ),
  )
  bones.push(
    boneOf(
      TIMELINE.hearthLogs,
      'hearth-logs',
      (positions, colors) => pushHearthLogs(positions, colors, HEARTH),
      [],
    ),
  )
  bones.push(
    boneOf(
      TIMELINE.rollMain,
      'roll-main',
      (positions, colors) => pushCanvasRoll(positions, colors, TENT, ROLL_ANGLE_MAIN, RESIDENCE_TENT),
      [{ ...ROLL_SPOT_MAIN, radius: 0.16 }],
    ),
  )
  bones.push(
    boneOf(
      TIMELINE.rollSmall,
      'roll-small',
      (positions, colors) => pushCanvasRoll(positions, colors, SMALL_TENT, ROLL_ANGLE_SMALL, RESIDENCE_TENT),
      [{ ...ROLL_SPOT_SMALL, radius: 0.16 }],
    ),
  )
  bones.push(
    boneOf(TIMELINE.scaffold, 'scaffold', pushScaffoldTrestle, [
      { x: SCAFFOLD.x, z: SCAFFOLD.z, radius: 0.22 },
    ]),
  )
  bones.push(boneOf(TIMELINE.scaffoldPlank, 'scaffold-plank', pushScaffoldPlank, []))

  // ④ 铺布：两顶帐篷的帆布同时从各自卷布落点铺开，揭开线沿骨架升起（骨架在线上让位）
  bones.push(
    tentPartsBone(TIMELINE.tentMain, 'tent-main', TENT, 'home', RESIDENCE_TENT, RESIDENCE_SHADOW.tent),
  )
  bones.push(
    tentPartsBone(
      TIMELINE.tentSmall,
      'tent-small',
      SMALL_TENT,
      'mini',
      RESIDENCE_TENT,
      RESIDENCE_SHADOW.smallTent,
    ),
  )

  // ⑤ 落成：火塘换成点着的灶（旧围石与柴同时让位）；三棵松错开种下
  {
    const positions: number[] = []
    const colors: number[] = []
    pushHearth(positions, colors, HEARTH)
    const flamePositions: number[] = []
    const flameHeights: number[] = []
    const flameCores: number[] = []
    pushFlame(flamePositions, flameHeights, flameCores)
    const glowPositions: number[] = []
    const glowColors: number[] = []
    pushGlow(glowPositions, glowColors, HEARTH.x, HEARTH.z, 0.42, GLOW_Y)
    bones.push({
      kind: 'parts',
      parts: {
        body: buildingGeometryOf(positions, colors, 'residence-build-fire', []),
        shadow: shadowGeometry('fire', [RESIDENCE_SHADOW.hearth]),
        flame: flameGeometryOf(flamePositions, flameHeights, flameCores, 'residence-build-flame'),
        flameAt: { x: HEARTH.x, y: PATCH_Y + 0.05, z: HEARTH.z },
        glow: buildingGeometryOf(glowPositions, glowColors, 'residence-build-glow'),
      },
      enter: TIMELINE.fire,
    })
  }
  for (let index = 0; index < TREES.length; index++) {
    bones.push({
      kind: 'trees',
      trees: [TREES[index]!],
      enter: shifted(TIMELINE.tree, index * TREE_STAGGER),
    })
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
