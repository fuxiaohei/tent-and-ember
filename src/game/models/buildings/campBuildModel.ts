/**
 * 营地的施工动画：从地基到建好的施工骨架（素材页「营地施工」样张用）。
 *
 * 按每件东西真实的做法排工序，分五拍、拍与拍之间留一口气（时间窗在 `TIMELINE`）：
 *   ① 场地（放线桩与绳 → 夯土场坪 → 定位石与料堆）
 *   ② 立架（帐篷骨架 → 栏桩一根根插 → 旗杆、图腾桩）
 *   ③ 上件（两段横杆落上桩顶 → 火塘围石一块块搬 → 码柴 → 帆布卷与施工踏架送到）
 *   ④ 铺布（布从卷的落点铺到帐篷脚下 → 揭开线往上升，布沿骨架撑起来）
 *   ⑤ 落成（踏架拆走、工地清场 → 铺毯、杆帽、羊首、柴垛 → 点火 → 升旗 → 种树）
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
import { GLOW_Y } from '@src/game/models/kit/palette'
import { pushFencePostAt, pushFenceRails } from '@src/game/models/kit/fence'
import { buildingGeometryOf } from '@src/game/models/kit/geometry'
import {
  pushScaffoldPlank,
  pushScaffoldTrestle,
  shadowGeometryOf,
  skeletonBoneFactory,
  tentCanvasBoneFactory,
} from '@src/game/models/buildings/buildSkeletonKit'
import { buildFoundationStages } from '@src/game/models/buildings/foundationModel'
import {
  pushFireDirt,
  pushFireplace,
  pushFireplaceLogs,
  pushFireStone,
  pushFirewood,
} from '@src/game/models/buildings/campModel'
import {
  BASE_FABRIC,
  BASE_FENCE_TONE,
  BASE_POLE,
  BASE_TENT as TENT,
  BASE_TREES,
  FIRE,
  FENCE,
  RAM_POST,
  ROLL_ANGLE,
} from '@src/game/models/buildings/campStyle'
import { buildCampFlag, pushDoorMat, pushRam } from './campDetails'
import {
  pushFlagpoleBase,
  pushFlagpoleCap,
} from '@src/game/models/parts/flagModel'
import {
  pushCanvasRoll,
  pushTentFrame,
  tentRadius,
} from '@src/game/models/parts/tentModel'
import { pushTotemRough } from '@src/game/models/parts/totemModel'

/** 帆布卷的落点：铺开的布就从这儿往帐篷的位置展开 */
const ROLL_SPOT = {
  x: TENT.x + Math.cos(ROLL_ANGLE) * (tentRadius(TENT, 0) * 1.05 + 0.12),
  z: TENT.z + Math.sin(ROLL_ANGLE) * (tentRadius(TENT, 0) * 1.05 + 0.12),
}
/** 施工踏架（马凳 + 跳板）搁在帐篷左前：铺布时垫脚，布撑完拆走 */
const SCAFFOLD = { x: TENT.x - 0.52, z: TENT.z + 0.2 } as const
/** 跳板两头的落点：从马凳顶斜靠到帐篷裙边 */
const PLANK_FROM = { x: TENT.x - 0.5, z: TENT.z + 0.2 } as const
const PLANK_TO = { x: TENT.x - 0.28, z: TENT.z + 0.02 } as const
/** 圆栏的桩数：插桩与拆场按这个顺序排队 */
const POST_COUNT = FENCE.sections.reduce((total, section) => total + section.posts, 0)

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
  mat: { kind: 'fall', at: 0.86, span: 0.055, drop: 0.12, tilt: 0.18, settle: 0, until: 1.078 },
  cap: { kind: 'fall', at: 0.87, span: 0.04, drop: 0.2, until: 1.07 },
  totemTop: { kind: 'fall', at: 0.88, span: 0.06, drop: 0.24, tilt: 0.18, settle: 0.5, until: 1.06 },
  firewood: { kind: 'fall', at: 0.9, span: 0.04, drop: 0.2, tilt: 0.1, until: 1.05 },
  fire: { kind: 'pop', at: 0.91, span: 0.05, until: 1.04 },
  flag: { kind: 'lift', at: 0.925, span: 0.075, until: 1.026 },
  trees: { kind: 'grow', at: 0.95, span: 0.05, until: 1.012 },
} as const satisfies Record<string, BuildEnter>

/** 栏桩与围石的错帧：一根 / 一块隔多久 */
const POST_STAGGER = 0.015
const STONE_STAGGER = 0.011

/** 没有影子的件给一份空阴影：BuildingParts 的 shadow 必填 */
function emptyShadow(name: string): ReturnType<typeof buildingGeometryOf> {
  return shadowGeometryOf(`camp-build-${name}-shadow`, [])
}

const boneOf = skeletonBoneFactory('camp-build')
const tentBone = tentCanvasBoneFactory('camp-build')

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
  for (let index = 0; index < POST_COUNT; index++) {
    bones.push(
      boneOf(
        {
          kind: 'grow',
          at: 0.22 + index * POST_STAGGER,
          span: 0.05,
          // 拆场按插桩的倒序：后插的先拔
          until: 1.112 + (POST_COUNT - 1 - index) * 0.0025,
        },
        `fence-post-${index}`,
        (positions, colors) => pushFencePostAt(positions, colors, FENCE, index, BASE_FENCE_TONE),
        [],
      ),
    )
  }
  bones.push(
    boneOf(
      TIMELINE.pole,
      'pole',
      (positions, colors) => pushFlagpoleBase(positions, colors, BASE_POLE),
      [{ x: BASE_POLE.x, z: BASE_POLE.z, radius: 0.3 }],
    ),
  )
  bones.push(
    boneOf(
      TIMELINE.totemStake,
      'totem-stake',
      (positions, colors) => pushTotemRough(positions, colors, RAM_POST),
      [{ x: RAM_POST.x, z: RAM_POST.z, radius: 0.34 }],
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
        (positions, colors) => pushFenceRails(positions, colors, { ...FENCE, sections: [section] }, BASE_FENCE_TONE),
        [],
      ),
    )
  }
  bones.push(
    boneOf(
      TIMELINE.fireDirt,
      'fire-dirt',
      (positions, colors) => pushFireDirt(positions, colors, FIRE),
      [],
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
      (positions, colors) => pushCanvasRoll(positions, colors, TENT, ROLL_ANGLE, BASE_FABRIC),
      [{ ...ROLL_SPOT, radius: 0.16 }],
    ),
  )
  bones.push(
    boneOf(
      TIMELINE.scaffold,
      'scaffold',
      (positions, colors) => pushScaffoldTrestle(positions, colors, SCAFFOLD),
      [{ x: TENT.x - 0.5, z: TENT.z + 0.2, radius: 0.22 }],
    ),
  )
  bones.push(
    boneOf(
      TIMELINE.scaffoldPlank,
      'scaffold-plank',
      (positions, colors) => pushScaffoldPlank(positions, colors, PLANK_FROM, PLANK_TO),
      [],
    ),
  )

  // ④ 铺布：帆布卷摊开到帐篷脚下，再沿揭开线撑上骨架（骨架在线上让位）
  bones.push(tentBone(TIMELINE.tent, 'tent', TENT, 'hearth', BASE_FABRIC, [
    { x: TENT.x, z: TENT.z, radius: 1 },
  ]))

  // ⑤ 落成：铺毯、挂羊首、点火、升旗、种树
  bones.push(boneOf(TIMELINE.mat, 'mat', pushDoorMat, []))
  bones.push(
    boneOf(TIMELINE.cap, 'cap', (positions, colors) => pushFlagpoleCap(positions, colors, BASE_POLE), []),
  )
  bones.push(boneOf(TIMELINE.totemTop, 'totem-top', pushRam, []))
  bones.push(
    boneOf(
      TIMELINE.firewood,
      'firewood',
      (positions, colors) => pushFirewood(positions, colors, FIRE),
      [],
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
  bones.push({
    kind: 'parts',
    parts: {
      body: buildingGeometryOf(firePositions, fireColors, 'camp-build-fire', []),
      shadow: emptyShadow('fire'),
      flame: flameGeometryOf(flamePositions, flameHeights, flameCores, 'camp-build-flame'),
      flameAt: { x: FIRE.x, y: FIRE.baseY, z: FIRE.z },
      glow: buildingGeometryOf(glowPositions, glowColors, 'camp-build-glow'),
    },
    enter: TIMELINE.fire,
  })
  bones.push({ kind: 'flag', flag: buildCampFlag(), enter: TIMELINE.flag })
  bones.push({ kind: 'trees', trees: BASE_TREES, enter: TIMELINE.trees })
  return bones
}
