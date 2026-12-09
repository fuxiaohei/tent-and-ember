/**
 * Town 按钮与面板：营地一建成就有（Build 左侧），点开是小 town 管理面板 ——
 * 两块：只吃勾选的口粮（至少留一种）+ 每天的消耗预估。与 Build 菜单、Trade Dock 互斥，
 * 同一时刻只开一个（状态归 `HomeView`）。熏鱼那一行与折算说明 AGE II 才出现。
 */
import { For, Show, createEffect, onCleanup } from 'solid-js'
import {
  FESTIVAL_COINS,
  FESTIVAL_FOOD,
  FESTIVAL_FUEL,
  SMOKED_FISH_MEAL_VALUE,
} from '@src/game/core/balance'
import { MEAL_KINDS, type MealKind } from '@src/game/core/consumption'
import { calendarAt } from '@src/game/core/gameTime'
import { formatResource, type ResourceKind, type ResourceStock } from '@src/game/core/resources'
import type { TownView } from '@src/game/driver'
import type { FestivalView, HomeOccupancy, OmenView, StoreView } from '@src/game/world/gameWorld'
import { strings } from '@src/strings'
import { buildingValue } from '@src/strings/format'
import { OmenIcon } from '@src/ui/omenIcon'
import { ResourceIcon } from '@src/ui/resourceIcon'
import { IconCheck, IconTent } from '@src/ui/icons'

export interface TownDockProps {
  /** 面板开没开：与 Build 菜单 / Trade Dock 互斥，同一时刻只开一个 */
  readonly open: boolean
  /** 只吃哪几种口粮：至少一种 */
  readonly choices: readonly MealKind[]
  /** 三种口粮的当前库存 */
  readonly stock: ResourceStock
  /** 每天 / 过冬的消耗预估 */
  readonly town: TownView
  /** AGE II 才列熏鱼那一行与折算说明，也才有节庆块 */
  readonly age: number
  /** 节庆读数：今年的节与确认状态 */
  readonly festival: FestivalView
  /** 年景读数：今年的年景、属于哪一季、当前季生没生效 */
  readonly omen: OmenView
  /** 全镇村民数：盛办花费按它算 */
  readonly people: number
  /** 住处占位：一列一住处 + 合计 */
  readonly homes: readonly HomeOccupancy[]
  /** 仓储占位：营地 / 仓库逐座，与人口块同款 */
  readonly stores: readonly StoreView[]
  readonly onOpen: (open: boolean) => void
  /** 开 / 关一种口粮；关最后一种由按钮拦住（`aria-disabled` + `toggleMealChoice`） */
  readonly onToggle: (kind: MealKind) => void
  /** 确认今年的节（资源够才生效） */
  readonly onConfirm: () => void
}

/** 消耗表的三行：口粮读 `meals`，木石同名 */
const CONSUMPTION_ROWS = ['food', 'wood', 'stone'] as const

/** 花费 / 缺额的一片：图标 + 数字 */
interface CostChip {
  readonly kind: ResourceKind
  readonly amount: number
}

export function TownDock(props: TownDockProps) {
  // 面板开着时：Esc 收起（与 Trade Dock 同一套）
  createEffect(() => {
    if (!props.open) return
    const escape = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') props.onOpen(false)
    }
    document.addEventListener('keydown', escape)
    onCleanup(() => document.removeEventListener('keydown', escape))
  })

  /** 面板里列哪几种口粮：AGE I 只有食物 / 鱼 */
  const rows = (): readonly MealKind[] =>
    MEAL_KINDS.filter((kind) => kind !== 'smoked-fish' || props.age >= 2)

  /** 人口块按落位序排：无编号的（大营地）在前，居所按编号 */
  const sortedHomes = (): readonly HomeOccupancy[] =>
    [...props.homes].sort(
      (a, b) =>
        (a.serial ?? 0) - (b.serial ?? 0) ||
        a.coord.col - b.coord.col ||
        a.coord.row - b.coord.row,
    )

  /** 仓储行：仓库带序号（登记序 = 落位序），营地不带 */
  const storeRows = (): readonly { readonly store: StoreView; readonly name: string }[] => {
    let warehouse = 0
    return props.stores.map((store) => ({
      store,
      name:
        store.building === 'warehouse'
          ? buildingValue(strings.assets.buildings[store.building], ++warehouse)
          : buildingValue(strings.assets.buildings[store.building]),
    }))
  }

  const on = (kind: MealKind): boolean => props.choices.includes(kind)
  /** 已勾且面板里只剩这一种：不许再关（至少留一种按列出来的几种算） */
  const locked = (kind: MealKind): boolean =>
    on(kind) && rows().filter((each) => on(each)).length === 1

  /** 三行两列：口粮在 `meals` 里，木石同字段名 */
  const amountOf = (row: (typeof CONSUMPTION_ROWS)[number], column: 'daily' | 'winter'): number =>
    row === 'food' ? props.town[column].meals : props.town[column][row]

  /** 盛办总花费与缺额（缺 0 = 够）：人头按现价 */
  const costOf = () => ({
    food: props.people * FESTIVAL_FOOD,
    fuel: props.people * FESTIVAL_FUEL,
    coins: FESTIVAL_COINS,
  })
  const lackOf = () => ({
    food: Math.max(0, costOf().food - props.stock.food),
    fuel: Math.max(0, costOf().fuel - props.stock.wood),
    coins: Math.max(0, costOf().coins - props.stock.coin),
  })
  /** 「食物 ×8、木头 ×4、金币 10」这样的串（读屏用）：0 的项不列 */
  const listText = (values: { food: number; fuel: number; coins: number }): string =>
    [
      values.food > 0 ? `${strings.resources.name.food} ×${values.food}` : null,
      values.fuel > 0 ? `${strings.resources.name.wood} ×${values.fuel}` : null,
      values.coins > 0 ? `${strings.resources.name.coin} ${values.coins}` : null,
    ]
      .filter((entry) => entry !== null)
      .join('、')
  /** 花费 / 缺额的图标数字片：0 的项不列 */
  const chipsOf = (values: { food: number; fuel: number; coins: number }): readonly CostChip[] =>
    (
      [
        { kind: 'food', amount: values.food },
        { kind: 'wood', amount: values.fuel },
        { kind: 'coin', amount: values.coins },
      ] as const
    ).filter((chip) => chip.amount > 0)
  const affordable = (): boolean =>
    lackOf().food === 0 && lackOf().fuel === 0 && lackOf().coins === 0

  return (
    <div class="home_build home_town-block">
      <div class="home_build-popups">
        <Show when={props.open}>
          <div class="home_town-menu" role="group" aria-label={strings.town.title}>
            <div class="home_town-head" aria-hidden="true">
              <span class="home_town-title">{strings.town.title}</span>
            </div>
            <div class="home_town-section home_town-col-left" role="group" aria-label={strings.town.food.label}>
              <span class="home_town-label">{strings.town.food.label}</span>
              <div class="home_town-foods" role="group" aria-label={strings.town.food.label}>
                <For each={rows()}>
                  {(kind) => (
                    <button
                      type="button"
                      role="checkbox"
                      class="home_town-food"
                      classList={{
                        'home_town-food-on': on(kind),
                        'home_town-food-locked': locked(kind),
                      }}
                      aria-checked={on(kind)}
                      aria-disabled={locked(kind)}
                      aria-label={
                        locked(kind)
                          ? `${strings.resources.name[kind]} — ${strings.town.food.atLeastOne}`
                          : undefined
                      }
                      title={locked(kind) ? strings.town.food.atLeastOne : undefined}
                      onClick={() => {
                        if (!locked(kind)) props.onToggle(kind)
                      }}
                    >
                      <ResourceIcon kind={kind} size={16} />
                      <span class="home_town-food-name">{strings.resources.name[kind]}</span>
                      <span class="home_town-food-stock">{formatResource(props.stock[kind])}</span>
                      <span class="home_town-food-box" aria-hidden="true">
                        <Show when={on(kind)}>
                          <IconCheck size={14} />
                        </Show>
                      </span>
                    </button>
                  )}
                </For>
              </div>
              <span class="home_town-hint">{strings.town.food.hint}</span>
              <Show when={props.age >= 2}>
                <span class="home_town-value">
                  {strings.town.food.value(SMOKED_FISH_MEAL_VALUE)}
                </span>
              </Show>
            </div>
            <div class="home_town-section home_town-col-right">
              <div
                class="home_town-consumption"
                role="table"
                aria-label={strings.town.consumption.label}
              >
                <div class="home_town-consumption-head" role="row">
                  <span role="columnheader">{strings.town.consumption.label}</span>
                  <span role="columnheader">{strings.town.consumption.day}</span>
                  <span role="columnheader" class="home_town-consumption-col">
                    {strings.town.consumption.winter(props.town.winterDays)}
                    <Show when={props.omen.season === 'winter'}>
                      <span class="home_town-col-omen">
                        <OmenIcon id={props.omen.id} size={14} />
                        {strings.omen.name[props.omen.id]}
                      </span>
                    </Show>
                  </span>
                </div>
                <For each={CONSUMPTION_ROWS}>
                  {(row) => (
                    <div class="home_town-consumption-row" role="row">
                      <span role="rowheader" class="home_town-consumption-kind">
                        <ResourceIcon kind={row} size={16} />
                        {strings.town.consumption.row[row]}
                      </span>
                      <span class="home_town-consumption-value" role="cell">
                        {formatResource(amountOf(row, 'daily'))}
                      </span>
                      <span class="home_town-consumption-value" role="cell">
                        {formatResource(amountOf(row, 'winter'))}
                      </span>
                    </div>
                  )}
                </For>
              </div>
              <span
                class="home_town-omen"
                classList={{ 'home_town-omen-active': props.omen.active }}
              >
                <OmenIcon id={props.omen.id} size={16} />
                {strings.omen.townLine(
                  strings.omen.name[props.omen.id],
                  strings.season.name[props.omen.season],
                  props.omen.active,
                )}
              </span>
            </div>
            <div
              class="home_town-people home_town-col-left"
              role="group"
              aria-label={strings.town.people}
            >
              <span class="home_town-label">{strings.town.people}</span>
              <For each={sortedHomes()}>
                {(home) => (
                  <div
                    class="home_town-people-row"
                    role="row"
                    aria-label={strings.town.peopleRow(
                      buildingValue(strings.assets.buildings[home.building], home.serial),
                      home.residents,
                      home.capacity,
                    )}
                  >
                    <span class="home_town-people-name" role="rowheader">
                      {buildingValue(strings.assets.buildings[home.building], home.serial)}
                    </span>
                    <span class="home_town-value" role="cell">
                      {home.residents} / {home.capacity}
                    </span>
                  </div>
                )}
              </For>
              <div
                class="home_town-people-row"
                role="row"
                aria-label={strings.town.peopleSum(props.people)}
              >
                <span class="home_town-people-name" role="rowheader">{strings.town.people}</span>
                <span class="home_town-value" role="cell">{props.people}</span>
              </div>
            </div>
            <div class="home_town-stack home_town-col-right">
              <div
                class="home_town-people"
                role="group"
                aria-label={strings.town.stores}
              >
                <span class="home_town-label">{strings.town.stores}</span>
                <For each={storeRows()}>
                  {(row) => (
                    <div
                      class="home_town-people-row"
                      role="row"
                      aria-label={strings.town.storesRow(
                        row.name,
                        formatResource(row.store.total),
                        formatResource(row.store.capacity),
                      )}
                    >
                      <span class="home_town-people-name" role="rowheader">
                        {row.name}
                      </span>
                      <span
                        class="home_town-value"
                        classList={{ 'home_town-value-full': row.store.total >= row.store.capacity }}
                        role="cell"
                      >
                        {formatResource(row.store.total)} / {formatResource(row.store.capacity)}
                      </span>
                    </div>
                  )}
                </For>
                <div
                  class="home_town-people-row"
                  role="row"
                  aria-label={strings.town.storesSum(
                    formatResource(props.stores.reduce((sum, store) => sum + store.total, 0)),
                    formatResource(props.stores.reduce((sum, store) => sum + store.capacity, 0)),
                  )}
                >
                  <span class="home_town-people-name" role="rowheader">
                    {strings.town.storesTotal}
                  </span>
                  <span class="home_town-value" role="cell">
                    {formatResource(props.stores.reduce((sum, store) => sum + store.total, 0))} /{' '}
                    {formatResource(props.stores.reduce((sum, store) => sum + store.capacity, 0))}
                  </span>
                </div>
              </div>
              <Show when={props.age >= 2}>
                <div class="home_town-festival" role="group" aria-label={strings.festival.title}>
                  <div class="home_town-festival-head">
                    <span class="home_town-label">{strings.festival.title}</span>
                    <span class="home_town-value">
                      {strings.festival.next(
                        strings.festival.name[props.festival.id],
                        strings.season.name[calendarAt(props.festival.at).season],
                        calendarAt(props.festival.at).day,
                      )}
                    </span>
                  </div>
                  <div
                    class="home_town-cost"
                    role="group"
                    aria-label={strings.festival.cost(listText(costOf()))}
                  >
                    <span class="home_town-cost-label" aria-hidden="true">
                      {strings.festival.costLabel}
                    </span>
                    <For each={chipsOf(costOf())}>
                      {(chip) => (
                        <span class="home_town-chip" aria-hidden="true">
                          <ResourceIcon kind={chip.kind} size={15} />
                          {formatResource(chip.amount)}
                        </span>
                      )}
                    </For>
                  </div>
                  <Show
                    when={!props.festival.confirmed}
                    fallback={
                      <span class="home_town-hint">
                        <IconCheck size={15} /> {strings.festival.confirmed}
                      </span>
                    }
                  >
                    <Show when={props.festival.open}>
                      <button
                        type="button"
                        class="home_town-festival-choice"
                        disabled={!affordable()}
                        onClick={() => props.onConfirm()}
                      >
                        {strings.festival.confirm}
                      </button>
                      <Show when={!affordable()}>
                        <div
                          class="home_town-cost"
                          role="group"
                          aria-label={strings.festival.short(listText(lackOf()))}
                        >
                          <span class="home_town-cost-label home_town-cost-short" aria-hidden="true">
                            {strings.festival.shortLabel}
                          </span>
                          <For each={chipsOf(lackOf())}>
                            {(chip) => (
                              <span class="home_town-chip home_town-cost-short" aria-hidden="true">
                                <ResourceIcon kind={chip.kind} size={15} />
                                {formatResource(chip.amount)}
                              </span>
                            )}
                          </For>
                        </div>
                      </Show>
                    </Show>
                  </Show>
                </div>
              </Show>
            </div>
          </div>
        </Show>
      </div>
      <button
        type="button"
        class="home_build-toolbar"
        aria-expanded={props.open}
        onClick={() => props.onOpen(!props.open)}
      >
        <IconTent size={16} />
        <span>{strings.town.title}</span>
      </button>
    </div>
  )
}
