/**
 * 营地 / 大营 / AGE II 的夹具：经验、升级与后续系统的测试共用。
 */
import {
  EXPERIENCE_CAMP_GAIN,
  EXPERIENCE_MAX,
  GAME_SECONDS_PER_REAL_SECOND,
  GREAT_CAMP_UPGRADE_COST,
  MILESTONE_SPECS,
} from '@src/game/core/balance'
import { EMPTY_RESOURCES } from '@src/game/core/resources'
import { totalGameSecondsOf } from '@src/game/core/construction'
import { neighbors, type TileCoord } from '@src/game/core/hex/coords'
import type { GameSave } from '@src/game/core/save'
import { createGameWorld } from '@src/game/world/gameWorld'

/** 建好营地的存档：升级测试拿它各自喂资源 / 经验。营地周围六格全是空地 */
export function campSave(startSeconds = 3000): { save: GameSave; spot: TileCoord } {
  const world = createGameWorld({
    seed: 11,
    name: 'Test Hollow',
    startSeconds,
  })
  const view = world.view()
  const spot = view.grid.cells.find((cell) => {
    const tile = view.tiles.get(cell)
    return (
      tile?.terrain === 'flat' &&
      tile.element === undefined &&
      neighbors(cell.col, cell.row).every((next) => {
        const around = view.tiles.get(next)
        return (
          around !== undefined &&
          around.inside &&
          around.terrain === 'flat' &&
          around.element === undefined
        )
      })
    )
  })!
  world.input.place = { building: 'base-camp', coord: spot }
  world.tick()
  // 升级要求营地已建成：把两段工期走完，顺带长出自己的 4 个村民
  world.input.realSeconds = totalGameSecondsOf('base-camp') / GAME_SECONDS_PER_REAL_SECOND
  world.tick()
  return { save: world.save(), spot }
}

/** 把一份营地存档喂到「经验到顶 + 付得起」 */
export function fedSave(save: GameSave): GameSave {
  return {
    ...save,
    experience: { ...save.experience!, value: EXPERIENCE_MAX },
    storage: {
      ...save.storage,
      camp: { ...EMPTY_RESOURCES, wood: 100, stone: 20, food: 200, fish: 0 },
    },
  }
}

/** 大营已建成、经验满格、资源正好够建镇：建镇测试的起点 */

export function greatCampSave(): { save: GameSave; spot: TileCoord; annex: TileCoord } {
  const upgraded = createGameWorld({ save: fedSave(campSave().save) })
  upgraded.input.upgradeCamp = true
  upgraded.tick()
  upgraded.input.realSeconds = totalGameSecondsOf('grand-camp') / GAME_SECONDS_PER_REAL_SECOND
  upgraded.tick()
  const save = upgraded.save()
  const site = save.sites[0]!
  return {
    save: {
      ...save,
      experience: { ...save.experience!, value: EXPERIENCE_MAX },
      // 结算已对齐当前时刻：这一拍不再补扣小时经验，100 才停得住
      consumption: { ...save.consumption, lastMealAt: save.seconds },
      // 木头 / 木板都过线：先记成已达成，这一拍不再送经验把 100 夹回上限
      chronicle: {
        ...save.chronicle!,
        milestones: [
          ...(save.chronicle?.milestones ?? []),
          { id: 'wood-stock', at: 0 },
          { id: 'plank-stock', at: 0 },
        ],
      },
      storage: {
        ...save.storage,
        camp: { ...EMPTY_RESOURCES, ...GREAT_CAMP_UPGRADE_COST },
      },
    },
    spot: site.coord,
    annex: site.annexes![0]!,
  }
}

/** AGE II 小镇：大营已建成（1 座），经验留 20 看得见扣分，仓储的木石按参数给 */
export function age2Town(wood = 500, stone = 200) {
  const save = age2Save(EXPERIENCE_CAMP_GAIN)
  const world = createGameWorld({
    save: {
      ...save,
      storage: { ...save.storage, camp: { ...EMPTY_RESOURCES, wood, stone, food: 500 } },
    },
  })
  world.input.realSeconds =
    (save.sites[0]!.startedAt! + totalGameSecondsOf('grand-camp') - world.view().seconds) /
    GAME_SECONDS_PER_REAL_SECOND
  world.tick()
  return world
}

/** 进了 AGE II 的存档：营地升级走完（经验归零、age 2），资源给够建市场与买三张科技；`value` 是读回时的经验 */

export function age2Save(value: number): GameSave {
  const upgraded = createGameWorld({ save: fedSave(campSave().save) })
  upgraded.input.upgradeCamp = true
  upgraded.tick()
  const save = upgraded.save()
  return {
    ...save,
    experience: { ...save.experience!, value },
    storage: {
      ...save.storage,
      camp: { ...EMPTY_RESOURCES, wood: 500, stone: 200, food: 500, coin: 500 },
    },
    // 存量已经过 wood-stock / coin-purse 的门槛：这两张按更早达成记，用例只盯解锁送的经验
    chronicle: {
      milestones: [
        { id: 'wood-stock', at: 0 },
        { id: 'coin-purse', at: 0 },
      ],
      deliveries: 0,
      trades: 0,
      tradeValue: 0,
      incidentAt: null,
      festivals: 0,
      petitions: 0,
      orders: 0,
      foundedAt: null,
      events: [],
      departures: 0,
    },
  }
}


/** 进了 AGE III 的存档：大营建镇走完（经验归零、age 3），默认资源够买 AGE III 科技；
 * 里程碑先全部记为已达成，避免首帧里程碑补送经验干扰上限用例。 */
export function age3Save(value = 0): GameSave {
  const { save } = greatCampSave()
  const world = createGameWorld({ save })
  world.input.upgradeGreatCamp = true
  world.tick()
  const founded = world.save()
  return {
    ...founded,
    experience: { ...founded.experience!, value },
    storage: {
      ...founded.storage,
      camp: {
        ...EMPTY_RESOURCES,
        wood: 3000,
        stone: 3000,
        food: 3000,
        clay: 3000,
        metal: 3000,
        brick: 3000,
        coin: 5000,
      },
      warehouses: [],
    },
    chronicle: {
      ...founded.chronicle!,
      milestones: MILESTONE_SPECS.map((spec) => ({ id: spec.id, at: 0 })),
    },
    consumption: { ...founded.consumption, lastMealAt: founded.seconds },
  }
}
