/**
 * 资源趋势的「持有量」：仓储里 + 生产建筑场里 + 还没卸货的车里 + 成熟田里没采的。
 *
 * 只看仓储会让趋势卡在送货车到达的那一刻；把场里的存量和在途车算进来，
 * 生产一开始就能看到上升，装车 / 到货只是换了存放位置，不会误报成涨落。
 * 成熟田的产量同理：熟了就该看得见，采进种植园库存后改记在库存上，不重复。
 */
import type { BuildSite } from '@src/game/core/construction'
import { fieldRemainingOf, fieldStageOf, type PlantationFarm } from '@src/game/core/farm'
import type { CartTrip } from '@src/game/core/hex/delivery'
import { GATHER_SPECS, type SiteHarvest } from '@src/game/core/hex/harvest'
import type { BrickKilnWork, SawmillWork, SmokehouseWork, WorkshopWork } from '@src/game/world/schema'
import { sameCoord } from '@src/game/core/hex/coords'
import type { ResourceKind, ResourceStock } from '@src/game/core/resources'

function addKind(stock: ResourceStock, kind: ResourceKind, amount: number): ResourceStock {
  if (!(amount > 0)) return stock
  return { ...stock, [kind]: stock[kind] + amount }
}

/** 仓储合计 + 每座生产建筑场里的存量 + 锯木厂与熏鱼坊的原料与产品 + 未卸货的车 + 成熟田未采的产量；已卸货返程的车不重复算 */
export function totalHeldResources(
  storage: ResourceStock,
  sites: readonly BuildSite[],
  harvests: readonly SiteHarvest[],
  farms: readonly PlantationFarm[],
  sawmills: readonly SawmillWork[],
  smokehouses: readonly SmokehouseWork[],
  brickKilns: readonly BrickKilnWork[],
  workshops: readonly WorkshopWork[],
  carts: readonly CartTrip[],
): ResourceStock {
  let total = storage

  for (const harvest of harvests) {
    const site = sites.find((candidate) => sameCoord(candidate.coord, harvest.camp))
    const resource = site === undefined ? undefined : GATHER_SPECS[site.building]?.resource
    if (resource !== undefined) total = addKind(total, resource, harvest.stored)
  }
  for (const mill of sawmills) {
    total = addKind(total, 'wood', mill.raw)
    total = addKind(total, 'plank', mill.stored)
  }
  for (const shop of smokehouses) {
    total = addKind(total, 'wood', shop.rawWood)
    total = addKind(total, 'fish', shop.rawFish)
    total = addKind(total, 'smoked-fish', shop.stored)
  }
  for (const kiln of brickKilns) {
    total = addKind(total, 'wood', kiln.rawWood)
    total = addKind(total, 'clay', kiln.rawClay)
    total = addKind(total, 'brick', kiln.stored)
  }
  for (const forge of workshops) {
    total = addKind(total, 'wood', forge.rawWood)
    total = addKind(total, 'metal', forge.rawMetal)
    total = addKind(total, 'tools', forge.stored)
  }
  for (const farm of farms) {
    total = addKind(total, 'food', farm.stored)
    for (const field of farm.fields) {
      if (fieldStageOf(field) === 'ripe') total = addKind(total, 'food', fieldRemainingOf(field))
    }
  }
  for (const trip of carts) {
    if (!trip.delivered) total = addKind(total, trip.kind, trip.load)
  }
  return total
}
