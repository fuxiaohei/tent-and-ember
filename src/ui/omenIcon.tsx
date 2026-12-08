/**
 * 年景图标：贴着年景的天气劲儿取一枚 —— 雪（倒春寒 / 严冬）、鱼（鱼汛）、日（鱼荒 / 暖冬）、雨（秋雨）。
 */
import type { Component } from 'solid-js'
import { Dynamic } from 'solid-js/web'
import type { Omen } from '@src/game/core/omen'
import { IconFish, IconRain, IconSnow, IconSun, type IconProps } from '@src/ui/icons'

const ICONS: Record<Omen, Component<IconProps>> = {
  'cold-spring': IconSnow,
  'fish-boom': IconFish,
  'fish-famine': IconSun,
  'autumn-rain': IconRain,
  'warm-winter': IconSun,
  'harsh-winter': IconSnow,
}

export function OmenIcon(props: {
  readonly id: Omen
  readonly size?: number
}) {
  return <Dynamic component={ICONS[props.id]} size={props.size ?? 16} />
}
