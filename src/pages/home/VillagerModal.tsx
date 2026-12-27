/**
 * 人物 modal：上层是每人一张卡（大头像 / 名字 / 住处 / 状态点 / 工种徽标，点卡镜头飞过去），
 * 下层是工作表（小头像行 + 随身 chip + 带图标的派工按钮与召回）。
 * 派遣 = 选工作，格子由驱动层自动就近选；没格可派出一行提示。
 * 行用 `Index` 不用 `For`：驱动层每帧的村民快照都是新对象，`For` 会整行重建，
 * 真实点击的按下 / 抬起跨过重建就点不中。
 */
import { For, Index, Show, createSignal } from 'solid-js'
import { BASIC_RESOURCE_KINDS, type GatherResource } from '@src/game/core/resources'
import { VILLAGER_CARRY_POINTS, type VillagerView } from '@src/game/driver'
import { VillagerAvatar } from '@src/pages/home/VillagerAvatar'
import { ResourceIcon } from '@src/ui/resourceIcon'
import { strings } from '@src/strings'

interface VillagerModalProps {
  readonly villagers: readonly VillagerView[]
  /** 派工作；交回 false = 没格可派 */
  readonly onAssign: (villagerId: number, work: GatherResource) => boolean
  /** 召回：人回住所闲逛，格上的进度留着 */
  readonly onRecall: (villagerId: number) => void
  /** 点卡片：镜头飞到这人干活的格（没活飞住处） */
  readonly onCenter: (villager: VillagerView) => void
  readonly onClose: () => void
}

/** 状态点的四态：工作（绿）/ 路上（蓝）/ 空闲（灰）/ 休息（浅灰） */
type StatusKind = 'work' | 'move' | 'idle' | 'rest'

export function VillagerModal(props: VillagerModalProps) {
  /** 派不出去的提示行；下次操作清掉 */
  const [hint, setHint] = createSignal<string | null>(null)
  /** 选中的卡片：镜头飞过去时高亮 */
  const [picked, setPicked] = createSignal<number | null>(null)

  /** 状态点口径：在家 = 休息；有派工就算工作（路上是过渡态） */
  const kindOf = (villager: VillagerView): StatusKind => {
    if (!villager.out) return 'rest'
    if (villager.phase === 'haul' || villager.phase === 'commute') return 'move'
    return villager.resource !== null ? 'work' : 'idle'
  }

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

  const focus = (villager: VillagerView): void => {
    setPicked(villager.id)
    props.onCenter(villager)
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
        <div class="home_modal-cards">
          <Index each={props.villagers}>
            {(villager) => (
              <button
                type="button"
                class="home_vcard"
                classList={{ 'home_vcard-on': picked() === villager().id }}
                onClick={() => focus(villager())}
              >
                <span class="home_vcard-top">
                  <VillagerAvatar seed={villager().seed} size={52} />
                  <span class="home_vcard-id">
                    <span class="home_vcard-name">{villager().name}</span>
                    <span class="home_vcard-home">{strings.villagers.homeName}</span>
                  </span>
                </span>
                <span class="home_vcard-status">
                  <i
                    class="home_dot"
                    classList={{ [`home_dot-${kindOf(villager())}`]: true }}
                    aria-hidden="true"
                  />
                  {strings.villagers.statusShort[kindOf(villager())]}
                </span>
                <Show when={villager().resource !== null}>
                  <span class="home_vcard-badge" aria-hidden="true">
                    <ResourceIcon kind={villager().resource!} size={18} />
                  </span>
                </Show>
              </button>
            )}
          </Index>
        </div>
        <div class="home_modal-sec-title">{strings.villagers.workTitle}</div>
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
              <span class="home_modal-status">
                <i
                  class="home_dot"
                  classList={{ [`home_dot-${kindOf(villager())}`]: true }}
                  aria-hidden="true"
                />
                {statusOf(villager())}
              </span>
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
                      <ResourceIcon kind={work} />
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
