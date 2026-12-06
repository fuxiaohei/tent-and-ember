/**
 * 季节下拉的选项：素材页与首页调试栏共用同一份（图标 + 文案），
 * 顺序取自 `SEASON_ORDER`。
 */
import type { Component } from 'solid-js'
import { SEASON_ORDER, type SeasonKind } from '@src/game/core/season'
import { strings } from '@src/strings'
import type { DropdownOption } from '@src/ui/Dropdown'
import { IconLeaf, IconSnow, IconSprout, IconSun, type IconProps } from '@src/ui/icons'

/** 每种季节一个图标：加季节时这里也要补 */
const SEASON_ICONS: Record<SeasonKind, Component<IconProps>> = {
  spring: IconSprout,
  summer: IconSun,
  autumn: IconLeaf,
  winter: IconSnow,
}

/** 每次调用现取文案：模块顶层读一次会钉在加载时的语种，切换后不跟着换 */
export function seasonOptions(): readonly DropdownOption<SeasonKind>[] {
  return SEASON_ORDER.map((season) => ({
    value: season,
    label: strings.season.name[season],
    icon: SEASON_ICONS[season],
  }))
}
