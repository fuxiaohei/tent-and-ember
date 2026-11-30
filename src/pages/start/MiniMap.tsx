/**
 * minimap:某个种子的地块缩略图,每格一个 SVG 六边形,填地形基础色。
 * 数据是世界生成的纯函数组合,同一个种子永远同一张图。
 */
import { For, createMemo } from 'solid-js'
import { HEX_CORNERS, tileCenter, type TileFrame } from '@src/game/core/hex/coords'
import { GRID_FRAME } from '@src/game/core/hex/grid'
import { shapeMap } from '@src/game/core/hex/mapShape'
import { buildTerrain } from '@src/game/core/hex/terrainBuild'
import { TERRAIN_COLORS } from '@src/game/core/hex/terrainColors'
import { strings } from '@src/strings'

/** 取景:整帧铺满画布,六边形半宽 / 半高各留一点边 */
function viewBoxOf(frame: TileFrame): string {
  const halfWidth = Math.sqrt(3) / 2
  const width = Math.sqrt(3) * (frame.cols - 1 + 0.5) + 2 * halfWidth
  const height = 1.5 * (frame.rows - 1) + 2
  return `${-halfWidth} ${-1} ${width} ${height}`
}

interface MiniTile {
  readonly points: string
  readonly color: string
}

export function MiniMap(props: { readonly seed: number }) {
  const tiles = createMemo<readonly MiniTile[]>(() => {
    const shape = shapeMap(GRID_FRAME, props.seed)
    const terrain = buildTerrain(shape.frame, shape.inside, shape.seed)
    return terrain.tiles.map((tile) => {
      const center = tileCenter(tile.col, tile.row)
      const points = HEX_CORNERS.map(
        (corner) => `${(center.x + corner.x).toFixed(3)},${(center.z + corner.z).toFixed(3)}`,
      ).join(' ')
      return { points, color: TERRAIN_COLORS[tile.terrain] }
    })
  })

  return (
    <svg
      class="start_minimap"
      viewBox={viewBoxOf(GRID_FRAME)}
      role="img"
      aria-label={strings.start.minimapAria}
    >
      <For each={tiles()}>
        {/* 描边同色:盖住相邻六边形之间的抗锯齿细缝 */}
        {(tile) => (
          <polygon points={tile.points} fill={tile.color} stroke={tile.color} stroke-width={0.12} />
        )}
      </For>
    </svg>
  )
}
