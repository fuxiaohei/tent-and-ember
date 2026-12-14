/**
 * 作物下拉：种植园能种哪几种，标签查 `strings.tile.cropType`，图标在这里配。
 */
import type { Component } from 'solid-js'
import type { CropId } from '@src/game/core/hex/specimens'
import { strings } from '@src/strings'
import { Dropdown, type DropdownOption } from '@src/ui/Dropdown'
import { IconBerry, IconCabbage, IconCorn, IconWheat, type IconProps } from '@src/ui/icons'

/** 每种作物一个图标：加作物时这里也要补 */
const CROP_ICONS = {
  berry: IconBerry,
  corn: IconCorn,
  cabbage: IconCabbage,
  wheat: IconWheat,
} satisfies Record<CropId, Component<IconProps>>

export interface CropSelectProps {
  /** 这座种植园能选的作物 */
  readonly choices: readonly CropId[]
  readonly value: CropId
  readonly onChange: (crop: CropId) => void
}

export function CropSelect(props: CropSelectProps) {
  const options = (): readonly DropdownOption<CropId>[] =>
    props.choices.map((value) => ({
      value,
      label: strings.tile.cropType[value],
      icon: CROP_ICONS[value],
    }))
  return (
    <Dropdown
      class="dropdown-up"
      options={options()}
      value={props.value}
      label={strings.tile.crop}
      onChange={props.onChange}
    />
  )
}
