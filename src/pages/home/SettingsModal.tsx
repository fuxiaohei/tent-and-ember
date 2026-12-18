/** 设置 modal：按保存游戏 / 声音 / 开发者模式分组；开着时游戏暂停 */
import { For, Show, onCleanup, onMount, type Component, type JSX } from 'solid-js'
import type { SeasonKind } from '@src/game/core/season'
import type { Weather } from '@src/game/core/weather'
import { WeatherSelect } from '@src/pages/home/WeatherSelect'
import { strings } from '@src/strings'
import { Dropdown } from '@src/ui/Dropdown'
import { LangSelect } from '@src/ui/LangSelect'
import {
  IconAlert,
  IconCheck,
  IconClock,
  IconCloud,
  IconFps,
  IconGlobe,
  IconLeaf,
  IconLoad,
  IconMax,
  IconMusic,
  IconMusicOff,
  IconPan,
  IconRestart,
  IconSave,
  IconSound,
  IconSoundOff,
  IconSunrise,
  IconSprout,
  IconX,
  type IconProps,
} from '@src/ui/icons'
import { seasonOptions } from '@src/ui/seasonOptions'

interface SettingsModalProps {
  readonly musicVolume: number
  readonly onPickMusicVolume: (volume: number) => void
  readonly sfxVolume: number
  readonly onPickSfxVolume: (volume: number) => void
  readonly showFps: boolean
  readonly onToggleFps: () => void
  /** 贴边滚屏：指针贴近画布四边时镜头自动平移（持久化，缺省关） */
  readonly edgePanOn: boolean
  readonly onToggleEdgePan: () => void
  readonly autoSaveOn: boolean
  readonly onToggleAutoSave: () => void
  readonly onClose: () => void
  /** 启动页：弹窗中心对齐右侧配置区（左栏 380px 之外） */
  readonly startAligned?: boolean
  /** 以下只在局内设置里有：开局页没有局内存档 / 季节天气预览 */
  readonly weatherFlowOn?: boolean
  readonly onToggleWeatherFlow?: () => void
  readonly dayNightOn?: boolean
  readonly onToggleDayNight?: () => void
  readonly terrainSurfaceOn?: boolean
  readonly onToggleTerrainSurface?: () => void
  readonly season?: SeasonKind
  readonly onPickSeason?: (season: SeasonKind) => void
  readonly weather?: Weather | 'auto' | 'paused'
  readonly onPickWeather?: (weather: Weather | 'auto' | 'paused') => void
  /** 自动档的下一换天气预告 */
  readonly weatherHint?: string
  readonly saveFlash?: 'idle' | 'saved' | 'failed'
  readonly onSave?: () => void
  readonly onLoad?: () => void
  readonly onSaveRestart?: () => void
  readonly onRestart?: () => void
}

function SettingsSwitch(props: {
  readonly checked: boolean
  readonly label: string
  readonly onToggle: () => void
}) {
  return (
    <button
      type="button"
      class="home_switch"
      classList={{ 'home_switch-on': props.checked }}
      role="switch"
      aria-checked={props.checked}
      aria-label={props.label}
      onClick={() => props.onToggle()}
    >
      <span class="home_switch-knob" />
    </button>
  )
}

function VolumeControl(props: {
  readonly value: number
  readonly label: string
  readonly IconOn: Component<IconProps>
  readonly IconOff: Component<IconProps>
  readonly onChange: (value: number) => void
}) {
  const muted = (): boolean => props.value <= 0
  const stateLabel = (): string => (muted() ? strings.settings.audioOn : strings.settings.audioOff)
  return (
    <div class="home_volume">
      <button
        type="button"
        class="home_volume-btn"
        aria-pressed={muted()}
        aria-label={stateLabel()}
        title={stateLabel()}
        onClick={() => props.onChange(muted() ? 100 : 0)}
      >
        {muted() ? <props.IconOff size={16} /> : <props.IconOn size={16} />}
      </button>
      <input
        class="home_volume-slider"
        type="range"
        min="0"
        max="100"
        step="1"
        value={props.value}
        aria-label={props.label}
        onInput={(event) => props.onChange(Number(event.currentTarget.value))}
      />
      <span class="home_volume-value">{props.value}</span>
      <button
        type="button"
        class="home_volume-btn"
        aria-label={strings.settings.audioMax}
        title={strings.settings.audioMax}
        onClick={() => props.onChange(100)}
      >
        <IconMax size={16} />
      </button>
    </div>
  )
}

export function SettingsModal(props: SettingsModalProps) {
  let card!: HTMLDivElement

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') {
      event.stopPropagation()
      props.onClose()
    }
  }
  onMount(() => {
    window.addEventListener('keydown', onKeyDown)
    card.focus()
  })
  onCleanup(() => window.removeEventListener('keydown', onKeyDown))

  /**
   * 开发者模式的行：按钮一行两个，行与行之间一条横线；不够一行的换行自成一行。
   * 数组顺序就是排列顺序：天气变化 / 日夜交替 / 地表 / 显示 FPS / 语言。
   */
  const devRows = (): JSX.Element[][] => {
    const cell = (icon: JSX.Element, label: string, control: JSX.Element): JSX.Element => (
      <div class="home_settings-row">
        <span class="home_settings-label">
          <span class="home_settings-icon">{icon}</span>
          {label}
        </span>
        {control}
      </div>
    )
    const switchOf = (label: string, checked: boolean, onToggle: () => void): JSX.Element => (
      <SettingsSwitch checked={checked} label={label} onToggle={onToggle} />
    )
    const cells: JSX.Element[] = []
    if (props.onToggleWeatherFlow !== undefined && props.onToggleDayNight !== undefined) {
      cells.push(
        cell(
          <IconCloud size={16} />,
          strings.settings.weatherFlow,
          switchOf(strings.settings.weatherFlow, props.weatherFlowOn ?? false, () =>
            props.onToggleWeatherFlow?.(),
          ),
        ),
        cell(
          <IconSunrise size={16} />,
          strings.settings.dayNight,
          switchOf(strings.settings.dayNight, props.dayNightOn ?? false, () =>
            props.onToggleDayNight?.(),
          ),
        ),
      )
    }
    if (props.onToggleTerrainSurface !== undefined) {
      cells.push(
        cell(
          <IconSprout size={16} />,
          strings.settings.terrainSurface,
          switchOf(strings.settings.terrainSurface, props.terrainSurfaceOn ?? false, () =>
            props.onToggleTerrainSurface?.(),
          ),
        ),
      )
    }
    cells.push(
      cell(
        <IconFps size={16} />,
        strings.settings.showFps,
        switchOf(strings.settings.showFps, props.showFps, props.onToggleFps),
      ),
      cell(<IconGlobe size={16} />, strings.lang.label, <LangSelect class="dropdown-up" />),
    )
    const rows: JSX.Element[][] = []
    for (let index = 0; index < cells.length; index += 2) rows.push(cells.slice(index, index + 2))
    return rows
  }

  return (
    <div
      class="home_modal"
      classList={{ 'home_modal-start': props.startAligned === true }}
      role="dialog"
      aria-modal="true"
      aria-label={strings.settings.title}
    >
      <div class="home_modal-backdrop" onClick={() => props.onClose()} />
      <div class="home_modal-card home_settings-modal" ref={card} tabIndex={-1}>
        <div class="home_settings-head">
          <h2 class="save_slot-title">{strings.settings.title}</h2>
          <button
            type="button"
            class="home_modal-close"
            title={strings.settings.close}
            aria-label={strings.settings.close}
            onClick={() => props.onClose()}
          >
            <IconX size={18} />
          </button>
        </div>

        <section class="home_settings-section">
          <h3 class="home_settings-section-title">{strings.settings.sections.saves}</h3>
          <div class="home_settings-row">
            <span class="home_settings-label">
              <span class="home_settings-icon">
                <IconClock size={16} />
              </span>
              {strings.settings.autoSave}
            </span>
            <SettingsSwitch
              checked={props.autoSaveOn}
              label={strings.settings.autoSave}
              onToggle={props.onToggleAutoSave}
            />
          </div>
          <Show when={props.onSave !== undefined}>
            <span class="home_settings-sep" aria-hidden="true" />
            <div class="home_settings-grid">
              <div class="home_settings-row">
                <span class="home_settings-label">
                  <span class="home_settings-icon">
                    <IconSave size={16} />
                  </span>
                  {strings.settings.save}
                </span>
                <button
                  type="button"
                  class="home_settings-cta home_settings-cta-save"
                  aria-label={strings.settings.save}
                  title={strings.settings.save}
                  onClick={() => props.onSave?.()}
                >
                  {props.saveFlash === 'saved' ? (
                    <IconCheck size={16} />
                  ) : props.saveFlash === 'failed' ? (
                    <IconAlert size={16} />
                  ) : (
                    <IconSave size={16} />
                  )}
                  {strings.save.save}
                </button>
              </div>
              <div class="home_settings-row">
                <span class="home_settings-label">
                  <span class="home_settings-icon">
                    <IconLoad size={16} />
                  </span>
                  {strings.settings.load}
                </span>
                <button
                  type="button"
                  class="home_settings-cta home_settings-cta-load"
                  aria-label={strings.settings.load}
                  title={strings.settings.load}
                  onClick={() => props.onLoad?.()}
                >
                  <IconLoad size={16} />
                  {strings.save.loadAction}
                </button>
              </div>
            </div>
          </Show>
          <Show when={props.onSaveRestart !== undefined && props.onRestart !== undefined}>
            <span class="home_settings-sep" aria-hidden="true" />
            <div class="home_settings-grid">
              <div class="home_settings-row">
                <span class="home_settings-label">
                  <span class="home_settings-icon">
                    <IconSave size={16} />
                  </span>
                  {strings.restart.saveRestart}
                </span>
                <button
                  type="button"
                  class="home_volume-btn"
                  aria-label={strings.restart.saveRestart}
                  title={strings.restart.saveRestart}
                  onClick={() => props.onSaveRestart?.()}
                >
                  <IconRestart size={16} />
                </button>
              </div>
              <div class="home_settings-row">
                <span class="home_settings-label">
                  <span class="home_settings-icon">
                    <IconRestart size={16} />
                  </span>
                  {strings.restart.restart}
                </span>
                <button
                  type="button"
                  class="home_volume-btn"
                  aria-label={strings.restart.restart}
                  title={strings.restart.restart}
                  onClick={() => props.onRestart?.()}
                >
                  <IconRestart size={16} />
                </button>
              </div>
            </div>
          </Show>
        </section>

        <section class="home_settings-section">
          <h3 class="home_settings-section-title">{strings.settings.sections.audio}</h3>
          <div class="home_settings-row">
            <span class="home_settings-label">
              <span class="home_settings-icon">
                <IconMusic size={16} />
              </span>
              {strings.settings.music}
            </span>
            <VolumeControl
              value={props.musicVolume}
              label={strings.settings.music}
              IconOn={IconMusic}
              IconOff={IconMusicOff}
              onChange={props.onPickMusicVolume}
            />
          </div>
          <span class="home_settings-sep" aria-hidden="true" />
          <div class="home_settings-row">
            <span class="home_settings-label">
              <span class="home_settings-icon">
                <IconSound size={16} />
              </span>
              {strings.settings.sfx}
            </span>
            <VolumeControl
              value={props.sfxVolume}
              label={strings.settings.sfx}
              IconOn={IconSound}
              IconOff={IconSoundOff}
              onChange={props.onPickSfxVolume}
            />
          </div>
        </section>

        <section class="home_settings-section">
          <h3 class="home_settings-section-title">{strings.settings.sections.controls}</h3>
          <div class="home_settings-row">
            <span class="home_settings-label">
              <span class="home_settings-icon">
                <IconPan size={16} />
              </span>
              {strings.settings.edgePan}
            </span>
            <SettingsSwitch
              checked={props.edgePanOn}
              label={strings.settings.edgePan}
              onToggle={props.onToggleEdgePan}
            />
          </div>
        </section>

        <section class="home_settings-section">
          <h3 class="home_settings-section-title">{strings.settings.sections.dev}</h3>
          {/* 一行两个、行间横线；不够一行的换行自成一行（见 `devRows`） */}
          <For each={devRows()}>
            {(row, index) => (
              <>
                {index() > 0 ? <span class="home_settings-sep" aria-hidden="true" /> : null}
                {row.length === 2 ? <div class="home_settings-grid">{row}</div> : row[0]}
              </>
            )}
          </For>
          <Show when={props.season !== undefined && props.weather !== undefined}>
            <span class="home_settings-sep" aria-hidden="true" />
            <div class="home_settings-row">
              <span class="home_settings-label">
                <span class="home_settings-icon">
                  <IconLeaf size={16} />
                </span>
                {strings.settings.seasonWeather}
              </span>
              <div class="home_settings-picks">
                <Dropdown
                  options={seasonOptions()}
                  value={props.season ?? 'spring'}
                  label={strings.season.label}
                  class="dropdown-up"
                  onChange={(next) => props.onPickSeason?.(next)}
                />
                <WeatherSelect
                  value={props.weather ?? 'auto'}
                  class="dropdown-up"
                  onChange={(next) => props.onPickWeather?.(next)}
                />
                <Show when={props.weather === 'auto' && (props.weatherHint ?? '') !== ''}>
                  <span class="home_settings-hint">{props.weatherHint}</span>
                </Show>
              </div>
            </div>
          </Show>
        </section>

        <div class="home_settings-foot">
          <button type="button" class="save_slot-btn" onClick={() => props.onClose()}>
            {strings.settings.close}
          </button>
        </div>
      </div>
    </div>
  )
}
