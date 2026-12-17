/**
 * 熏鱼坊的施工动画：从地基到建成的施工骨架（素材页「熏鱼坊施工」样张用）。
 *
 * 按真实施工分五拍（时间窗在 `TIMELINE`）：
 *   ① 场地（放线桩与绳 → 夯土场坪与基槽 → 定位石、土堆、木料、绳圈落放）
 *   ② 立架（熏炉筒身长起来 → 主帐骨架 → 熏鱼架立柱、烧鱼堆立柱 →
 *      熏炉两圈圆木错开码上、熏鱼架落下梁）
 *   ③ 上件（熏炉两道黑箍、盖与火口收口 → 熏鱼架上梁落下、鱼一条条挂上 →
 *      两口火塘铺泥地、围石一块块搬、码柴（烧鱼堆那口先不点）→ 烧鱼堆架上横杆 →
 *      鱼箱落位 → 帆布卷与施工踏架送到帐篷脚边）
 *   ④ 铺布（淡水蓝帆布从卷布落点铺开 → 揭开线往上升，布沿骨架撑起来）
 *   ⑤ 落成（踏架拆走、地基清场 → 烧鱼堆挂上三条鱼 → 点火起烟（旧围石与柴让位）→
 *      陶罐与柴堆落位、碎石填空 → 四棵树错开种下）
 *
 * 建完停一拍，按进场倒序逐件退场，拆完正好接下一轮放线。
 * 揭开线（`BuildEnter.reveal`）与素材页同一机制：帆布在线下才画、骨架在线上才画。
 * 烟是渲染层的事（`BuildingParts.smoke`），骨架不带。
 *
 * 位置、比例、配色与建成态同一份（`smokehouseStyle.ts`），件的画法在各自的模型文件里 ——
 * 这里只排顺序与时间窗；姿态插值在 `core/buildMotion.ts`，挂节点在 `render/assetScene.ts`。
 */
import { shifted, type BuildEnter } from '@src/game/core/buildMotion'
import type { BuildBone } from '@src/game/models/types'
import { GLOW_Y } from '@src/game/models/kit/palette'
import { buildingGeometryOf } from '@src/game/models/kit/geometry'
import {
  pushScaffoldPlank,
  pushScaffoldTrestle,
  skeletonBoneFactory,
  shadowGeometryOf,
  tentCanvasBoneFactory,
  withUntil,
  type ShadowSpot,
} from '@src/game/models/buildings/buildSkeletonKit'
import { buildFoundationStages } from '@src/game/models/buildings/foundationModel'
import {
  pushFireDirt,
  pushFireplace,
  pushFireplaceLogs,
  pushFireStone,
  type CampFireSpot,
} from '@src/game/models/buildings/campModel'
import { pushFishBox } from '@src/game/models/buildings/fisheryModel'
import { flameGeometryOf, pushFlame, pushGlow } from '@src/game/models/parts/fire'
import { pushLogStack } from '@src/game/models/parts/lumberWood'
import {
  SMOKEHOUSE_SHADOW,
  pushClayJar,
  pushFishRackLower,
  pushFishRackPosts,
  pushFishRackUpper,
  pushKilnBand,
  pushKilnCore,
  pushKilnCourse,
  pushKilnLid,
  pushKilnMouth,
  pushRackFish,
  pushRoastBar,
  pushRoastFish,
  pushRoastPoles,
  pushSmokehousePebble,
} from '@src/game/models/buildings/smokehouseModel'
import {
  FISH_BOX,
  FIRE,
  JAR,
  KILN,
  LOG_STACK,
  PEBBLES,
  RACK,
  ROAST,
  SMOKEHOUSE_TENT,
  TENT,
  TREES,
} from '@src/game/models/buildings/smokehouseStyle'
import {
  pushCanvasRoll,
  pushTentFrame,
  tentRadius,
} from '@src/game/models/parts/tentModel'

/** 熏鱼架下的火塘落点：这口不点，只当熏炉的备塘 */
const RACK_FIRE: CampFireSpot = { x: RACK.x, z: RACK.z, baseY: 0.06 }
/** 帆布卷搁在帐篷脚边的角度（弧度）：与工地态同一处 */
const ROLL_ANGLE = 0.35
/** 帆布卷的落点：铺开的布就从这儿往帐篷的位置展开 */
const ROLL_SPOT = {
  x: TENT.x + Math.cos(ROLL_ANGLE) * (tentRadius(TENT, 0) * 1.05 + 0.12),
  z: TENT.z + Math.sin(ROLL_ANGLE) * (tentRadius(TENT, 0) * 1.05 + 0.12),
}
/** 施工踏架（马凳 + 跳板）搁在帐篷左前：铺布时垫脚，布撑完拆走 */
const SCAFFOLD = { x: TENT.x - 0.22, z: TENT.z + 0.52 } as const
/** 火塘围石的块数：与 `pushFireplace` 的八块一致 */
const FIRE_STONE_COUNT = 8

/** 错帧：圆木圈 / 黑箍 / 鱼 / 围石 / 碎石 / 树各隔多久 */
const COURSE_STAGGER = 0.012
const BAND_STAGGER = 0.012
const FISH_STAGGER = 0.01
const STONE_STAGGER = 0.008
const STONE_SPAN = 0.04
const PEBBLE_STAGGER = 0.008
const TREE_STAGGER = 0.007

/** 拆场：按进场倒序逐件收回，全部落在 `1 + TEAR_DOWN` 内 */
const TEAR_FIRST = 1.012
const TEAR_LAST = 1.128

/**
 * 时间窗（施工进度 0~1，拆场段越过 1）：五拍之间各留 0.02~0.03 空当，一拍一个主意。
 * 带 `*_STAGGER` 的件从这里取基准窗，第 index 件往后错一段；被点火换掉的件 `until` 落在点火拍。
 */
const TIMELINE = {
  // ① 场地
  layout: { kind: 'grow', at: 0, span: 0.06, until: 0.86 },
  pad: { kind: 'grow', at: 0.02, span: 0.08, until: 0.86 },
  kit: { kind: 'fall', at: 0.08, span: 0.07, drop: 0.25, tilt: 0.1, until: 0.86 },
  // ② 立架
  frame: { kind: 'grow', at: 0.18, span: 0.11, reveal: 'above' },
  kilnCore: { kind: 'grow', at: 0.18, span: 0.1 },
  rackPosts: { kind: 'grow', at: 0.22, span: 0.08 },
  roastPoles: { kind: 'grow', at: 0.24, span: 0.08 },
  kilnCourse: { kind: 'fall', at: 0.28, span: 0.05, drop: 0.12, tilt: 0.06 },
  rackLower: { kind: 'fall', at: 0.32, span: 0.05, drop: 0.15, tilt: 0.1 },
  // ③ 上件
  kilnBand: { kind: 'fall', at: 0.44, span: 0.04, drop: 0.1 },
  rackUpper: { kind: 'fall', at: 0.45, span: 0.05, drop: 0.15, tilt: 0.1 },
  rackFish: { kind: 'fall', at: 0.47, span: 0.035, drop: 0.1 },
  hearthDirt: { kind: 'pop', at: 0.5, span: 0.04 },
  kilnLid: { kind: 'fall', at: 0.5, span: 0.045, drop: 0.15 },
  hearthStone: { kind: 'fall', at: 0.52, span: STONE_SPAN, drop: 0.12 },
  kilnMouth: { kind: 'fall', at: 0.52, span: 0.04, drop: 0.1 },
  fireDirt: { kind: 'pop', at: 0.53, span: 0.04, until: 0.91 },
  hearthLogs: { kind: 'fall', at: 0.56, span: 0.045, drop: 0.15 },
  fireStone: { kind: 'fall', at: 0.55, span: STONE_SPAN, drop: 0.12, until: 0.91 },
  roastBar: { kind: 'fall', at: 0.57, span: 0.05, drop: 0.15, tilt: 0.12 },
  fireLogs: { kind: 'fall', at: 0.59, span: 0.045, drop: 0.15, until: 0.91 },
  fishBox: { kind: 'fall', at: 0.6, span: 0.05, drop: 0.18, tilt: 0.08 },
  roll: { kind: 'fall', at: 0.61, span: 0.045, drop: 0.3, tilt: 0.12, until: 0.76 },
  scaffold: { kind: 'fall', at: 0.63, span: 0.045, drop: 0.3, until: 0.87 },
  scaffoldPlank: { kind: 'fall', at: 0.645, span: 0.045, drop: 0.3, tilt: 0.15, until: 0.885 },
  // ④ 铺布
  tent: { kind: 'unfurl', at: 0.68, span: 0.17, from: ROLL_SPOT, reveal: 'below' },
  // ⑤ 落成
  roastFish: { kind: 'fall', at: 0.88, span: 0.035, drop: 0.1 },
  fire: { kind: 'pop', at: 0.91, span: 0.05 },
  pebble: { kind: 'fall', at: 0.925, span: 0.035, drop: 0.08 },
  jar: { kind: 'fall', at: 0.93, span: 0.04, drop: 0.1 },
  logStack: { kind: 'fall', at: 0.94, span: 0.04, drop: 0.12, tilt: 0.1 },
  tree: { kind: 'grow', at: 0.945, span: 0.05 },
} as const satisfies Record<string, BuildEnter>

/** 建一座熏鱼坊的施工骨架：骨按施工顺序排，位置都以格心为原点 */
export function buildSmokehouseBuildSkeleton(): readonly BuildBone[] {
  const bones: BuildBone[] = []
  const boneOf = skeletonBoneFactory('smokehouse-build')
  const shadowGeometry = (name: string, spots: readonly ShadowSpot[]) =>
    shadowGeometryOf(`smokehouse-build-${name}-shadow`, spots)
  const tentBone = tentCanvasBoneFactory('smokehouse-build')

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

  // ② 立架：熏炉筒身与两圈圆木码起来；主帐骨架长起来；熏鱼架、烧鱼堆立柱长起来
  bones.push(
    boneOf(
      TIMELINE.kilnCore,
      'kiln-core',
      (positions, colors) => pushKilnCore(positions, colors, KILN),
      [SMOKEHOUSE_SHADOW.kiln],
    ),
  )
  bones.push(
    boneOf(
      TIMELINE.frame,
      'frame',
      (positions, colors) => pushTentFrame(positions, colors, TENT),
      [SMOKEHOUSE_SHADOW.tent],
    ),
  )
  bones.push(
    boneOf(
      TIMELINE.rackPosts,
      'rack-posts',
      (positions, colors) => pushFishRackPosts(positions, colors, RACK),
      [SMOKEHOUSE_SHADOW.rack],
    ),
  )
  bones.push(
    boneOf(
      TIMELINE.roastPoles,
      'roast-poles',
      (positions, colors) => pushRoastPoles(positions, colors, ROAST),
      [SMOKEHOUSE_SHADOW.roast],
    ),
  )
  for (const course of [0, 1] as const) {
    bones.push(
      boneOf(
        shifted(TIMELINE.kilnCourse, course * COURSE_STAGGER),
        `kiln-course-${course}`,
        (positions, colors) => pushKilnCourse(positions, colors, KILN, course),
        [],
      ),
    )
  }
  bones.push(
    boneOf(
      TIMELINE.rackLower,
      'rack-lower',
      (positions, colors) => pushFishRackLower(positions, colors, RACK),
      [],
    ),
  )

  // ③ 上件：熏炉收口；熏鱼架上梁与鱼；两口火塘码好（烧鱼堆那口等点火再换）；
  //    烧鱼堆架横杆；鱼箱落位；帆布卷与踏架送到
  for (const band of [0, 1] as const) {
    bones.push(
      boneOf(
        shifted(TIMELINE.kilnBand, band * BAND_STAGGER),
        `kiln-band-${band}`,
        (positions, colors) => pushKilnBand(positions, colors, KILN, band),
        [],
      ),
    )
  }
  bones.push(
    boneOf(
      TIMELINE.rackUpper,
      'rack-upper',
      (positions, colors) => pushFishRackUpper(positions, colors, RACK),
      [],
    ),
  )
  for (let index = 0; index < 5; index++) {
    bones.push(
      boneOf(
        shifted(TIMELINE.rackFish, index * FISH_STAGGER),
        `rack-fish-${index}`,
        (positions, colors) => pushRackFish(positions, colors, RACK, index),
        [],
      ),
    )
  }
  bones.push(
    boneOf(
      TIMELINE.kilnLid,
      'kiln-lid',
      (positions, colors) => pushKilnLid(positions, colors, KILN),
      [],
    ),
  )
  bones.push(
    boneOf(
      TIMELINE.kilnMouth,
      'kiln-mouth',
      (positions, colors) => pushKilnMouth(positions, colors, KILN),
      [],
    ),
  )
  for (const [enter, fire, name] of [
    [TIMELINE.hearthDirt, RACK_FIRE, 'hearth'],
    [TIMELINE.fireDirt, FIRE, 'fire'],
  ] as const) {
    bones.push(
      boneOf(
        enter,
        `${name}-dirt`,
        (positions, colors) => pushFireDirt(positions, colors, fire),
        [],
      ),
    )
  }
  for (const [enter, fire, name] of [
    [TIMELINE.hearthStone, RACK_FIRE, 'hearth'],
    [TIMELINE.fireStone, FIRE, 'fire'],
  ] as const) {
    for (let index = 0; index < FIRE_STONE_COUNT; index++) {
      bones.push(
        boneOf(
          shifted(enter, index * STONE_STAGGER),
          `${name}-stone-${index}`,
          (positions, colors) => pushFireStone(positions, colors, fire, index),
          [],
        ),
      )
    }
  }
  for (const [enter, fire, name] of [
    [TIMELINE.hearthLogs, RACK_FIRE, 'hearth'],
    [TIMELINE.fireLogs, FIRE, 'fire'],
  ] as const) {
    bones.push(
      boneOf(
        enter,
        `${name}-logs`,
        (positions, colors) => pushFireplaceLogs(positions, colors, fire),
        [],
      ),
    )
  }
  bones.push(
    boneOf(
      TIMELINE.roastBar,
      'roast-bar',
      (positions, colors) => pushRoastBar(positions, colors, ROAST),
      [],
    ),
  )
  bones.push(
    boneOf(
      TIMELINE.fishBox,
      'fish-box',
      (positions, colors) => pushFishBox(positions, colors, FISH_BOX),
      [SMOKEHOUSE_SHADOW.fishBox],
    ),
  )
  bones.push(
    boneOf(
      TIMELINE.roll,
      'roll',
      (positions, colors) => pushCanvasRoll(positions, colors, TENT, ROLL_ANGLE, SMOKEHOUSE_TENT),
      [{ ...ROLL_SPOT, radius: 0.16 }],
    ),
  )
  bones.push(
    boneOf(
      TIMELINE.scaffold,
      'scaffold',
      (positions, colors) => pushScaffoldTrestle(positions, colors, SCAFFOLD),
      [{ x: SCAFFOLD.x, z: SCAFFOLD.z, radius: 0.22 }],
    ),
  )
  bones.push(
    boneOf(
      TIMELINE.scaffoldPlank,
      'scaffold-plank',
      (positions, colors) =>
        pushScaffoldPlank(positions, colors, SCAFFOLD, { x: TENT.x + 0.02, z: TENT.z + 0.3 }),
      [],
    ),
  )

  // ④ 铺布：帆布卷摊开到帐篷脚下，再沿揭开线撑上骨架（骨架在线上让位）
  bones.push(
    tentBone(TIMELINE.tent, 'tent', TENT, 'living', SMOKEHOUSE_TENT, [SMOKEHOUSE_SHADOW.tent]),
  )

  // ⑤ 落成：烧鱼堆挂鱼；点火起烟（旧围石与柴让位）；陶罐、柴堆与碎石落位；四棵树错开种下
  for (let index = 0; index < 3; index++) {
    bones.push(
      boneOf(
        shifted(TIMELINE.roastFish, index * FISH_STAGGER),
        `roast-fish-${index}`,
        (positions, colors) => pushRoastFish(positions, colors, ROAST, index),
        [],
      ),
    )
  }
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
        body: buildingGeometryOf(positions, colors, 'smokehouse-build-fire', []),
        shadow: shadowGeometry('fire', []),
        flame: flameGeometryOf(flamePositions, flameHeights, flameCores, 'smokehouse-build-flame'),
        flameAt: { x: FIRE.x, y: FIRE.baseY, z: FIRE.z },
        glow: buildingGeometryOf(glowPositions, glowColors, 'smokehouse-build-glow'),
      },
      enter: TIMELINE.fire,
    })
  }
  for (let index = 0; index < PEBBLES.length; index++) {
    bones.push(
      boneOf(
        shifted(TIMELINE.pebble, index * PEBBLE_STAGGER),
        `pebble-${index}`,
        (positions, colors) => pushSmokehousePebble(positions, colors, PEBBLES[index]!),
        [],
      ),
    )
  }
  bones.push(
    boneOf(
      TIMELINE.jar,
      'jar',
      (positions, colors) => pushClayJar(positions, colors, JAR),
      [SMOKEHOUSE_SHADOW.jar],
    ),
  )
  bones.push(
    boneOf(
      TIMELINE.logStack,
      'log-stack',
      (positions, colors) => pushLogStack(positions, colors, LOG_STACK),
      [SMOKEHOUSE_SHADOW.logStack],
    ),
  )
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
