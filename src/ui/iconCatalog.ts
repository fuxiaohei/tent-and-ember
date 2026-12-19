/**
 * 图标分桶：素材页 Icons 分类下按用途分四档 —— 一般的界面图标、资源图标、建筑图标（各座建筑与
 * 工地阶段）、科技卡图标。
 *
 * 表里写的是 `ui/icons.tsx` 的导出名去掉 `Icon` 前缀；每个导出要正好落在一档里，
 * `test/ui/iconCatalog.test.ts` 守这条。
 */
import type { Component } from 'solid-js'
import * as iconModules from './icons'
import type { IconProps } from './icons'

export type IconGroupId = 'general' | 'resources' | 'buildings' | 'tech'

export interface IconEntry {
  readonly name: string
  readonly Icon: Component<IconProps>
}

/** 侧栏里四档从上到下的顺序 */
export const ICON_GROUP_IDS: readonly IconGroupId[] = [
  'general',
  'resources',
  'buildings',
  'tech',
]

/** 每档有哪些图标，按字母排 */
const ICON_NAMES: Readonly<Record<IconGroupId, readonly string[]>> = {
  general: [
    'Alert',
    'ArrowLeft',
    'Basket',
    'Berry',
    'Camera',
    'Check',
    'Chevron',
    'Chronicle',
    'Clock',
    'Cloud',
    'CloudOff',
    'Drawcall',
    'Expand',
    'Experience',
    'Fps',
    'Github',
    'Globe',
    'Hex',
    'Lake',
    'Layers',
    'Leaf',
    'Load',
    'Lock',
    'Map',
    'Max',
    'Menu',
    'Moon',
    'Music',
    'MusicOff',
    'Pan',
    'Pause',
    'PauseMark',
    'People',
    'Play',
    'Rain',
    'Reset',
    'Restart',
    'Rocks',
    'Rotate',
    'Save',
    'Seed',
    'Settings',
    'Shrink',
    'Snow',
    'Sound',
    'SoundOff',
    'Sprout',
    'Sun',
    'Sunrise',
    'SunriseOff',
    'Sunset',
    'Tree',
    'TrendDown',
    'TrendFlat',
    'TrendUp',
    'Triangles',
    'Wish',
    'Woods',
    'Work',
    'X',
  ],
  resources: ['Alcohol', 'Apple', 'Brick', 'Cabbage', 'Clay', 'Cloth', 'Coin', 'Fish', 'IronOre', 'Metal', 'Plank', 'SmokedFish', 'Stone', 'Tools', 'Wheat', 'Wood', 'Wool'],
  buildings: ['Hammer', 'Stake', 'Tent'],
  tech: ['Brewing', 'BrickKiln', 'CabbageHead', 'Corn', 'Land', 'Machinery', 'Sapling', 'StonePit', 'StoneResidence', 'StoneRoad', 'Tax', 'ToolForge', 'WheatEar'],
}

const COMPONENTS = iconModules as unknown as Readonly<Record<string, Component<IconProps>>>

function entriesOf(group: IconGroupId): IconEntry[] {
  return ICON_NAMES[group].map((name) => ({ name, Icon: COMPONENTS[`Icon${name}`]! }))
}

/** 每档的图标条目：名字与组件一起给出去 */
export const ICON_ENTRIES: Readonly<Record<IconGroupId, readonly IconEntry[]>> = {
  general: entriesOf('general'),
  resources: entriesOf('resources'),
  buildings: entriesOf('buildings'),
  tech: entriesOf('tech'),
}
