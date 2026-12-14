/**
 * 补料来源：营地 + 各仓库的库存清单，与「从命中的仓储扣一车」。
 */
import { sameCoord, type TileCoord } from '@src/game/core/hex/coords'
import type { StockStore } from '@src/game/core/hex/delivery'
import type { ResourceKind } from '@src/game/core/resources'
import type { StoreState } from '@src/game/world/schema'

/** 营地 + 各仓库的库存清单，补料来源从这里挑 */
export function storesOf(
  store: StoreState,
  campSite: { readonly coord: TileCoord } | undefined,
): readonly StockStore[] {
  return [
    ...(campSite === undefined ? [] : [{ coord: campSite.coord, stock: store.camp }]),
    ...store.warehouses.map((warehouse) => ({ coord: warehouse.coord, stock: warehouse.stock })),
  ]
}

/** 从命中的仓储里扣一种资源一车；营地排在仓库前扣 */
export function takeFromStore(
  store: StoreState,
  campSite: { readonly coord: TileCoord } | undefined,
  source: TileCoord,
  kind: ResourceKind,
  amount: number,
): StoreState {
  const fromCamp = campSite !== undefined && sameCoord(source, campSite.coord)
  return {
    ...store,
    camp: fromCamp ? { ...store.camp, [kind]: store.camp[kind] - amount } : store.camp,
    warehouses: fromCamp
      ? store.warehouses
      : store.warehouses.map((warehouse) =>
          sameCoord(warehouse.coord, source)
            ? {
                ...warehouse,
                stock: { ...warehouse.stock, [kind]: warehouse.stock[kind] - amount },
              }
            : warehouse,
        ),
  }
}
