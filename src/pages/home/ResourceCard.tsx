/**
 * 顶部居中 HUD 的资源 card：默认按 AGE II 两行展示（AGE I / II 不区分），
 * 每段 图标 + 数值 + 趋势符号。`resourceRowsOf` 到了 AGE III 再换三行。
 *
 * 数字是仓储合计；趋势箭头是生产减消费的净速率方向（`core/trend.ts`），
 * 评估时刻量化到整半点（每小时 30 分，和整点扣粮错开），方向变了就翻。
 */
import { For, type JSX } from 'solid-js'
import type {
  ResourceKind,
  ResourceStock,
  ResourceTrend,
  TrendStates,
} from '@src/game/core/resources'
import {
  formatResource,
  resourceRowsOf,
} from '@src/game/core/resources'
import { strings } from '@src/strings'
import { IconTrendDown, IconTrendFlat, IconTrendUp } from '@src/ui/icons'
import { ResourceIcon } from '@src/ui/resourceIcon'

interface ResourceCardProps {
  /** 所有仓储的合计：数字显示用 */
  readonly stock: ResourceStock
  /** 每种资源的趋势方向：整点采样结算好传进来 */
  readonly trends: TrendStates
  /** 当前纪元：AGE III 起换成三行 */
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
  const rows = (): readonly (readonly ResourceKind[])[] => resourceRowsOf(props.age)
  return (
    <div class="home_hub-card home_rescard" role="group" aria-label={strings.resources.label}>
      <For each={rows()}>
        {(kinds, index) => (
          <>
            {index() > 0 ? <span class="home_rescard-sep" aria-hidden="true" /> : null}
            <div class="home_rescard-row">
              <ResourceCells kinds={kinds} stock={props.stock} trends={props.trends} />
            </div>
          </>
        )}
      </For>
    </div>
  )
}
