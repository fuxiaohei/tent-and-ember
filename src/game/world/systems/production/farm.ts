/**
 * 生产：鱼回补、种植园轮种、伐木 / 采石 / 捕鱼、锯木厂加工、熏鱼坊加工。
 */
import { System, readResource, service, writeResource } from '@src/ecs'
import { OMEN_COLD_SPRING_GROW } from '@src/game/core/balance'
import { stageAt } from '@src/game/core/construction'
import { advanceFarm, createFarm, cropChoicesOf, farmSlots } from '@src/game/core/farm'
import { efficiencyOf, machineryRateOf, moodRateOf } from '@src/game/core/efficiency'
import { homeSupplyBonusOf } from '@src/game/core/supplies'
import { calendarAt } from '@src/game/core/gameTime'
import { sameCoord, tileKey } from '@src/game/core/hex/coords'

import { isFrozenSeason } from '@src/game/core/season'
import {
  Caravan,
  CaravanPost,
  Grid,
  HostInput,
  Plantations,
  Sites,
  Supplies,
  Tech,
  Tiles,
  Time,
  Villagers,
} from '@src/game/world/schema'

import { activeOmenOf } from './omen'

/**
 * 种植园：建成后把六邻里的空地变成田，轮种、生长、采摘，食物进场地库存。
 * 冬天由 `advanceFarm` 把成熟 / 在采的田冻成收获完，未熟的停止生长。
 */
export const growPlantations = System(
  'Game/GrowPlantations',
  {
    resources: {
      sites: readResource(Sites),
      tiles: readResource(Tiles),
      grid: readResource(Grid),
      time: readResource(Time),
      caravan: readResource(Caravan),
      caravanPost: readResource(CaravanPost),
      villagers: readResource(Villagers),
      plantations: writeResource(Plantations),
      supplies: readResource(Supplies),
      tech: readResource(Tech),
    },
  },
  ({ resources }) => {
    const now = resources.time.get().seconds
    const sites = resources.sites.get()
    const farms = resources.plantations.get()
    const tiles = resources.tiles.get()
    const seed = resources.grid.get().seed
    const frozen = isFrozenSeason(calendarAt(now).season)
    const growTime = activeOmenOf(seed, now) === 'cold-spring' ? OMEN_COLD_SPRING_GROW : 1
    const supplies = resources.supplies.get()
    const machinery = machineryRateOf(resources.tech.get()?.owned)
    let next = farms
    let changed = false
    const claimed = new Set<string>()
    for (const farm of farms) {
      for (const coord of farm.order) claimed.add(tileKey(coord))
    }
    // 商队正在用的落脚格不再给新建的种植园占
    const caravan = resources.caravan.get()
    if (caravan !== null) claimed.add(tileKey(caravan.target))
    for (const site of sites) {
      if (site.building !== 'plantation' || stageAt(site, now) !== 'finished') continue
      const index = next.findIndex((farm) => sameCoord(farm.coord, site.coord))
      if (index >= 0) {
        const advanced = advanceFarm(
          next[index]!,
          now,
          seed,
          frozen,
          site.paused,
          site.workers.length > 0,
          efficiencyOf(
            site.building,
            site.workers,
            resources.villagers.get(),
            now,
            (villager) => moodRateOf(villager.mood),
            (villager) => homeSupplyBonusOf(supplies.homes, villager.home),
          ) * machinery,
          growTime,
        )
        if (advanced !== next[index]) {
          next = next.map((farm, at) => (at === index ? advanced : farm))
          changed = true
        }
        continue
      }
      const slots = farmSlots(
        site.coord,
        tiles,
        sites,
        claimed,
        resources.caravanPost.get()?.coord ?? null,
      )
      for (const coord of slots) claimed.add(tileKey(coord))
      const farm = createFarm(site.coord, slots, now, seed, frozen)
      next = [...next, farm]
      changed = true
    }
    if (changed) resources.plantations.set(next)
  },
)

/**
 * 换种植园的作物：玉米要买下 Corn 科技才能选。
 *
 * 只改这座园以后新种的田 —— 已经种下的田连作物带产量带采摘速度都不动。
 */
export const setPlantationCrop = System(
  'Game/SetPlantationCrop',
  {
    resources: {
      plantations: writeResource(Plantations),
      tech: readResource(Tech),
    },
    services: { input: service(HostInput) },
  },
  ({ resources, services }) => {
    const request = services.input.plantationCrop
    services.input.plantationCrop = undefined
    if (request === undefined) return
    const owned = resources.tech.get()?.owned ?? []
    if (!cropChoicesOf(owned).includes(request.crop)) return
    const farms = resources.plantations.get()
    const index = farms.findIndex((farm) => sameCoord(farm.coord, request.coord))
    if (index < 0) return
    const farm = farms[index]!
    if (farm.crop === request.crop) return
    resources.plantations.set(
      farms.map((entry, at) => (at === index ? { ...entry, crop: request.crop } : entry)),
    )
  },
)
