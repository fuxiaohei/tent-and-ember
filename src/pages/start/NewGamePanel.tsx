/**
 * New Game 的配置区:种子行 + minimap + 地图名 + 开始按钮。
 * 状态与转移都在壳(`StartView`),这里只收发。
 */
import { Show, For, createEffect, type Component } from 'solid-js'
import { MiniMap } from '@src/pages/start/MiniMap'
import { TERRAIN_KINDS, type TerrainKind } from '@src/game/core/balance'
import { MAP_NAME_MAX, type NewGameState } from '@src/pages/start/startState'
import { strings } from '@src/strings'
import { IconHex, IconLake, IconRocks, IconWoods, type IconProps } from '@src/ui/icons'

/** 四档的专属图标 */
const TERRAIN_ICONS: Readonly<Record<TerrainKind, Component<IconProps>>> = {
  standard: IconHex,
  forest: IconWoods,
  lake: IconLake,
  stone: IconRocks,
}

export interface NewGamePanelProps {
  readonly state: NewGameState
  /** 名字为空的提示:出现时焦点送回输入框 */
  readonly nameError: boolean
  readonly onRefresh: () => void
  readonly onRename: (name: string) => void
  readonly onRandomName: () => void
  readonly onTerrain: (terrain: TerrainKind) => void
  readonly onStart: () => void
}

export function NewGamePanel(props: NewGamePanelProps) {
  let nameInput!: HTMLInputElement
  createEffect(() => {
    if (props.nameError) nameInput.focus()
  })

  return (
    <div class="start_panel">
      <div class="start_seed">
        <span class="start_seed-label">{strings.start.seed}</span>
        <span class="start_seed-value">{props.state.seed}</span>
        <button
          type="button"
          class="start_seed-refresh"
          title={strings.start.refreshHint}
          onClick={() => props.onRefresh()}
        >
          {strings.start.refresh}
        </button>
      </div>
      <div class="start_terrain" role="radiogroup" aria-label={strings.start.terrain.label}>
        <For each={TERRAIN_KINDS}>
          {(kind) => {
            const Icon = TERRAIN_ICONS[kind]
            return (
              <button
                type="button"
                role="radio"
                aria-checked={props.state.terrain === kind}
                class="start_terrain-btn"
                classList={{ 'start_terrain-btn-on': props.state.terrain === kind }}
                onClick={() => props.onTerrain(kind)}
              >
                <Icon size={16} />
                {strings.start.terrain[kind]}
              </button>
            )
          }}
        </For>
      </div>
      <div class="start_mapcard">
        <MiniMap seed={props.state.seed} terrain={props.state.terrain} full />
      </div>
      <div class="start_name-head">
        <label class="start_name-label" for="start-map-name">
          {strings.start.mapName}
        </label>
        <button
          type="button"
          class="start_name-refresh"
          title={strings.start.randomNameHint}
          onClick={() => props.onRandomName()}
        >
          {strings.start.randomName}
        </button>
      </div>
      <input
        id="start-map-name"
        ref={nameInput}
        class="start_name-input"
        classList={{ 'start_name-error': props.nameError }}
        type="text"
        maxLength={MAP_NAME_MAX}
        value={props.state.name}
        aria-invalid={props.nameError}
        onInput={(event) => props.onRename(event.currentTarget.value)}
      />
      <Show when={props.nameError}>
        <p class="start_name-hint" role="alert">
          {strings.start.nameError}
        </p>
      </Show>
      <button type="button" class="start_go" onClick={() => props.onStart()}>
        {strings.start.start}
      </button>
    </div>
  )
}
