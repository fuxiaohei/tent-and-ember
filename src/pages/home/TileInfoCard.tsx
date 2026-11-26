/**
 * 右下角地块信息卡：坐标 + 地形 / 地面元素。
 *
 * 只读卡片：点击它不会落到下面的地图上，选中状态保持不变。
 */
import { Show } from 'solid-js'
import type { TileCoord } from '@src/game/core/hex/coords'
import type { Terrain } from '@src/game/core/hex/terrain'
import type { GroundElement } from '@src/game/core/hex/tiles'
import { strings } from '@src/strings'

interface TileInfoProps {
  readonly coord: TileCoord
  readonly terrain: Terrain
  readonly element?: GroundElement
}

export function TileInfoCard(props: TileInfoProps) {
  return (
    <div class="home_tile" role="status">
      <div class="home_tile-title">
        <span>{strings.tile.label}</span>
        <span>
          <span class="home_tile-coord">{props.coord.col}</span>
          <span class="home_tile-sep">{strings.tile.separator}</span>
          <span class="home_tile-coord">{props.coord.row}</span>
        </span>
      </div>
      <div class="home_tile-row">
        <span class="home_tile-key">{strings.tile.terrain}</span>
        <span class="home_tile-value">{strings.tile.terrainName[props.terrain]}</span>
      </div>
      <Show when={props.element}>
        {(element) => (
          <div class="home_tile-row">
            <span class="home_tile-key">{strings.tile.element}</span>
            <span class="home_tile-value">{strings.tile.elementName[element()]}</span>
          </div>
        )}
      </Show>
    </div>
  )
}
