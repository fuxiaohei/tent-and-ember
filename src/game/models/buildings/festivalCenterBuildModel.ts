/**
 * 节庆中心的布场动画：从空场把节庆摊场一件件摆出来的施工骨架（素材页「节庆布场」样张用）。
 *
 * 节庆中心只有建成态、没有工地 —— 这是节庆当晚的装饰摊场，按「布场」分五拍（时间窗在 `TIMELINE`）：
 *   ① 铺毯（红毯从毯心铺开，金边与里圈纹跟着铺出来）
 *   ② 立杆（高灯杆立起、脚下踩出泥地 → 三根矮灯杆错开立起 → 烟花架木箱落位）
 *   ③ 塔箱礼（三层礼盒从小到大码上礼物塔 → 塔顶大灯笼落下 → 毯外三只散落礼盒、三支烟花错开落位）
 *   ④ 挂灯（高杆两条挑臂灯落下 → 三根矮杆顶的挂灯落下 → 三条灯串错开挂上：垂绳、串灯与彩旗一起到位）
 *   ⑤ 升旗（高杆扣帽 → 红旗、三条彩带与矮杆小旗一起升起，全场点亮）
 *
 * 建完停一拍，按进场倒序逐件退场，拆完正好接下一轮铺毯。
 * 没有帐篷帆布，所以不用揭开线（`BuildEnter.reveal`）；暖光核跟着各盏灯走、地面光池跟着灯杆走。
 *
 * 位置、比例、配色与建成态同一份（`festivalCenterStyle.ts`），件的画法在 `festivalCenterModel.ts` ——
 * 这里只排顺序与时间窗；姿态插值在 `core/buildMotion.ts`，挂节点在 `render/assetScene.ts`。
 */
import { shifted, type BuildEnter } from '@src/game/core/buildMotion'
import type { BuildBone } from '@src/game/models/types'
import { buildingGeometryOf, type SwayRange } from '@src/game/models/kit/geometry'
import { pushGlow } from '@src/game/models/parts/fire'
import { GLOW_Y } from '@src/game/models/kit/palette'
import {
  skeletonBoneFactory,
  shadowGeometryOf,
  withUntil,
  type ShadowSpot,
} from '@src/game/models/buildings/buildSkeletonKit'
import { pushFlagpoleCap } from '@src/game/models/parts/flagModel'
import {
  FESTIVAL_SHADOW,
  buildMaypoleFlag,
  buildShortPoleFlag,
  buildStreamerAt,
  pushFestivalRug,
  pushLanternString,
  pushMaypoleArmLantern,
  pushMaypoleBase,
  pushRocket,
  pushRocketRack,
  pushScatteredGift,
  pushShortLanternPole,
  pushShortPoleLantern,
  pushTowerBox,
  pushTowerLantern,
  scatteredGiftShadowSpot,
  shortPoleShadowSpot,
} from '@src/game/models/buildings/festivalCenterModel'
import {
  GIFT_BOXES,
  LANTERN_POLES,
  MAYPOLE,
  ROCKETS,
  RUG,
  SCATTERED,
  STREAMERS,
  TOWER,
} from '@src/game/models/buildings/festivalCenterStyle'

const PREFIX = 'festival-build'

/** 高灯杆两条挑臂的高度：各挂一盏灯 */
const ARMS = [1.24, 0.98] as const

/** 错帧：矮灯杆 / 层盒 / 散落礼盒 / 烟花 / 挑臂灯 / 杆顶灯 / 灯串 / 彩带 / 小旗各隔多久 */
const POLE_STAGGER = 0.02
const BOX_STAGGER = 0.028
const GIFT_STAGGER = 0.022
const ROCKET_STAGGER = 0.018
const ARM_STAGGER = 0.018
const LANTERN_STAGGER = 0.018
const STRING_STAGGER = 0.02
const STREAMER_STAGGER = 0.01
const FLAG_STAGGER = 0.01

/** 拆场：按进场倒序逐件收回，全部落在 `1 + TEAR_DOWN` 内 */
const TEAR_FIRST = 1.012
const TEAR_LAST = 1.128

/**
 * 时间窗（布场进度 0~1，拆场段越过 1）：五拍之间各留 0.02~0.03 空当，一拍一个主意。
 * 带 `*_STAGGER` 的件从这里取基准窗，第 index 件往后错一段；退场窗在拆场段按进场倒序统一分配。
 */
const TIMELINE = {
  // ① 铺毯
  rug: { kind: 'pop', at: 0.02, span: 0.13, from: { x: RUG.x, z: RUG.z } },
  // ② 立杆
  maypoleBase: { kind: 'grow', at: 0.18, span: 0.12 },
  shortPole: { kind: 'grow', at: 0.22, span: 0.07 },
  rocketRack: { kind: 'fall', at: 0.34, span: 0.06, drop: 0.2, tilt: 0.08, settle: 0 },
  // ③ 塔箱礼
  towerBox: { kind: 'fall', at: 0.44, span: 0.05, drop: 0.12, tilt: 0.04, settle: 0 },
  towerLantern: { kind: 'fall', at: 0.54, span: 0.05, drop: 0.2, settle: 0 },
  scatteredGift: { kind: 'fall', at: 0.55, span: 0.042, drop: 0.15, tilt: 0.06, settle: 0 },
  rocket: { kind: 'fall', at: 0.57, span: 0.038, drop: 0.12, tilt: 0.05, settle: 0 },
  // ④ 挂灯
  armLantern: { kind: 'fall', at: 0.68, span: 0.045, drop: 0.18, settle: 0 },
  shortPoleLantern: { kind: 'fall', at: 0.71, span: 0.045, drop: 0.15, settle: 0 },
  string: { kind: 'fall', at: 0.76, span: 0.05, drop: 0.15, tilt: 0.05, settle: 0 },
  // ⑤ 升旗
  maypoleCap: { kind: 'fall', at: 0.86, span: 0.04, drop: 0.2, settle: 0 },
  maypoleFlag: { kind: 'lift', at: 0.87, span: 0.045 },
  streamer: { kind: 'lift', at: 0.885, span: 0.045 },
  shortPoleFlag: { kind: 'lift', at: 0.92, span: 0.045 },
} as const satisfies Record<string, BuildEnter>

/** 一袋件的几何缓冲：本体（吃风）+ 暖光核 + 地面光池各攒各的 */
interface PieceBuf {
  readonly positions: number[]
  readonly colors: number[]
  readonly sway: SwayRange[]
  readonly doorPositions: number[]
  readonly doorColors: number[]
  readonly glowPositions: number[]
  readonly glowColors: number[]
}

/**
 * 一件带暖光 / 光池的骨：本体（吃风）+ 脚下软阴影 + 可选暖光核与地面光池。
 * 只有要挂暖光核或光池的件（灯、灯杆）才用它；纯本体的件走 `skeletonBoneFactory`。
 */
function pieceBone(
  enter: BuildEnter,
  name: string,
  fill: (buf: PieceBuf) => void,
  shadows: readonly ShadowSpot[],
): BuildBone {
  const buf: PieceBuf = {
    positions: [],
    colors: [],
    sway: [],
    doorPositions: [],
    doorColors: [],
    glowPositions: [],
    glowColors: [],
  }
  fill(buf)
  return {
    kind: 'parts',
    parts: {
      body: buildingGeometryOf(buf.positions, buf.colors, `${PREFIX}-${name}`, buf.sway.length > 0 ? buf.sway : undefined),
      shadow: shadowGeometryOf(`${PREFIX}-${name}-shadow`, shadows),
      doorGlow:
        buf.doorPositions.length > 0
          ? buildingGeometryOf(buf.doorPositions, buf.doorColors, `${PREFIX}-${name}-door-glow`)
          : undefined,
      glow:
        buf.glowPositions.length > 0
          ? buildingGeometryOf(buf.glowPositions, buf.glowColors, `${PREFIX}-${name}-glow`)
          : undefined,
    },
    enter,
  }
}

/** 建一座节庆中心的布场骨架：骨按布场顺序排，位置都以格心为原点 */
export function buildFestivalCenterBuildSkeleton(): readonly BuildBone[] {
  const bones: BuildBone[] = []
  const boneOf = skeletonBoneFactory(PREFIX)

  // ① 铺毯：红毯从毯心铺开，金边与里圈纹跟着铺出来
  bones.push(boneOf(TIMELINE.rug, 'rug', pushFestivalRug, []))

  // ② 立杆：高灯杆立起（脚下踩出泥地、夜里投一团光池）；三根矮灯杆错开立起；烟花架木箱落位
  bones.push(
    pieceBone(
      TIMELINE.maypoleBase,
      'maypole-base',
      (buf) => {
        pushMaypoleBase(buf.positions, buf.colors)
        pushGlow(buf.glowPositions, buf.glowColors, MAYPOLE.x, MAYPOLE.z, 0.44, GLOW_Y)
      },
      [FESTIVAL_SHADOW.maypole],
    ),
  )
  for (let index = 0; index < LANTERN_POLES.length; index++) {
    const pole = LANTERN_POLES[index]!
    bones.push(
      boneOf(
        shifted(TIMELINE.shortPole, index * POLE_STAGGER),
        `short-pole-${index}`,
        (positions, colors) => pushShortLanternPole(positions, colors, pole),
        [shortPoleShadowSpot(pole)],
      ),
    )
  }
  bones.push(
    boneOf(TIMELINE.rocketRack, 'rocket-rack', pushRocketRack, [FESTIVAL_SHADOW.rocketRack]),
  )

  // ③ 塔箱礼：三层礼盒从小到大码上塔；塔顶大灯笼落下；散落礼盒与烟花错开落位
  for (let index = 0; index < GIFT_BOXES.length; index++) {
    const box = GIFT_BOXES[index]!
    bones.push(
      boneOf(
        shifted(TIMELINE.towerBox, index * BOX_STAGGER),
        `tower-box-${index}`,
        (positions, colors) => pushTowerBox(positions, colors, box),
        index === 0 ? [FESTIVAL_SHADOW.tower] : [],
      ),
    )
  }
  bones.push(
    pieceBone(
      TIMELINE.towerLantern,
      'tower-lantern',
      (buf) => {
        pushTowerLantern(buf.positions, buf.colors, buf.doorPositions, buf.doorColors)
        pushGlow(buf.glowPositions, buf.glowColors, TOWER.x, TOWER.z, 0.58, GLOW_Y)
      },
      [],
    ),
  )
  for (let index = 0; index < SCATTERED.length; index++) {
    const gift = SCATTERED[index]!
    bones.push(
      boneOf(
        shifted(TIMELINE.scatteredGift, index * GIFT_STAGGER),
        `gift-${index}`,
        (positions, colors) => pushScatteredGift(positions, colors, gift),
        [scatteredGiftShadowSpot(gift)],
      ),
    )
  }
  for (let index = 0; index < ROCKETS.length; index++) {
    const rocket = ROCKETS[index]!
    bones.push(
      boneOf(
        shifted(TIMELINE.rocket, index * ROCKET_STAGGER),
        `rocket-${index}`,
        (positions, colors) => pushRocket(positions, colors, rocket),
        [],
      ),
    )
  }

  // ④ 挂灯：高杆两条挑臂灯、矮杆顶的挂灯、三条灯串（垂绳、串灯与彩旗）错开挂上
  for (let index = 0; index < ARMS.length; index++) {
    const arm = ARMS[index]!
    bones.push(
      pieceBone(
        shifted(TIMELINE.armLantern, index * ARM_STAGGER),
        `arm-lantern-${index}`,
        (buf) => pushMaypoleArmLantern(buf.positions, buf.colors, buf.doorPositions, buf.doorColors, arm),
        [],
      ),
    )
  }
  for (let index = 0; index < LANTERN_POLES.length; index++) {
    const pole = LANTERN_POLES[index]!
    bones.push(
      pieceBone(
        shifted(TIMELINE.shortPoleLantern, index * LANTERN_STAGGER),
        `pole-lantern-${index}`,
        (buf) => {
          pushShortPoleLantern(buf.positions, buf.colors, buf.doorPositions, buf.doorColors, pole)
          pushGlow(buf.glowPositions, buf.glowColors, pole.x, pole.z, 0.3, GLOW_Y)
        },
        [],
      ),
    )
  }
  for (let index = 0; index < LANTERN_POLES.length; index++) {
    bones.push(
      pieceBone(
        shifted(TIMELINE.string, index * STRING_STAGGER),
        `string-${index}`,
        (buf) => pushLanternString(buf.positions, buf.colors, buf.doorPositions, buf.doorColors, buf.sway, index),
        [],
      ),
    )
  }

  // ⑤ 升旗：高杆扣帽；红旗、三条彩带与矮杆小旗一起升起
  bones.push(
    boneOf(TIMELINE.maypoleCap, 'maypole-cap', (positions, colors) => pushFlagpoleCap(positions, colors, MAYPOLE), []),
  )
  // 旗骨按建成态的旗序排（红旗 → 彩带 → 矮杆小旗），落定帧的旗序与建成态一一对上
  bones.push({ kind: 'flag', flag: buildMaypoleFlag(), enter: TIMELINE.maypoleFlag })
  for (let index = 0; index < STREAMERS.length; index++) {
    bones.push({
      kind: 'flag',
      flag: buildStreamerAt(index),
      enter: shifted(TIMELINE.streamer, index * STREAMER_STAGGER),
    })
  }
  for (let index = 0; index < LANTERN_POLES.length; index++) {
    bones.push({
      kind: 'flag',
      flag: buildShortPoleFlag(index),
      enter: shifted(TIMELINE.shortPoleFlag, index * FLAG_STAGGER),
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
