/**
 * 资源图标：8 种资源的彩色小图标，库存卡与地块卡共用同一份映射。
 */
import type { Component } from 'solid-js'
import { Dynamic } from 'solid-js/web'
import type { ResourceKind } from '@src/game/core/resources'
import {
  IconClay,
  IconCloth,
  IconCoin,
  IconFish,
  IconMetal,
  IconPlank,
  IconStone,
  IconWood,
  type IconProps,
} from '@src/ui/icons'

const ICONS: Record<ResourceKind, Component<IconProps>> = {
  wood: IconWood,
  stone: IconStone,
  fish: IconFish,
  plank: IconPlank,
  cloth: IconCloth,
  coin: IconCoin,
  clay: IconClay,
  iron: IconMetal,
}

export function ResourceIcon(props: {
  readonly kind: ResourceKind
  readonly size?: number
}) {
  return <Dynamic component={ICONS[props.kind]} size={props.size ?? 16} />
}
