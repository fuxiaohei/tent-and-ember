/**
 * 拓土：`land1` 买下后把下一块地从「锁着」翻成「已解锁」。
 * 四块地的数据开局就全量算好，解锁只换 `Tiles` 的放行范围、长出 `Grid` 的形状；
 * 方向与补丁照 seed 预计算（`core/hex/parcels.ts`），不重算。
 */
import { System, readResource, writeResource } from '@src/ecs'
import {
  expansionOrder,
  parcelCells,
  parcelGeometry,
  parcelShape,
} from '@src/game/core/hex/parcels'
import type { ScopedTileMap } from '@src/game/core/hex/tiles'
import { Expansion, Grid, Tech, Tiles } from '@src/game/world/schema'

/** 本版只开第二块（右上 / 左下按方向），第三、四块留给后续 */
const UNLOCK_STEP = 1

export const unlockLand = System(
  'Game/UnlockLand',
  {
    resources: {
      grid: writeResource(Grid),
      tiles: writeResource(Tiles),
      tech: readResource(Tech),
      expansion: writeResource(Expansion),
    },
  },
  ({ resources }) => {
    const expansion = resources.expansion.get()
    const tech = resources.tech.get()
    if (tech === null || !tech.owned.includes('land1')) return
    const nextId = expansionOrder(expansion.direction)[UNLOCK_STEP]!
    if (expansion.parcels.includes(nextId)) return
    const parcels = [...expansion.parcels, nextId]
    const seed = resources.grid.get().seed
    const owned = parcelCells(parcelGeometry(seed, expansion.direction), parcels)
    // 世界的格子表一定是「已解锁才认」的壳：换一批放行格
    const scoped = resources.tiles.get() as ScopedTileMap
    resources.tiles.set(scoped.rescope(owned))
    resources.grid.set(parcelShape(seed, owned))
    resources.expansion.set({ ...expansion, parcels })
  },
)
