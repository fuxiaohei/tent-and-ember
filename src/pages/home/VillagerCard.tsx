/**
 * 顶部居中 HUD 的村民卡：两行统计（图标 + 数值），跟库存卡同一套排法 ——
 * 第一行总数，第二行工人与闲人。图标跟资源图标同一套彩色画法，
 * 数字不带文字说明，读屏名与悬停走汇总文案。点开人物 modal 看每人。
 */
import type { VillagerView } from '@src/game/driver'
import { strings } from '@src/strings'
import { IconHammer, IconIdle, IconPerson } from '@src/ui/icons'

interface VillagerCardProps {
  /** 村民现状：算汇总 */
  readonly villagers: readonly VillagerView[]
  /** 床位 = 人口上限 */
  readonly housing: number
  /** 点开人物 modal */
  readonly onOpen: () => void
}

export function VillagerCard(props: VillagerCardProps) {
  /** 有派工就算在岗（路上 / 夜里休息都算） */
  const working = (): number =>
    props.villagers.filter((villager) => villager.resource !== null).length
  const summary = (): string =>
    strings.villagers.summary(props.villagers.length, working(), props.villagers.length - working())
  return (
    <button
      type="button"
      class="home_hub-card home_villagercard"
      title={summary()}
      aria-label={summary()}
      onClick={props.onOpen}
    >
      <span class="home_rescard-main">
        <span class="home_rescard-row">
          <span class="home_res-item">
            <span class="home_res-icon">
              <IconPerson size={20} />
            </span>
            {/* 人口 / 床位：超员前先盖居所 */}
            <span class="home_res-value">
              {props.villagers.length}/{props.housing}
            </span>
          </span>
        </span>
        <span class="home_rescard-sep" aria-hidden="true" />
        <span class="home_rescard-row">
          <span class="home_res-item">
            <span class="home_res-icon">
              <IconHammer size={20} />
            </span>
            <span class="home_res-value">{working()}</span>
          </span>
          <span class="home_sep" aria-hidden="true" />
          <span class="home_res-item">
            <span class="home_res-icon">
              <IconIdle size={20} />
            </span>
            <span class="home_res-value">{props.villagers.length - working()}</span>
          </span>
        </span>
      </span>
    </button>
  )
}
