/**
 * 资源图标：木头 / 石头 / 食物 / 鱼，资源栏、地块卡与气泡共用同一份映射。
 */
import type { Component } from 'solid-js'
import { Dynamic } from 'solid-js/web'
import type { ResourceKind } from '@src/game/core/resources'
import { IconApple, IconFish, IconStone, IconWood, type IconProps } from '@src/ui/icons'

const ICONS: Record<ResourceKind, Component<IconProps>> = {
  wood: IconWood,
  stone: IconStone,
  food: IconApple,
  fish: IconFish,
}

export function ResourceIcon(props: {
  readonly kind: ResourceKind
  readonly size?: number
}) {
  return <Dynamic component={ICONS[props.kind]} size={props.size ?? 16} />
}
