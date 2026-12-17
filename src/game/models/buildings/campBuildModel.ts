/**
 * 营地的施工动画：从地基到建好的施工骨架（素材页「营地施工」样张用）。
 *
 * 按每件东西真实的做法排工序，分四拍、拍与拍之间留一口气（时间窗在 `TIMELINE`）：
 *   ① 场地（放线桩与绳 → 夯土场坪 → 定位石与料堆）
 *   ② 立架（帐篷骨架 → 栏桩一根根插 → 旗杆、图腾桩）
 *   ③ 上件（两段横杆落上桩顶 → 火塘围石一块块搬 → 码柴 → 帆布卷与施工踏架送到）
 *   ④ 铺布（布从卷的落点铺到帐篷脚下 → 揭开线往上升，布沿骨架撑起来）
 *   ⑤ 落成（踏架拆走、工地清场 → 杆帽、兽骨、柴垛 → 点火 → 升旗 → 种树）
 *
 * 帆布与骨架共用一条揭开线（`BuildEnter.reveal`）：帆布在线下才画、骨架在线上才画 ——
 * 布扫到哪儿、骨架让到哪儿，扫完骨架正好消失。料件都是「落下来放到地上」，
 * 落地带一下回弹（`core/buildMotion.ts` 的 fall）；落成件进场时工地件退场（`until`）。
 *
 * 位置、比例、配色与建成态同一份（`campStyle.ts`），件的画法在各自的模型文件里 ——
 * 这里只排顺序与时间窗；姿态插值在 `core/buildMotion.ts`，挂节点在 `render/assetScene.ts`。
 */
import type { BuildEnter } from '@src/game/core/buildMotion'
import type { BuildBone } from '@src/game/models/types'
import { flameGeometryOf, pushFlame, pushGlow } from '@src/game/models/parts/fire'
import { BASE_Y, GLOW_Y, PALETTE } from '@src/game/models/kit/palette'
import {
  pushFencePostAt,
  pushFenceRails,
  type FenceShape,
} from '@src/game/models/kit/fence'
import { pushBeam, pushLog } from '@src/game/models/kit/primitives'
import { pushSoftShadow } from '@src/game/models/kit/shadow'
import { buildingGeometryOf, polarPoint } from '@src/game/models/kit/geometry'
import { buildFoundationStages } from '@src/game/models/buildings/foundationModel'
import {
  pushFireDirt,
  pushFireplace,
  pushFireplaceLogs,
  pushFireStone,
  pushFirewood,
} from '@src/game/models/buildings/campModel'
import {
  CAMP_TENT,
  FIRE,
  FENCE,
  FLAGPOLE,
  SAPLINGS,
  TENT,
  TOTEM,
} from '@src/game/models/buildings/campStyle'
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
import { pushTotemRough, pushTotemTop } from '@src/game/models/parts/totemModel'

const C = PALETTE

/** 帆布卷搁在帐篷脚边的角度（弧度）：与工地态同一处 */
const ROLL_ANGLE = 0.35
/** 帆布卷的落点：铺开的布就从这儿往帐篷的位置展开 */
const ROLL_SPOT = {
  x: TENT.x + Math.cos(ROLL_ANGLE) * (tentRadius(TENT, 0) * 1.05 + 0.12),
  z: TENT.z + Math.sin(ROLL_ANGLE) * (tentRadius(TENT, 0) * 1.05 + 0.12),
}
/** 八根栏桩的角度（度）：两段摊平，与 `fencePosts` 同一顺序 */
const POST_ANGLES = FENCE.sections.flatMap((section) =>
  Array.from({ length: section.posts }, (_, index) =>
    section.from + ((section.to - section.from) * index) / (section.posts - 1),
  ),
)

/**
 * 时间窗（施工进度 0~1，拆场段越过 1）：拍与拍之间留 0.02~0.03 的空当，一拍一个主意。
 * 工地件的 `until` 要落在换它的落成件进场那一下；拆场段（1 之后）的 `until` 按进场**倒序**排 ——
 * 建完停一拍，然后从树到地基逐件退场，拆完正好接下一轮放线。
 */
const TIMELINE = {
  // ① 场地
  layout: { kind: 'grow', at: 0, span: 0.06, until: 0.86 },
  pad: { kind: 'grow', at: 0.02, span: 0.08, until: 0.86 },
  kit: { kind: 'fall', at: 0.08, span: 0.07, drop: 0.25, tilt: 0.1, until: 0.86 },
  // ② 立架
  frame: { kind: 'grow', at: 0.18, span: 0.12, reveal: 'above' },
  pole: { kind: 'grow', at: 0.34, span: 0.08, until: 1.11 },
  totemStake: { kind: 'grow', at: 0.36, span: 0.08, until: 1.105 },
  // ③ 上件
  railsLeft: { kind: 'fall', at: 0.46, span: 0.05, drop: 0.2, tilt: 0.12, until: 1.099 },
  railsRight: { kind: 'fall', at: 0.48, span: 0.05, drop: 0.2, tilt: 0.12, until: 1.094 },
  fireDirt: { kind: 'pop', at: 0.5, span: 0.05, until: 0.925 },
  fireLogs: { kind: 'fall', at: 0.6, span: 0.045, drop: 0.15, until: 0.925 },
  roll: { kind: 'fall', at: 0.61, span: 0.045, drop: 0.3, tilt: 0.12, until: 0.76 },
  scaffold: { kind: 'fall', at: 0.63, span: 0.045, drop: 0.3, until: 0.87 },
  scaffoldPlank: { kind: 'fall', at: 0.645, span: 0.045, drop: 0.3, tilt: 0.15, until: 0.885 },
  // ④ 铺布：先摊平从帆布卷铺到帐篷的位置，再沿揭开线撑上去
  tent: { kind: 'unfurl', at: 0.68, span: 0.17, from: ROLL_SPOT, reveal: 'below', until: 1.084 },
  // ⑤ 落成（拆场从这里倒着往回拆）
  cap: { kind: 'fall', at: 0.88, span: 0.04, drop: 0.2, until: 1.07 },
  totemTop: { kind: 'fall', at: 0.89, span: 0.04, drop: 0.2, until: 1.06 },
  firewood: { kind: 'fall', at: 0.9, span: 0.04, drop: 0.2, tilt: 0.1, until: 1.05 },
  fire: { kind: 'pop', at: 0.91, span: 0.05, until: 1.04 },
  flag: { kind: 'lift', at: 0.93, span: 0.05, until: 1.026 },
  trees: { kind: 'grow', at: 0.95, span: 0.05, until: 1.012 },
} as const satisfies Record<string, BuildEnter>

/** 栏桩与围石的错帧：一根 / 一块隔多久 */
const POST_STAGGER = 0.015
const STONE_STAGGER = 0.011

interface ShadowSpot {
  readonly x: number
  readonly z: number
  readonly radius: number
}

/** 没有影子的件给一份空阴影：BuildingParts 的 shadow 必填 */
function emptyShadow(name: string): ReturnType<typeof buildingGeometryOf> {
  return buildingGeometryOf([], [], `camp-build-${name}-shadow`)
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
  const shadowPositions: number[] = []
  pushSoftShadow(shadowPositions, shadows)
  return {
    kind: 'parts',
    parts: {
      body: buildingGeometryOf(positions, colors, `camp-build-${name}`, []),
      shadow: buildingGeometryOf(shadowPositions, [], `camp-build-${name}-shadow`),
    },
    enter,
  }
}

/** 一根栏桩的影点 */
function postSpot(angle: number): ShadowSpot {
  const [x, , z] = polarPoint(0, 0, FENCE.radius, (angle * Math.PI) / 180, 0)
  return { x, z, radius: 0.09 }
}

/** 木栏一段的影点：贴着栏线撒三小团（上横杆落下来时用） */
function fenceSpots(section: FenceShape['sections'][number]): readonly ShadowSpot[] {
  return [0, 1, 2].map((step) =>
    postSpot(section.from + ((section.to - section.from) * step) / 2),
  )
}

/** 施工踏架的马凳：两条 A 字腿顶一根横杠 —— 铺布时垫脚，布撑完拆走 */
function pushScaffoldTrestle(positions: number[], colors: number[]): void {
  const x = TENT.x - 0.52
  const z = TENT.z + 0.2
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
    [TENT.x - 0.5, BASE_Y + 0.28, TENT.z + 0.2],
    [TENT.x - 0.28, BASE_Y + 0.44, TENT.z + 0.02],
    0.026,
    4,
    C.woodLight,
    false,
  )
}

/** 建一座营地的施工骨架：骨按施工顺序排，位置都以格心为原点 */
export function buildCampBuildSkeleton(): readonly BuildBone[] {
  const bones: BuildBone[] = []

  // ① 场地：先放线（桩与绳），再夯场坪（场地 + 基槽），最后落定位石与料堆
  const foundation = buildFoundationStages()
  bones.push({
    kind: 'parts',
    parts: { body: foundation.layout, shadow: emptyShadow('layout') },
    enter: TIMELINE.layout,
  })
  bones.push({
    kind: 'parts',
    parts: { body: foundation.pad, shadow: emptyShadow('pad') },
    enter: TIMELINE.pad,
  })
  bones.push({
    kind: 'parts',
    parts: { body: foundation.kit, shadow: foundation.shadow },
    enter: TIMELINE.kit,
  })

  // ② 立架：骨架长起来；栏桩一根根插下去，八根错开
  bones.push(
    boneOf(
      TIMELINE.frame,
      'frame',
      (positions, colors) => pushTentFrame(positions, colors, TENT),
      [{ x: TENT.x, z: TENT.z, radius: 0.7 }],
    ),
  )
  POST_ANGLES.forEach((angle, index) => {
    bones.push(
      boneOf(
        {
          kind: 'grow',
          at: 0.22 + index * POST_STAGGER,
          span: 0.05,
          // 拆场按插桩的倒序：后插的先拔
          until: 1.112 + (POST_ANGLES.length - 1 - index) * 0.0025,
        },
        `fence-post-${index}`,
        (positions, colors) => pushFencePostAt(positions, colors, FENCE, index),
        [postSpot(angle)],
      ),
    )
  })
  bones.push(
    boneOf(
      TIMELINE.pole,
      'pole',
      (positions, colors) => pushFlagpoleBase(positions, colors, FLAGPOLE),
      [{ x: FLAGPOLE.x, z: FLAGPOLE.z, radius: 0.3 }],
    ),
  )
  bones.push(
    boneOf(
      TIMELINE.totemStake,
      'totem-stake',
      (positions, colors) => pushTotemRough(positions, colors, TOTEM),
      [{ x: TOTEM.x, z: TOTEM.z, radius: 0.34 }],
    ),
  )

  // ③ 上件：横杆落上桩顶，火塘围石一块块搬、码上柴；帆布卷与踏架送到
  for (const [enter, section] of [
    [TIMELINE.railsLeft, FENCE.sections[0]!],
    [TIMELINE.railsRight, FENCE.sections[1]!],
  ] as const) {
    bones.push(
      boneOf(
        enter,
        `fence-rails-${section.from}`,
        (positions, colors) => pushFenceRails(positions, colors, { ...FENCE, sections: [section] }),
        fenceSpots(section),
      ),
    )
  }
  bones.push(
    boneOf(
      TIMELINE.fireDirt,
      'fire-dirt',
      (positions, colors) => pushFireDirt(positions, colors, FIRE),
      [{ x: FIRE.x, z: FIRE.z, radius: 0.24 }],
    ),
  )
  for (let index = 0; index < 8; index++) {
    bones.push(
      boneOf(
        // 圈与柴在点火那一下让位给烧起来的火塘（换成建成态的围石与架柴）
        {
          kind: 'fall',
          at: 0.515 + index * STONE_STAGGER,
          span: 0.04,
          drop: 0.12,
          until: 0.925,
        },
        `fire-stone-${index}`,
        (positions, colors) => pushFireStone(positions, colors, FIRE, index),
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
      TIMELINE.roll,
      'roll',
      (positions, colors) => pushCanvasRoll(positions, colors, TENT, ROLL_ANGLE, CAMP_TENT),
      [{ ...ROLL_SPOT, radius: 0.16 }],
    ),
  )
  bones.push(
    boneOf(TIMELINE.scaffold, 'scaffold', pushScaffoldTrestle, [
      { x: TENT.x - 0.5, z: TENT.z + 0.2, radius: 0.22 },
    ]),
  )
  bones.push(boneOf(TIMELINE.scaffoldPlank, 'scaffold-plank', pushScaffoldPlank, []))

  // ④ 铺布：帆布卷摊开到帐篷脚下，再沿揭开线撑上骨架（骨架在线上让位）
  const tentPositions: number[] = []
  const tentColors: number[] = []
  const tentSway = pushTent(tentPositions, tentColors, TENT, 'living', CAMP_TENT)
  const doorPositions: number[] = []
  const doorColors: number[] = []
  pushTentGlow(doorPositions, doorColors, TENT, tentSway, { floorY: GLOW_Y })
  const tentShadow: number[] = []
  pushSoftShadow(tentShadow, [{ x: TENT.x, z: TENT.z, radius: 1 }])
  bones.push({
    kind: 'parts',
    parts: {
      body: buildingGeometryOf(
        tentPositions,
        tentColors,
        'camp-build-tent',
        tentSwayRanges(tentSway, TENT),
      ),
      shadow: buildingGeometryOf(tentShadow, [], 'camp-build-tent-shadow'),
      doorGlow: buildingGeometryOf(doorPositions, doorColors, 'camp-build-door-glow'),
    },
    enter: TIMELINE.tent,
  })

  // ⑤ 落成：杆帽、兽骨、柴垛落下，火点着，旗升起，幼树种下
  bones.push(
    boneOf(TIMELINE.cap, 'cap', (positions, colors) => pushFlagpoleCap(positions, colors, FLAGPOLE), []),
  )
  bones.push(
    boneOf(TIMELINE.totemTop, 'totem-top', (positions, colors) => pushTotemTop(positions, colors, TOTEM), []),
  )
  bones.push(
    boneOf(
      TIMELINE.firewood,
      'firewood',
      (positions, colors) => pushFirewood(positions, colors, FIRE),
      [{ x: FIRE.x - 0.28, z: FIRE.z + 0.13, radius: 0.18 }],
    ),
  )
  const firePositions: number[] = []
  const fireColors: number[] = []
  pushFireplace(firePositions, fireColors, FIRE)
  const flamePositions: number[] = []
  const flameHeights: number[] = []
  const flameCores: number[] = []
  pushFlame(flamePositions, flameHeights, flameCores)
  const glowPositions: number[] = []
  const glowColors: number[] = []
  pushGlow(glowPositions, glowColors, FIRE.x, FIRE.z, 0.6, GLOW_Y)
  const fireShadow: number[] = []
  pushSoftShadow(fireShadow, [{ x: FIRE.x, z: FIRE.z, radius: 0.24 }])
  bones.push({
    kind: 'parts',
    parts: {
      body: buildingGeometryOf(firePositions, fireColors, 'camp-build-fire', []),
      shadow: buildingGeometryOf(fireShadow, [], 'camp-build-fire-shadow'),
      flame: flameGeometryOf(flamePositions, flameHeights, flameCores, 'camp-build-flame'),
      flameAt: { x: FIRE.x, y: FIRE.baseY, z: FIRE.z },
      glow: buildingGeometryOf(glowPositions, glowColors, 'camp-build-glow'),
    },
    enter: TIMELINE.fire,
  })
  bones.push({ kind: 'flag', flag: buildFlagGeometry(FLAGPOLE), enter: TIMELINE.flag })
  bones.push({ kind: 'trees', trees: SAPLINGS, enter: TIMELINE.trees })
  return bones
}
