/**
 * 世界集成测试的公共夹具：推进时间、挑空地、落营地。
 *
 * 只收「多个用例都会用到的动作」，不包断言；调用方自己说明想验什么。
 */
import { GAME_SECONDS_PER_REAL_SECOND } from '@src/game/core/balance'
import { buildBlock, totalGameSecondsOf, type PlaceableBuilding } from '@src/game/core/construction'
import { neighbors, sameCoord, type TileCoord } from '@src/game/core/hex/coords'
import { isWalkable } from '@src/game/core/hex/reach'
import { DEFAULT_SPEED } from '@src/game/core/gameTime'
import type { GameWorld, WorldView } from '@src/game/world/gameWorld'

/** 把世界推到指定游戏秒；目标应该比现在晚 */
export function advanceTo(world: GameWorld, target: number): void {
  world.input.realSeconds =
    (target - world.view().seconds) / (GAME_SECONDS_PER_REAL_SECOND * DEFAULT_SPEED)
  world.tick()
}

/** 按游戏秒往前推一段 */
function advanceBy(world: GameWorld, seconds: number): void {
  world.input.realSeconds = seconds / (GAME_SECONDS_PER_REAL_SECOND * DEFAULT_SPEED)
  world.tick()
}

/** 能落这座建筑的第一格；能不能落全交给 buildBlock */
export function freeSpot(view: WorldView, building: PlaceableBuilding): TileCoord | undefined {
  return view.grid.cells.find((cell) => buildBlock(building, cell, view.tiles, view.sites) === null)
}

/** 营地挑周围空地最多的一格：后面种田、摆附属格才排得开 */
export function openCamp(view: WorldView): TileCoord {
  let best = view.grid.cells[0]!
  let most = -1
  for (const cell of view.grid.cells) {
    if (buildBlock('base-camp', cell, view.tiles, view.sites) !== null) continue
    const free = neighbors(cell.col, cell.row).filter((next) => isWalkable(view.tiles.get(next)))
      .length
    if (free > most) {
      most = free
      best = cell
    }
  }
  return best
}

/** 落营地并推到建成，交出营地那一格 */
export function placeCamp(world: GameWorld, coord?: TileCoord): TileCoord {
  const at = coord ?? freeSpot(world.view(), 'base-camp')!
  world.input.place = { building: 'base-camp', coord: at }
  world.tick()
  advanceBy(world, totalGameSecondsOf('base-camp'))
  return at
}

/** 落一座居住营地并推到建成，交出那一格；工人要走到位才起算施工 */
export function placeResidence(world: GameWorld): TileCoord {
  const at = freeSpot(world.view(), 'residence')!
  world.input.place = { building: 'residence', coord: at }
  world.tick()
  const siteOf = () => world.view().sites.find((site) => sameCoord(site.coord, at))
  for (let hour = 0; hour < 12 && siteOf()?.stage !== 'finished'; hour++) {
    advanceBy(world, 3600)
  }
  return at
}

/** 落一座种植园并推到建成：工人要走到位才起算施工；不给格子就挑第一块能落的 */
export function placePlantation(world: GameWorld, coord?: TileCoord): TileCoord {
  const view = world.view()
  const at =
    coord ??
    view.grid.cells.find((cell) => buildBlock('plantation', cell, view.tiles, view.sites) ===
      null)!
  world.input.place = { building: 'plantation', coord: at }
  world.tick()
  const siteOf = () => world.view().sites.find((site) => sameCoord(site.coord, at))
  for (let hour = 0; hour < 12 && siteOf()?.stage !== 'finished'; hour++) {
    advanceBy(world, 3600)
  }
  return at
}

