/**
 * Trade 按钮与 Trade Dock：AGE II 才出现（Build 右侧），默认锁着 —— 点了给一句缺什么的提示；
 * 商队驻扎时解锁（与金币 bubble 同一段），点开面板分「卖出 / 买入」两页，各按整步选资源、一次确认。
 * 买入整单放不下就拒绝下单并提示「仓库满了」。卖单下方是科技区，3 个栏位从当前纪元
 * 没买的卡里随机抽；AGE III 那批只展示，点「购买」给「科技开发中」。
 */
import { For, Show, createEffect, createSignal, onCleanup, type Component } from 'solid-js'
import {
  CORN_MULTIPLIER,
  TAX_COINS_PER_GROUP,
  TAX_PEOPLE_PER_GROUP,
  techCardSlots,
  type TechCard,
  type TechId,
} from '@src/game/core/balance'
import {
  canAfford,
  formatResource,
  type ResourceKind,
  type ResourceStock,
} from '@src/game/core/resources'
import type {
  BuyOfferView,
  OrderView,
  TechView,
  TradeOfferView,
  TradeRequest,
} from '@src/game/driver'
import { strings } from '@src/strings'
import {
  IconBrickKiln,
  IconCabbageHead,
  IconCoin,
  IconCorn,
  IconLand,
  IconLock,
  IconSapling,
  IconStonePit,
  IconStoneResidence,
  IconTax,
  IconToolForge,
  IconWheatEar,
  type IconProps,
} from '@src/ui/icons'
import { ResourceIcon } from '@src/ui/resourceIcon'

/** 科技卡的图标：id 漏一个由类型检查报错 */
const TECH_ICONS: Record<TechId, Component<IconProps>> = {
  'tree-planting': IconSapling,
  corn: IconCorn,
  tax: IconTax,
  CabbageHead: IconCabbageHead,
  WheatEar: IconWheatEar,
  'stone-residence': IconStoneResidence,
  bricks: IconBrickKiln,
  StonePit: IconStonePit,
  ToolForge: IconToolForge,
  land1: IconLand,
}

/** 玉米卡的产量加成：比莓果多几成，从数值表的倍率算 */
const CORN_PERCENT = Math.round((CORN_MULTIPLIER - 1) * 100)

/** 科技卡的一句话：带数字的两张（Corn / Taxation）从数值表插值 */
function blurbOf(tech: TechCard): string {
  if (tech.id === 'corn') return strings.trade.tech.cornBlurb(CORN_PERCENT)
  if (tech.id === 'tax') {
    return strings.trade.tech.taxBlurb(TAX_PEOPLE_PER_GROUP, TAX_COINS_PER_GROUP)
  }
  return strings.trade.tech.blurb[tech.id]
}

export interface TradeDockProps {
  /** 当前纪元：3 起科技区只展示 AGE III 那批 */
  readonly age: number
  /** 锁因：`null` = 解锁 */
  readonly reason: 'no-market' | 'no-caravan' | null
  /** 本次来访的可卖清单 */
  readonly offer: readonly TradeOfferView[]
  /** 本次来访的订单：哪几种货、一口价多少，两页共用一块 */
  readonly orders: readonly OrderView[]
  /** 买入页的四行：价 = 卖价上限 × 2 + 1 */
  readonly buy: readonly BuyOfferView[]
  /** 全城仓储空位：买入整单放不下就拒绝下单 */
  readonly freeSpace: number
  /** 赶集日：卖单已按加价算，面板挂「赶集」标 */
  readonly marketDay: boolean
  /** 各行的当前库存 */
  readonly stock: ResourceStock
  /** dock 开没开：与 Build 菜单互斥，同一时刻只开一个（状态归 `HomeView`） */
  readonly open: boolean
  /** Trade Dock 下方的科技：买下的卡移除，没有卡剩下才整区收起 */
  readonly tech: TechView
  readonly onOpen: (open: boolean) => void
  readonly onTrade: (request: TradeRequest) => void
  readonly onBuy: (request: TradeRequest) => void
  readonly onDeliverOrder: (index: number) => void
  readonly onBuyTech: (tech: TechId) => void
}

export function TradeDock(props: TradeDockProps) {
  /** 提示：锁着缺什么 / 买入放不下 */
  const [hint, setHint] = createSignal<'no-market' | 'no-caravan' | 'full' | 'dev' | null>(null)
  /** 当前页签 */
  const [page, setPage] = createSignal<'sell' | 'buy'>('sell')
  /** 卖出页整单的选择：每种资源几个整步 */
  const [lots, setLots] = createSignal<Readonly<Partial<Record<ResourceKind, number>>>>({})
  /** 买入页整单的选择：每种资源几个整步 */
  const [buyLots, setBuyLots] = createSignal<Readonly<Partial<Record<ResourceKind, number>>>>({})

  // 商队走了 / 状态变了：收起 dock、清空选择，提示也跟着收
  createEffect(() => {
    const reason = props.reason
    setHint(null)
    if (reason !== null) {
      if (props.open) props.onOpen(false)
      setLots({})
      setBuyLots({})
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
    if (!props.open) {
      setLots({})
      setBuyLots({})
    }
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

  /** 买下的卡不再进池；没有卡剩下才整块收起。池内容（纪元 + 未买清单）变了才重抽，读视图对象变了不抽 */
  let drawnKey = ''
  let drawn: readonly TechCard[] = []
  const shownTechs = (): readonly TechCard[] => {
    const key = `${props.age}:${props.tech.owned.join(',')}`
    if (key !== drawnKey) {
      drawnKey = key
      drawn = techCardSlots(props.age, props.tech.owned)
    }
    return drawn
  }

  /** 提示的一句文案：缺什么 / 放不下 */
  const hintText = (): string =>
    hint() === 'dev'
      ? strings.trade.tech.dev
      : hint() === 'full'
        ? strings.trade.buyFull
        : hint() === 'no-market'
          ? strings.trade.locked.noMarket
          : strings.trade.locked.noCaravan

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

  const buyCountOf = (kind: ResourceKind): number => buyLots()[kind] ?? 0
  const setBuyCount = (kind: ResourceKind, count: number): void => {
    setBuyLots((prev) => ({ ...prev, [kind]: count }))
  }

  /** 买入整单要付的金币 */
  const buyTotal = (): number =>
    props.buy.reduce((sum, row) => sum + buyCountOf(row.kind) * row.price, 0)

  /** 买入整单要收的货量：放不放得下按它判 */
  const buyUnits = (): number =>
    props.buy.reduce((sum, row) => sum + buyCountOf(row.kind) * row.lot, 0)

  /** 买入确认：放不下整单拒绝下单并提示；点击别冒泡到文档把提示立刻收掉 */
  const confirmBuy = (event: MouseEvent): void => {
    event.stopPropagation()
    if (buyTotal() === 0 || buyTotal() > props.stock.coin) return
    if (buyUnits() > props.freeSpace) {
      setHint('full')
      return
    }
    props.onBuy({ lots: buyLots() })
    setBuyLots({})
  }

  return (
    <div class="home_build home_trade-block">
      <div class="home_build-popups">
        <Show when={hint() !== null}>
          <span class="home_build-hint">{hintText()}</span>
        </Show>
        <Show when={props.open}>
        <div class="home_trade-menu" role="group" aria-label={strings.trade.title}>
          <div class="home_build-tabs" role="tablist" aria-label={strings.trade.title}>
            <button
              type="button"
              role="tab"
              class="home_build-tab"
              aria-selected={page() === 'sell'}
              onClick={() => setPage('sell')}
            >
              {strings.trade.sell}
            </button>
            <button
              type="button"
              role="tab"
              class="home_build-tab"
              aria-selected={page() === 'buy'}
              onClick={() => setPage('buy')}
            >
              {strings.trade.buy}
            </button>
          </div>
          <Show when={page() === 'sell'}>
          <div class="home_trade-page" role="tabpanel" aria-label={strings.trade.sell}>
          <Show when={props.marketDay}>
            <span class="home_trade-market">{strings.festival.market}</span>
          </Show>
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
                <span class="home_trade-delta">
                  <Show when={countOf(row.kind) > 0}>
                    <span class="home_trade-delta-count">
                      <ResourceIcon kind={row.kind} size={16} />−{countOf(row.kind) * row.lot}
                    </span>
                    <span class="home_trade-gain">
                      <IconCoin size={16} />+{countOf(row.kind) * row.price}
                    </span>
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
              {strings.trade.sell}
            </button>
          </div>
          </div>
          </Show>
          <Show when={page() === 'buy'}>
          <div class="home_trade-page" role="tabpanel" aria-label={strings.trade.buy}>
            <For each={props.buy}>
              {(row) => (
                <div class="home_trade-item">
                  <ResourceIcon kind={row.kind} size={16} />
                  <span class="home_trade-name">{strings.resources.name[row.kind]}</span>
                  <span class="home_trade-stock">{formatResource(props.stock[row.kind])}</span>
                  <span class="home_trade-step">
                    <button
                      type="button"
                      aria-label={strings.trade.remove}
                      disabled={buyCountOf(row.kind) === 0}
                      onClick={() => setBuyCount(row.kind, buyCountOf(row.kind) - 1)}
                    >
                      −
                    </button>
                    <span class="home_trade-count">{buyCountOf(row.kind)}</span>
                    <button
                      type="button"
                      aria-label={strings.trade.add}
                      disabled={buyTotal() + row.price > props.stock.coin}
                      onClick={() => setBuyCount(row.kind, buyCountOf(row.kind) + 1)}
                    >
                      +
                    </button>
                  </span>
                  <span class="home_trade-rate">{strings.trade.rate(row.lot, row.price)}</span>
                  <span class="home_trade-delta">
                    <Show when={buyCountOf(row.kind) > 0}>
                      <span class="home_trade-delta-count">
                        <ResourceIcon kind={row.kind} size={16} />+{buyCountOf(row.kind) * row.lot}
                      </span>
                      <span class="home_trade-gain">
                        <IconCoin size={16} />−{buyCountOf(row.kind) * row.price}
                      </span>
                    </Show>
                  </span>
                </div>
              )}
            </For>
            <div class="home_trade-total">
              <span class="home_trade-gain">
                <Show when={buyTotal() > 0}>
                  <IconCoin size={16} />
                  {strings.trade.buyTotal(buyTotal())}
                </Show>
              </span>
              <button
                type="button"
                class="home_trade-confirm"
                disabled={buyTotal() === 0 || buyTotal() > props.stock.coin}
                onClick={confirmBuy}
              >
                {strings.trade.buy}
              </button>
            </div>
          </div>
          </Show>
          <Show when={props.orders.length > 0}>
            <section class="home_trade-orders" aria-label={strings.trade.order.label}>
              <div class="home_trade-orders-head" aria-hidden="true">
                <span>{strings.trade.order.label}</span>
                <span class="home_trade-orders-rule" />
              </div>
              <For each={props.orders}>
                {(order, index) => (
                  <div class="home_trade-order">
                    <span class="home_trade-order-chips">
                      <For each={order.items}>
                        {(item) => (
                          <span class="home_trade-order-chip">
                            <ResourceIcon kind={item.kind} size={16} />
                            {strings.trade.order.item(
                              strings.resources.name[item.kind],
                              item.units,
                            )}
                          </span>
                        )}
                      </For>
                    </span>
                    <span class="home_trade-order-price">
                      <IconCoin size={16} />
                      {order.coins}
                    </span>
                    <button
                      type="button"
                      class="home_trade-order-submit"
                      disabled={
                        order.done ||
                        !order.items.every((item) => props.stock[item.kind] >= item.units)
                      }
                      onClick={() => props.onDeliverOrder(index())}
                    >
                      {order.done ? strings.trade.order.done : strings.trade.order.submit}
                    </button>
                  </div>
                )}
              </For>
            </section>
          </Show>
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
                    // land1（拓土）是 AGE III 里唯一真买的；其余卡只展示
                    const buyable = tech.id === 'land1' || props.age < 3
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
                          <span class="home_trade-tech-buy-label">{strings.trade.tech.buy}</span>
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
                        <button
                          type="button"
                          class="home_trade-tech-item home_trade-tech-buy"
                          aria-label={strings.trade.tech.buyAria(
                            strings.trade.tech.name[tech.id],
                            costLabel,
                          )}
                          disabled={buyable && !canAfford(props.stock, tech.cost)}
                          onClick={(event) => {
                            if (!buyable) {
                              // AGE III 只展示；别冒泡到文档把提示立刻收掉
                              event.stopPropagation()
                              setHint('dev')
                              return
                            }
                            props.onBuyTech(tech.id)
                          }}
                        >
                          {body()}
                        </button>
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
