/**
 * 场地头顶的小图标：满仓 / 暂停 / 采空 / 商队可交易 / 有人想走 / 有愿望 / 门外来客。
 * 位置由 HomeView 每帧按格子重投影后传进来。
 */
import { Index } from 'solid-js'
import type { TileCoord } from '@src/game/core/hex/coords'
import type { ResourceKind } from '@src/game/core/resources'
import { strings } from '@src/strings'
import { IconAlert, IconArrowLeft, IconCoin, IconPauseMark, IconWish } from '@src/ui/icons'
import { ResourceIcon } from '@src/ui/resourceIcon'

export type HeadMarker = {
  readonly coord: TileCoord
  readonly x: number
  readonly y: number
} & (
  | { readonly kind: 'full' | 'paused' | 'trade' | 'leaving' | 'wish' | 'guest' }
  /** 采空：缺的是哪种资源，决定图标与读屏名 */
  | { readonly kind: 'depleted'; readonly resource: ResourceKind }
)

/** 头顶小图标的图形 */
function headMarkerIcon(marker: HeadMarker) {
  if (marker.kind === 'trade') return <IconCoin size={15} />
  if (marker.kind === 'paused') return <IconPauseMark size={15} />
  if (marker.kind === 'leaving') return <IconArrowLeft size={15} />
  if (marker.kind === 'wish') return <IconWish size={15} />
  if (marker.kind === 'guest') return <IconWish size={15} />
  if (marker.kind === 'depleted') return <ResourceIcon kind={marker.resource} size={14} />
  return <IconAlert size={15} />
}

/** 头顶小图标的读屏名 */
function headMarkerAria(marker: HeadMarker): string {
  if (marker.kind === 'trade') return strings.trade.aria
  if (marker.kind === 'paused') return strings.build.pausedAria
  if (marker.kind === 'leaving') return strings.mood.leavingAria
  if (marker.kind === 'wish') return strings.petition.bubbleAria
  if (marker.kind === 'guest') return strings.guests.bubbleAria
  if (marker.kind === 'depleted') return strings.harvest.depletedAria
  return strings.harvest.fullAria
}

export function HeadMarkers(props: { readonly markers: readonly HeadMarker[] }) {
  return (
    <Index each={props.markers}>
      {(marker) => (
        <span
          class="home_full"
          classList={{
            home_trade: marker().kind === 'trade',
            'home_full-paused': marker().kind === 'paused',
            'home_full-depleted': marker().kind === 'depleted',
          }}
          style={{ left: `${marker().x}px`, top: `${marker().y}px` }}
          role="img"
          aria-label={headMarkerAria(marker())}
        >
          {headMarkerIcon(marker())}
        </span>
      )}
    </Index>
  )
}
