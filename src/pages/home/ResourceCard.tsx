/**
 * 顶部居中 HUD 的资源 card：左栏资源行（AGE I/II 一行 3 个），右栏固定金币。
 * AGE III 多一行（金属 / 工具）默认折叠，右栏「更多」展开；AGE I/II 没有更多钮。
 *
 * 数字是仓储合计；趋势箭头是生产减消费的净速率方向（`core/trend.ts`），
 * 评估时刻量化到整半点（每小时 30 分，和整点扣粮错开），方向变了就翻。
 */
import { For, Show, createSignal, type JSX } from 'solid-js'
import type {
  ResourceKind,
  ResourceStock,
  ResourceTrend,
  TrendStates,
} from '@src/game/core/resources'
import {
  formatResource,
  resourceCardRowsOf,
} from '@src/game/core/resources'
import { strings } from '@src/strings'
import { IconChevron, IconTrendDown, IconTrendFlat, IconTrendUp } from '@src/ui/icons'
import { ResourceIcon } from '@src/ui/resourceIcon'

interface ResourceCardProps {
  /** 所有仓储的合计：数字显示用 */
  readonly stock: ResourceStock
  /** 每种资源的趋势方向：整点采样结算好传进来 */
  readonly trends: TrendStates
  /** 当前纪元：AGE III 多一行可折叠资源 */
  readonly age: number
}

function trendIcon(trend: ResourceTrend): JSX.Element {
  switch (trend) {
    case 'up':
      return <IconTrendUp size={14} />
    case 'down':
      return <IconTrendDown size={14} />
    case 'flat':
      return <IconTrendFlat size={14} />
  }
}

function ResourceCell(props: {
  readonly kind: ResourceKind
  readonly stock: ResourceStock
  readonly trends: TrendStates
}) {
  const name = strings.resources.name[props.kind]
  const value = (): string => formatResource(props.stock[props.kind])
  const trend = (): ResourceTrend => props.trends[props.kind]
  return (
    <span
      class="home_res-item"
      title={name}
      aria-label={strings.resources.itemAria(
        name,
        value(),
        strings.resources.trend[trend()],
      )}
    >
      <span class="home_res-icon">
        <ResourceIcon kind={props.kind} size={20} />
      </span>
      <span class="home_res-value">{value()}</span>
      <span class="home_res-trend">{trendIcon(trend())}</span>
    </span>
  )
}

function ResourceCells(props: {
  readonly kinds: readonly ResourceKind[]
  readonly stock: ResourceStock
  readonly trends: TrendStates
}) {
  return (
    <For each={props.kinds}>
      {(kind, index) => (
        <>
          {index() > 0 ? <span class="home_sep" aria-hidden="true" /> : null}
          <ResourceCell kind={kind} stock={props.stock} trends={props.trends} />
        </>
      )}
    </For>
  )
}

export function ResourceCard(props: ResourceCardProps) {
  const [open, setOpen] = createSignal(false)
  const layout = (): ReturnType<typeof resourceCardRowsOf> => resourceCardRowsOf(props.age)
  return (
    <div class="home_hub-card home_rescard" role="group" aria-label={strings.resources.label}>
      <div class="home_rescard-main">
        <For each={layout().rows}>
          {(kinds, index) => (
            <>
              {index() > 0 ? <span class="home_rescard-sep" aria-hidden="true" /> : null}
              <div class="home_rescard-row">
                <ResourceCells kinds={kinds} stock={props.stock} trends={props.trends} />
              </div>
            </>
          )}
        </For>
        <Show when={open() && layout().extra.length > 0}>
          <span class="home_rescard-sep" aria-hidden="true" />
          <div class="home_rescard-row">
            <ResourceCells kinds={layout().extra} stock={props.stock} trends={props.trends} />
          </div>
        </Show>
      </div>
      <div class="home_rescard-side">
        <ResourceCell kind="coin" stock={props.stock} trends={props.trends} />
        <Show when={layout().extra.length > 0}>
          <span class="home_rescard-sep home_rescard-side-sep" aria-hidden="true" />
          <button
            type="button"
            class="home_rescard-more"
            aria-expanded={open()}
            title={open() ? strings.resources.less : strings.resources.more}
            onClick={() => setOpen((value) => !value)}
          >
            <span
              class="home_rescard-more-caret"
              classList={{ 'home_rescard-more-caret-open': open() }}
            >
              <IconChevron size={14} />
            </span>
            {open() ? strings.resources.less : strings.resources.more}
          </button>
        </Show>
      </div>
    </div>
  )
}
