/**
 * 村民名片：与地块卡同槽位同样式 —— 头像 + 名字一行，
 * 下面「住处 / 工作」键左值右两行，右侧建筑名可点、点了选中那一格。
 * 选人与选格互斥（状态归 `HomeView`），再点同一个人 / Esc 收起。
 */
import { Show } from 'solid-js'
import type { TileCoord } from '@src/game/core/hex/coords'
import type { SelectedVillagerView } from '@src/game/driver'
import { strings } from '@src/strings'
import { VillagerAvatar } from './VillagerAvatar'

export interface VillagerCardProps {
  /** 名片读数 */
  readonly villager: SelectedVillagerView
  /** 点右侧的建筑名：选中那一格（名片随之收起） */
  readonly onSelect: (coord: TileCoord) => void
}

export function VillagerCard(props: VillagerCardProps) {
  return (
    <div class="home_tile home_villager" role="status">
      <div class="home_villager-head">
        <VillagerAvatar seed={props.villager.seed} size={48} />
        <span class="home_villager-name">{props.villager.name}</span>
      </div>
      <div class="home_tile-row">
        <span class="home_tile-key">{strings.villager.livesAt}</span>
        <button
          type="button"
          class="home_tile-value home_villager-link"
          onClick={() => props.onSelect(props.villager.home.coord)}
        >
          {strings.assets.buildings[props.villager.home.building]}
        </button>
      </div>
      <div class="home_tile-row">
        <span class="home_tile-key">{strings.villager.worksAt}</span>
        <Show
          when={props.villager.workplace}
          fallback={<span class="home_tile-value">{strings.villager.idle}</span>}
        >
          {(work) => (
            <button
              type="button"
              class="home_tile-value home_villager-link"
              onClick={() => props.onSelect(work().coord)}
            >
              {strings.assets.buildings[work().building]}
            </button>
          )}
        </Show>
      </div>
    </div>
  )
}
