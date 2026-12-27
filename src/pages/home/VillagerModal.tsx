/**
 * 人物 modal：每人一行 —— 名字 / 住处 / 状态 / 工作按钮 + 召回。
 * 派遣 = 选工作，格子由驱动层自动就近选；没格可派出一行提示。
 * 行用 `Index` 不用 `For`：驱动层每帧的村民快照都是新对象，`For` 会整行重建，
 * 真实点击的按下 / 抬起跨过重建就点不中。
 */
import { For, Index, Show, createSignal } from 'solid-js'
import { BASIC_RESOURCE_KINDS, type GatherResource } from '@src/game/core/resources'
import { VILLAGER_CARRY_POINTS, type VillagerView } from '@src/game/driver'
import { VillagerAvatar } from '@src/pages/home/VillagerAvatar'
import { strings } from '@src/strings'

interface VillagerModalProps {
  readonly villagers: readonly VillagerView[]
  /** 派工作；交回 false = 没格可派 */
  readonly onAssign: (villagerId: number, work: GatherResource) => boolean
  /** 召回：人回住所闲逛，格上的进度留着 */
  readonly onRecall: (villagerId: number) => void
  readonly onClose: () => void
}

export function VillagerModal(props: VillagerModalProps) {
  /** 派不出去的提示行；下次操作清掉 */
  const [hint, setHint] = createSignal<string | null>(null)

  /** 状态列：跟着工种循环的四态走（在采 / 搬回营地 / 上工路上 / 在家） */
  const statusOf = (villager: VillagerView): string => {
    if (villager.phase === 'haul') return strings.villagers.statusHaul
    if (villager.phase === 'commute') return strings.villagers.statusCommute
    if (!villager.out) return strings.villagers.statusResting
    if (villager.resource !== null && villager.target !== null) {
      return strings.villagers.statusWorking(
        strings.works.name[villager.resource],
        strings.villagers.at(villager.target.col, villager.target.row),
      )
    }
    return villager.resource !== null
      ? strings.villagers.statusWaiting(strings.works.name[villager.resource])
      : strings.villagers.statusWandering
  }

  const assign = (villager: VillagerView, work: GatherResource): void => {
    setHint(
      props.onAssign(villager.id, work)
        ? null
        : strings.villagers.noWork(strings.works.name[work]),
    )
  }

  return (
    <div class="home_modal" role="dialog" aria-modal="true" aria-label={strings.villagers.label}>
      <div class="home_modal-backdrop" onClick={props.onClose} />
      <div class="home_modal-panel">
        <div class="home_modal-head">
          <span class="home_modal-title">{strings.villagers.label}</span>
          <button
            type="button"
            class="home_modal-close"
            aria-label={strings.villagers.close}
            title={strings.villagers.close}
            onClick={props.onClose}
          >
            ×
          </button>
        </div>
        <div class="home_modal-row home_modal-row-head">
          <span>{strings.villagers.columns.name}</span>
          <span>{strings.villagers.columns.home}</span>
          <span>{strings.villagers.columns.status}</span>
          <span>{strings.villagers.columns.carry}</span>
          <span>{strings.villagers.columns.actions}</span>
        </div>
        <Index each={props.villagers}>
          {(villager) => (
            <div class="home_modal-row">
              <span class="home_modal-name">
                <VillagerAvatar seed={villager().seed} />
                {villager().name}
              </span>
              <span class="home_modal-home">{strings.villagers.homeName}</span>
              <span class="home_modal-status">{statusOf(villager())}</span>
              <span class="home_modal-carry">
                {strings.villagers.carry(Math.floor(villager().carry), VILLAGER_CARRY_POINTS)}
              </span>
              <span class="home_modal-actions">
                <For each={BASIC_RESOURCE_KINDS}>
                  {(work) => (
                    <button
                      type="button"
                      class="home_modal-cta"
                      classList={{ 'home_modal-cta-on': villager().resource === work }}
                      onClick={() => assign(villager(), work)}
                    >
                      {strings.works.name[work]}
                    </button>
                  )}
                </For>
                <button
                  type="button"
                  class="home_modal-cta"
                  disabled={villager().resource === null}
                  onClick={() => {
                    setHint(null)
                    props.onRecall(villager().id)
                  }}
                >
                  {strings.villagers.recall}
                </button>
              </span>
            </div>
          )}
        </Index>
        <Show when={hint() !== null}>
          <p class="home_modal-hint" role="status">
            {hint()}
          </p>
        </Show>
      </div>
    </div>
  )
}
