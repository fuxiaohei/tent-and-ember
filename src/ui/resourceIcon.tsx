/**
 * 资源图标：木头 / 石头 / 食物 / 鱼 / 木板 / 熏鱼 / 黏土 / 砖 / 金属 / 工具 / 金币，
 * 资源栏、地块卡与气泡共用同一份映射。
 */
import type { Component } from 'solid-js'
import { Dynamic } from 'solid-js/web'
import type { ResourceKind } from '@src/game/core/resources'
import {
  IconApple,
  IconBrick,
  IconClay,
  IconCoin,
  IconFish,
  IconMetal,
  IconPlank,
  IconSmokedFish,
  IconStone,
  IconTools,
  IconWood,
  IconWool,
  IconCloth,
  type IconProps,
} from '@src/ui/icons'

const ICONS: Record<ResourceKind, Component<IconProps>> = {
  wood: IconWood,
  stone: IconStone,
  food: IconApple,
  fish: IconFish,
  plank: IconPlank,
  'smoked-fish': IconSmokedFish,
  coin: IconCoin,
  clay: IconClay,
  brick: IconBrick,
  metal: IconMetal,
  tools: IconTools,
  wool: IconWool,
  cloth: IconCloth,
}

export function ResourceIcon(props: {
  readonly kind: ResourceKind
  readonly size?: number
}) {
  return <Dynamic component={ICONS[props.kind]} size={props.size ?? 16} />
}
