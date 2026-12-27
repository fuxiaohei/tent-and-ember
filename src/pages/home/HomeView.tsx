/**
 * hub 页面外壳：驱动层 + 网格场景 + 顶部卡片区 + 左下工具栏 + 右上设置面板。
 * 一进页面就是地图；页面只订阅驱动层事件，场景生命周期都在 `game/driver`。
 */
import { Show, createSignal, onCleanup, onMount } from 'solid-js'
import type { GameSpeed } from '@src/game/core/gameTime'
import { isFrozenTile, type SeasonKind } from '@src/game/core/season'
import { MAX_TIER } from '@src/game/core/hex/expand'
import type { Weather } from '@src/game/core/weather'
import {
  createLiteDriver,
  type CameraMode,
  type LiteEvent,
  type LiteView,
} from '@src/game/driver'
import { strings } from '@src/strings'
import { FpsCard } from '@src/pages/home/FpsCard'
import { HomeToolbar } from '@src/pages/home/HomeToolbar'
import { SettingsPanel } from '@src/pages/home/SettingsPanel'
import { TileInfoCard } from '@src/pages/home/TileInfoCard'
import { TimeCard } from '@src/pages/home/TimeCard'
import { PREFS, readPref, writePref } from '@src/pages/home/homePrefs'

/** 照片文件名的时间戳，如 "20261226-191200" */
function photoStamp(now: Date): string {
  const pad = (value: number): string => String(value).padStart(2, '0')
  return (
    `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}` +
    `-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
  )
}

export function HomeView() {
  let canvasHost!: HTMLDivElement
  const [failure, setFailure] = createSignal<string | null>(null)
  const [toast, setToast] = createSignal<string | null>(null)
  const [mode, setMode] = createSignal<CameraMode>('pan')
  /** 开关偏好：日夜开、地形素材开、贴边滚屏关、FPS 关 */
  const [dayNightOn, setDayNightOn] = createSignal(readPref(PREFS.dayNight, true))
  const [terrainSurfaceOn, setTerrainSurfaceOn] = createSignal(readPref(PREFS.terrainSurface, true))
  const [edgePanOn, setEdgePanOn] = createSignal(readPref(PREFS.edgePan, false))
  const [showFps, setShowFps] = createSignal(readPref(PREFS.showFps, false))
  let toastTimer = 0

  /** 三个开关只在场景就绪后才生效：就绪前设了驱动层也传不到场景，就绪时统一补一遍 */
  function applyToggles(): void {
    driver.setDayNight(dayNightOn())
    driver.setTerrainSurface(terrainSurfaceOn())
    driver.setEdgePan(edgePanOn())
  }

  function handleEvent(event: LiteEvent): void {
    if (event.type === 'scene-failed') {
      setFailure(strings.render.unsupported)
      return
    }
    if (event.type === 'scene-ready') {
      applyToggles()
      return
    }
    // state-changed：读数变了，重读一份现状刷新界面
    setView(driver.view())
  }

  const driver = createLiteDriver({ onEvent: handleEvent })
  /** 这一帧的现状：时刻 / 季节 / 天气 / 镜头 / 选中格 */
  const [view, setView] = createSignal<LiteView>(driver.view())

  const showToast = (text: string): void => {
    setToast(text)
    window.clearTimeout(toastTimer)
    toastTimer = window.setTimeout(() => setToast(null), 2000)
  }

  /** 拍照：场景画进 PNG，浏览器直接下载 */
  const takePhoto = async (): Promise<void> => {
    const blob = await driver.capturePhoto()
    if (blob === null) {
      showToast(strings.toolbar.photoFailed)
      return
    }
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `tiny-town-lite-${photoStamp(new Date())}.png`
    link.click()
    URL.revokeObjectURL(url)
  }

  const pickMode = (next: CameraMode): void => {
    setMode(next)
    driver.setCameraMode(next)
  }

  const pickSpeed = (next: GameSpeed): void => driver.setSpeed(next)

  const pickSeason = (next: SeasonKind): void => driver.setSeason(next)

  const pickWeather = (next: Weather): void => driver.setWeather(next)

  const toggleDayNight = (): void => {
    const on = !dayNightOn()
    setDayNightOn(on)
    writePref(PREFS.dayNight, on)
    driver.setDayNight(on)
  }

  const toggleTerrainSurface = (): void => {
    const on = !terrainSurfaceOn()
    setTerrainSurfaceOn(on)
    writePref(PREFS.terrainSurface, on)
    driver.setTerrainSurface(on)
  }

  const toggleEdgePan = (): void => {
    const on = !edgePanOn()
    setEdgePanOn(on)
    writePref(PREFS.edgePan, on)
    driver.setEdgePan(on)
  }

  const toggleShowFps = (): void => {
    const on = !showFps()
    setShowFps(on)
    writePref(PREFS.showFps, on)
  }

  onMount(() => driver.mount(canvasHost))

  onCleanup(() => {
    window.clearTimeout(toastTimer)
    driver.dispose()
  })

  return (
    <div class="home">
      {/* 场景的画布挂这里 */}
      <div class="home_canvas" ref={canvasHost} />
      <Show when={failure() === null} fallback={<p class="home_message">{failure()}</p>}>
        <SettingsPanel
          dayNightOn={dayNightOn()}
          onToggleDayNight={toggleDayNight}
          terrainSurfaceOn={terrainSurfaceOn()}
          onToggleTerrainSurface={toggleTerrainSurface}
          edgePanOn={edgePanOn()}
          onToggleEdgePan={toggleEdgePan}
          showFps={showFps()}
          onToggleFps={toggleShowFps}
          tier={view().tier}
          maxTier={MAX_TIER}
          onExpand={() => driver.expand()}
          season={view().season}
          onPickSeason={pickSeason}
          weather={view().weather}
          onPickWeather={pickWeather}
        />
        {/* 顶部居中 HUD 卡片区：时间卡 + 可选的统计卡 */}
        <div class="home_hub">
          <TimeCard
            name={view().name}
            clock={view().clock}
            calendar={view().calendar}
            weather={view().weather}
          />
          <Show when={showFps()}>
            <FpsCard stats={view().stats} />
          </Show>
        </div>
        <HomeToolbar
          mode={mode()}
          zoom={view().zoom}
          speed={view().speed}
          onPickMode={pickMode}
          onReset={() => driver.resetView()}
          onTogglePause={() => driver.togglePause()}
          onPickSpeed={pickSpeed}
          onPhoto={takePhoto}
        />
        {/* 右下角地块信息卡 */}
        <Show when={view().tile}>
          {(tile) => (
            <TileInfoCard
              {...tile()}
              frozen={isFrozenTile(tile().terrain, view().season)}
              onCenter={() => driver.centerOn(tile().coord)}
            />
          )}
        </Show>
      </Show>
      <Show when={toast()}>
        <div class="home_toast" role="status">
          {toast()}
        </div>
      </Show>
    </div>
  )
}
