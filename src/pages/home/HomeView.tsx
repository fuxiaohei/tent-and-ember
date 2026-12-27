/**
 * hub 页面外壳：驱动层 + 网格场景 + 顶部卡片区 + 左下工具栏 + 右上设置面板。
 * 一进页面就是地图；页面只订阅驱动层事件，场景生命周期都在 `game/driver`。
 */
import { Show, createSignal, onCleanup, onMount } from 'solid-js'
import type { GameSpeed } from '@src/game/core/gameTime'
import type { SeasonKind } from '@src/game/core/season'
import type { Weather } from '@src/game/core/weather'
import {
  MAX_TIER,
  createLiteDriver,
  type BuildingKind,
  type CameraMode,
  type LiteEvent,
  type LiteView,
} from '@src/game/driver'
import { strings } from '@src/strings'
import { resourceStockOf } from '@src/game/core/resources'
import { FpsCard } from '@src/pages/home/FpsCard'
import { GoalCard } from '@src/pages/home/GoalCard'
import { HomeToolbar } from '@src/pages/home/HomeToolbar'
import { ResourceCard } from '@src/pages/home/ResourceCard'
import { SettingsPanel } from '@src/pages/home/SettingsPanel'
import { TileInfoCard } from '@src/pages/home/TileInfoCard'
import { TimeCard } from '@src/pages/home/TimeCard'
import { VillagerCard } from '@src/pages/home/VillagerCard'
import { VillagerModal } from '@src/pages/home/VillagerModal'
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
  /** 提示的文案键：文案在 JSX 里查字典，切语种跟着换 */
  const [failure, setFailure] = createSignal<'unsupported' | null>(null)
  const [toast, setToast] = createSignal<'photoFailed' | null>(null)
  /** 升营横幅：点完亮几秒 */
  const [banner, setBanner] = createSignal(false)
  let bannerTimer = 0
  const [showFps, setShowFps] = createSignal(readPref(PREFS.showFps, false))
  /** 人物 modal 开着没有 */
  const [showVillagers, setShowVillagers] = createSignal(false)
  let toastTimer = 0

  /** 开关偏好落进驱动层：场景没起来时驱动层先存着，就绪照现值落进场景 */
  function applyToggles(): void {
    driver.setDayNight(readPref(PREFS.dayNight, true))
    driver.setTerrainSurface(readPref(PREFS.terrainSurface, true))
    driver.setEdgePan(readPref(PREFS.edgePan, false))
  }

  function handleEvent(event: LiteEvent): void {
    if (event.type === 'scene-failed') {
      setFailure('unsupported')
      return
    }
    // scene-ready / state-changed：现状可能变过，重读一份刷新界面
    setView(driver.view())
  }

  const driver = createLiteDriver({
    onEvent: handleEvent,
    // `?stock=` 调试预览：非负整数把库存全设成它，非法输入回落开局值
    stock: resourceStockOf(new URLSearchParams(window.location.search).get('stock')),
  })
  /** 这一帧的现状：时刻 / 日历 / 天气 / 镜头 / 开关 / 选中格 */
  const [view, setView] = createSignal<LiteView>(driver.view())
  applyToggles()

  const showToast = (key: 'photoFailed'): void => {
    setToast(key)
    window.clearTimeout(toastTimer)
    toastTimer = window.setTimeout(() => setToast(null), 2000)
  }

  /** 拍照：场景画进 PNG，浏览器直接下载 */
  const takePhoto = async (): Promise<void> => {
    const blob = await driver.capturePhoto()
    if (blob === null) {
      showToast('photoFailed')
      return
    }
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `tiny-town-lite-${photoStamp(new Date())}.png`
    link.click()
    // revoke 延后一拍：下载启动前回收会取消下载
    window.setTimeout(() => URL.revokeObjectURL(url))
  }

  const pickMode = (next: CameraMode): void => driver.setCameraMode(next)

  const pickSpeed = (next: GameSpeed): void => driver.setSpeed(next)

  const pickSeason = (next: SeasonKind): void => driver.setSeason(next)

  const pickWeather = (next: Weather): void => driver.setWeather(next)

  const toggleDayNight = (): void => {
    const on = !view().dayNight
    writePref(PREFS.dayNight, on)
    driver.setDayNight(on)
  }

  const toggleTerrainSurface = (): void => {
    const on = !view().terrainSurface
    writePref(PREFS.terrainSurface, on)
    driver.setTerrainSurface(on)
  }

  const toggleEdgePan = (): void => {
    const on = !view().edgePan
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
    window.clearTimeout(bannerTimer)
    driver.dispose()
  })

  return (
    <div class="home">
      {/* 场景的画布挂这里 */}
      <div class="home_canvas" ref={canvasHost} />
      <Show
        when={failure() === null}
        fallback={
          <p class="home_message">
            <Show when={failure()}>{(key) => strings.render[key()]}</Show>
          </p>
        }
      >
        <SettingsPanel
          dayNightOn={view().dayNight}
          onToggleDayNight={toggleDayNight}
          terrainSurfaceOn={view().terrainSurface}
          onToggleTerrainSurface={toggleTerrainSurface}
          edgePanOn={view().edgePan}
          onToggleEdgePan={toggleEdgePan}
          showFps={showFps()}
          onToggleFps={toggleShowFps}
          tier={view().tier}
          maxTier={MAX_TIER}
          onExpand={() => driver.expand()}
          season={view().calendar.season}
          onPickSeason={pickSeason}
          weather={view().weather}
          onPickWeather={pickWeather}
        />
        {/* 顶部居中 HUD 卡片区：时间卡 + 库存卡 + 可选的统计卡 */}
        <div class="home_hub">
          <TimeCard
            name={view().name}
            clock={view().clock}
            calendar={view().calendar}
            weather={view().weather}
          />
          <ResourceCard stock={view().stock} />
          <VillagerCard
            villagers={view().villagers}
            housing={view().housing}
            onOpen={() => setShowVillagers(true)}
          />
          <GoalCard
            goals={view().goals}
            canPromote={view().canPromote}
            onPromote={() => {
              if (!driver.promote()) return
              setBanner(true)
              window.clearTimeout(bannerTimer)
              bannerTimer = window.setTimeout(() => setBanner(false), 5000)
            }}
          />
          <Show when={showFps()}>
            <FpsCard stats={view().stats} />
          </Show>
        </div>
        <HomeToolbar
          mode={view().camera}
          zoom={view().zoom}
          speed={view().speed}
          onPickMode={pickMode}
          onReset={() => driver.resetView()}
          onTogglePause={() => driver.togglePause()}
          onPickSpeed={pickSpeed}
          onPhoto={takePhoto}
        />
        {/* 右下角地块信息卡：只读 + 镜头按钮；派工在人物 modal */}
        <Show when={view().tile}>
          {(tile) => (
            <TileInfoCard
              {...tile()}
              onCenter={() => driver.centerOn(tile().coord)}
              onBuild={(kind: BuildingKind) => driver.build(tile().coord, kind)}
            />
          )}
        </Show>
        <Show when={showVillagers()}>
          <VillagerModal
            villagers={view().villagers}
            onAssign={(id, work) => driver.assignWork(id, work)}
            onRecall={(id) => driver.recall(id)}
            onCenter={(villager) => driver.centerOn(villager.target ?? villager.home)}
            onClose={() => setShowVillagers(false)}
          />
        </Show>
      </Show>
      <Show when={banner()}>
        <div class="home_banner" role="status">
          {strings.goals.banner}
        </div>
      </Show>
      <Show when={toast()}>
        {(key) => (
          <div class="home_toast" role="status">
            {strings.toolbar[key()]}
          </div>
        )}
      </Show>
    </div>
  )
}
