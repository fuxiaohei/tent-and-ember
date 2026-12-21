/**
 * 世界读模型：把当前资源投影成 `WorldView`，并在输入未变时复用上一份。
 */
import type { Resource } from '@src/ecs'
import {
  campUpgradeBlock,
  greatCampUpgradeBlock,
  housingOf,
  isCampBuilding,
  jobSlotsOf,
  lumberUpgradeBlock,
  quarryUpgradeBlock,
  residenceUpgradeBlock,
  progressAt,
  stageAt,
  storageCapacityOf,
  type BuildSite,
  type PlaceableBuilding,
} from '@src/game/core/construction'
import {
  DAY_GAME_SECONDS,
  FESTIVAL_END_HOUR,
  FESTIVAL_HOUR,
  GATHER_CAPACITY,
  MILESTONE_SPECS,
  SAWMILL_RAW_CAPACITY,
  SMOKEHOUSE_RAW_CAPACITY,
  TRADE_SPECS,
  techSpecOf,
  workHoursOf,
} from '@src/game/core/balance'
import {
  calendarAt,
  clockAt,
  festivalDeadlineAt,
  festivalOf,
  isWorkHour,
  marketRateAt,
  nextFestivalAt,
  winterDaysLeftAt,
} from '@src/game/core/gameTime'
import { festivalCostOf } from '@src/game/core/festival'
import { cityGoalMet } from '@src/game/core/cityGoals'
import { fuelRateOf, omenOf, omenSeasonOf } from '@src/game/core/omen'
import { isFrozenSeason } from '@src/game/core/season'
import { sameCoord, tileKey, type TileCoord } from '@src/game/core/hex/coords'
import type { MapShape } from '@src/game/core/hex/mapShape'
import type { MapProps } from '@src/game/core/hex/props'
import { caravanVisitAt } from '@src/game/core/caravan'
import { buyOfferOf, tradeOfferOf, tradePoolOf, tradableLotsOf } from '@src/game/core/trade'
import { dailyConsumptionOf, winterConsumptionOf } from '@src/game/core/consumption'
import { experienceCapOf, experienceUnlocksOf, experienceViewOf } from '@src/game/core/experience'
import {
  milestoneFactsOf,
  milestoneProgressOf,
  nextMilestoneOf,
} from '@src/game/core/milestones'
import { cartProgressAt } from '@src/game/core/hex/delivery'
import { homeCartProgressAt } from '@src/game/core/supplies'
import {
  cropChoicesOf,
  farmFieldViews,
  type FarmFieldView,
  type PlantationFarm,
} from '@src/game/core/farm'
import {
  GATHER_SPECS,
  isHarvestExhausted,
  isHarvestFull,
  type SiteHarvest,
} from '@src/game/core/hex/harvest'
import type { TileMap } from '@src/game/core/hex/tiles'
import { addStock, storageTotal, type ResourceStock } from '@src/game/core/resources'
import {
  homeSpots,
  villagersOutAt,
  type HomeSpots,
  type Villager,
} from '@src/game/core/villagers'
import {
  Arrivals,
  Carts,
  Caravan,
  CaravanPost,
  Chronicle,
  Consumption,
  Experience,
  Festival,
  Expansion,
  Fish,
  Grid,
  Harvests,
  MealPlan,
  Orders,
  Petitions,
  Plantations,
  Plantings,
  Props,
  Roads,
  Sawmills,
  Sites,
  BrickKilns,
  Smokehouses,
  Storage,
  SnowCover,
  Supplies,
  Tech,
  Tiles,
  Time,
  Villagers,
  Workshops,
  type HostInputState,
  type StoreState,
} from '@src/game/world/schema'
import { plantingMatureSeconds } from '@src/game/core/planting'
import {
  buildingCountsOf,
  guestViewOf,
  homesOf,
  selectedVillagerOf,
  type CityGoalView,
  type ChronicleView,
  type FoundedView,
  type GoalView,
  type HarvestView,
  type StoreView,
  type WorldView,
} from '@src/game/world/view'

/** 采集状态 → 读模型：剩多少、满没满、这一带有没采空 */
function harvestViewOf(harvest: SiteHarvest, building: PlaceableBuilding): HarvestView {
  const spec = GATHER_SPECS[building]
  return {
    camp: harvest.camp,
    resource: spec?.resource ?? 'wood',
    target: harvest.target,
    remaining:
      harvest.target === null
        ? 0
        : Math.max(0, Math.floor(harvest.targetAmount - harvest.taken)),
    stored: harvest.stored,
    capacity: GATHER_CAPACITY,
    full: isHarvestFull(harvest),
    exhausted: spec !== undefined && isHarvestExhausted(spec, harvest),
  }
}

const NO_SPOTS: readonly HomeSpots[] = []

export interface WorldReaderDeps {
  readonly required: <T>(descriptor: Resource<T, string>) => T
  readonly input: HostInputState
}

export function createWorldReader({ required, input }: WorldReaderDeps): () => WorldView {
  let cached: WorldView | null = null
  /** 上一帧的视图输入（顺序固定）：新增世界资源只在这里加一项 */
  let cachedInputs: readonly unknown[] | null = null
  let cachedSites: readonly BuildSite[] | null = null
  let cachedVillagers: readonly Villager[] | null = null
  let cachedPlantations: readonly PlantationFarm[] | null = null
  let cachedFields: readonly FarmFieldView[] = []
  let cachedFieldSlots: readonly TileCoord[] = []
  let cachedSpotTiles: TileMap | null = null
  /** 场景用的树石快照：按解锁格滤一层；props / 形状不变就交回同一份（场景按引用判同） */
  let cachedPropsSource: MapProps | null = null
  let cachedScopedGrid: MapShape | null = null
  let cachedScopedProps: MapProps = { trees: [], rocks: [], deposits: [] }
  /** 空位按「人名单 + 建筑 + 格子表」算一次：三者不变就是同一份数组，场景层按引用判断要不要重新挑站 */
  let cachedSpots: readonly HomeSpots[] = NO_SPOTS
  let cachedStoreView: {
    readonly state: StoreState
    readonly camp: TileCoord | null
    readonly storage: ResourceStock
    readonly stores: readonly StoreView[]
  } | null = null

  /** 合计与每座仓储：仓储资源没变就交回同一份，资源栏不会每帧重绘 */
  const storeViewOf = (
    state: StoreState,
    camp: TileCoord | null,
    campBuilding: 'base-camp' | 'grand-camp' | 'great-camp',
  ): { readonly storage: ResourceStock; readonly stores: readonly StoreView[] } => {
    const sameCamp =
      cachedStoreView !== null &&
      (cachedStoreView.camp === null || camp === null
        ? cachedStoreView.camp === camp
        : sameCoord(cachedStoreView.camp, camp))
    if (cachedStoreView !== null && cachedStoreView.state === state && sameCamp) {
      return cachedStoreView
    }
    const storage = state.warehouses.reduce(
      (sum, warehouse) => addStock(sum, warehouse.stock),
      state.camp,
    )
    const stores: StoreView[] = []
    if (camp !== null) {
      stores.push({
        coord: camp,
        building: campBuilding,
        stock: state.camp,
        capacity: storageCapacityOf(campBuilding) ?? 0,
        total: storageTotal(state.camp),
      })
    }
    for (const warehouse of state.warehouses) {
      stores.push({
        coord: warehouse.coord,
        building: warehouse.building,
        stock: warehouse.stock,
        capacity: storageCapacityOf(warehouse.building) ?? 0,
        total: storageTotal(warehouse.stock),
      })
    }
    cachedStoreView = { state, camp, storage, stores }
    return cachedStoreView
  }

  return () => {
      const time = required(Time)
      const grid = required(Grid)
      const expansionState = required(Expansion)
      const tiles = required(Tiles)
      const props = required(Props)
      const fish = required(Fish)
      const sites = required(Sites)
      const roads = required(Roads)
      const villagers = required(Villagers)
      const harvests = required(Harvests)
      const plantations = required(Plantations)
      const sawmills = required(Sawmills)
      const smokehouses = required(Smokehouses)
      const brickKilns = required(BrickKilns)
      const workshops = required(Workshops)
      const store = required(Storage)
      const suppliesState = required(Supplies)
      const snowCover = required(SnowCover)
      const consumption = required(Consumption)
      const mealPlan = required(MealPlan)
      const experience = required(Experience)
      const chronicleState = required(Chronicle)
      const festivalState = required(Festival)
      const petitionState = required(Petitions)
      const ordersState = required(Orders)
      const arrivalsState = required(Arrivals)
      const tech = required(Tech)
      const treeOwned = tech?.owned.includes('tree-planting') ?? false
      const digOwned = tech?.owned.includes('dig-stone') ?? false
      const stoneHomeOwned = tech?.owned.includes('stone-residence') ?? false
      const stoneRoads = tech?.owned.includes('stone-roads') ?? false
      const plantingState = required(Plantings)
      const carts = required(Carts)
      const post = required(CaravanPost)
      const caravanState = required(Caravan)
      const inputs = [
        time.seconds,
        time.speed,
        grid,
        expansionState,
        tiles,
        props,
        fish,
        sites,
        roads,
        villagers,
        harvests,
        plantations,
        sawmills,
        smokehouses,
        brickKilns,
        workshops,
        store,
        suppliesState,
        consumption,
        snowCover,
        mealPlan,
        experience,
        tech,
        plantingState,
        carts,
        post,
        caravanState,
        chronicleState,
        petitionState,
        ordersState,
        arrivalsState,
        input.selectVillager ?? null,
      ]
      if (
        cached !== null &&
        cachedInputs !== null &&
        inputs.every((value, index) => value === cachedInputs![index])
      )
        return cached
      if (plantations !== cachedPlantations) {
        cachedPlantations = plantations
        cachedFields = farmFieldViews(plantations)
        cachedFieldSlots = plantations.flatMap((farm) => farm.order)
      }
      const spotsStale =
        villagers !== cachedVillagers || sites !== cachedSites || tiles !== cachedSpotTiles
      cachedSites = sites
      cachedVillagers = villagers
      cachedSpotTiles = tiles
      if (spotsStale) {
        const groups: HomeSpots[] = []
        const seen = new Set<string>()
        for (const villager of villagers) {
          const key = tileKey(villager.home)
          if (seen.has(key)) continue
          seen.add(key)
          groups.push({ home: villager.home, spots: homeSpots(villager.home, tiles, sites) })
        }
        cachedSpots = groups
      }
      const clock = clockAt(time.seconds)
      const campSite = sites.find((site) => isCampBuilding(site.building))
      const finishedBuildings = sites.filter(
        (site) => stageAt(site, time.seconds) === 'finished',
      ).length
      const winterDays = winterDaysLeftAt(time.seconds)
      const viewCal = calendarAt(time.seconds)
      const winterNow = isFrozenSeason(viewCal.season)
      const omenId = omenOf(grid.seed, viewCal.year)
      const omenSeason = omenSeasonOf(omenId)
      /** 预估与实扣同档的柴火倍率：只有暖冬 / 严冬不为 1 */
      const omenFuelRate = fuelRateOf(omenId)
      const derivedStore = storeViewOf(
        store,
        campSite?.coord ?? null,
        campSite !== undefined && isCampBuilding(campSite.building) ? campSite.building : 'base-camp',
      )
      const visit = caravanState === null ? null : caravanVisitAt(time.seconds, caravanState)
      const marketSite = sites.find((site) => site.building === 'market')
      const tradeOffer = tradeOfferOf(
        tradePoolOf(experience.state.age),
        grid.seed,
        caravanState?.year ?? calendarAt(time.seconds).year,
        marketRateAt(time.seconds, grid.seed),
      )
      const tradeLots = tradableLotsOf(tradeOffer, derivedStore.storage)
      const buyOffer = buyOfferOf(TRADE_SPECS)
      const freeSpace = derivedStore.stores.reduce(
        (sum, store) => sum + Math.max(0, store.capacity - store.total),
        0,
      )
      const techOwned = tech?.owned ?? []
      const experienceUnlocks = experienceUnlocksOf(experience.state.age, sites, tech)
      const experienceCap = experienceCapOf(experience.state.age, experienceUnlocks)
      const facts = milestoneFactsOf({
        seconds: time.seconds,
        sites,
        storage: derivedStore.storage,
        people: villagers.length,
        mealChoices: mealPlan.choices,
        deliveries: chronicleState.deliveries,
        trades: chronicleState.trades,
        festivals: chronicleState.festivals,
        incidentAt: chronicleState.incidentAt,
        age: experience.state.age,
        techOwned,
        parcels: expansionState.parcels,
      })
      const doneMilestones = new Set(chronicleState.milestones.map((entry) => entry.id))
      const nextMilestone = nextMilestoneOf(doneMilestones, experience.state.age)
      const stoneResidences = sites.filter(
        (site) =>
          site.building === 'stone-residence' && stageAt(site, time.seconds) === 'finished',
      ).length
      const cityGoal: CityGoalView = {
        completedAt: chronicleState.cityCompletedAt ?? null,
        met:
          chronicleState.foundedAt !== null &&
          cityGoalMet({
            value: experience.state.value,
            cap: experienceCap,
            people: villagers.length,
            techOwned,
            parcels: expansionState.parcels,
            stoneResidences,
          }),
      }
      const goal: GoalView =
        !sites.some((site) => isCampBuilding(site.building))
          ? { kind: 'camp' }
          : cityGoal.completedAt !== null
            ? { kind: 'founded' }
            : nextMilestone === null
              ? {
                  kind: 'age',
                  progress: {
                    current: Math.min(experience.state.value, experienceCap),
                    target: experienceCap,
                  },
                }
              : {
                  kind: 'milestone',
                  id: nextMilestone.id,
                  xp: nextMilestone.xp,
                  progress: milestoneProgressOf(nextMilestone, facts),
                }
      const chronicleView: ChronicleView = {
        entries: MILESTONE_SPECS.map((spec) => ({
          id: spec.id,
          age: spec.age,
          xp: spec.xp,
          at: chronicleState.milestones.find((entry) => entry.id === spec.id)?.at ?? null,
        })),
        events: chronicleState.events,
      }
      const founded: FoundedView | null =
        chronicleState.foundedAt === null
          ? null
          : {
              at: chronicleState.foundedAt,
              days: Math.floor(chronicleState.foundedAt / DAY_GAME_SECONDS) + 1,
              population: villagers.length,
              buildings: buildingCountsOf(sites),
              tradeValue: chronicleState.tradeValue,
              festivals: chronicleState.festivals,
              departures: chronicleState.departures,
            }
      const festivalAtNext = nextFestivalAt(time.seconds, grid.seed)
      const festivalConfirmed = festivalState.confirmedFor === festivalAtNext
      const festivalResult =
        festivalState.lastFestivalAt === festivalAtNext ? festivalState.lastResult : null
      // 在席 = 开席那拍起到散场（D4 18:00~00:00），别季的第 4 天不算
      const festivalHolding =
        festivalConfirmed &&
        time.seconds >= festivalAtNext &&
        time.seconds < festivalAtNext + (FESTIVAL_END_HOUR - FESTIVAL_HOUR) * 3600
      // 场景只画已解锁的地：锁着地块的树 / 石 / 矿不进快照（数据还在，翻开就露）
      if (props !== cachedPropsSource || grid !== cachedScopedGrid) {
        cachedPropsSource = props
        cachedScopedGrid = grid
        const scope = new Set(grid.cells.map((cell) => tileKey(cell)))
        cachedScopedProps = {
          trees: props.trees.filter((tree) => scope.has(tileKey(tree))),
          rocks: props.rocks.filter((rock) => scope.has(tileKey(rock))),
          deposits: (props.deposits ?? []).filter((deposit) => scope.has(tileKey(deposit))),
        }
      }
      cached = {
        seconds: time.seconds,
        speed: time.speed,
        clock,
        grid,
        expansion: expansionState.direction,
        parcels: expansionState.parcels,
        tiles,
        props: cachedScopedProps,
        fish,
        caravanPost: post?.coord ?? null,
        caravan:
          visit === null || caravanState === null
            ? null
            : { ...visit, target: caravanState.target, route: caravanState.route },
        trade: {
          reason:
            marketSite === undefined
              ? 'no-market'
              : visit === null || (visit.stage !== 'resting' && visit.stage !== 'camped')
                ? 'no-caravan'
                : null,
          offer: tradeOffer.map((item, index) => ({ ...item, max: tradeLots[index]! })),
          orders: ordersState.orders.map((order, index) => ({
            items: order.items,
            coins: order.coins,
            done: ordersState.done.includes(index),
          })),
          buy: buyOffer,
          freeSpace,
          tech: {
            owned: tech?.owned ?? [],
            offers: (tech?.offer?.ids ?? [])
              .filter((id) => !(tech?.owned ?? []).includes(id))
              .map((id) => techSpecOf(id))
              .filter((card): card is NonNullable<typeof card> => card !== undefined),
          },
        },
        plantings: plantingState.flatMap((state) =>
          state.groves.map((grove) => ({
            coord: grove.coord,
            progress: Math.min(grove.grown / plantingMatureSeconds(grove.cover), 1),
          })),
        ),
        sites: sites.map((site) => {
          const stage = stageAt(site, time.seconds)
          const harvest = harvests.find((state) => sameCoord(state.camp, site.coord))
          const farm = plantations.find((state) => sameCoord(state.coord, site.coord))
          const mill = sawmills.find((state) => sameCoord(state.coord, site.coord))
          const shop = smokehouses.find((state) => sameCoord(state.coord, site.coord))
          const kiln = brickKilns.find((state) => sameCoord(state.coord, site.coord))
          const forge = workshops.find((state) => sameCoord(state.coord, site.coord))
          const trip = carts.find((state) => sameCoord(state.camp, site.coord))
          const progress = trip === undefined ? null : cartProgressAt(trip, time.seconds)
          const supplyTrip = suppliesState.carts.find((entry) =>
            sameCoord(entry.warehouse, site.coord),
          )
          const supplyProgress =
            supplyTrip === undefined ? null : homeCartProgressAt(supplyTrip, time.seconds)
          const field = farm?.harvest === null || farm?.harvest === undefined
            ? null
            : farm.fields[farm.harvest.field] ?? null
          return {
            ...site,
            stage,
            progress: progressAt(site, time.seconds),
            working:
              site.startedAt !== null && time.seconds >= site.startedAt && stage !== 'finished',
            workNow: isWorkHour(clock.hours, workHoursOf(site.building)),
            ...(harvest === undefined ? {} : { harvest: harvestViewOf(harvest, site.building) }),
            ...(site.building === 'lumber-camp' && treeOwned
              ? {
                  lumberUpgrade: lumberUpgradeBlock(
                    site,
                    tiles,
                    sites,
                    cachedFieldSlots,
                    post?.coord ?? null,
                    time.seconds,
                  ),
                }
              : {}),
            ...(site.building === 'quarry' && digOwned
              ? {
                  quarryUpgrade: quarryUpgradeBlock(
                    site,
                    tiles,
                    sites,
                    cachedFieldSlots,
                    post?.coord ?? null,
                    time.seconds,
                  ),
                }
              : {}),
            ...(site.building === 'residence' && stoneHomeOwned
              ? {
                  residenceUpgrade: residenceUpgradeBlock(
                    site,
                    tiles,
                    sites,
                    cachedFieldSlots,
                    derivedStore.storage,
                    post?.coord ?? null,
                    time.seconds,
                  ),
                }
              : {}),
            ...(mill === undefined
              ? {}
              : {
                  process: {
                    product: 'plank' as const,
                    raws: [
                      {
                        kind: 'wood' as const,
                        stored: mill.raw,
                        capacity: SAWMILL_RAW_CAPACITY,
                      },
                    ],
                    stored: Math.floor(mill.stored),
                    capacity: GATHER_CAPACITY,
                    full: mill.stored >= GATHER_CAPACITY,
                  },
                }),
            ...(shop === undefined
              ? {}
              : {
                  process: {
                    product: 'smoked-fish' as const,
                    raws: [
                      {
                        kind: 'wood' as const,
                        stored: shop.rawWood,
                        capacity: SMOKEHOUSE_RAW_CAPACITY,
                      },
                      {
                        kind: 'fish' as const,
                        stored: shop.rawFish,
                        capacity: SMOKEHOUSE_RAW_CAPACITY,
                      },
                    ],
                    stored: Math.floor(shop.stored),
                    capacity: GATHER_CAPACITY,
                    full: shop.stored >= GATHER_CAPACITY,
                  },
                }),
            ...(kiln === undefined
              ? {}
              : {
                  process: {
                    product: 'brick' as const,
                    raws: [
                      {
                        kind: 'wood' as const,
                        stored: kiln.rawWood,
                        capacity: SMOKEHOUSE_RAW_CAPACITY,
                      },
                      {
                        kind: 'clay' as const,
                        stored: kiln.rawClay,
                        capacity: SMOKEHOUSE_RAW_CAPACITY,
                      },
                    ],
                    stored: Math.floor(kiln.stored),
                    capacity: GATHER_CAPACITY,
                    full: kiln.stored >= GATHER_CAPACITY,
                  },
                }),
            ...(forge === undefined
              ? {}
              : {
                  process: {
                    product: 'tools' as const,
                    raws: [
                      {
                        kind: 'wood' as const,
                        stored: forge.rawWood,
                        capacity: SMOKEHOUSE_RAW_CAPACITY,
                      },
                      {
                        kind: 'metal' as const,
                        stored: forge.rawMetal,
                        capacity: SMOKEHOUSE_RAW_CAPACITY,
                      },
                    ],
                    stored: Math.floor(forge.stored),
                    capacity: GATHER_CAPACITY,
                    full: forge.stored >= GATHER_CAPACITY,
                  },
                }),
            ...(farm === undefined
              ? {}
              : {
                  farm: {
                    crop: farm.crop,
                    cropChoices: cropChoicesOf(tech?.owned ?? []),
                    target: field?.coord ?? null,
                    harvesting: farm.harvest !== null,
                    stored: farm.stored,
                    capacity: GATHER_CAPACITY,
                    full: farm.stored >= GATHER_CAPACITY,
                  },
                }),
            ...(trip === undefined || progress === null
              ? {}
              : { cart: { load: trip.load, dest: trip.dest, ...progress } }),
            ...(site.building === 'warehouse' && supplyProgress !== null
              ? { supplyCart: supplyProgress }
              : {}),
          }
        }),
        fields: cachedFields,
        fieldSlots: cachedFieldSlots,
        roads,
        stoneRoads,
        villagers,
        villageSpots: cachedSpots,
        homes: homesOf(sites, villagers),
        guests: guestViewOf(arrivalsState, sites, time.seconds),
        population: {
          people: villagers.length,
          capacity: sites.reduce(
            (total, site) =>
              total + (stageAt(site, time.seconds) === 'finished' ? housingOf(site.building) : 0),
            0,
          ),
          working: villagers.filter((villager) => villager.workplace !== null).length,
          jobs: sites.reduce((total, site) => total + jobSlotsOf(site.building), 0),
        },
        villagersOut: villagersOutAt(clock.hours) || festivalHolding,
        festival: {
          id: festivalOf(calendarAt(festivalAtNext).year, grid.seed),
          at: festivalAtNext,
          cost: festivalCostOf(villagers.length, grid.seed, calendarAt(festivalAtNext).year),
          confirmed: festivalConfirmed,
          open:
            experience.state.age >= 2 &&
            time.seconds < festivalDeadlineAt(calendarAt(festivalAtNext).year, grid.seed),
          result: festivalResult,
          holding: festivalHolding,
        },
        omen: {
          id: omenId,
          season: omenSeason,
          active: omenSeason === viewCal.season,
        },
        petition: (() => {
          const wish = petitionState.current ?? petitionState.last?.petition ?? null
          if (wish === null) return null
          return {
            kind: wish.kind,
            ...(wish.building === undefined ? {} : { building: wish.building }),
            villagerId: wish.villagerId,
            name: villagers.find((each) => each.id === wish.villagerId)?.name ?? '',
            raisedAt: wish.raisedAt,
            dueAt: wish.dueAt,
            left: Math.max(wish.dueAt - time.seconds, 0),
            result: petitionState.current === null ? (petitionState.last?.result ?? null) : null,
          }
        })(),
        meal: consumption.last,
        mealChoices: mealPlan.choices,
        town: {
          daily: dailyConsumptionOf(
            villagers.length,
            finishedBuildings,
            winterNow,
            experience.state.age,
            omenFuelRate,
          ),
          winterDays,
          winter: winterConsumptionOf(
            villagers.length,
            finishedBuildings,
            winterDays,
            experience.state.age,
            omenFuelRate,
          ),
        },
        experience: experienceViewOf(experience.state, experienceUnlocks, experience.notices),
        goal,
        chronicle: chronicleView,
        founded,
        cityGoal,
        selectedVillager: selectedVillagerOf(
          villagers,
          sites,
          input.selectVillager ?? null,
          petitionState.current,
          suppliesState.homes,
          experience.state.age,
          winterNow,
        ),
        campUpgrade: campUpgradeBlock(
          tiles,
          sites,
          cachedFieldSlots,
          derivedStore.storage,
          experience.state.value,
          time.seconds,
          post?.coord ?? null,
        ),
        greatCampUpgrade: greatCampUpgradeBlock(
          tiles,
          sites,
          cachedFieldSlots,
          derivedStore.storage,
          experience.state.value,
          time.seconds,
          post?.coord ?? null,
        ),
        storage: derivedStore.storage,
        resourceTrends: store.trends,
        stores: derivedStore.stores,
        supplies: suppliesState.homes,
        snow: { seed: grid.seed, year: viewCal.year, level: snowCover.level },
      }
      cachedInputs = inputs
      return cached
  }
}
