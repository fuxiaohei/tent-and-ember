/**
 * minimap:某个种子的地块缩略图,每格一个 SVG 六边形,填地形基础色,
 * 地块外沿一条灰色边界线。
 * 数据是世界生成的纯函数组合,同一个种子永远同一张图。
 */
import { For, createMemo } from 'solid-js'
import {
  HEX_CORNERS,
  edgeEndpoints,
  inFrame,
  localKey,
  neighborCoord,
  tileCenter,
  type TileFrame,
} from '@src/game/core/hex/coords'
import { TERRAIN_PROFILES, type TerrainKind } from '@src/game/core/balance'
import { GRID_FRAME } from '@src/game/core/hex/grid'
import { shapeMap, type MapShape } from '@src/game/core/hex/mapShape'
import { buildTerrain } from '@src/game/core/hex/terrainBuild'
import type { TerrainMap } from '@src/game/core/hex/terrain'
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

interface MiniMapData {
  readonly tiles: readonly MiniTile[]
  /** 外沿边界:一条 path 的 `M/L` 段串 */
  readonly outline: string
}

export function MiniMap(props: {
  readonly seed: number
  readonly terrain: TerrainKind
  /** 展示页喂现成的 shape / terrain（如 2×2 总图）；不给就按 seed 自生成单块 */
  readonly override?: { readonly shape: MapShape; readonly terrain: TerrainMap }
}) {
  const data = createMemo<MiniMapData>(() => {
    const shape = props.override?.shape ?? shapeMap(GRID_FRAME, props.seed)
    const terrain =
      props.override?.terrain ??
      buildTerrain(shape.frame, shape.inside, shape.seed, TERRAIN_PROFILES[props.terrain])
    const tiles = terrain.tiles.map((tile) => {
      const center = tileCenter(tile.col, tile.row)
      const points = HEX_CORNERS.map(
        (corner) => `${(center.x + corner.x).toFixed(3)},${(center.z + corner.z).toFixed(3)}`,
      ).join(' ')
      return { points, color: TERRAIN_COLORS[tile.terrain] }
    })
    // 边界:邻居不在地块内的边就是外沿;每条边只属于一块地,不重不漏
    let outline = ''
    for (const tile of terrain.tiles) {
      const center = tileCenter(tile.col, tile.row)
      for (let edge = 0; edge < 6; edge++) {
        const near = neighborCoord(tile.col, tile.row, edge)
        const key = inFrame(shape.frame, near.col, near.row)
          ? localKey(shape.frame, near.col, near.row)
          : -1
        if (shape.inside.has(key)) continue
        const [a, b] = edgeEndpoints(edge)
        outline +=
          `M${(center.x + a.x).toFixed(3)},${(center.z + a.z).toFixed(3)}` +
          `L${(center.x + b.x).toFixed(3)},${(center.z + b.z).toFixed(3)}`
      }
    }
    return { tiles, outline }
  })

  return (
    <svg
      class="start_minimap"
      viewBox={viewBoxOf(props.override?.shape.frame ?? GRID_FRAME)}
      role="img"
      aria-label={strings.start.minimapAria}
    >
      <For each={data().tiles}>
        {/* 描边同色:盖住相邻六边形之间的抗锯齿细缝 */}
        {(tile) => (
          <polygon points={tile.points} fill={tile.color} stroke={tile.color} stroke-width={0.12} />
        )}
      </For>
      <path
        class="start_minimap-edge"
        d={data().outline}
        fill="none"
        stroke="#a1a1aa"
        stroke-width={1}
        stroke-linecap="round"
        vector-effect="non-scaling-stroke"
      />
    </svg>
  )
}
