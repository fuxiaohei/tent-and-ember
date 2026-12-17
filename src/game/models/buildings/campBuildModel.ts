/**
 * 营地的施工动画：从地基到建好的施工骨架（素材页「营地施工」样张用）。
 *
 * 按每件东西真实的做法排工序，骨按这个顺序排：
 *   放线桩与绳 → 夯土场坪 → 定位石与料堆 → 帐篷骨架 → 木栏插桩 → 旗杆、图腾桩 →
 *   木栏上横杆 → 火塘围石 → 火塘码柴 → 帆布卷送到 → 布铺开、撑上骨架 →
 *   杆帽、图腾兽骨、柴垛 → 点火 → 升旗 → 种树
 *
 * 落成件进场时工地件退场（`enter.until`）：蒙好的帆布换下骨架、点着的火塘换下平码的柴，
 * 放线桩、土堆、木料这些工地上的东西建好了整块退场。
 *
 * 位置、比例、配色与建成态同一份（`campStyle.ts`），件的画法在各自的模型文件里 ——
 * 这里只排顺序与时间窗；姿态插值在 `core/buildMotion.ts`，挂节点在 `render/assetScene.ts`。
 */
import type { BufferGeometry } from 'three/webgpu'
import type { BuildEnter } from '@src/game/core/buildMotion'
import type { BuildBone } from '@src/game/models/types'
import { flameGeometryOf, pushFlame, pushGlow } from '@src/game/models/parts/fire'
import { GLOW_Y } from '@src/game/models/kit/palette'
import { pushFencePosts, pushFenceRails, type FenceShape } from '@src/game/models/kit/fence'
import { pushSoftShadow } from '@src/game/models/kit/shadow'
import { buildingGeometryOf } from '@src/game/models/kit/geometry'
import { buildFoundationStages } from '@src/game/models/buildings/foundationModel'
import {
  pushFireplace,
  pushFireplaceLogs,
  pushFireRing,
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

/** 帆布卷搁在帐篷脚边的角度（弧度）：与工地态同一处 */
const ROLL_ANGLE = 0.35
/** 帆布卷的落点：铺开的布就从这儿往帐篷的位置展开 */
const ROLL_SPOT = {
  x: TENT.x + Math.cos(ROLL_ANGLE) * (tentRadius(TENT, 0) * 1.05 + 0.12),
  z: TENT.z + Math.sin(ROLL_ANGLE) * (tentRadius(TENT, 0) * 1.05 + 0.12),
}

/**
 * 时间窗（施工进度 0~1）：放线 → 立骨架与桩 → 上杆、围石、码柴 → 铺布 → 落成。
 * 工地件的 `until` 要落在换它的落成件进场那一下：帆布卷在布铺到它那儿时退场，
 * 骨架在帆布落定那一下退场，没点的火塘在点着那一下退场。
 */
const TIMELINE = {
  layout: { kind: 'grow', at: 0, span: 0.06, until: 0.62 },
  pad: { kind: 'grow', at: 0.02, span: 0.08, until: 0.62 },
  kit: { kind: 'pop', at: 0.05, span: 0.07, until: 0.62 },
  frame: { kind: 'grow', at: 0.07, span: 0.13, until: 0.6 },
  postsLeft: { kind: 'grow', at: 0.12, span: 0.08 },
  postsRight: { kind: 'grow', at: 0.15, span: 0.08 },
  pole: { kind: 'grow', at: 0.18, span: 0.1 },
  totemStake: { kind: 'grow', at: 0.21, span: 0.1 },
  railsLeft: { kind: 'fall', at: 0.24, span: 0.06 },
  railsRight: { kind: 'fall', at: 0.27, span: 0.06 },
  fireRing: { kind: 'pop', at: 0.28, span: 0.06, until: 0.66 },
  fireLogs: { kind: 'fall', at: 0.31, span: 0.06, until: 0.66 },
  roll: { kind: 'fall', at: 0.32, span: 0.08, until: 0.49 },
  // 帆布：先摊平从帆布卷铺到帐篷的位置，再沿骨架撑上去
  tent: { kind: 'unfurl', at: 0.4, span: 0.2, from: ROLL_SPOT },
  cap: { kind: 'pop', at: 0.56, span: 0.06 },
  totemTop: { kind: 'pop', at: 0.58, span: 0.06 },
  firewood: { kind: 'fall', at: 0.6, span: 0.06 },
  fire: { kind: 'pop', at: 0.66, span: 0.08 },
  flag: { kind: 'lift', at: 0.72, span: 0.12 },
  trees: { kind: 'grow', at: 0.78, span: 0.12 },
} as const satisfies Record<string, BuildEnter>

interface ShadowSpot {
  readonly x: number
  readonly z: number
  readonly radius: number
}

/** 没有影子的件给一份空阴影：BuildingParts 的 shadow 必填 */
function emptyShadow(name: string): BufferGeometry {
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

/** 木栏一段的影点：贴着栏线撒三小团 */
function fenceSpots(section: FenceShape['sections'][number]): readonly ShadowSpot[] {
  const spots: ShadowSpot[] = []
  for (let step = 0; step <= 2; step++) {
    const angle = ((section.from + ((section.to - section.from) * step) / 2) * Math.PI) / 180
    spots.push({
      x: Math.cos(angle) * FENCE.radius,
      z: Math.sin(angle) * FENCE.radius,
      radius: 0.14,
    })
  }
  return spots
}

/** 建一座营地的施工骨架：骨按施工顺序排，位置都以格心为原点 */
export function buildCampBuildSkeleton(): readonly BuildBone[] {
  const bones: BuildBone[] = []

  // ① 地基：先放线（桩与绳），再夯场坪（场地 + 基槽），最后摆定位石与料堆（土堆、木料、绳圈）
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

  // ② 立骨架、插栏桩、立杆
  bones.push(
    boneOf(TIMELINE.frame, 'frame', (positions, colors) => pushTentFrame(positions, colors, TENT), [
      { x: TENT.x, z: TENT.z, radius: 0.7 },
    ]),
  )
  for (const [enter, section] of [
    [TIMELINE.postsLeft, FENCE.sections[0]!],
    [TIMELINE.postsRight, FENCE.sections[1]!],
  ] as const) {
    bones.push(
      boneOf(
        enter,
        `fence-posts-${section.from}`,
        (positions, colors) => pushFencePosts(positions, colors, { ...FENCE, sections: [section] }),
        fenceSpots(section),
      ),
    )
  }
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

  // ③ 桩插好了再上横杆：一段一段落上去
  for (const [enter, section] of [
    [TIMELINE.railsLeft, FENCE.sections[0]!],
    [TIMELINE.railsRight, FENCE.sections[1]!],
  ] as const) {
    bones.push(
      boneOf(
        enter,
        `fence-rails-${section.from}`,
        (positions, colors) => pushFenceRails(positions, colors, { ...FENCE, sections: [section] }),
        [],
      ),
    )
  }

  // ④ 火塘：先围石，再往里码柴
  bones.push(
    boneOf(
      TIMELINE.fireRing,
      'fire-ring',
      (positions, colors) => pushFireRing(positions, colors, FIRE),
      [{ x: FIRE.x, z: FIRE.z, radius: 0.24 }],
    ),
  )
  bones.push(
    boneOf(
      TIMELINE.fireLogs,
      'fire-logs',
      (positions, colors) => pushFireplaceLogs(positions, colors, FIRE),
      [],
    ),
  )

  // ⑤ 帆布卷送到脚边 —— 铺开（从卷的落点摊到帐篷的位置）→ 撑上骨架
  bones.push(
    boneOf(
      TIMELINE.roll,
      'roll',
      (positions, colors) => pushCanvasRoll(positions, colors, TENT, ROLL_ANGLE, CAMP_TENT),
      [{ ...ROLL_SPOT, radius: 0.16 }],
    ),
  )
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

  // ⑥ 落成：杆帽、图腾兽骨、柴垛、火、旗、幼树
  bones.push(
    boneOf(TIMELINE.cap, 'cap', (positions, colors) => pushFlagpoleCap(positions, colors, FLAGPOLE), []),
  )
  bones.push(
    boneOf(
      TIMELINE.totemTop,
      'totem-top',
      (positions, colors) => pushTotemTop(positions, colors, TOTEM),
      [],
    ),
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
