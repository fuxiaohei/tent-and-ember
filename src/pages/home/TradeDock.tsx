/**
 * Trade 按钮与 Trade Dock：AGE II 才出现（Build 右侧），默认锁着 —— 点了给一句缺什么的提示；
 * 商队驻扎时解锁（与金币 bubble 同一段），点开面板按整步选资源，一次成交换金币。
 * 没有每行独立的买卖钮：选好整单，底部一颗确认；卖单下方是科技区，
 * 标了 `buyable` 的卡能买（Tree planting / Corn / Taxation）。
 */
import { For, Show, createEffect, createSignal, onCleanup, type Component } from 'solid-js'
import {
  CORN_MULTIPLIER,
  TAX_COINS_PER_GROUP,
  TAX_PEOPLE_PER_GROUP,
  TECH_SPECS,
  type TechId,
} from '@src/game/core/balance'
import {
  canAfford,
  formatResource,
  type ResourceKind,
  type ResourceStock,
} from '@src/game/core/resources'
import type { TechView, TradeOfferView, TradeRequest } from '@src/game/driver'
import { strings } from '@src/strings'
import { IconCoin, IconCorn, IconLock, IconSapling, type IconProps } from '@src/ui/icons'
import { ResourceIcon } from '@src/ui/resourceIcon'

/** 三张科技卡的图标：id 漏一个由类型检查报错 */
const TECH_ICONS: Record<TechId, Component<IconProps>> = {
  'tree-planting': IconSapling,
  corn: IconCorn,
  tax: IconCoin,
}

/** 玉米卡的产量加成：比莓果多几成，从数值表的倍率算 */
const CORN_PERCENT = Math.round((CORN_MULTIPLIER - 1) * 100)

/** 科技卡的一句话：带数字的两张（Corn / Taxation）从数值表插值 */
function blurbOf(tech: (typeof TECH_SPECS)[number]): string {
  if (tech.id === 'corn') return strings.trade.tech.cornBlurb(CORN_PERCENT)
  if (tech.id === 'tax') {
    return strings.trade.tech.taxBlurb(TAX_PEOPLE_PER_GROUP, TAX_COINS_PER_GROUP)
  }
  return strings.trade.tech.blurb[tech.id]
}

export interface TradeDockProps {
  /** 锁因：`null` = 解锁 */
  readonly reason: 'no-market' | 'no-caravan' | null
  /** 本次来访的可卖清单 */
  readonly offer: readonly TradeOfferView[]
  /** 各行的当前库存 */
  readonly stock: ResourceStock
  /** dock 开没开：与 Build 菜单互斥，同一时刻只开一个（状态归 `HomeView`） */
  readonly open: boolean
  /** Trade Dock 下方的科技：买下的卡移除，没有卡剩下才整区收起 */
  readonly tech: TechView
  readonly onOpen: (open: boolean) => void
  readonly onTrade: (request: TradeRequest) => void
  readonly onBuyTech: (tech: TechId) => void
}

export function TradeDock(props: TradeDockProps) {
  /** 锁着时点了给的提示：缺什么 */
  const [hint, setHint] = createSignal<'no-market' | 'no-caravan' | null>(null)
  /** 整单的选择：每种资源几个整步 */
  const [lots, setLots] = createSignal<Readonly<Partial<Record<ResourceKind, number>>>>({})

  // 商队走了 / 状态变了：收起 dock、清空选择，提示也跟着收
  createEffect(() => {
    const reason = props.reason
    setHint(null)
    if (reason !== null) {
      if (props.open) props.onOpen(false)
      setLots({})
    }
  })

  // 库存 / 清单变了：已选步数不能超过新的整步上限；关掉 dock 时清空选择
  createEffect(() => {
    const maxOf = new Map(props.offer.map((row) => [row.kind, row.max]))
    setLots((prev) => {
      let changed = false
      const next: Partial<Record<ResourceKind, number>> = {}
      for (const [kind, count] of Object.entries(prev) as [ResourceKind, number][]) {
        const max = maxOf.get(kind)
        if (max === undefined) {
          changed = true
          continue
        }
        const clamped = Math.min(count, max)
        if (clamped !== count) changed = true
        if (clamped > 0) next[kind] = clamped
      }
      return changed ? next : prev
    })
  })
  createEffect(() => {
    if (!props.open) setLots({})
  })

  // 提示挂着时：点别处、Esc 都收起（按钮自己的点击已经停了冒泡，不会立刻收）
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

  // dock 开着时：Esc 收起
  createEffect(() => {
    if (!props.open) return
    const escape = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') props.onOpen(false)
    }
    document.addEventListener('keydown', escape)
    onCleanup(() => document.removeEventListener('keydown', escape))
  })

  /** 买下的卡不再出现；剩下的卡原位留着，没有卡剩下才整块收起 */
  const ownedTech = (id: TechId): boolean => props.tech.owned.includes(id)
  const shownTechs = (): readonly (typeof TECH_SPECS)[number][] =>
    TECH_SPECS.filter((tech) => !ownedTech(tech.id))

  const countOf = (kind: ResourceKind): number => lots()[kind] ?? 0
  const setCount = (kind: ResourceKind, count: number): void => {
    setLots((prev) => ({ ...prev, [kind]: count }))
  }

  const total = (): number =>
    props.offer.reduce((sum, row) => sum + countOf(row.kind) * row.price, 0)

  const confirm = (): void => {
    if (total() === 0) return
    props.onTrade({ lots: lots() })
    setLots({})
  }

  return (
    <div class="home_build home_trade-block">
      <div class="home_build-popups">
        <Show when={hint() !== null}>
          <span class="home_build-hint">
            {hint() === 'no-market' ? strings.trade.locked.noMarket : strings.trade.locked.noCaravan}
          </span>
        </Show>
        <Show when={props.open}>
        <div class="home_trade-menu" role="group" aria-label={strings.trade.title}>
          <For each={props.offer}>
            {(row) => (
              <div class="home_trade-item">
                <ResourceIcon kind={row.kind} size={16} />
                <span class="home_trade-name">{strings.resources.name[row.kind]}</span>
                <span class="home_trade-stock">{formatResource(props.stock[row.kind])}</span>
                <span class="home_trade-step">
                  <button
                    type="button"
                    aria-label={strings.trade.remove}
                    disabled={countOf(row.kind) === 0}
                    onClick={() => setCount(row.kind, countOf(row.kind) - 1)}
                  >
                    −
                  </button>
                  <span class="home_trade-count">{countOf(row.kind)}</span>
                  <button
                    type="button"
                    aria-label={strings.trade.add}
                    disabled={countOf(row.kind) >= row.max}
                    onClick={() => setCount(row.kind, countOf(row.kind) + 1)}
                  >
                    +
                  </button>
                </span>
                <span class="home_trade-rate">{strings.trade.rate(row.lot, row.price)}</span>
                <span class="home_trade-gain">
                  <Show when={countOf(row.kind) > 0}>
                    <IconCoin size={16} />
                    {countOf(row.kind) * row.price}
                  </Show>
                </span>
              </div>
            )}
          </For>
          <div class="home_trade-total">
            <span class="home_trade-gain">
              <Show when={total() > 0}>
                <IconCoin size={16} />
                {strings.trade.total(total())}
              </Show>
            </span>
            <button
              type="button"
              class="home_trade-confirm"
              disabled={total() === 0}
              onClick={confirm}
            >
              {strings.trade.title}
            </button>
          </div>
          <Show when={shownTechs().length > 0}>
            <section class="home_trade-tech" aria-label={strings.trade.tech.aria}>
              <div class="home_trade-tech-head" aria-hidden="true">
                <span>{strings.trade.tech.label}</span>
              </div>
              <div
                class="home_trade-tech-items"
                classList={{ 'home_trade-tech-items-single': shownTechs().length === 1 }}
              >
                <For each={shownTechs()}>
                  {(tech, index) => {
                    const Icon = TECH_ICONS[tech.id]
                    const buyable = tech.buyable === true
                    const costLabel = tech.cost
                      .map((cost) =>
                        strings.build.costAria(strings.resources.name[cost.kind], cost.amount),
                      )
                      .join(' + ')
                    const body = () => (
                      <>
                        <span class="home_build-icon home_trade-tech-icon">
                          <Icon size={44} />
                        </span>
                        <span class="home_build-item-name">
                          {strings.trade.tech.name[tech.id]}
                        </span>
                        <span class="home_build-item-blurb">
                          {blurbOf(tech)}
                        </span>
                        <span class="home_trade-tech-costs">
                          <span
                            class={
                              buyable
                                ? 'home_trade-tech-buy-label'
                                : 'home_trade-tech-soon'
                            }
                          >
                            {buyable ? strings.trade.tech.buy : strings.trade.tech.soon}
                          </span>
                          <For each={tech.cost}>
                            {(cost) => {
                              const label = strings.build.costAria(
                                strings.resources.name[cost.kind],
                                cost.amount,
                              )
                              return (
                                <span
                                  class="home_build-cost"
                                  title={label}
                                  aria-label={label}
                                >
                                  <ResourceIcon kind={cost.kind} size={16} />
                                  <span>{cost.amount}</span>
                                </span>
                              )
                            }}
                          </For>
                        </span>
                      </>
                    )
                    return (
                      <>
                        <Show when={index() > 0}>
                          <span class="home_build-divider" aria-hidden="true" />
                        </Show>
                        <Show
                          when={buyable}
                          fallback={
                            <article class="home_trade-tech-item">{body()}</article>
                          }
                        >
                          <button
                            type="button"
                            class="home_trade-tech-item home_trade-tech-buy"
                            aria-label={strings.trade.tech.buyAria(
                              strings.trade.tech.name[tech.id],
                              costLabel,
                            )}
                            disabled={!canAfford(props.stock, tech.cost)}
                            onClick={() => props.onBuyTech(tech.id)}
                          >
                            {body()}
                          </button>
                        </Show>
                      </>
                    )
                  }}
                </For>
              </div>
            </section>
          </Show>
        </div>
        </Show>
      </div>
      <button
        type="button"
        class="home_build-toolbar"
        aria-expanded={props.open}
        aria-label={
          props.reason === null ? strings.trade.aria : strings.trade.title
        }
        onClick={(event) => {
          if (props.reason !== null) {
            event.stopPropagation()
            props.onOpen(false)
            setHint(props.reason)
            return
          }
          setHint(null)
          props.onOpen(!props.open)
        }}
      >
        <Show when={props.reason === null} fallback={<IconLock size={16} />}>
          <IconCoin size={16} />
        </Show>
        <span>{strings.trade.title}</span>
      </button>
    </div>
  )
}
