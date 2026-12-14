/**
 * 人口消耗：每小时按仓储余量与勾选的口粮扣食物 / 鱼 / 熏鱼与维护木石，同节拍结算经验。
 */
import { System, readResource, service, writeResource } from '@src/ecs'
import {
  DAY_GAME_SECONDS,
  VILLAGER_FUEL_GAME_SECONDS,
  VILLAGER_MEAL_GAME_SECONDS,
  VILLAGER_MEAL_SETTLE_GAME_SECONDS,
  VILLAGER_WINTER_MEAL_GAME_SECONDS,
} from '@src/game/core/balance'
import {
  consumeCycle,
  mealPeopleOf,
  mealRng,
  normalizeMealChoices,
  upkeepCostOf,
} from '@src/game/core/consumption'
import { experienceCapOf, experienceUnlocksOf, settleExperienceHour } from '@src/game/core/experience'
import { stageAt } from '@src/game/core/construction'
import { calendarAt } from '@src/game/core/gameTime'
import { fuelRateOf, omenOf, omenSeasonOf } from '@src/game/core/omen'
import { isFrozenSeason } from '@src/game/core/season'
import { addStock, spendResources, type ResourceCost } from '@src/game/core/resources'
import {
  Chronicle,
  Consumption,
  Experience,
  Grid,
  HostInput,
  MealPlan,
  MoodQueue,
  Sites,
  Storage,
  Tech,
  Time,
  Villagers,
  type MoodBeat,
} from '@src/game/world/schema'


/** 小镇口粮选择：读这一帧的请求，规范化后写进 `MealPlan`；没变不写 */
export const setMealPlan = System(
  'Game/SetMealPlan',
  {
    resources: { mealPlan: writeResource(MealPlan) },
    services: { input: service(HostInput) },
  },
  ({ resources, services }) => {
    const request = services.input.mealChoices
    services.input.mealChoices = undefined
    if (request === undefined) return
    const choices = normalizeMealChoices(request)
    const current = resources.mealPlan.get().choices
    const same =
      choices.length === current.length && choices.every((kind, at) => kind === current[at])
    if (!same) resources.mealPlan.set({ choices })
  },
)

/**
 * 人口消耗：每小时结算一次，排在送货之后，同一 tick 到货的食物先入库。
 *
 * 食物 / 鱼按仓储余量加权抽：平时每人 1/12 份、冬天 1/8 份；冬天另按每人 1/8 份扣木材。
 * 建筑日常维护每座每天 1 点木柴、AGE2 起加每两座向上取整 1 点石头，同节拍按小时摊扣，扣到 0 为止。
 * 库存不够就少扣、记缺口；经验按缺口记事（`core/experience.ts`），同一个小时节拍顺带结算。
 */
export const consumeResources = System(
  'Game/ConsumeResources',
  {
    resources: {
      time: readResource(Time),
      grid: readResource(Grid),
      sites: readResource(Sites),
      villagers: readResource(Villagers),
      storage: writeResource(Storage),
      consumption: writeResource(Consumption),
      mealPlan: readResource(MealPlan),
      experience: writeResource(Experience),
      tech: readResource(Tech),
      chronicle: writeResource(Chronicle),
      moodQueue: writeResource(MoodQueue),
    },
  },
  ({ resources }) => {
    const now = resources.time.get().seconds
    const state = resources.consumption.get()
    const choices = resources.mealPlan.get().choices
    const dueEnd =
      Math.floor(now / VILLAGER_MEAL_SETTLE_GAME_SECONDS) * VILLAGER_MEAL_SETTLE_GAME_SECONDS
    if (dueEnd <= state.lastMealAt) return

    const store = resources.storage.get()
    const villagers = resources.villagers.get()
    const people = villagers.length
    const sites = resources.sites.get()
    let aggregate = store.warehouses.reduce(
      (total, warehouse) => addStock(total, warehouse.stock),
      store.camp,
    )
    let last = state.last
    let lastAt = state.lastMealAt
    let experience = resources.experience.get()
    // 这一趟里纪元与解锁项不变，上限算一次就够
    const age = experience.state.age
    const cap = experienceCapOf(age, experienceUnlocksOf(age, sites, resources.tech.get()))
    let eatenFood = 0
    let eatenFish = 0
    let eatenSmokedFish = 0
    let eatenWood = 0
    let upkeepWood = 0
    let upkeepStone = 0
    /** 这一趟里最近一次出事（断粮 / 维护欠费）的小时时刻；没出过是 null */
    let incidentAt: number | null = null
    /** 这一趟各拍的心情节拍：谁缺多少，交给 `Game/SettleMood` 逐拍结算 */
    const beats: MoodBeat[] = []
    const seed = resources.grid.get().seed
    const ids = villagers.map((villager) => villager.id)

    /** 平时的口粮份数；冬天吃得快，柴火按自己那一份（`VILLAGER_FUEL_GAME_SECONDS`） */
    const share = VILLAGER_MEAL_SETTLE_GAME_SECONDS / VILLAGER_MEAL_GAME_SECONDS
    const winterShare = VILLAGER_MEAL_SETTLE_GAME_SECONDS / VILLAGER_WINTER_MEAL_GAME_SECONDS
    const fuelShare = VILLAGER_MEAL_SETTLE_GAME_SECONDS / VILLAGER_FUEL_GAME_SECONDS
    const upkeepShare = VILLAGER_MEAL_SETTLE_GAME_SECONDS / DAY_GAME_SECONDS
    for (
      let at = state.lastMealAt + VILLAGER_MEAL_SETTLE_GAME_SECONDS;
      at <= dueEnd;
      at += VILLAGER_MEAL_SETTLE_GAME_SECONDS
    ) {
      const cal = calendarAt(at)
      const winter = isFrozenSeason(cal.season)
      const mealIndex = Math.floor(at / VILLAGER_MEAL_SETTLE_GAME_SECONDS)
      const omen = omenOf(seed, cal.year)
      const result = consumeCycle(
        aggregate,
        people,
        winter,
        mealRng(seed, mealIndex),
        winter ? winterShare : share,
        fuelShare,
        choices,
        omenSeasonOf(omen) === cal.season ? fuelRateOf(omen) : 1,
      )
      // 这一拍谁缺多少：按另一条随机序列摇的置换对到村民 id
      const order = mealPeopleOf(seed, mealIndex, ids)
      beats.push({
        at,
        misses: result.people.map((miss, index) => ({
          id: order[index]!,
          unfed: miss.unfed,
          cold: miss.cold,
        })),
      })
      aggregate = result.stock
      eatenFood += result.tally.food
      eatenFish += result.tally.fish
      eatenSmokedFish += result.tally.smokedFish
      eatenWood += result.tally.wood

      // 建筑日常维护：每天的量摊到每小时，只数已经建成的
      const upkeep = upkeepCostOf(
        sites.filter((site) => stageAt(site, at) === 'finished').length,
        age,
      )
      const payWood = Math.min(upkeep.wood * upkeepShare, aggregate.wood)
      const payStone = Math.min(upkeep.stone * upkeepShare, aggregate.stone)
      aggregate = { ...aggregate, wood: aggregate.wood - payWood, stone: aggregate.stone - payStone }
      upkeepWood += payWood
      upkeepStone += payStone

      // 经验：断粮 = 饭没吃足；维护欠费 = 当纪元该收的都拿不出（AGE1 看木柴、AGE2 起木柴石头都拿不出，有木柴能扣就不算）；平安日得镇上有人才发
      const starved = result.tally.unfed > 1e-6
      const upkeepShort = upkeep.wood + upkeep.stone > 0 && payWood === 0 && payStone === 0
      if (starved || upkeepShort) incidentAt = at
      experience = settleExperienceHour(
        experience,
        { starved, upkeepShort, inhabited: people > 0 },
        at,
        cap,
      )

      last = { at, ...result.tally }
      lastAt = at
    }

    const costs: ResourceCost[] = []
    if (eatenFood > 0) costs.push({ kind: 'food', amount: eatenFood })
    if (eatenFish > 0) costs.push({ kind: 'fish', amount: eatenFish })
    if (eatenSmokedFish > 0) costs.push({ kind: 'smoked-fish', amount: eatenSmokedFish })
    if (eatenWood + upkeepWood > 0) {
      costs.push({ kind: 'wood', amount: eatenWood + upkeepWood })
    }
    if (upkeepStone > 0) costs.push({ kind: 'stone', amount: upkeepStone })
    const paid =
      costs.length === 0
        ? null
        : spendResources(
            [store.camp, ...store.warehouses.map((warehouse) => warehouse.stock)],
            costs,
          )
    // 合计是按同一份库存扣出来的，付不起只可能是接线错了；先不推进，下一帧重试
    if (costs.length > 0 && paid === null) return
    if (paid !== null) {
      resources.storage.set({
        ...store,
        camp: paid[0]!,
        warehouses: store.warehouses.map((warehouse, index) => ({
          ...warehouse,
          stock: paid[index + 1]!,
        })),
      })
    }
    if (experience !== resources.experience.get()) resources.experience.set(experience)
    if (incidentAt !== null) {
      const chronicle = resources.chronicle.get()
      resources.chronicle.set({ ...chronicle, incidentAt })
    }
    if (beats.length > 0) {
      resources.moodQueue.set([...resources.moodQueue.get(), ...beats])
    }
    resources.consumption.set({ lastMealAt: lastAt, last })
  },
)
