/**
 * 人物卡：头像 + 名字一行，下面「住处 / 工作」键左值右两行，右侧建筑名可点、点了选中那一格。
 * `VillagerInfo` 是通用块（地块卡里就地展开也用它），`VillagerCard` 套一层卡片壳独立摆。
 * 选人状态归 `HomeView`，再点同一个人 / Esc 收起。
 */
import { Show } from 'solid-js'
import type { TileCoord } from '@src/game/core/hex/coords'
import { moodBandOf } from '@src/game/core/mood'
import { traitOf } from '@src/game/core/villagers'
import type { SelectedVillagerView } from '@src/game/driver'
import { strings } from '@src/strings'
import { buildingValue } from '@src/strings/format'
import { wishText } from '@src/pages/home/petitionText'
import { VillagerAvatar } from './VillagerAvatar'

export interface VillagerInfoProps {
  /** 人物读数 */
  readonly villager: SelectedVillagerView
  /** 点右侧的建筑名：选中那一格 */
  readonly onSelect: (coord: TileCoord) => void
}

export function VillagerInfo(props: VillagerInfoProps) {
  const trait = () => traitOf(props.villager.seed)
  const band = () => moodBandOf(props.villager.mood)
  return (
    <>
      <div class="home_villager-head">
        <VillagerAvatar seed={props.villager.seed} size={48} />
        <span class="home_villager-name">{props.villager.name}</span>
      </div>
      <div class="home_tile-row">
        <span class="home_tile-key">{strings.mood.label}</span>
        <span class="home_tile-value">
          {strings.mood.band[band()]} {Math.round(props.villager.mood)}
          <Show when={band() === 'leaving'}>
            <span class="home_tile-warning"> · {strings.mood.leavingNote}</span>
          </Show>
        </span>
      </div>
      <div class="home_tile-row">
        <span class="home_tile-key">{strings.villager.trait}</span>
        <span class="home_tile-value">{strings.traits.name[trait()]}</span>
      </div>
      <span class="home_villager-blurb">{strings.traits.blurb[trait()]}</span>
      <Show when={props.villager.wish}>
        {(wish) => (
          <div class="home_tile-row">
            <span class="home_tile-key">{strings.petition.label}</span>
            <span class="home_tile-value">{wishText(wish())}</span>
          </div>
        )}
      </Show>
      <div class="home_tile-row">
        <span class="home_tile-key">{strings.villager.livesAt}</span>
        <button
          type="button"
          class="home_tile-value home_villager-link"
          onClick={() => props.onSelect(props.villager.home.coord)}
        >
          {buildingValue(
            strings.assets.buildings[props.villager.home.building],
            props.villager.home.serial,
          )}
        </button>
      </div>
      <Show when={props.villager.supply}>
        {(supply) => (
          <div class="home_tile-row">
            <span class="home_tile-key">{strings.villager.supply}</span>
            <span class="home_tile-value">
              {strings.villager.supplyValue(Math.round((supply().bonus - 1) * 100))}
            </span>
          </div>
        )}
      </Show>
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
              {buildingValue(strings.assets.buildings[work().building], work().serial)}
            </button>
          )}
        </Show>
      </div>
    </>
  )
}

export function VillagerCard(props: VillagerInfoProps) {
  return (
    <div class="home_tile home_villager" role="status">
      <VillagerInfo villager={props.villager} onSelect={props.onSelect} />
    </div>
  )
}
