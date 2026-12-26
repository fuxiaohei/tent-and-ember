/**
 * 资源图标：木头 / 石头 / 鱼，地块卡与资源行共用同一份映射。
 */
import type { Component } from 'solid-js'
import { Dynamic } from 'solid-js/web'
import { IconFish, IconStone, IconWood, type IconProps } from '@src/ui/icons'

/** lite 里会出现的资源种类 */
export type ResourceKind = 'wood' | 'stone' | 'fish'

const ICONS: Record<ResourceKind, Component<IconProps>> = {
  wood: IconWood,
  stone: IconStone,
  fish: IconFish,
}

export function ResourceIcon(props: {
  readonly kind: ResourceKind
  readonly size?: number
}) {
  return <Dynamic component={ICONS[props.kind]} size={props.size ?? 16} />
}
