/**
 * 游戏世界：一台 `Runtime` + 宿主输入 + 只读快照。
 *
 * 页面只跟三样打交道：`input` 往字段里填、`tick()` 每帧跑一次、`view()` 读快照。
 * 世界不认识 three / DOM / Solid。
 */
import { Runtime, type FrameFailure, type FrameSummary, type Resource } from '@src/ecs'
import type { Result } from '@src/ecs'
import {
  jobSlotsOf,
  progressAt,
  stageAt,
  type BuildSite,
  type SiteStage,
} from '@src/game/core/construction'
import type { PopulationCount } from '@src/game/core/balance'
import {
  DEFAULT_SPEED,
  clockAt,
  type GameClock,
  type GameSpeed,
} from '@src/game/core/gameTime'
import type { TileCoord, TileFrame } from '@src/game/core/hex/coords'
import { buildFish, type FishStock } from '@src/game/core/hex/fish'
import { shapeMap, type MapShape } from '@src/game/core/hex/mapShape'
import { buildMapProps, type MapProps } from '@src/game/core/hex/props'
import type { RoadLink } from '@src/game/core/hex/roads'
import { buildTerrain } from '@src/game/core/hex/terrainBuild'
import { buildTileMap, type TileMap } from '@src/game/core/hex/tiles'
import { buildCovers } from '@src/game/core/hex/trees'
import { campSpots, villagersOutAt, type Villager } from '@src/game/core/villagers'
import {
  Fish,
  Grid,
  HostInput,
  Props,
  Roads,
  Sites,
  Tiles,
  Time,
  Villagers,
  type HostInputState,
} from '@src/game/world/schema'
import { gameSchedule } from '@src/game/world/systems'

/** 空名单 / 空位表：交回同一份，场景层按引用比较 */
const NO_VILLAGERS: readonly Villager[] = []
const NO_SPOTS: readonly TileCoord[] = []

/** 场景要画的一座建筑：在哪一格、画到哪一步 */
export interface SiteView extends BuildSite {
  readonly stage: SiteStage
  /** 建造进度 0~1（两段合起来算） */
  readonly progress: number
  /** 已经在动工：岗位满员且到岗时刻已到。场景据此让人出来干活 */
  readonly working: boolean
}

/** 世界快照：HUD / 场景只读这一份 */
export interface WorldView {
  /** 游戏总秒数 */
  readonly seconds: number
  /** 当前倍率 */
  readonly speed: GameSpeed
  /** 当天的时钟读数 */
  readonly clock: GameClock
  /** 地图形状 */
  readonly grid: MapShape
  /** 坐标 → 格子信息 */
  readonly tiles: TileMap
  /** 树与石头的位置 */
  readonly props: MapProps
  /** 每格鱼的储量：cap / current */
  readonly fish: ReadonlyMap<string, FishStock>
  /** 已经落下的建筑 */
  readonly sites: readonly SiteView[]
  /** 已经铺出来的土路 */
  readonly roads: readonly RoadLink[]
  /** 居民：营地建成后一次长齐，工作地以后由岗位系统改 */
  readonly villagers: readonly Villager[]
  /** 居民能站的空位：营地周围走得过、没盖东西的格子；没人时为空 */
  readonly villageSpots: readonly TileCoord[]
  /** 人口栏读的三个数 */
  readonly population: PopulationCount
  /** 这会儿人该不该在外面：08:00~18:00；夜里人在屋里，人口照算 */
  readonly villagersOut: boolean
}

export interface GameWorldOptions {
  /** 地图帧：形状在这个尺寸里生成 */
  readonly frame: TileFrame
  /** 地图种子，缺省固定值 */
  readonly seed?: number
  /** 开局游戏秒数，缺省 0 */
  readonly startSeconds?: number
}

export interface GameWorld {
  /** 宿主输入：页面只往字段里填，不直接写世界 */
  readonly input: HostInputState
  /** 跑一帧 */
  tick(): Result<FrameSummary, FrameFailure>
  /** 只读快照：世界没动时返回同一个对象 */
  view(): WorldView
}

export function createGameWorld(options: GameWorldOptions): GameWorld {
  const input: HostInputState = { realSeconds: 0 }
  const grid = shapeMap(options.frame, options.seed)
  const terrain = buildTerrain(grid.frame, grid.inside, grid.seed)
  const covers = buildCovers(terrain, grid.seed)
  const tiles = buildTileMap(grid.frame, terrain, covers)
  const props = buildMapProps(terrain, grid.seed, covers)
  const fish = buildFish(terrain, grid.seed)
  const runtime = Runtime.make({
    resources: [
      [Grid, grid],
      [Tiles, tiles],
      [Props, props],
      [Fish, fish],
      [Time, { seconds: options.startSeconds ?? 0, speed: DEFAULT_SPEED }],
      [Sites, [] as readonly BuildSite[]],
      [Roads, [] as readonly RoadLink[]],
      [Villagers, NO_VILLAGERS],
    ],
    services: [[HostInput, input]],
  })
  /** 资源在 `Runtime.make` 里都注册过；缺了就是接线错了 */
  const required = <T>(descriptor: Resource<T, string>): T => {
    const value = runtime.getResource(descriptor)
    if (value === undefined) throw new Error(`[game] ${descriptor.id} 资源没注册`)
    return value
  }
  let cached: WorldView | null = null
  let cachedSites: readonly BuildSite[] | null = null
  let cachedRoads: readonly RoadLink[] | null = null
  let cachedVillagers: readonly Villager[] | null = null
  /** 空位按「人名单 + 建筑」算一次：两者不变就是同一份数组，场景层按引用判断要不要重新挑站 */
  let cachedSpots: readonly TileCoord[] = NO_SPOTS

  return {
    input,
    tick: () => runtime.tick(gameSchedule),
    view: () => {
      const time = required(Time)
      const grid = required(Grid)
      const tiles = required(Tiles)
      const props = required(Props)
      const fish = required(Fish)
      const sites = required(Sites)
      const roads = required(Roads)
      const villagers = required(Villagers)
      if (
        cached !== null &&
        cached.seconds === time.seconds &&
        cached.speed === time.speed &&
        cached.grid === grid &&
        cached.tiles === tiles &&
        cached.props === props &&
        cached.fish === fish &&
        cachedSites === sites &&
        cachedRoads === roads &&
        cachedVillagers === villagers
      )
        return cached
      cachedRoads = roads
      const spotsStale = villagers !== cachedVillagers || sites !== cachedSites
      cachedSites = sites
      cachedVillagers = villagers
      if (spotsStale) {
        const home = villagers[0]?.home
        cachedSpots = home === undefined ? NO_SPOTS : campSpots(home, tiles, sites)
      }
      const clock = clockAt(time.seconds)
      cached = {
        seconds: time.seconds,
        speed: time.speed,
        clock,
        grid,
        tiles,
        props,
        fish,
        sites: sites.map((site) => {
          const stage = stageAt(site, time.seconds)
          return {
            ...site,
            stage,
            progress: progressAt(site, time.seconds),
            working:
              site.startedAt !== null && time.seconds >= site.startedAt && stage !== 'finished',
          }
        }),
        roads,
        villagers,
        villageSpots: cachedSpots,
        population: {
          people: villagers.length,
          working: villagers.filter((villager) => villager.workplace !== null).length,
          jobs: sites.reduce((total, site) => total + jobSlotsOf(site.building), 0),
        },
        villagersOut: villagersOutAt(clock.hours),
      }
      return cached
    },
  }
}
