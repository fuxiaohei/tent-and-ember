/**
 * 施工骨架共性守卫：按表逐栋检查时间窗、施工顺序、落定同形、拆场倒序与铺布揭开线。
 * 单栋特有的起手 / 接缝 / 旧帐退场等留在各自的 *CampBuild.test.ts。
 */
import { describe, expect, it } from 'vitest'
import { bonePoseAt, TEAR_DOWN } from '@src/game/core/buildMotion'
import type { BuildBone, FinishedBuilding } from '@src/game/models/types'
import { partsGeometryOf, visibleFlags, visibleGeometry, visibleTrees } from './buildSkeletonCheck'
import { buildBrickKilnBuildSkeleton } from '@src/game/models/buildings/brickKilnBuildModel'
import { buildBrickKilnGeometry } from '@src/game/models/buildings/brickKilnModel'
import { buildClayPitBuildSkeleton } from '@src/game/models/buildings/clayPitBuildModel'
import { buildClayPitGeometry } from '@src/game/models/buildings/clayPitModel'
import { buildFestivalCenterBuildSkeleton } from '@src/game/models/buildings/festivalCenterBuildModel'
import { buildFestivalCenterGeometry } from '@src/game/models/buildings/festivalCenterModel'
import { buildFisheryBuildSkeleton } from '@src/game/models/buildings/fisheryBuildModel'
import { buildFisheryGeometry } from '@src/game/models/buildings/fisheryModel'
import { buildGrandCampBuildSkeleton } from '@src/game/models/buildings/grandCampBuildModel'
import { buildGrandCampGeometry } from '@src/game/models/buildings/grandCampModel'
import { buildGreatCampBuildSkeleton } from '@src/game/models/buildings/greatCampBuildModel'
import { buildGreatCampGeometry } from '@src/game/models/buildings/greatCampModel'
import { buildIronMineBuildSkeleton } from '@src/game/models/buildings/ironMineBuildModel'
import { buildIronMineGeometry } from '@src/game/models/buildings/ironMineModel'
import { buildLumberCampBuildSkeleton } from '@src/game/models/buildings/lumberCampBuildModel'
import { buildLumberCampGeometry } from '@src/game/models/buildings/lumberCampModel'
import { buildMarketBuildSkeleton } from '@src/game/models/buildings/marketBuildModel'
import { buildMarketGeometry } from '@src/game/models/buildings/marketModel'
import { buildMigrantCampBuildSkeleton } from '@src/game/models/buildings/migrantCampBuildModel'
import { buildMigrantCampGeometry } from '@src/game/models/buildings/migrantCampModel'
import { buildPlantationBuildSkeleton } from '@src/game/models/buildings/plantationBuildModel'
import { buildPlantationGeometry } from '@src/game/models/buildings/plantationModel'
import { buildQuarryBuildSkeleton } from '@src/game/models/buildings/quarryBuildModel'
import { buildQuarryGeometry } from '@src/game/models/buildings/quarryModel'
import { buildResidenceBuildSkeleton } from '@src/game/models/buildings/residenceBuildModel'
import { buildResidenceGeometry } from '@src/game/models/buildings/residenceModel'
import { buildSawmillBuildSkeleton } from '@src/game/models/buildings/sawmillBuildModel'
import { buildSawmillGeometry } from '@src/game/models/buildings/sawmillModel'
import { buildSmokehouseBuildSkeleton } from '@src/game/models/buildings/smokehouseBuildModel'
import { buildSmokehouseGeometry } from '@src/game/models/buildings/smokehouseModel'
import { buildStoneResidenceBuildSkeleton } from '@src/game/models/buildings/stoneResidenceBuildModel'
import { buildStoneResidenceGeometry } from '@src/game/models/buildings/stoneResidenceModel'
import { buildStoneYardBuildSkeleton } from '@src/game/models/buildings/stoneYardBuildModel'
import { buildStoneYardGeometry } from '@src/game/models/buildings/stoneYardModel'
import { buildTavernBuildSkeleton } from '@src/game/models/buildings/tavernBuildModel'
import { buildTavernGeometry } from '@src/game/models/buildings/tavernModel'
import { buildRanchBuildSkeleton } from '@src/game/models/buildings/ranchBuildModel'
import { buildRanchGeometry } from '@src/game/models/buildings/ranchModel'
import { buildLoomBuildSkeleton } from '@src/game/models/buildings/loomBuildModel'
import { buildLoomGeometry } from '@src/game/models/buildings/loomModel'
import { buildTimberCampBuildSkeleton } from '@src/game/models/buildings/timberCampBuildModel'
import { buildTimberCampGeometry } from '@src/game/models/buildings/timberCampModel'
import { buildWarehouseBuildSkeleton } from '@src/game/models/buildings/warehouseBuildModel'
import { buildWarehouseGeometry } from '@src/game/models/buildings/warehouseModel'
import { buildWorkshopBuildSkeleton } from '@src/game/models/buildings/workshopBuildModel'
import { buildWorkshopGeometry } from '@src/game/models/buildings/workshopModel'

interface SkeletonCase {
  readonly name: string
  readonly build: () => readonly BuildBone[]
  readonly finished: () => FinishedBuilding
  readonly minBones: number
  readonly minTear: number
  readonly unfurls: number
  readonly revealAbove: number
  readonly expansion?: boolean
}

const CASES: readonly SkeletonCase[] = [
  {
    name: '砖窑',
    build: buildBrickKilnBuildSkeleton,
    finished: buildBrickKilnGeometry,
    minBones: 45,
    minTear: 40,
    unfurls: 1,
    revealAbove: 1,
  },
  {
    name: '采土场',
    build: buildClayPitBuildSkeleton,
    finished: buildClayPitGeometry,
    minBones: 45,
    minTear: 40,
    unfurls: 1,
    revealAbove: 1,
  },
  {
    name: '节庆中心',
    build: buildFestivalCenterBuildSkeleton,
    finished: buildFestivalCenterGeometry,
    minBones: 25,
    minTear: 25,
    unfurls: 0,
    revealAbove: 0,
  },
  {
    name: '渔场',
    build: buildFisheryBuildSkeleton,
    finished: buildFisheryGeometry,
    minBones: 35,
    minTear: 35,
    unfurls: 1,
    revealAbove: 1,
  },
  {
    name: '大营扩建',
    build: buildGrandCampBuildSkeleton,
    finished: buildGrandCampGeometry,
    minBones: 20,
    minTear: 0,
    unfurls: 1,
    revealAbove: 1,
    expansion: true,
  },
  {
    name: '大帐扩建',
    build: buildGreatCampBuildSkeleton,
    finished: buildGreatCampGeometry,
    minBones: 60,
    minTear: 20,
    unfurls: 6,
    revealAbove: 4,
    expansion: true,
  },
  {
    name: '采矿场',
    build: buildIronMineBuildSkeleton,
    finished: buildIronMineGeometry,
    minBones: 45,
    minTear: 40,
    unfurls: 1,
    revealAbove: 1,
  },
  {
    name: '伐木场',
    build: buildLumberCampBuildSkeleton,
    finished: buildLumberCampGeometry,
    minBones: 40,
    minTear: 30,
    unfurls: 1,
    revealAbove: 1,
  },
  {
    name: '市场',
    build: buildMarketBuildSkeleton,
    finished: buildMarketGeometry,
    minBones: 35,
    minTear: 20,
    unfurls: 1,
    revealAbove: 1,
  },
  {
    name: '移民营地',
    build: buildMigrantCampBuildSkeleton,
    finished: buildMigrantCampGeometry,
    minBones: 30,
    minTear: 15,
    unfurls: 1,
    revealAbove: 1,
  },
  {
    name: '种植园',
    build: buildPlantationBuildSkeleton,
    finished: buildPlantationGeometry,
    minBones: 35,
    minTear: 30,
    unfurls: 1,
    revealAbove: 1,
  },
  {
    name: '采石场',
    build: buildQuarryBuildSkeleton,
    finished: buildQuarryGeometry,
    minBones: 45,
    minTear: 40,
    unfurls: 1,
    revealAbove: 1,
  },
  {
    name: '居所',
    build: buildResidenceBuildSkeleton,
    finished: buildResidenceGeometry,
    minBones: 35,
    minTear: 15,
    unfurls: 2,
    revealAbove: 2,
  },
  {
    name: '锯木场',
    build: buildSawmillBuildSkeleton,
    finished: buildSawmillGeometry,
    minBones: 35,
    minTear: 25,
    unfurls: 1,
    revealAbove: 1,
  },
  {
    name: '熏鱼坊',
    build: buildSmokehouseBuildSkeleton,
    finished: buildSmokehouseGeometry,
    minBones: 45,
    minTear: 40,
    unfurls: 1,
    revealAbove: 1,
  },
  {
    name: '石院居所扩建',
    build: buildStoneResidenceBuildSkeleton,
    finished: buildStoneResidenceGeometry,
    minBones: 50,
    minTear: 40,
    unfurls: 2,
    revealAbove: 2,
    expansion: true,
  },
  {
    name: '石料场扩建',
    build: buildStoneYardBuildSkeleton,
    finished: buildStoneYardGeometry,
    minBones: 55,
    minTear: 55,
    unfurls: 1,
    revealAbove: 1,
    expansion: true,
  },
  {
    name: '酒馆',
    build: buildTavernBuildSkeleton,
    finished: buildTavernGeometry,
    minBones: 40,
    minTear: 35,
    unfurls: 1,
    revealAbove: 1,
  },
  {
    name: '牧场',
    build: buildRanchBuildSkeleton,
    finished: buildRanchGeometry,
    minBones: 45,
    minTear: 35,
    unfurls: 1,
    revealAbove: 1,
  },
  {
    name: '织坊',
    build: buildLoomBuildSkeleton,
    finished: buildLoomGeometry,
    minBones: 35,
    minTear: 30,
    unfurls: 1,
    revealAbove: 1,
  },
  {
    name: '林场扩建',
    build: buildTimberCampBuildSkeleton,
    finished: buildTimberCampGeometry,
    minBones: 40,
    minTear: 20,
    unfurls: 1,
    revealAbove: 1,
    expansion: true,
  },
  {
    name: '仓库',
    build: buildWarehouseBuildSkeleton,
    finished: buildWarehouseGeometry,
    minBones: 35,
    minTear: 25,
    unfurls: 1,
    revealAbove: 1,
  },
  {
    name: '工坊',
    build: buildWorkshopBuildSkeleton,
    finished: buildWorkshopGeometry,
    minBones: 40,
    minTear: 35,
    unfurls: 1,
    revealAbove: 1,
  },
]

describe('施工骨架共性守卫', () => {
  it('时间窗都在进度轴内、退场落在进场之后、件骨都有本体，且骨按施工顺序排', () => {
    for (const item of CASES) {
      const bones = item.build()
      expect(bones.length).toBeGreaterThan(item.minBones)
      for (const bone of bones) {
        const { at, span, until } = bone.enter
        expect(at).toBeGreaterThanOrEqual(0)
        expect(span).toBeGreaterThanOrEqual(0)
        // 只有起手件可以零时长；施工中的骨不许是不出现的空窗
        if (at > 0) expect(span).toBeGreaterThan(0)
        expect(at + span).toBeLessThanOrEqual(1 + TEAR_DOWN)
        if (until !== undefined) {
          expect(until).toBeGreaterThan(at)
          expect(until).toBeLessThanOrEqual(1 + TEAR_DOWN)
        }
        if (bone.kind !== 'parts') continue
        expect(bone.parts.body.getAttribute('position').count).toBeGreaterThan(0)
      }
      for (let index = 1; index < bones.length; index++) {
        expect(bones[index]!.enter.at).toBeGreaterThanOrEqual(bones[index - 1]!.enter.at)
      }
    }
  })

  it('落定帧与建成态同形：进度 1 的可见件、旗与树和成品一致', () => {
    for (const item of CASES) {
      const bones = item.build()
      const finished = item.finished()
      expect(visibleGeometry(bones, 1)).toEqual(partsGeometryOf(finished.parts))

      const flags = visibleFlags(bones, 1)
      expect(flags).toHaveLength(finished.flags.length)
      for (const [index, flag] of flags.entries()) {
        expect(flag.anchor.x).toBeCloseTo(finished.flags[index]!.anchor.x)
        expect(flag.anchor.z).toBeCloseTo(finished.flags[index]!.anchor.z)
        expect(flag.yaw).toBeCloseTo(finished.flags[index]!.yaw)
      }

      const trees = visibleTrees(bones, 1)
      expect(trees).toHaveLength(finished.trees.length)
      for (const [index, tree] of trees.entries()) {
        expect(tree.x).toBeCloseTo(finished.trees[index]!.x)
        expect(tree.z).toBeCloseTo(finished.trees[index]!.z)
      }
    }
  })

  it('拆场按进场倒序收回：until 沿骨序递减，普通施工接缝回到空场，扩建由回补骨长回起手态', () => {
    for (const item of CASES) {
      const bones = item.build()
      const teardown = bones
        .filter((bone) => bone.enter.until !== undefined && bone.enter.until > 1)
        .map((bone) => bone.enter.until!)
      expect(teardown.length).toBeGreaterThan(item.minTear)
      for (let index = 1; index < teardown.length; index++) {
        expect(teardown[index]!).toBeLessThanOrEqual(teardown[index - 1]!)
      }
      if (item.expansion === true) {
        const lastTear = Math.max(...teardown)
        const restored = bones.filter((bone) => bone.enter.at > 1)
        expect(restored.length).toBeGreaterThan(0)
        for (const bone of restored) {
          expect(bone.enter.at).toBeGreaterThan(lastTear)
          expect(bone.enter.at + bone.enter.span).toBeLessThanOrEqual(1 + TEAR_DOWN)
        }
      } else {
        const seam = 1 + TEAR_DOWN
        for (const bone of bones) {
          expect(bonePoseAt(bone.enter, seam).visible).toBe(false)
        }
      }
    }
  })

  it('铺布骨的揭开线参数齐全：帆布在线下铺开，骨架在线上让位', () => {
    for (const item of CASES) {
      const bones = item.build()
      const unfurl = bones.filter((bone) => bone.enter.kind === 'unfurl')
      expect(unfurl).toHaveLength(item.unfurls)
      for (const bone of unfurl) {
        expect(bone.enter.reveal).toBe('below')
        expect(bone.enter.from).toBeDefined()
        expect(bone.enter.at).toBe(unfurl[0]!.enter.at)
        expect(bone.enter.span).toBe(unfurl[0]!.enter.span)
      }
      const above = bones.filter((bone) => bone.enter.reveal === 'above')
      expect(above).toHaveLength(item.revealAbove)
      if (item.unfurls === 0) {
        expect(bones.some((bone) => bone.enter.reveal !== undefined)).toBe(false)
      }
    }
  })
})
