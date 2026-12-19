/**
 * minimap:某个种子的地块缩略图,每格一个 SVG 六边形,填地形基础色,
 * 地块外沿一条灰色边界线。
 * `full`:完整 2×2 图,主岛(块 0)原色 + 外沿高亮,其余块与补丁组级淡化。
 * 数据是世界生成的纯函数组合,同一个种子永远同一张图。
 */
import { For, Show, createMemo } from 'solid-js'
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
import {
  DEFAULT_MAP_SIZE,
  globalFrameOf,
  mapFrameOf,
  type MapSize,
} from '@src/game/core/hex/mapSize'
import { shapeMap, type MapShape } from '@src/game/core/hex/mapShape'
import { buildTerrain } from '@src/game/core/hex/terrainBuild'
import type { TerrainMap, TerrainTile } from '@src/game/core/hex/terrain'
import { TERRAIN_COLORS } from '@src/game/core/hex/terrainColors'
import {
  buildParcelLand,
  expansionOf,
  expansionOrder,
  parcelGeometry,
} from '@src/game/core/hex/parcels'
import { strings } from '@src/strings'

/** 取景:整帧铺满画布,六边形半宽 / 半高各留一点边 */
function viewBoxOf(frame: TileFrame): string {
  const halfWidth = Math.sqrt(3) / 2
  const width = Math.sqrt(3) * (frame.cols - 1 + 0.5) + 2 * halfWidth
  const height = 1.5 * (frame.rows - 1) + 2
  return `${-halfWidth} ${-1} ${width} ${height}`
}

/** 外沿边界:邻居不在集合内的边连成一条 path 的 `M/L` 段串;每条边只属于一格,不重不漏 */
export function outlineOf(
  frame: TileFrame,
  inside: ReadonlySet<number>,
  tiles: readonly TerrainTile[],
): string {
  let outline = ''
  for (const tile of tiles) {
    const center = tileCenter(tile.col, tile.row)
    for (let edge = 0; edge < 6; edge++) {
      const near = neighborCoord(tile.col, tile.row, edge)
      const key = inFrame(frame, near.col, near.row) ? localKey(frame, near.col, near.row) : -1
      if (inside.has(key)) continue
      const [a, b] = edgeEndpoints(edge)
      outline +=
        `M${(center.x + a.x).toFixed(3)},${(center.z + a.z).toFixed(3)}` +
        `L${(center.x + b.x).toFixed(3)},${(center.z + b.z).toFixed(3)}`
    }
  }
  return outline
}

interface MiniTile {
  readonly points: string
  readonly color: string
}

interface MiniMapData {
  readonly tiles: readonly MiniTile[]
  /** 淡化区的格(full 时非块 0 的格) */
  readonly dimTiles: readonly MiniTile[]
  /** 外沿边界:一条 path 的 `M/L` 段串 */
  readonly outline: string
  /** 焦点(块 0)外沿的高亮描边;非 full 为空 */
  readonly focusOutline: string
}

export function MiniMap(props: {
  readonly seed: number
  readonly terrain: TerrainKind
  /** 地图尺寸档，缺省 small */
  readonly size?: MapSize
  /** 展示页喂现成的 shape / terrain（如 2×2 总图）；不给就按 seed 自生成单块 */
  readonly override?: { readonly shape: MapShape; readonly terrain: TerrainMap }
  /** 完整 2×2 图:块 0 原色 + 外沿高亮,其余淡化;给了 override 时忽略 */
  readonly full?: boolean
}) {
  const size = (): MapSize => props.size ?? DEFAULT_MAP_SIZE
  const data = createMemo<MiniMapData>(() => {
    let shape: MapShape
    let terrain: TerrainMap
    let focus: ReadonlySet<number> | null = null
    if (props.override !== undefined) {
      shape = props.override.shape
      terrain = props.override.terrain
    } else if (props.full) {
      const direction = expansionOf(props.seed)
      const land = buildParcelLand({
        seed: props.seed,
        direction,
        size: size(),
        owned: [...expansionOrder(direction)],
        terrain: props.terrain,
      })
      shape = land.grid
      terrain = land.terrain
      focus = parcelGeometry(props.seed, direction, size()).bases[0]!
    } else {
      shape = shapeMap(mapFrameOf(size()), props.seed)
      terrain = buildTerrain(
        shape.frame,
        shape.inside,
        shape.seed,
        TERRAIN_PROFILES[size()][props.terrain],
      )
    }
    const tiles: MiniTile[] = []
    const dimTiles: MiniTile[] = []
    const focusTiles: TerrainTile[] = []
    for (const tile of terrain.tiles) {
      const center = tileCenter(tile.col, tile.row)
      const points = HEX_CORNERS.map(
        (corner) => `${(center.x + corner.x).toFixed(3)},${(center.z + corner.z).toFixed(3)}`,
      ).join(' ')
      const mini = { points, color: TERRAIN_COLORS[tile.terrain] }
      if (focus !== null && !focus.has(localKey(shape.frame, tile.col, tile.row))) {
        dimTiles.push(mini)
      } else {
        tiles.push(mini)
        if (focus !== null) focusTiles.push(tile)
      }
    }
    return {
      tiles,
      dimTiles,
      outline: outlineOf(shape.frame, shape.inside, terrain.tiles),
      focusOutline: focus === null ? '' : outlineOf(shape.frame, focus, focusTiles),
    }
  })

  return (
    <svg
      class="start_minimap"
      viewBox={viewBoxOf(
        props.override?.shape.frame ??
          (props.full ? globalFrameOf(size()) : mapFrameOf(size())),
      )}
      role="img"
      aria-label={strings.start.minimapAria}
    >
      <Show when={data().dimTiles.length > 0}>
        {/* 描边同色:盖住相邻六边形之间的抗锯齿细缝 */}
        <g opacity={0.3}>
          <For each={data().dimTiles}>
            {(tile) => (
              <polygon
                points={tile.points}
                fill={tile.color}
                stroke={tile.color}
                stroke-width={0.12}
              />
            )}
          </For>
        </g>
      </Show>
      <For each={data().tiles}>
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
      <Show when={data().focusOutline !== ''}>
        <path
          class="start_minimap-focus"
          d={data().focusOutline}
          fill="none"
          stroke="var(--brand-ember)"
          stroke-width={1.5}
          stroke-linecap="round"
          vector-effect="non-scaling-stroke"
        />
      </Show>
    </svg>
  )
}
