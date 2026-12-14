import { describe, expect, it } from 'vitest'
import { buildBlock } from '@src/game/core/construction'
import { hexDistance, sameCoord, type TileCoord } from '@src/game/core/hex/coords'
import { GRID_FRAME } from '@src/game/core/hex/grid'
import { EMPTY_RESOURCES } from '@src/game/core/resources'
import { createGameWorld, type GameWorld } from '@src/game/world/gameWorld'
import { advanceTo, placeCamp, placePlantation } from './harness'

/** 一局：资源给足（买科技前还要够村民吃），营地里有人，建一座种植园并等到建成 */
function town(): { world: GameWorld; plantation: TileCoord } {
  const world = createGameWorld({
    startSeconds: 8 * 3600,
    resources: { ...EMPTY_RESOURCES, wood: 200, stone: 200, food: 500, coin: 500 },
  })
  placeCamp(world)
  const plantation = placePlantation(world)
  return { world, plantation }
}

/** 某一座种植园在快照里的作物与可选项 */
function farmOf(world: GameWorld, coord?: TileCoord): { crop: string; choices: readonly string[] } {
  const farm = world
    .view()
    .sites.find(
      (site) => site.building === 'plantation' && (coord === undefined || sameCoord(site.coord, coord)),
    )!
    .farm!
  return { crop: farm.crop, choices: farm.cropChoices }
}

describe('种植园的作物（世界）', () => {
  it('没买下 Corn 科技就换不成玉米', () => {
    const { world, plantation } = town()
    expect(farmOf(world)).toEqual({ crop: 'berry', choices: ['berry'] })

    world.input.plantationCrop = { coord: plantation, crop: 'corn' }
    world.tick()
    expect(farmOf(world)).toEqual({ crop: 'berry', choices: ['berry'] })
  })

  it('买下 Corn 科技后能改种玉米；改回去也认', () => {
    const { world, plantation } = town()
    world.input.buyTech = 'corn'
    world.tick()
    expect(world.view().trade.tech.owned).toContain('corn')

    world.input.plantationCrop = { coord: plantation, crop: 'corn' }
    world.tick()
    expect(farmOf(world)).toEqual({ crop: 'corn', choices: ['berry', 'corn'] })

    world.input.plantationCrop = { coord: plantation, crop: 'berry' }
    world.tick()
    expect(farmOf(world).crop).toBe('berry')
  })

  it('没买包菜科技换不成包菜；买下就能改种', () => {
    const { world, plantation } = town()
    world.input.plantationCrop = { coord: plantation, crop: 'cabbage' }
    world.tick()
    expect(farmOf(world).crop).toBe('berry')

    world.input.buyTech = 'cabbage-head'
    world.tick()
    expect(world.view().trade.tech.owned).toContain('cabbage-head')
    world.input.plantationCrop = { coord: plantation, crop: 'cabbage' }
    world.tick()
    expect(farmOf(world)).toEqual({ crop: 'cabbage', choices: ['berry', 'cabbage'] })
  })

  it('没买小麦科技换不成小麦；买下就能改种', () => {
    const { world, plantation } = town()
    world.input.plantationCrop = { coord: plantation, crop: 'wheat' }
    world.tick()
    expect(farmOf(world).crop).toBe('berry')

    world.input.buyTech = 'wheat-ear'
    world.tick()
    expect(world.view().trade.tech.owned).toContain('wheat-ear')
    world.input.plantationCrop = { coord: plantation, crop: 'wheat' }
    world.tick()
    expect(farmOf(world)).toEqual({ crop: 'wheat', choices: ['berry', 'wheat'] })
  })

  it('改作物只管以后新种的田：已种下的莓果田还是莓果，存档读回来也不变', () => {
    const { world, plantation } = town()
    const first = world.view().fields[0]!
    expect(first.crop).toBe('berry')

    world.input.buyTech = 'corn'
    world.tick()
    world.input.plantationCrop = { coord: plantation, crop: 'corn' }
    world.tick()

    // 长到下一茬成熟：那时新种的田才按玉米来
    advanceTo(world, world.view().seconds + 24 * 3600)
    const fields = world.view().fields
    expect(fields.map((field) => field.crop)).toContain('corn')
    expect(fields.find((field) => sameCoord(field.coord, first.coord))?.crop).toBe('berry')

    // 存档带着作物：读回来园还是玉米、玉米田还是玉米
    const loaded = createGameWorld({ save: world.save() })
    expect({
      farm: farmOf(loaded).crop,
      hasCorn: loaded.view().fields.some((field) => field.crop === 'corn'),
    }).toEqual({ farm: 'corn', hasCorn: true })
  })

  it('每座种植园各记各的：A 场改成玉米，B 场还是莓果', () => {
    const { world, plantation } = town()
    const view = world.view()
    // 第二座离第一座远一点：两家的田格不挨着
    const second = view.grid.cells.find(
      (cell) =>
        hexDistance(cell, plantation) > 2 &&
        buildBlock('plantation', cell, view.tiles, view.sites) === null,
    )!
    placePlantation(world, second)

    world.input.buyTech = 'corn'
    world.tick()
    world.input.plantationCrop = { coord: plantation, crop: 'corn' }
    world.tick()
    expect({ a: farmOf(world, plantation).crop, b: farmOf(world, second).crop }).toEqual({
      a: 'corn',
      b: 'berry',
    })
  })

  it('旧档没有作物字段：读档后按莓果读', () => {
    const { world } = town()
    const saved = world.save()
    const legacy = {
      ...saved,
      plantations: saved.plantations.map((farm) => ({
        ...farm,
        crop: undefined,
        fields: farm.fields.map((field) => ({ ...field, crop: undefined })),
      })),
    }
    const loaded = createGameWorld({ save: legacy })
    expect({
      crop: loaded.view().sites.find((site) => site.building === 'plantation')!.farm!.crop,
      field: loaded.view().fields[0]!.crop,
    }).toEqual({ crop: 'berry', field: 'berry' })
  })
})
