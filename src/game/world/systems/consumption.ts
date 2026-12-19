/**
 * 人口消耗：每小时按仓储余量与勾选的口粮扣食物 / 鱼 / 熏鱼与维护木石，同节拍结算经验。
 */
import { System, readResource, service, writeResource } from '@src/ecs'
import {
  DAY_GAME_SECONDS,
  GATHER_CAPACITY,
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
import { stageAt, type BuildSite } from '@src/game/core/construction'
import { efficiencyOf, machineryRateOf, moodRateOf } from '@src/game/core/efficiency'
import { calendarAt, clockAt } from '@src/game/core/gameTime'
import { sameCoord, type TileCoord } from '@src/game/core/hex/coords'
import { GATHER_SPECS, isHarvestFull, type ProcessTiming } from '@src/game/core/hex/harvest'
import { fuelRateOf, omenOf, omenSeasonOf } from '@src/game/core/omen'
import { isFrozenSeason } from '@src/game/core/season'
import {
  addStock,
  RESOURCE_KINDS,
  spendResources,
  type ProcessRecipe,
  type ResourceCost,
  type ResourceKind,
} from '@src/game/core/resources'
import { BRICK_KILN_RECIPE, BRICK_KILN_TIMING } from '@src/game/core/brickKiln'
import { fieldStageOf, fieldRemainingOf } from '@src/game/core/farm'
import { SAWMILL_RECIPE, SAWMILL_TIMING } from '@src/game/core/sawmill'
import { SMOKEHOUSE_RECIPE, SMOKEHOUSE_TIMING } from '@src/game/core/smokehouse'
import { homeSupplyBonusOf } from '@src/game/core/supplies'
import {
  resourceTrends,
  trendSlotAt,
  type FarmRateFact,
  type GatherRateFact,
  type ProcessRateFact,
  type TrendFacts,
} from '@src/game/core/trend'
import { WORKSHOP_RECIPE, WORKSHOP_TIMING } from '@src/game/core/workshop'
import {
  BrickKilns,
  Chronicle,
  Consumption,
  Experience,
  Grid,
  Harvests,
  HostInput,
  MealPlan,
  MoodQueue,
  Plantations,
  Sawmills,
  Sites,
  Smokehouses,
  Storage,
  Supplies,
  Tech,
  Time,
  Villagers,
  Workshops,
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
 * 食物 / 鱼按仓储余量加权抽：平时每人 1/12 份、冬天每人 1/2 份（每 8 小时 4 份）；冬天另按每人 1/8 份扣木材。
 * 建筑日常维护每座每天 1 点木柴、AGE2 起加每两座向上取整 1 点石头，同节拍按小时摊扣，扣到 0 为止。
 * 库存不够就少扣、记缺口；经验按缺口记事（`core/experience.ts`），同一个小时节拍顺带结算。
 * 资源栏的趋势方向也在这里判：按整半点的生产消费净速率对比（`core/trend.ts`），方向变了就翻。
 */
export const consumeResources = System(
  'Game/ConsumeResources',
  {
    resources: {
      time: readResource(Time),
      grid: readResource(Grid),
      sites: readResource(Sites),
      harvests: readResource(Harvests),
      sawmills: readResource(Sawmills),
      smokehouses: readResource(Smokehouses),
      brickKilns: readResource(BrickKilns),
      workshops: readResource(Workshops),
      plantations: readResource(Plantations),
      supplies: readResource(Supplies),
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
    const store = resources.storage.get()
    const villagers = resources.villagers.get()
    const people = villagers.length
    const sites = resources.sites.get()
    const harvests = resources.harvests.get()
    const sawmills = resources.sawmills.get()
    const smokehouses = resources.smokehouses.get()
    const brickKilns = resources.brickKilns.get()
    const workshops = resources.workshops.get()
    const plantations = resources.plantations.get()
    const supplies = resources.supplies.get()
    const machinery = machineryRateOf(resources.tech.get()?.owned)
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

    /** 一个评估时刻的速率事实：各产线状态拍平成 `core/trend` 的输入；速率参数按评估时刻取，到岗 / 建成用当下 */
    const trendFacts = (at: number): TrendFacts => {
      const cal = calendarAt(at)
      const omen = omenOf(seed, cal.year)
      const finished = sites.filter((site) => stageAt(site, now) === 'finished')
      const efficiencyOfSite = (site: BuildSite): number =>
        site.paused
          ? 0
          : efficiencyOf(
              site.building,
              site.workers,
              villagers,
              now,
              (villager) => moodRateOf(villager.mood),
              (villager) => homeSupplyBonusOf(supplies.homes, villager.home),
            ) * machinery
      const gather: GatherRateFact[] = []
      for (const site of finished) {
        const spec = GATHER_SPECS[site.building]
        if (spec === undefined) continue
        const siteHarvest = harvests.find((entry) => sameCoord(entry.camp, site.coord))
        gather.push({
          resource: spec.resource,
          timing: spec,
          efficiency: efficiencyOfSite(site),
          ready: siteHarvest !== undefined && siteHarvest.target !== null && !isHarvestFull(siteHarvest),
        })
      }
      const process: ProcessRateFact[] = []
      const pushProcess = (
        recipe: ProcessRecipe,
        timing: ProcessTiming,
        coord: TileCoord,
        stored: number,
        raws: Readonly<Partial<Record<ResourceKind, number>>>,
      ): void => {
        const site = finished.find((entry) => sameCoord(entry.coord, coord))
        if (site === undefined) return
        const ready =
          stored < GATHER_CAPACITY &&
          RESOURCE_KINDS.every((kind) => (raws[kind] ?? 0) >= (recipe.inputs[kind] ?? 0))
        process.push({ recipe, timing, efficiency: efficiencyOfSite(site), ready })
      }
      for (const mill of sawmills) {
        pushProcess(SAWMILL_RECIPE, SAWMILL_TIMING, mill.coord, mill.stored, { wood: mill.raw })
      }
      for (const shop of smokehouses) {
        pushProcess(SMOKEHOUSE_RECIPE, SMOKEHOUSE_TIMING, shop.coord, shop.stored, {
          wood: shop.rawWood,
          fish: shop.rawFish,
        })
      }
      for (const kiln of brickKilns) {
        pushProcess(BRICK_KILN_RECIPE, BRICK_KILN_TIMING, kiln.coord, kiln.stored, {
          wood: kiln.rawWood,
          clay: kiln.rawClay,
        })
      }
      for (const forge of workshops) {
        pushProcess(WORKSHOP_RECIPE, WORKSHOP_TIMING, forge.coord, forge.stored, {
          wood: forge.rawWood,
          metal: forge.rawMetal,
        })
      }
      const farms: FarmRateFact[] = []
      for (const farm of plantations) {
        const site = finished.find(
          (entry) => entry.building === 'plantation' && sameCoord(entry.coord, farm.coord),
        )
        if (site === undefined) continue
        farms.push({
          crop: farm.crop,
          efficiency: efficiencyOfSite(site),
          ready:
            farm.stored < GATHER_CAPACITY &&
            farm.fields.some(
              (field) => fieldStageOf(field) === 'ripe' && fieldRemainingOf(field) > 0,
            ),
        })
      }
      return {
        hours: clockAt(at).hours,
        winter: isFrozenSeason(cal.season),
        people,
        buildings: finished.length,
        age,
        fuelRate: omenSeasonOf(omen) === cal.season ? fuelRateOf(omen) : 1,
        stock: aggregate,
        mealChoices: choices,
        gather,
        process,
        farms,
      }
    }

    // 趋势：评估时刻量化到整半点（和整点的扣粮错开），方向变了才写
    const trends = resourceTrends(trendFacts(trendSlotAt(now)))
    const dueEnd =
      Math.floor(now / VILLAGER_MEAL_SETTLE_GAME_SECONDS) * VILLAGER_MEAL_SETTLE_GAME_SECONDS
    if (dueEnd <= state.lastMealAt) {
      if (RESOURCE_KINDS.some((kind) => trends[kind] !== store.trends[kind])) {
        resources.storage.set({ ...store, trends })
      }
      return
    }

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
    resources.storage.set({
      ...store,
      camp: paid?.[0] ?? store.camp,
      warehouses:
        paid === null
          ? store.warehouses
          : store.warehouses.map((warehouse, index) => ({
              ...warehouse,
              stock: paid[index + 1]!,
            })),
      trends,
    })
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
