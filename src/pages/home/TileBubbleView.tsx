/**
 * 格子正上方的一条提示：落不下时的原因、「人口 +4」、「木头 +4」、缺粮 / 缺柴。
 * 同一时间只留一条，点一下提前收。
 */
import { Show } from 'solid-js'
import type { TileCoord } from '@src/game/core/hex/coords'
import type { ResourceKind } from '@src/game/core/resources'
import { IconAlert, IconPeople } from '@src/ui/icons'
import { ResourceIcon } from '@src/ui/resourceIcon'

/** 在某一格正上方弹一条提示；`sticky` 的不自己收 */
export type ShowBubble = (
  kind: TileBubble['kind'],
  text: string,
  aria: string,
  coord: TileCoord,
  sticky?: boolean,
  resource?: ResourceKind,
) => void

export interface TileBubble {
  readonly id: number
  /** blocked = 不能建的原因；people = 人口；gather = 采到 / 送到资源；
   *  stalled = 工地没有工人；shortage = 缺粮 / 缺柴 */
  readonly kind: 'blocked' | 'people' | 'gather' | 'stalled' | 'shortage'
  /** `gather` 那一条拉的是什么资源：决定图标 */
  readonly resource: ResourceKind
  /** 气泡里显示的文字；people 那一条是「+4」 */
  readonly text: string
  readonly coord: TileCoord
  readonly x: number
  readonly y: number
  /** 读屏名：图标加数字在屏幕阅读器里读不成句子 */
  readonly aria: string
}

export function TileBubbleView(props: {
  readonly bubble: TileBubble
  readonly onDismiss: () => void
}) {
  return (
    <button
      type="button"
      class="home_bubble"
      classList={{
        'home_bubble-people': props.bubble.kind === 'people',
        'home_bubble-wood': props.bubble.kind === 'gather',
        'home_bubble-shortage': props.bubble.kind === 'shortage',
      }}
      style={{ left: `${props.bubble.x}px`, top: `${props.bubble.y}px` }}
      role="status"
      aria-live="polite"
      aria-label={props.bubble.aria}
      onClick={props.onDismiss}
    >
      <Show
        when={
          props.bubble.kind === 'blocked' ||
          props.bubble.kind === 'stalled' ||
          props.bubble.kind === 'shortage'
        }
        fallback={
          props.bubble.kind === 'gather' ? (
            <ResourceIcon kind={props.bubble.resource} size={15} />
          ) : (
            <IconPeople size={15} />
          )
        }
      >
        <IconAlert size={15} />
      </Show>
      <span>{props.bubble.text}</span>
    </button>
  )
}
