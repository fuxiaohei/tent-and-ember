/**
 * 底部居中的建造区：营地建成前是一张 Base camp 的建造卡；
 * 建成后收成一个 Build 按钮，点开是建造选择框 —— 分页在框底，一页几张小画。
 *
 * 点一张小画就进放置模式；提示挂在卡片上方：点地图落位，Esc 退出。
 */
import { For, Show, createSignal, type Component } from 'solid-js'
import { BASE_CAMP_POPULATION } from '@src/game/core/balance'
import { isPlaceable, jobSlotsOf, type PlaceableBuilding } from '@src/game/core/construction'
import type { BuildingId } from '@src/game/core/hex/specimens'
import { strings } from '@src/strings'
import { IconHammer, IconPeople, IconWork, type IconProps } from '@src/ui/icons'
import {
  BaseCampMark,
  FisheryMark,
  LumberMark,
  QuarryMark,
  ResidenceMark,
  WarehouseMark,
} from './BuildMarks'

interface BuildDockProps {
  readonly campBuilt: boolean
  /** 正在落哪一座；`null` = 不在放置模式 */
  readonly placing: PlaceableBuilding | null
  /** 建造卡：进 / 出放置营地 */
  readonly onToggle: () => void
  /** 建造菜单里点了一座 */
  readonly onPick: (building: PlaceableBuilding) => void
}

/** 建造菜单的两个分页 */
type MenuTab = 'gathering' | 'home'

/** 菜单里登记的五座：营地已经建好，不在这里 */
type MenuBuilding = Exclude<BuildingId, 'base-camp'>

/** 每座建筑一张小画：和建造卡上的营地同一个画法 */
const MARKS: Record<MenuBuilding, Component<IconProps>> = {
  'lumber-camp': LumberMark,
  quarry: QuarryMark,
  fishery: FisheryMark,
  warehouse: WarehouseMark,
  residence: ResidenceMark,
}

/** 两页各放哪几座 */
const MENU: Record<MenuTab, readonly MenuBuilding[]> = {
  gathering: ['lumber-camp', 'quarry', 'fishery'],
  home: ['warehouse', 'residence'],
}

const TABS: readonly MenuTab[] = ['gathering', 'home']

export function BuildDock(props: BuildDockProps) {
  const [menuOpen, setMenuOpen] = createSignal(false)
  const [tab, setTab] = createSignal<MenuTab>('gathering')
  const pick = (building: PlaceableBuilding): void => {
    setMenuOpen(false)
    props.onPick(building)
  }
  return (
    <div class="home_build" role="group" aria-label={strings.build.label}>
      <Show when={props.placing !== null}>
        <span class="home_build-hint">
          {strings.build.hint} · {strings.build.cancel}
        </span>
      </Show>
      <Show
        when={!props.campBuilt}
        fallback={
          <>
            <Show when={menuOpen()}>
              <div class="home_build-menu">
                <div
                  class="home_build-items"
                  role="tabpanel"
                  id="build-panel"
                  aria-labelledby={`build-tab-${tab()}`}
                >
                  <For each={MENU[tab()]}>
                    {(id, index) => {
                      const Mark = MARKS[id]
                      return (
                        <>
                          <Show when={index() > 0}>
                            <span class="home_build-divider" aria-hidden="true" />
                          </Show>
                          <button
                            type="button"
                            class="home_build-item"
                            disabled={!isPlaceable(id)}
                            aria-pressed={props.placing === id}
                            onClick={() => {
                              if (isPlaceable(id)) pick(id)
                            }}
                          >
                            <span class="home_build-icon">
                              <Mark size={48} />
                            </span>
                            <span class="home_build-item-name">{strings.assets.buildings[id]}</span>
                            <span class="home_build-item-blurb">
                              {strings.build.menu.blurb[id]}
                            </span>
                            <span class="home_build-workers">
                              <Show when={jobSlotsOf(id) > 0}>
                                <span
                                  class="home_build-people"
                                  title={strings.build.workersAria(jobSlotsOf(id))}
                                  aria-label={strings.build.workersAria(jobSlotsOf(id))}
                                >
                                  <IconWork size={16} />
                                  <span>{jobSlotsOf(id)}</span>
                                </span>
                              </Show>
                            </span>
                          </button>
                        </>
                      )
                    }}
                  </For>
                </div>
                <div class="home_build-tabs" role="tablist" aria-label={strings.build.menu.label}>
                  <For each={TABS}>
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
            <button
              type="button"
              class="home_build-toolbar"
              aria-expanded={menuOpen()}
              onClick={() => setMenuOpen((open) => !open)}
            >
              <IconHammer size={16} />
              <span>{strings.build.label}</span>
            </button>
          </>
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
            <BaseCampMark size={48} />
          </span>
          <span class="home_build-name">{strings.assets.buildings['base-camp']}</span>
          <span class="home_build-meta">{strings.build.start}</span>
          <span
            class="home_build-people"
            title={strings.build.peopleAria(BASE_CAMP_POPULATION)}
            aria-label={strings.build.peopleAria(BASE_CAMP_POPULATION)}
          >
            <IconPeople size={16} />
            <span>{BASE_CAMP_POPULATION}</span>
          </span>
        </button>
      </Show>
    </div>
  )
}
