/**
 * 时间栏下面的资源栏：木头 / 石头 / 食物 / 鱼，每段 图标 + 数值 + 趋势符号。
 *
 * 趋势按「1 游戏小时前 → 现在」的持有量判方向：仓储 + 场内 + 在途车，
 * 所以装车 / 到货这类位置变化不会误报，生产一开始就能看到上升。
 */
import type { JSX } from 'solid-js'
import type { ResourceKind, ResourceStock, ResourceTrend } from '@src/game/core/resources'
import { RESOURCE_KINDS, formatResource, trendOf } from '@src/game/core/resources'
import { strings } from '@src/strings'
import { IconTrendDown, IconTrendFlat, IconTrendUp } from '@src/ui/icons'
import { ResourceIcon } from '@src/ui/resourceIcon'

interface ResourceBarProps {
  /** 仓储里现在的存量：数字显示用 */
  readonly stock: ResourceStock
  /** 1 游戏小时前的持有合计 */
  readonly past: ResourceStock
  /** 现在的持有合计：趋势的比较对象 */
  readonly total: ResourceStock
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
  readonly total: ResourceStock
}) {
  const name = strings.resources.name[props.kind]
  const value = (): string => formatResource(props.stock[props.kind])
  const trend = (): ResourceTrend => trendOf(props.past[props.kind], props.total[props.kind])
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

export function ResourceBar(props: ResourceBarProps) {
  return (
    <div class="home_res" role="group" aria-label={strings.resources.label}>
      {RESOURCE_KINDS.map((kind, index) => (
        <>
          {index > 0 ? <span class="home_sep" aria-hidden="true" /> : null}
          <ResourceCell
            kind={kind}
            stock={props.stock}
            past={props.past}
            total={props.total}
          />
        </>
      ))}
    </div>
  )
}
