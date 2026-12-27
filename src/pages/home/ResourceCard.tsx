/**
 * 顶部居中 HUD 的库存 card：两行资源单元格（图标 + 数值），行间横线、格间竖线。
 * 第一行地上拿的（木 / 石 / 鱼 / 黏土 / 铁），第二行做出来的和钱（木板 / 布 / 金币）。
 * 格上未采的读数在地块卡，两层各记各的数。
 */
import { For } from 'solid-js'
import {
  BASIC_RESOURCE_KINDS,
  GOODS_RESOURCE_KINDS,
  RAW_RESOURCE_KINDS,
  type ResourceKind,
  type ResourceStock,
} from '@src/game/core/resources'
import { strings } from '@src/strings'
import { ResourceIcon } from '@src/ui/resourceIcon'

/** 两行的分组：采集与原料一行、成品与钱一行 */
const ROWS: readonly (readonly ResourceKind[])[] = [
  [...BASIC_RESOURCE_KINDS, ...RAW_RESOURCE_KINDS],
  GOODS_RESOURCE_KINDS,
]

interface ResourceCardProps {
  /** 镇上库存 */
  readonly stock: ResourceStock
}

function ResourceCell(props: { readonly kind: ResourceKind; readonly stock: ResourceStock }) {
  const name = strings.resources.name[props.kind]
  const value = (): string => strings.debug.countValue(props.stock[props.kind])
  return (
    <span
      class="home_res-item"
      title={name}
      aria-label={strings.tile.resourceItem(name, value())}
    >
      <span class="home_res-icon">
        <ResourceIcon kind={props.kind} size={20} />
      </span>
      <span class="home_res-value">{value()}</span>
    </span>
  )
}

function ResourceRow(props: {
  readonly kinds: readonly ResourceKind[]
  readonly stock: ResourceStock
}) {
  return (
    <div class="home_rescard-row">
      <For each={props.kinds}>
        {(kind, index) => (
          <>
            {index() > 0 ? <span class="home_sep" aria-hidden="true" /> : null}
            <ResourceCell kind={kind} stock={props.stock} />
          </>
        )}
      </For>
    </div>
  )
}

export function ResourceCard(props: ResourceCardProps) {
  return (
    <div class="home_hub-card home_rescard" role="group" aria-label={strings.resources.title}>
      <div class="home_rescard-main">
        <For each={ROWS}>
          {(kinds, index) => (
            <>
              {index() > 0 ? <span class="home_rescard-sep" aria-hidden="true" /> : null}
              <ResourceRow kinds={kinds} stock={props.stock} />
            </>
          )}
        </For>
      </div>
    </div>
  )
}
