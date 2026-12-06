/**
 * 村民名片：与地块卡同槽位同样式 —— 头像、名字、住处 / 工作地、两颗跳转按钮。
 * 选人与选格互斥（状态归 `HomeView`），再点同一个人 / Esc 收起。
 */
import type { TileCoord } from '@src/game/core/hex/coords'
import type { SelectedVillagerView } from '@src/game/driver'
import { strings } from '@src/strings'
import { VillagerAvatar } from './VillagerAvatar'

export interface VillagerCardProps {
  /** 名片读数 */
  readonly villager: SelectedVillagerView
  /** 点「看住处」「看工地」：选中那一格（名片随之收起） */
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
        <span class="home_tile-value">
          {strings.villager.livesAt(strings.assets.buildings[props.villager.home.building])}
        </span>
      </div>
      <div class="home_tile-row">
        <span class="home_tile-value">
          {props.villager.workplace === null
            ? strings.villager.idle
            : strings.villager.worksAt(
                strings.assets.buildings[props.villager.workplace.building],
              )}
        </span>
      </div>
      <div class="home_villager-actions">
        <button
          type="button"
          class="home_villager-btn"
          onClick={() => props.onSelect(props.villager.home.coord)}
        >
          {strings.villager.showHome}
        </button>
        <button
          type="button"
          class="home_villager-btn"
          disabled={props.villager.workplace === null}
          onClick={() => {
            const work = props.villager.workplace
            if (work !== null) props.onSelect(work.coord)
          }}
        >
          {strings.villager.showWork}
        </button>
      </div>
    </div>
  )
}
