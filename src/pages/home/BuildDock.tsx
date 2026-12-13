/**
 * 底部居中的建造区：营地建成前是一张 Base camp 的建造卡；
 * 建成后收成一个 Build 按钮，点开是建造选择框 —— 分页在框底，一页几张小画。
 *
 * 点一张小画就进放置模式；提示挂在卡片上方：点地图落位，Esc 退出。
 * 放置中 Build 钮后接一颗 Cancel 钮，点了退出放置，退出就收。
 * AGE III 起采集页末尾追加两张只展示的卡（采土场 / 采矿场）、居住页末尾追加一张（迁移者营地），点了给「开发中」。
 */
import { For, Show, createEffect, createSignal, onCleanup } from 'solid-js'
import {
  AGE3_BUILD_CARDS,
  AGE3_HOME_BUILD_CARDS,
  type Age3BuildCardId,
  type Age3HomeBuildCardId,
} from '@src/game/core/balance'
import {
  BUILD_MENU,
  buildCostOf,
  housingOf,
  isAge2Building,
  isPlaceable,
  jobSlotsOf,
  type BuildMenuItem,
  type BuildMenuTab,
  type PlaceableBuilding,
} from '@src/game/core/construction'
import type { ResourceCost } from '@src/game/core/resources'
import { strings } from '@src/strings'
import { BUILDING_MARKS } from '@src/ui/buildMarks'
import { IconHammer, IconPeople, IconWork, IconX } from '@src/ui/icons'
import { ResourceIcon } from '@src/ui/resourceIcon'

interface BuildDockProps {
  readonly campBuilt: boolean
  /** 当前纪元：AGE II 解锁生产页与市场，AGE III 采集页与居住页追加展示卡 */
  readonly age: number
  /** 正在落哪一座；`null` = 不在放置模式 */
  readonly placing: PlaceableBuilding | null
  /** 建造菜单开没开：与 Town 面板 / Trade Dock 互斥，同一时刻只开一个（状态归 `HomeView`） */
  readonly menuOpen: boolean
  /** 建造卡：进 / 出放置营地 */
  readonly onToggle: () => void
  /** 建造菜单里点了一座 */
  readonly onPick: (building: PlaceableBuilding) => void
  /** 开 / 关建造菜单 */
  readonly onMenu: (open: boolean) => void
  /** 退出放置模式 */
  readonly onCancel: () => void
}

/** 各页放哪几座：表在 `core/construction.ts`（请愿的池子共用） */
const TABS: readonly BuildMenuTab[] = ['gathering', 'food', 'production', 'home']

/** 一张卡的统一读值：真建筑给人数 / 工人 / 费用，AGE III 展示卡只给工人 / 费用 */
interface BuildCardView {
  readonly id: BuildMenuItem | Age3BuildCardId | Age3HomeBuildCardId
  readonly people: number
  readonly workers: number
  readonly cost: readonly ResourceCost[]
  /** AGE III 的展示卡：点了给「开发中」，不进放置 */
  readonly dev: boolean
}

export function BuildDock(props: BuildDockProps) {
  const [tab, setTab] = createSignal<BuildMenuTab>('gathering')
  /** 提示：只展示的卡点了给「开发中」 */
  const [hint, setHint] = createSignal<'dev' | null>(null)
  /** 建造卡上的营地图标：与建造菜单同一份表 */
  const BaseCamp = BUILDING_MARKS['base-camp']
  const pick = (building: PlaceableBuilding): void => {
    props.onMenu(false)
    props.onPick(building)
  }
  /** 页里点得动的几座：AGE II 前藏住 `AGE2_BUILDINGS`；空页整页不出 */
  const menuItemsOf = (tab: BuildMenuTab): readonly BuildMenuItem[] =>
    BUILD_MENU[tab].filter((id) => props.age >= 2 || !isAge2Building(id))

  /** 采集页 / 居住页在 AGE III 各追加只展示的卡，接在真建筑后面 */
  const cards = (): readonly BuildCardView[] => {
    const menu = menuItemsOf(tab()).map(
      (id): BuildCardView => ({
        id,
        people: housingOf(id),
        workers: jobSlotsOf(id),
        cost: buildCostOf(id),
        dev: false,
      }),
    )
    if (props.age < 3) return menu
    if (tab() === 'gathering') {
      return [
        ...menu,
        ...AGE3_BUILD_CARDS.map(
          (spec): BuildCardView => ({
            id: spec.id,
            people: 0,
            workers: spec.workers,
            cost: spec.cost,
            dev: true,
          }),
        ),
      ]
    }
    if (tab() === 'home') {
      return [
        ...menu,
        ...AGE3_HOME_BUILD_CARDS.map(
          (spec): BuildCardView => ({
            id: spec.id,
            people: spec.people ?? 0,
            workers: spec.workers,
            cost: spec.cost,
            dev: true,
          }),
        ),
      ]
    }
    return menu
  }

  // 提示挂着时：点别处、Esc 都收起（卡片自己的点击已经停了冒泡，不会立刻收）
  createEffect(() => {
    if (hint() === null) return
    const hide = (): void => {
      setHint(null)
    }
    const escape = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') hide()
    }
    document.addEventListener('click', hide)
    document.addEventListener('keydown', escape)
    onCleanup(() => {
      document.removeEventListener('click', hide)
      document.removeEventListener('keydown', escape)
    })
  })
  return (
    <div class="home_build" role="group" aria-label={strings.build.label}>
      <div class="home_build-popups">
        <Show when={props.placing !== null}>
          <span class="home_build-hint">
            {strings.build.hint} · {strings.build.cancel}
          </span>
        </Show>
        <Show when={hint() !== null}>
          <span class="home_build-hint">{strings.build.menu.dev}</span>
        </Show>
        <Show when={props.campBuilt && props.menuOpen}>
              <div class="home_build-menu">
                <div
                  class="home_build-items"
                  role="tabpanel"
                  id="build-panel"
                  aria-labelledby={`build-tab-${tab()}`}
                >
                  <For each={cards()}>
                    {(card, index) => {
                      const Mark = BUILDING_MARKS[card.id]
                      return (
                        <>
                          <Show when={index() > 0}>
                            <span class="home_build-divider" aria-hidden="true" />
                          </Show>
                          <button
                            type="button"
                            class="home_build-item"
                            disabled={!card.dev && !isPlaceable(card.id)}
                            aria-pressed={props.placing === card.id}
                            onClick={(event) => {
                              if (card.dev) {
                                // 只展示：别冒泡到文档把提示立刻收掉
                                event.stopPropagation()
                                setHint('dev')
                                return
                              }
                              if (isPlaceable(card.id)) pick(card.id)
                            }}
                          >
                            <span class="home_build-icon">
                              <Mark size={48} />
                            </span>
                            <span class="home_build-item-name">
                              {strings.assets.buildings[card.id]}
                            </span>
                            <span class="home_build-item-blurb">
                              {strings.build.menu.blurb[card.id]}
                            </span>
                            <span class="home_build-workers">
                              <Show when={card.people > 0}>
                                <span
                                  class="home_build-people"
                                  title={strings.build.peopleAria(card.people)}
                                  aria-label={strings.build.peopleAria(card.people)}
                                >
                                  <IconPeople size={16} />
                                  <span>{card.people}</span>
                                </span>
                              </Show>
                              <Show when={card.workers > 0}>
                                <span
                                  class="home_build-people"
                                  title={strings.build.workersAria(card.workers)}
                                  aria-label={strings.build.workersAria(card.workers)}
                                >
                                  <IconWork size={16} />
                                  <span>{card.workers}</span>
                                </span>
                              </Show>
                              <For each={card.cost}>
                                {(cost) => (
                                  <span
                                    class="home_build-cost"
                                    title={strings.build.costAria(
                                      strings.resources.name[cost.kind],
                                      cost.amount,
                                    )}
                                    aria-label={strings.build.costAria(
                                      strings.resources.name[cost.kind],
                                      cost.amount,
                                    )}
                                  >
                                    <ResourceIcon kind={cost.kind} size={16} />
                                    <span>{cost.amount}</span>
                                  </span>
                                )}
                              </For>
                            </span>
                          </button>
                        </>
                      )
                    }}
                  </For>
                </div>
                <div class="home_build-tabs" role="tablist" aria-label={strings.build.menu.label}>
                  <For each={TABS.filter((tab) => menuItemsOf(tab).length > 0)}>
                    {(id) => (
                      <button
                        type="button"
                        role="tab"
                        class="home_build-tab"
                        id={`build-tab-${id}`}
                        aria-selected={tab() === id}
                        aria-controls="build-panel"
                        onClick={() => setTab(id)}
                      >
                        {strings.build.menu.tab[id]}
                      </button>
                    )}
                  </For>
                </div>
              </div>
            </Show>
      </div>
      <Show
        when={!props.campBuilt}
        fallback={
          <div class="home_build-row">
            <button
              type="button"
              class="home_build-toolbar"
              aria-expanded={props.menuOpen}
              onClick={() => props.onMenu(!props.menuOpen)}
            >
              <IconHammer size={16} />
              <span>{strings.build.label}</span>
            </button>
            <Show when={props.placing !== null}>
              <button
                type="button"
                class="home_build-toolbar home_build-cancel"
                onClick={props.onCancel}
              >
                <IconX size={16} />
                <span>{strings.build.cancelTab}</span>
              </button>
            </Show>
          </div>
        }
      >
        <button
          type="button"
          class="home_build-card"
          classList={{ 'home_build-card-active': props.placing === 'base-camp' }}
          aria-pressed={props.placing === 'base-camp'}
          title={props.placing === 'base-camp' ? strings.build.cancel : strings.build.start}
          onClick={props.onToggle}
        >
          <span class="home_build-icon">
            <BaseCamp size={48} />
          </span>
          <span class="home_build-name">{strings.assets.buildings['base-camp']}</span>
          <span class="home_build-meta">{strings.build.start}</span>
          <span
            class="home_build-people"
            title={strings.build.peopleAria(housingOf('base-camp'))}
            aria-label={strings.build.peopleAria(housingOf('base-camp'))}
          >
            <IconPeople size={16} />
            <span>{housingOf('base-camp')}</span>
          </span>
        </button>
      </Show>
    </div>
  )
}
