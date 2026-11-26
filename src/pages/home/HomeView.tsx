/**
 * 首页：驱动层 + 网格场景 + 右下角地块信息。
 * 页面只订阅驱动层事件与帧快照，世界循环 / 场景生命周期都在 `runtime/driver`。
 */
import { Show, createSignal, onCleanup, onMount } from 'solid-js'
import {
  DEFAULT_SPEED,
  DEFAULT_START_SECONDS,
  clockAt,
  type GameClock,
  type GameSpeed,
} from '@src/game/core/gameTime'
import { GRID_FRAME } from '@src/game/core/hex/grid'
import {
  DEFAULT_SEASON,
  isFrozenTile,
  type SeasonKind,
} from '@src/game/core/season'
import { resolveSeed } from '@src/game/core/seed'
import { DEFAULT_WEATHER, type Weather } from '@src/game/core/weather'
import type { CameraMode, SceneStats } from '@src/game/render/hexGridScene'
import type { WorldView } from '@src/game/world/gameWorld'
import {
  createGameDriver,
  type GameDriver,
  type GameEvent,
  type TileSelection,
} from '@src/runtime/driver'
import { strings } from '@src/strings'
import { DebugBar } from '@src/pages/home/DebugBar'
import { HomeToolbar } from '@src/pages/home/HomeToolbar'
import { TileInfoCard } from '@src/pages/home/TileInfoCard'
import { TimeBar } from '@src/pages/home/TimeBar'

export function HomeView() {
  let container!: HTMLDivElement
  const [failure, setFailure] = createSignal<string | null>(null)
  const [mode, setMode] = createSignal<CameraMode>('pan')
  const [zoom, setZoom] = createSignal(1)
  const [stats, setStats] = createSignal<SceneStats | null>(null)
  const [tile, setTile] = createSignal<TileSelection | null>(null)
  /** 选中的是冻住的湖面：换季时这一行跟着出现 / 消失 */
  const frozen = (): boolean => {
    const selected = tile()
    return selected !== null && isFrozenTile(selected.terrain, season())
  }
  const [season, setSeason] = createSignal<SeasonKind>(DEFAULT_SEASON)
  const [weather, setWeather] = createSignal<Weather>(DEFAULT_WEATHER)
  const [clock, setClock] = createSignal<GameClock>(clockAt(DEFAULT_START_SECONDS))
  const [speed, setSpeed] = createSignal<GameSpeed>(DEFAULT_SPEED)
  let driver: GameDriver | null = null

  const handleEvent = (event: GameEvent): void => {
    switch (event.type) {
      case 'tile-selected':
        setTile(event.tile)
        break
      case 'zoom-changed':
        setZoom(event.zoom)
        break
      case 'stats-changed':
        setStats(event.stats)
        break
      case 'scene-failed':
        setFailure(strings.render.unsupported)
        break
    }
  }

  /** 时钟文本 / 高亮倍率变了才刷信号，避免每帧重绘 */
  const handleFrame = (view: WorldView): void => {
    const shown = clock()
    if (view.clock.hours !== shown.hours || view.clock.minutes !== shown.minutes) {
      setClock(view.clock)
    }
    if (view.speed !== speed()) setSpeed(view.speed)
  }

  onMount(() => {
    // `?seed=123` / `?seed=cove` 覆盖默认种子；刷新就换一张图
    const seed = resolveSeed(new URLSearchParams(window.location.search).get('seed'))
    const created = createGameDriver({
      frame: GRID_FRAME,
      seed,
      startSeconds: DEFAULT_START_SECONDS,
      onEvent: handleEvent,
      onFrame: handleFrame,
    })
    driver = created
    const initial = created.view()
    setClock(initial.clock)
    setSpeed(initial.speed)
    created.mount(container)
    onCleanup(() => {
      created.dispose()
      driver = null
    })
  })

  /** 切拖拽模式：驱动层拿它决定左键拖拽是平移还是旋转 */
  const pickMode = (next: CameraMode): void => {
    setMode(next)
    driver?.setCameraMode(next)
  }

  /** 切倍率：先亮按钮，下一帧世界把它写进时间资源 */
  const pickSpeed = (next: GameSpeed): void => {
    if (next === 0) return
    driver?.setSpeed(next)
    setSpeed(driver?.speed() ?? next)
  }

  /** 切季节：场景按它重算地面与树冠的颜色 */
  const pickSeason = (next: SeasonKind): void => {
    setSeason(next)
    driver?.setSeason(next)
  }

  /** 切天气：场景按它铺云或收起 */
  const pickWeather = (next: Weather): void => {
    setWeather(next)
    driver?.setWeather(next)
  }

  /** 暂停 ↔ 继续：继续时回到暂停前的倍率 */
  const togglePause = (): void => {
    if (driver === null) return
    driver.togglePause()
    setSpeed(driver.speed())
  }

  return (
    <div class="home" ref={container}>
      {/* 场景没起来时不摆工具栏：里面每个按钮都靠驱动层干活 */}
      <Show when={failure() === null}>
        <TimeBar clock={clock()} />
        <HomeToolbar
          mode={mode()}
          zoom={zoom()}
          speed={speed()}
          onPickMode={pickMode}
          onReset={() => driver?.resetView()}
          onTogglePause={togglePause}
          onPickSpeed={pickSpeed}
        />
        <DebugBar
          stats={stats()}
          season={season()}
          onPickSeason={pickSeason}
          weather={weather()}
          onPickWeather={pickWeather}
        />
        <Show when={tile()}>
          {(info) => (
            <TileInfoCard
              coord={info().coord}
              terrain={info().terrain}
              element={info().element}
              frozen={frozen()}
            />
          )}
        </Show>
      </Show>
      <Show when={failure()}>
        <p class="home_message">{failure()}</p>
      </Show>
    </div>
  )
}
