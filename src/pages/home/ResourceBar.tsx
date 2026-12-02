/**
 * 时间栏下面的资源栏：第一行木头 / 石头 / 食物 / 鱼，AGE II 后第二行木板 / 熏鱼 / 金币，
 * 每段 图标 + 数值 + 趋势符号。
 *
 * 数字是仓储合计：生产建筑场里的存量、在途车、成熟田都不算，车送到仓储才涨。
 * 趋势看的是持有量（仓储 + 生产场存量 + 未卸货车 + 种植园库存 + 成熟田未采量），
 * 所以生产一起步箭头就动，不用等车到；方向由世界在整点采样结算，进死区算平，
 * 连续两个采样同向才翻。
 */
import { For, Show, type JSX } from 'solid-js'
import type {
  ResourceKind,
  ResourceStock,
  ResourceTrend,
  TrendStates,
} from '@src/game/core/resources'
import {
  AGE2_RESOURCE_KINDS,
  BASIC_RESOURCE_KINDS,
  formatResource,
} from '@src/game/core/resources'
import { strings } from '@src/strings'
import { IconTrendDown, IconTrendFlat, IconTrendUp } from '@src/ui/icons'
import { ResourceIcon } from '@src/ui/resourceIcon'

interface ResourceBarProps {
  /** 所有仓储的合计：数字显示用 */
  readonly stock: ResourceStock
  /** 每种资源的趋势方向：整点采样结算好传进来 */
  readonly trends: TrendStates
  /** 当前纪元：AGE II 起才显示第二行 */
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
  const trend = (): ResourceTrend => props.trends[props.kind].shown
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

export function ResourceBar(props: ResourceBarProps) {
  return (
    <div class="home_res" role="group" aria-label={strings.resources.label}>
      <div class="home_res-row">
        <ResourceCells kinds={BASIC_RESOURCE_KINDS} stock={props.stock} trends={props.trends} />
      </div>
      <Show when={props.age >= 2}>
        <div class="home_res-row">
          <ResourceCells kinds={AGE2_RESOURCE_KINDS} stock={props.stock} trends={props.trends} />
        </div>
      </Show>
    </div>
  )
}
