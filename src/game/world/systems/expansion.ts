/**
 * 拓土：`land1` 买下的那一帧把第二块地并进世界 —— 底表 / 格子 / 树石矿点 / 鱼一起长出来，
 * 可走可建同一帧生效。方向与补丁照 seed 预计算（`core/hex/parcels.ts`），买地只开开关。
 */
import { System, readResource, writeResource } from '@src/ecs'
import { tileKey, type TileCoord } from '@src/game/core/hex/coords'
import { buildParcelLand, expansionOrder } from '@src/game/core/hex/parcels'
import { Expansion, Fish, Grid, Props, Tech, Tiles } from '@src/game/world/schema'

/** 本版只开第二块（右上 / 左下按方向），第三、四块留给后续 */
const UNLOCK_STEP = 1

/**
 * 第二块地并进来：新格追加，旧格的砍 / 种状态（元素对差）原样盖回新底表；
 * 树 / 石 / 矿点 / 鱼只追加新格的，旧格按世界的现值不动。
 */
export const unlockLand = System(
  'Game/UnlockLand',
  {
    resources: {
      grid: writeResource(Grid),
      tiles: writeResource(Tiles),
      props: writeResource(Props),
      fish: writeResource(Fish),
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
    const land = buildParcelLand({
      seed: resources.grid.get().seed,
      direction: expansion.direction,
      owned: [0, nextId],
      terrain: expansion.terrain,
    })
    const liveTiles = resources.tiles.get()
    const oldCells = resources.grid.get().cells
    const oldKeys = new Set(oldCells.map((cell: TileCoord) => tileKey(cell)))
    let tiles = land.tiles
    for (const cell of oldCells) {
      const live = liveTiles.get(cell)?.element
      const base = land.tiles.get(cell)?.element
      if (live === base) continue
      tiles = live === undefined ? tiles.withoutElement(cell) : tiles.withElement(cell, live)
    }
    const props = resources.props.get()
    resources.props.set({
      trees: [...props.trees, ...land.props.trees.filter((tree) => !oldKeys.has(tileKey(tree)))],
      rocks: [...props.rocks, ...land.props.rocks.filter((rock) => !oldKeys.has(tileKey(rock)))],
      deposits: [...(props.deposits ?? []), ...(land.props.deposits ?? [])],
    })
    const fish = new Map(resources.fish.get())
    for (const [key, stock] of land.fish) {
      if (!fish.has(key)) fish.set(key, stock)
    }
    resources.fish.set(fish)
    resources.tiles.set(tiles)
    resources.grid.set(land.grid)
    resources.expansion.set({ ...expansion, parcels: [...expansion.parcels, nextId], base: land.tiles })
  },
)
