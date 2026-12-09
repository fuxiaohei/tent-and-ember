import { describe, expect, it } from 'vitest'
import { Scene } from 'three/webgpu'
import { createVillagerLayer } from '@src/game/render/sceneVillagers'
import { createSceneTint } from '@src/game/render/treeMaterial'
import { createGameWorld } from '@src/game/world/gameWorld'
import { buildBlock, totalGameSecondsOf } from '@src/game/core/construction'
import { GAME_SECONDS_PER_REAL_SECOND } from '@src/game/core/balance'
import { isWalkable } from '@src/game/core/hex/reach'
import { EMPTY_RESOURCES } from '@src/game/core/resources'

import { festivalTileOf } from '@src/game/core/hex/festivalTile'

import {
  hexDistance,
  sameCoord,
  tileAt,
  tileCenter,
  type TileCoord,
} from '@src/game/core/hex/coords'
import { GRID_FRAME } from '@src/game/core/hex/grid'
import { placeCamp } from '../world/harness'

describe('sceneVillagers 节庆围欢', () => {
  it('开席沿路走到中心 1~3 圈的空格，不是瞬移；散场（夜里）全部回屋', () => {
    const world = createGameWorld({ frame: GRID_FRAME, seed: 23, startSeconds: 18 * 3600 })
    const camp = placeCamp(world)
    const layer = createVillagerLayer({
      scene: new Scene(),
      sceneTint: createSceneTint(),
      tiles: world.view().tiles,
    })
    const step = (seconds: number): void => {
      const dt = 1 / 60
      for (let t = 0; t < seconds; t += dt) {
        world.input.realSeconds = dt
        world.tick()
        const next = world.view()
        layer.setVillagers(next.villagers, next.villageSpots, next.villagersOut, next.sites)
        layer.advance(dt * next.speed)
      }
    }
    step(2)
    const view = world.view()
    const center = festivalTileOf(camp, view.tiles, view.sites)
    // 合格站位：中心 1~3 圈、能落脚、没建筑的格子
    const standable = (coord: TileCoord): boolean => {
      const distance = hexDistance(center, coord)
      return (
        distance >= 1 &&
        distance <= 3 &&
        isWalkable(view.tiles.get(coord)) &&
        !view.sites.some(
          (site) =>
            sameCoord(site.coord, coord) ||
            (site.annexes?.some((annex) => sameCoord(annex, coord)) ?? false),
        )
      )
    }
    const allStood = (): boolean =>
      layer.villagerGroups().every((group) => standable(tileAt(group.position.x, group.position.z)))
    layer.setFestival(center, null)
    step(0.1)
    const midwayStood = allStood()
    step(20)
    const settled = allStood()
    layer.setFestival(null, null)
    step(6)
    return expect({
      // 一格至少走 EDGE_SECONDS：开席那一瞬没人到位
      midwayStood,
      settled,
      // 散场各回各家，夜里不再出来，一个不剩
      homeAfter: layer.villagerGroups().every((group) => !group.visible),
    }).toEqual({
      midwayStood: false,
      settled: true,
      homeAfter: true,
    })
  })

  it('散场：工人沿路走回自己的工作建筑进屋，闲人走回家', () => {
    const world = createGameWorld({
      frame: GRID_FRAME,
      seed: 1,
      startSeconds: 8 * 3600,
      resources: { ...EMPTY_RESOURCES, wood: 100, stone: 20, food: 100 },
    })
    const camp = placeCamp(world)
    const tiles = world.view().tiles
    const warehouseSpot = world
      .view()
      .grid.cells.find((cell) => buildBlock('warehouse', cell, tiles, world.view().sites) === null)!
    world.input.place = { building: 'warehouse', coord: warehouseSpot }
    world.tick()
    const jumpTo = (target: number): void => {
      world.input.realSeconds =
        (target - world.view().seconds) / (GAME_SECONDS_PER_REAL_SECOND * world.view().speed)
      world.tick()
    }
    const warehouseOf = () => world.view().sites.find((site) => site.building === 'warehouse')!
    jumpTo(warehouseOf().startedAt! + totalGameSecondsOf('warehouse'))
    // 推到 17:30：工人还在班上（18:00 才收工），开席后正好跨过收工那刻
    if (world.view().seconds < 17 * 3600 + 30 * 60) jumpTo(17 * 3600 + 30 * 60)

    const layer = createVillagerLayer({
      scene: new Scene(),
      sceneTint: createSceneTint(),
      tiles: world.view().tiles,
    })
    const step = (seconds: number): void => {
      const dt = 1 / 60
      for (let t = 0; t < seconds; t += dt) {
        world.input.realSeconds = dt
        world.tick()
        const next = world.view()
        layer.setVillagers(next.villagers, next.villageSpots, next.villagersOut, next.sites)
        layer.advance(dt * next.speed)
      }
    }
    const view = world.view()
    const crew = [...view.villagers].sort((a, b) => a.id - b.id)
    const workerIndex = crew.findIndex(
      (villager) => villager.workplace !== null && sameCoord(villager.workplace, warehouseSpot),
    )
    const groups = () => layer.villagerGroups()
    const near = (index: number, coord: TileCoord): boolean => {
      const at = tileCenter(coord.col, coord.row)
      const group = groups()[index]!
      return Math.hypot(group.position.x - at.x, group.position.z - at.z) < 2
    }
    // 开席直接拉人：工人也来围欢（18:00 他们正好收工，不被工地状态拉回屋）
    const center = festivalTileOf(camp, view.tiles, view.sites)
    layer.setFestival(center, null)
    step(20)
    const stand = tileAt(groups()[workerIndex]!.position.x, groups()[workerIndex]!.position.z)
    const gathered =
      groups()[workerIndex]!.visible &&
      hexDistance(center, stand) >= 1 &&
      hexDistance(center, stand) <= 3
    layer.setFestival(null, null)
    step(12)
    return expect({
      gathered,
      // 工人回到自己的工作建筑里进屋
      workerAtWork: !groups()[workerIndex]!.visible && near(workerIndex, warehouseSpot),
      // 闲人走回家
      idlesHome: crew
        .map((_, index) => index)
        .filter((index) => index !== workerIndex)
        .every((index) => !groups()[index]!.visible && near(index, camp)),
    }).toEqual({
      gathered: true,
      workerAtWork: true,
      idlesHome: true,
    })
  })
})
