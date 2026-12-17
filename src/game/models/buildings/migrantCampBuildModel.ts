/**
 * 迁移者营地的施工动画：从地基到建成的施工骨架（素材页「迁移者营地施工」样张用）。
 *
 * 按真实施工分五拍（时间窗在 `TIMELINE`）：
 *   ① 场地（放线桩与绳 → 夯土场坪 → 定位石、土堆、木料、绳圈落放）
 *   ② 立架（家常小帐骨架 → 四根栏桩沿左后一根根插 → 路标桩立桩 → 短旗杆立杆）
 *   ③ 上件（栏横杆落上桩顶 → 路标桩钉上两块指路板 → 火塘铺泥地、八块围石一块块搬、码柴 →
 *      行囊堆落位 → 三脚架吊锅架到火上 → 帆布卷与施工踏架送到）
 *   ④ 铺布（风尘色帆布从卷布落点铺开 → 揭开线往上升，布沿骨架撑起来）
 *   ⑤ 落成（踏架拆走、地基清场 → 旗杆扣帽、短旗升起 → 火塘点着（旧围石与柴同时让位）→ 两棵幼树错开种下）
 *
 * 建完停一拍，按进场倒序逐件退场，拆完正好接下一轮放线。
 * 揭开线（`BuildEnter.reveal`）与素材页同一机制：帆布在线下才画、骨架在线上才画。
 *
 * 位置、比例、配色与建成态同一份（`migrantCampStyle.ts`），件的画法在各自的模型文件里 ——
 * 这里只排顺序与时间窗；姿态插值在 `core/buildMotion.ts`，挂节点在 `render/assetScene.ts`。
 */
import type { BuildEnter } from '@src/game/core/buildMotion'
import type { BuildBone } from '@src/game/models/types'
import { BASE_Y, GLOW_Y, PALETTE } from '@src/game/models/kit/palette'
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
  pushFireDirt,
  pushFireplace,
  pushFireplaceLogs,
  pushFireStone,
} from '@src/game/models/buildings/campModel'
import {
  buildFlagGeometry,
  pushFlagpoleBase,
  pushFlagpoleCap,
} from '@src/game/models/parts/flagModel'
import {
  MIGRANT_CAMP_SHADOW,
  pushBundles,
  pushSignpostBoard,
  pushSignpostPost,
  pushTripodPot,
} from '@src/game/models/buildings/migrantCampModel'
import {
  BUNDLES,
  FENCE,
  FIRE,
  FLAGPOLE,
  MIGRANT_TENT,
  SAPLINGS,
  SIGNPOST,
  TENT,
} from '@src/game/models/buildings/migrantCampStyle'
import {
  pushCanvasRoll,
  pushTent,
  pushTentFrame,
  pushTentGlow,
  tentRadius,
  tentSwayRanges,
} from '@src/game/models/parts/tentModel'

const C = PALETTE

/** 帆布卷搁在帐篷脚边的角度（弧度）：与工地态同一处 */
const ROLL_ANGLE = 0.35
/** 帆布卷的落点：铺开的布就从这儿往帐篷的位置展开 */
const ROLL_SPOT = {
  x: TENT.x + Math.cos(ROLL_ANGLE) * (tentRadius(TENT, 0) * 1.05 + 0.12),
  z: TENT.z + Math.sin(ROLL_ANGLE) * (tentRadius(TENT, 0) * 1.05 + 0.12),
}
/** 施工踏架（马凳 + 跳板）搁在帐篷右侧：铺布时垫脚，布撑完拆走 */
const SCAFFOLD = { x: TENT.x + 0.4, z: TENT.z + 0.37 } as const
/** 栏桩数：插桩与拆场按这个顺序排队 */
const POST_COUNT = FENCE.sections.reduce((total, section) => total + section.posts, 0)
/** 火塘围石的块数：与 `pushFireplace` 的八块一致 */
const FIRE_STONE_COUNT = 8

/** 错帧：栏桩 / 围石 / 指路板 / 幼树各隔多久 */
const POST_STAGGER = 0.01
const STONE_STAGGER = 0.008
const BOARD_STAGGER = 0.02
const TREE_STAGGER = 0.01
const STONE_SPAN = 0.04
const BOARD_SPAN = 0.04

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
  frame: { kind: 'grow', at: 0.18, span: 0.11, reveal: 'above' },
  post: { kind: 'grow', at: 0.21, span: 0.05 },
  signPost: { kind: 'grow', at: 0.31, span: 0.08 },
  flagBase: { kind: 'grow', at: 0.32, span: 0.08 },
  // ③ 上件
  rails: { kind: 'fall', at: 0.43, span: 0.05, drop: 0.2, tilt: 0.12 },
  fireDirt: { kind: 'pop', at: 0.44, span: 0.04, until: 0.91 },
  fireStone: { kind: 'fall', at: 0.46, span: STONE_SPAN, drop: 0.12 },
  signBoard: { kind: 'fall', at: 0.48, span: BOARD_SPAN, drop: 0.12, tilt: 0.12 },
  fireLogs: { kind: 'fall', at: 0.54, span: 0.045, drop: 0.15, until: 0.91 },
  bundles: { kind: 'fall', at: 0.56, span: 0.045, drop: 0.2, tilt: 0.1 },
  tripodPot: { kind: 'fall', at: 0.57, span: 0.045, drop: 0.18, tilt: 0.06 },
  roll: { kind: 'fall', at: 0.61, span: 0.045, drop: 0.3, tilt: 0.12, until: 0.76 },
  scaffold: { kind: 'fall', at: 0.63, span: 0.045, drop: 0.3, until: 0.87 },
  scaffoldPlank: { kind: 'fall', at: 0.645, span: 0.045, drop: 0.3, tilt: 0.15, until: 0.885 },
  // ④ 铺布
  tent: { kind: 'unfurl', at: 0.68, span: 0.17, from: ROLL_SPOT, reveal: 'below' },
  // ⑤ 落成
  cap: { kind: 'fall', at: 0.88, span: 0.04, drop: 0.2 },
  flag: { kind: 'lift', at: 0.9, span: 0.05 },
  fire: { kind: 'pop', at: 0.91, span: 0.05 },
  tree: { kind: 'grow', at: 0.9, span: 0.05 },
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

/** 跳板：从马凳顶斜靠到帐篷的裙边上，人踩着够得着布 */
function pushScaffoldPlank(positions: number[], colors: number[]): void {
  pushLog(
    positions,
    colors,
    [SCAFFOLD.x, BASE_Y + 0.28, SCAFFOLD.z],
    [TENT.x + 0.12, BASE_Y + 0.44, TENT.z + 0.1],
    0.026,
    4,
    C.woodLight,
    false,
  )
}

/** 建一座迁移者营地的施工骨架：骨按施工顺序排，位置都以格心为原点 */
export function buildMigrantCampBuildSkeleton(): readonly BuildBone[] {
  const bones: BuildBone[] = []
  const boneOf = skeletonBoneFactory('migrant-camp-build')
  const shadowGeometry = (name: string, spots: readonly ShadowSpot[]) =>
    shadowGeometryOf(`migrant-camp-build-${name}-shadow`, spots)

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

  // ② 立架：帐篷骨架长起来；栏桩沿左后一根根插；路标桩立桩；短旗杆立杆
  bones.push(
    boneOf(
      TIMELINE.frame,
      'frame',
      (positions, colors) => pushTentFrame(positions, colors, TENT),
      [MIGRANT_CAMP_SHADOW.tent],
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
      TIMELINE.signPost,
      'sign-post',
      (positions, colors) => pushSignpostPost(positions, colors, SIGNPOST),
      [MIGRANT_CAMP_SHADOW.signpost],
    ),
  )
  bones.push(
    boneOf(
      TIMELINE.flagBase,
      'flag-base',
      (positions, colors) => pushFlagpoleBase(positions, colors, FLAGPOLE),
      [MIGRANT_CAMP_SHADOW.flagpole],
    ),
  )

  // ③ 上件：横杆落上桩顶；指路板钉上桩；火塘围石与码柴；行囊堆落位；吊锅架到火上；帆布卷与踏架送到
  bones.push(
    boneOf(
      TIMELINE.rails,
      'rails',
      (positions, colors) => pushFenceRails(positions, colors, FENCE),
      [],
    ),
  )
  bones.push(
    boneOf(
      TIMELINE.fireDirt,
      'fire-dirt',
      (positions, colors) => pushFireDirt(positions, colors, FIRE),
      [],
    ),
  )
  for (let index = 0; index < FIRE_STONE_COUNT; index++) {
    bones.push(
      boneOf(
        {
          kind: 'fall',
          at: TIMELINE.fireStone.at + index * STONE_STAGGER,
          span: TIMELINE.fireStone.span,
          drop: TIMELINE.fireStone.drop,
          until: TIMELINE.fire.at,
        },
        `fire-stone-${index}`,
        (positions, colors) => pushFireStone(positions, colors, FIRE, index),
        [],
      ),
    )
  }
  for (let index = 0; index < 2; index++) {
    bones.push(
      boneOf(
        shifted(TIMELINE.signBoard, index * BOARD_STAGGER),
        `sign-board-${index}`,
        (positions, colors) => pushSignpostBoard(positions, colors, SIGNPOST, index),
        [],
      ),
    )
  }
  bones.push(
    boneOf(
      TIMELINE.fireLogs,
      'fire-logs',
      (positions, colors) => pushFireplaceLogs(positions, colors, FIRE),
      [],
    ),
  )
  bones.push(
    boneOf(
      TIMELINE.bundles,
      'bundles',
      (positions, colors) => pushBundles(positions, colors, BUNDLES),
      [MIGRANT_CAMP_SHADOW.bundles],
    ),
  )
  bones.push(
    boneOf(
      TIMELINE.tripodPot,
      'tripod-pot',
      (positions, colors) => pushTripodPot(positions, colors, FIRE),
      [],
    ),
  )
  bones.push(
    boneOf(
      TIMELINE.roll,
      'roll',
      (positions, colors) => pushCanvasRoll(positions, colors, TENT, ROLL_ANGLE, MIGRANT_TENT),
      [{ ...ROLL_SPOT, radius: 0.16 }],
    ),
  )
  bones.push(
    boneOf(TIMELINE.scaffold, 'scaffold', pushScaffoldTrestle, [
      { x: SCAFFOLD.x, z: SCAFFOLD.z, radius: 0.22 },
    ]),
  )
  bones.push(boneOf(TIMELINE.scaffoldPlank, 'scaffold-plank', pushScaffoldPlank, []))

  // ④ 铺布：帆布卷摊开到帐篷脚下，再沿揭开线撑上骨架（骨架在线上让位）
  {
    const positions: number[] = []
    const colors: number[] = []
    const sway = pushTent(positions, colors, TENT, 'home', MIGRANT_TENT)
    const glowPositions: number[] = []
    const glowColors: number[] = []
    pushTentGlow(glowPositions, glowColors, TENT, sway, { floorY: GLOW_Y })
    bones.push({
      kind: 'parts',
      parts: {
        body: buildingGeometryOf(
          positions,
          colors,
          'migrant-camp-build-tent',
          tentSwayRanges(sway, TENT),
        ),
        shadow: shadowGeometry('tent', [MIGRANT_CAMP_SHADOW.tent]),
        doorGlow: buildingGeometryOf(glowPositions, glowColors, 'migrant-camp-build-door-glow'),
      },
      enter: TIMELINE.tent,
    })
  }

  // ⑤ 落成：旗杆扣帽、短旗升起；火塘点着（旧围石与柴同时让位）；两棵幼树错开种下
  bones.push(
    boneOf(
      TIMELINE.cap,
      'cap',
      (positions, colors) => pushFlagpoleCap(positions, colors, FLAGPOLE),
      [],
    ),
  )
  bones.push({ kind: 'flag', flag: buildFlagGeometry(FLAGPOLE), enter: TIMELINE.flag })
  {
    const positions: number[] = []
    const colors: number[] = []
    pushFireplace(positions, colors, FIRE)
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
        body: buildingGeometryOf(positions, colors, 'migrant-camp-build-fire', []),
        shadow: shadowGeometry('fire', []),
        flame: flameGeometryOf(flamePositions, flameHeights, flameCores, 'migrant-camp-build-flame'),
        flameAt: { x: FIRE.x, y: FIRE.baseY, z: FIRE.z },
        glow: buildingGeometryOf(glowPositions, glowColors, 'migrant-camp-build-glow'),
      },
      enter: TIMELINE.fire,
    })
  }
  for (let index = 0; index < SAPLINGS.length; index++) {
    bones.push({
      kind: 'trees',
      trees: [SAPLINGS[index]!],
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
