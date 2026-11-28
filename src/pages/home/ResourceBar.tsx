/**
 * 时间栏下面的资源栏：木头 / 石头 / 食物 / 鱼，每段 图标 + 数值 + 趋势符号。
 *
 * 趋势按「1 游戏小时前 → 现在」判方向；资源还没有实际变化，两份传同一个值就是全平。
 */
import type { JSX } from 'solid-js'
import type { ResourceKind, ResourceStock, ResourceTrend } from '@src/game/core/resources'
import { RESOURCE_KINDS, formatResource, trendOf } from '@src/game/core/resources'
import { strings } from '@src/strings'
import {
  IconApple,
  IconFish,
  IconStone,
  IconTrendDown,
  IconTrendFlat,
  IconTrendUp,
  IconWood,
} from '@src/ui/icons'

interface ResourceBarProps {
  /** 现在的存量 */
  readonly stock: ResourceStock
  /** 1 游戏小时前的存量；资源还没开始变，与 stock 是同一份 */
  readonly past: ResourceStock
}

function kindIcon(kind: ResourceKind): JSX.Element {
  switch (kind) {
    case 'wood':
      return <IconWood size={20} />
    case 'stone':
      return <IconStone size={20} />
    case 'food':
      return <IconApple size={20} />
    case 'fish':
      return <IconFish size={20} />
  }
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
  readonly past: ResourceStock
}) {
  const name = strings.resources.name[props.kind]
  const value = (): string => formatResource(props.stock[props.kind])
  const trend = (): ResourceTrend => trendOf(props.past[props.kind], props.stock[props.kind])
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
      <span class="home_res-icon">{kindIcon(props.kind)}</span>
      <span class="home_res-value">{value()}</span>
      <span class="home_res-trend">{trendIcon(trend())}</span>
    </span>
  )
}

export function ResourceBar(props: ResourceBarProps) {
  return (
    <div class="home_res" role="group" aria-label={strings.resources.label}>
      {RESOURCE_KINDS.map((kind, index) => (
        <>
          {index > 0 ? <span class="home_sep" aria-hidden="true" /> : null}
          <ResourceCell kind={kind} stock={props.stock} past={props.past} />
        </>
      ))}
    </div>
  )
}
