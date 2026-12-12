/**
 * 存档槽行:槽名 + 地图名 + 存档时刻,行尾动作区由调用方给。
 * 游戏内载入 modal 与启动页载入面板同用。
 */
import { Show, type JSX } from 'solid-js'
import { DAYS_PER_SEASON } from '@src/game/core/balance'
import { calendarAt, clockAt } from '@src/game/core/gameTime'
import type { GameSave, SaveSlot } from '@src/game/core/save'
import { strings } from '@src/strings'

export interface SaveSlotRowProps {
  readonly slot: SaveSlot
  readonly save: GameSave | null
  /** 行尾动作区:Load 按钮或确认条 */
  readonly children: JSX.Element
}

/** 存档时刻的读值,如 `Spring D2/5 · Y1 · 08:20` */
export function saveSlotDate(save: GameSave): string {
  const calendar = calendarAt(save.seconds)
  const clock = clockAt(save.seconds)
  return `${strings.timeline.calendarValue(
    strings.season.name[calendar.season],
    calendar.day,
    DAYS_PER_SEASON,
    calendar.year,
  )} · ${strings.timeline.clockValue(clock.hours, clock.minutes)}`
}

export function SaveSlotRow(props: SaveSlotRowProps) {
  const title = (): string =>
    props.slot === 'manual'
      ? strings.save.slotManual1
      : props.slot === 'manual2'
        ? strings.save.slotManual2
        : strings.save.slotAuto
  return (
    <div class="save_slot-row" classList={{ 'save_slot-row-empty': props.save === null }}>
      <div class="save_slot-info">
        <span class="save_slot-label">{title()}</span>
        <Show
          when={props.save !== null}
          fallback={<span class="save_slot-empty">{strings.save.empty}</span>}
        >
          <span class="save_slot-name">{props.save?.name}</span>
          <span class="save_slot-date">{props.save === null ? '' : saveSlotDate(props.save)}</span>
        </Show>
      </div>
      {props.children}
    </div>
  )
}
