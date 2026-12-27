/**
 * 顶部居中 HUD 的库存 card：三行 8 种资源的镇上存量。
 * 格上未采的读数在地块卡，两层各记各的数。
 */
import type { JSX } from 'solid-js'
import {
  BASIC_RESOURCE_KINDS,
  GOODS_RESOURCE_KINDS,
  RAW_RESOURCE_KINDS,
  type ResourceKind,
  type ResourceStock,
} from '@src/game/core/resources'
import { strings } from '@src/strings'

interface ResourceCardProps {
  /** 镇上库存 */
  readonly stock: ResourceStock
}

export function ResourceCard(props: ResourceCardProps) {
  const item = (kind: ResourceKind): JSX.Element => (
    <span class="home_hub-stat">
      <span class="home_rescard-name">{strings.resources.name[kind]}</span>
      <span class="home_hub-value">{strings.debug.countValue(props.stock[kind])}</span>
    </span>
  )
  return (
    <div class="home_hub-card home_rescard" role="group" aria-label={strings.resources.title}>
      <div class="home_rescard-row">{BASIC_RESOURCE_KINDS.map(item)}</div>
      <div class="home_rescard-row">{GOODS_RESOURCE_KINDS.map(item)}</div>
      <div class="home_rescard-row">{RAW_RESOURCE_KINDS.map(item)}</div>
    </div>
  )
}
