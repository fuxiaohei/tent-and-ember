/**
 * 右下角地块信息卡：坐标 + 地形。
 *
 * 只读卡片：点击它不会落到下面的地图上，选中状态保持不变。
 */
import type { TileCoord } from '@src/game/core/hex/coords'
import type { Terrain } from '@src/game/core/hex/terrain'
import { strings } from '@src/strings'

interface TileInfoProps {
  readonly coord: TileCoord
  readonly terrain: Terrain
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
    </div>
  )
}
