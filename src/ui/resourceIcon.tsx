/**
 * 资源图标：木头 / 石头 / 鱼，地块卡的资源读数用。
 */
import type { Component } from 'solid-js'
import { Dynamic } from 'solid-js/web'
import { IconFish, IconStone, IconWood, type IconProps } from '@src/ui/icons'

/** 地块卡上会摆图标的资源种类 */
export type ResourceIconKind = 'wood' | 'stone' | 'fish'

const ICONS: Record<ResourceIconKind, Component<IconProps>> = {
  wood: IconWood,
  stone: IconStone,
  fish: IconFish,
}

export function ResourceIcon(props: {
  readonly kind: ResourceIconKind
  readonly size?: number
}) {
  return <Dynamic component={ICONS[props.kind]} size={props.size ?? 16} />
}
