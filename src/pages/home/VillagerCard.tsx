/**
 * 顶部居中 HUD 的村民卡：短名 + 状态（闲 / 在哪格采某样），派工后状态跟着变。
 */
import { For } from 'solid-js'
import type { VillagerView } from '@src/game/driver'
import { strings } from '@src/strings'

interface VillagerCardProps {
  /** 村民现状：名字 + 在干嘛 */
  readonly villagers: readonly VillagerView[]
}

export function VillagerCard(props: VillagerCardProps) {
  return (
    <div class="home_hub-card home_villagercard" role="group" aria-label={strings.villagers.label}>
      <For each={props.villagers}>
        {(villager) => (
          <div class="home_villagercard-row">
            <span class="home_villagercard-name">{villager.name}</span>
            <span class="home_villagercard-status">
              {villager.target === null || villager.resource === null
                ? strings.villagers.idle
                : strings.villagers.working(
                    strings.resources.name[villager.resource],
                    strings.villagers.at(villager.target.col, villager.target.row),
                  )}
            </span>
          </div>
        )}
      </For>
    </div>
  )
}
