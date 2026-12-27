/**
 * 顶部居中 HUD 的村民卡：在岗 / 空闲汇总一行，点开人物 modal 看每人。
 */
import type { VillagerView } from '@src/game/driver'
import { strings } from '@src/strings'

interface VillagerCardProps {
  /** 村民现状：算汇总 */
  readonly villagers: readonly VillagerView[]
  /** 点开人物 modal */
  readonly onOpen: () => void
}

export function VillagerCard(props: VillagerCardProps) {
  /** 有派工就算在岗（路上 / 夜里休息都算） */
  const working = (): number =>
    props.villagers.filter((villager) => villager.resource !== null).length
  return (
    <button
      type="button"
      class="home_hub-card home_villagercard"
      title={strings.villagers.label}
      onClick={props.onOpen}
    >
      <span class="home_villagercard-summary">
        {strings.villagers.summary(
          props.villagers.length,
          working(),
          props.villagers.length - working(),
        )}
      </span>
    </button>
  )
}
