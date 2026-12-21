/** 拓土：`land1` / `land2` 买下后把下一块地从「锁着」翻成「已解锁」。
 * 四块地的数据开局就全量算好，解锁只换 `Tiles` 的放行范围、长出 `Grid` 的形状；
 * 方向与补丁照 seed 预计算（`core/hex/parcels.ts`），不重算。
 */
import { System, readResource, writeResource } from '@src/ecs'
import { sameCoord } from '@src/game/core/hex/coords'
import { DEFAULT_MAP_SIZE, mapSizeOfFrame } from '@src/game/core/hex/mapSize'
import { caravanPostOf } from '@src/game/core/hex/caravanPost'
import {
  expansionOrder,
  parcelCells,
  parcelGeometry,
  parcelShape,
} from '@src/game/core/hex/parcels'
import { roadTo, withLinks } from '@src/game/core/hex/roads'
import type { ScopedTileMap } from '@src/game/core/hex/tiles'
import {
  CaravanPost,
  Expansion,
  Grid,
  Plantations,
  Roads,
  Sites,
  Tech,
  Tiles,
} from '@src/game/world/schema'

/** land1 开第二块、land2 开第三块（牧野）；第四块留给后续 */
const unlockStepOf = (owned: readonly string[]): number | null =>
  owned.includes('land2') ? 2 : owned.includes('land1') ? 1 : null

export const unlockLand = System(
  'Game/UnlockLand',
  {
    resources: {
      grid: writeResource(Grid),
      tiles: writeResource(Tiles),
      tech: readResource(Tech),
      expansion: writeResource(Expansion),
      sites: readResource(Sites),
      post: writeResource(CaravanPost),
      roads: writeResource(Roads),
      plantations: readResource(Plantations),
    },
  },
  ({ resources }) => {
    const expansion = resources.expansion.get()
    const tech = resources.tech.get()
    const step = tech === null ? null : unlockStepOf(tech.owned)
    if (step === null) return
    const nextId = expansionOrder(expansion.direction)[step]!
    if (expansion.parcels.includes(nextId)) return
    const parcels = [...expansion.parcels, nextId]
    const currentGrid = resources.grid.get()
    const seed = currentGrid.seed
    const size = mapSizeOfFrame(currentGrid.frame) ?? DEFAULT_MAP_SIZE
    const owned = parcelCells(parcelGeometry(seed, expansion.direction, size), parcels)
    // 世界的格子表一定是「已解锁才认」的壳：换一批放行格
    const scoped = resources.tiles.get() as ScopedTileMap
    resources.tiles.set(scoped.rescope(owned))
    const grid = parcelShape(seed, owned, size)
    resources.grid.set(grid)
    resources.expansion.set({ ...expansion, parcels })
    // 驿站跟着地图边缘走：新图挑一格立旗，从那儿补一条直通市场的路（老路段照旧不动）
    const market = resources.sites.get().find((site) => site.building === 'market')
    const post = resources.post.get()
    if (market !== undefined && post !== null) {
      const spot = caravanPostOf(
        grid.cells,
        resources.tiles.get(),
        resources.sites.get(),
        market.coord,
        resources.plantations.get().flatMap((farm) => farm.order),
      )
      if (spot !== null && !sameCoord(spot, post.coord)) {
        resources.post.set({ coord: spot, placedAt: post.placedAt })
        resources.roads.set(
          withLinks(
            resources.roads.get(),
            roadTo(spot, { roads: [], sites: [market.coord] }, resources.tiles.get()),
          ),
        )
      }
    }
  },
)
