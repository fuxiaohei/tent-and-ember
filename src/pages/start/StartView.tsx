/**
 * 启动页:左栏 New Game / Load Game,右栏配置区;
 * 点开始后一段 loading(至少 1 秒,且等场景就绪)揭幕进游戏。
 * `?seed=` 直达游戏,不走启动页。
 */
import { Show, createSignal, onCleanup } from 'solid-js'
import { mapNameOf, randomMapName } from '@src/game/core/mapName'
import { DEFAULT_TERRAIN, type TerrainKind } from '@src/game/core/balance'
import { parseSeed, parseTerrain } from '@src/game/core/seed'
import { isMapSize, type MapSize } from '@src/game/core/hex/mapSize'
import { HomeView } from '@src/pages/home/HomeView'
import { LoadGamePanel } from '@src/pages/start/LoadGamePanel'
import { NewGamePanel } from '@src/pages/start/NewGamePanel'
import { StartLogo } from '@src/pages/start/StartLogo'
import { parseLoadSlot, terrainKindOf, type GameSave, type SaveSlot } from '@src/game/core/save'
import {
  clampVolume,
  readMusicVolume,
  readSfxVolume,
  writeMusicVolume,
  writeSfxVolume,
} from '@src/game/audio/audioStore'
import {
  readAutoSaveEnabled,
  readSave,
  readSaves,
  writeAutoSaveEnabled,
} from '@src/game/saveStore'
import { readEdgePan, readShowFps, writeEdgePan, writeShowFps } from '@src/pages/home/homePrefs'
import { SettingsModal } from '@src/pages/home/SettingsModal'
import {
  hasName,
  randomSeed,
  refreshSeed,
  rename,
  type NewGameState,
} from '@src/pages/start/startState'
import { strings } from '@src/strings'
import { IconGithub, IconLoad, IconSettings, IconTent } from '@src/ui/icons'
import { version } from '../../../package.json'

/** loading 至少走这么久(毫秒):加载快也凑满它 */
const LOADING_MIN_MS = 1000
/** 进度条收尾补满的时长(毫秒) */
const LOADING_FILL_MS = 180

export function StartView() {
  const query = new URLSearchParams(window.location.search)
  // `?seed=123` / `?seed=cove` 直达游戏(dev / 分享链接);`?load=` 有对应存档也算直达
  const direct = parseSeed(query.get('seed'))
  const directSizeQuery = query.get('size')
  const directSize: MapSize | undefined = isMapSize(directSizeQuery) ? directSizeQuery : undefined
  const loadSlot = parseLoadSlot(query.get('load'))
  const loadSave = loadSlot === null ? null : readSave(loadSlot)
  /** 这一局的开局参数:点开始时定下;直达时一开始就有,存档优先于种子 */
  const [game, setGame] = createSignal<{
    readonly seed: number
    readonly name: string
    readonly terrain: TerrainKind
    readonly mapSize?: MapSize
    readonly save?: GameSave
  } | null>(
    loadSave !== null
      ? {
          seed: loadSave.seed,
          name: loadSave.name,
          terrain: terrainKindOf(loadSave.terrain),
          save: loadSave,
        }
      : direct === null
        ? null
        : {
            seed: direct,
            name: mapNameOf(direct),
            terrain: parseTerrain(query.get('terrain')) ?? DEFAULT_TERRAIN,
            mapSize: directSize,
          },
  )
  const [state, setState] = createSignal<NewGameState>({
    seed: 0,
    name: '',
    terrain: DEFAULT_TERRAIN,
  })
  /** 右栏开着的面板:null = 引导句 */
  const [panel, setPanel] = createSignal<'new' | 'load' | null>(null)
  const [nameError, setNameError] = createSignal(false)
  const [loading, setLoading] = createSignal(false)
  /** 重新开始回启动页时自动存档写失败的提示 */
  const [saveFailed, setSaveFailed] = createSignal(false)
  /** 启动页设置弹窗 */
  const [settingsOpen, setSettingsOpen] = createSignal(false)
  const [musicVolume, setMusicVolume] = createSignal(readMusicVolume())
  const [sfxVolume, setSfxVolume] = createSignal(readSfxVolume())
  const [showFps, setShowFps] = createSignal(readShowFps())
  const [edgePan, setEdgePan] = createSignal(readEdgePan())
  const [autoSaveOn, setAutoSaveOn] = createSignal(readAutoSaveEnabled())
  /** loading 页的随机提示:每次开始抽一条 */
  const [tip, setTip] = createSignal('')
  /** 进度条:0 → 0.9 用满最小 1 秒,两件都齐才补到 1 */
  const [progress, setProgress] = createSignal(0)
  let minElapsed = false
  let settled = false
  let finishing = false
  let minTimer = 0
  let fillTimer = 0

  /** 时长 = max(最小 1 秒, 场景就绪):两件都齐才补满进度条、揭幕 */
  const maybeFinish = (): void => {
    if (finishing || !loading() || !minElapsed || !settled) return
    finishing = true
    setProgress(1)
    fillTimer = window.setTimeout(() => setLoading(false), LOADING_FILL_MS)
  }

  /** 场景建好 / 建失败都算 loading 完事;失败的提示归 `HomeView` */
  const handleSettled = (): void => {
    settled = true
    maybeFinish()
  }

  /** 种子只在第一次打开配置区时掷;切面板回来时已填的名字 / 种子都还在 */
  let pickedOnce = false

  /** 点 New Game:展开配置区,首次进入才掷种子,名字从种子派生 */
  const openNewGame = (): void => {
    setSettingsOpen(false)
    if (panel() === 'new') return
    if (!pickedOnce) {
      pickedOnce = true
      const seed = randomSeed()
      setState({ seed, name: mapNameOf(seed), terrain: state().terrain })
      setNameError(false)
    }
    setPanel('new')
  }

  /** 点 Load Game:只保留右侧配置面板,关掉设置弹窗 */
  const openLoadGame = (): void => {
    setSettingsOpen(false)
    setPanel('load')
  }

  /** 点游戏设置:关掉右侧配置面板,只保留设置弹窗 */
  const openSettings = (): void => {
    setPanel(null)
    setSettingsOpen(true)
  }

  /** 进入 loading 并定局:New Game 的 Start 与载入存档走同一条；地形档存档优先 */
  const beginGame = (seed: number, name: string, save?: GameSave, terrain?: TerrainKind): void => {
    setGame({
      seed,
      name,
      terrain: save === undefined ? (terrain ?? DEFAULT_TERRAIN) : terrainKindOf(save.terrain),
      save,
    })
    setLoading(true)
    setProgress(0)
    const tips = strings.start.tips
    setTip(tips[Math.floor(Math.random() * tips.length)] ?? '')
    minElapsed = false
    settled = false
    finishing = false
    minTimer = window.setTimeout(() => {
      minElapsed = true
      maybeFinish()
    }, LOADING_MIN_MS)
    // 进度条前段:等 overlay 上屏后再起走,0 → 90% 用满最小 1 秒
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (loading()) setProgress(0.9)
      })
    })
  }

  /** 换一张地图:只换种子与 minimap,名字一字不动 */
  const handleRefresh = (): void => {
    setState((current) => refreshSeed(current, randomSeed()))
  }

  const handleRename = (name: string): void => {
    setState((current) => rename(current, name))
    setNameError(false)
  }

  /** 随机地名：只换名字，种子与地形档不动 */
  const handleRandomName = (): void => {
    setState((current) => rename(current, randomMapName(current.name)))
    setNameError(false)
  }

  /** 开始:名字必填,trim 后为空只弹提示 */
  const handleStart = (): void => {
    const current = state()
    if (!hasName(current)) {
      setNameError(true)
      return
    }
    beginGame(current.seed, current.name.trim(), undefined, current.terrain)
  }

  /** 载入存档:点 Load 直接开局,不确认 */
  const handleLoadSlot = (slot: SaveSlot): void => {
    const save = readSave(slot)
    if (save === null) return
    beginGame(save.seed, save.name, save)
  }

  /** 本地 JSON 存档:不经槽,直接开局 */
  const handleLoadSave = (save: GameSave): void => {
    beginGame(save.seed, save.name, save)
  }

  const pickMusicVolume = (value: number): void => {
    const next = clampVolume(value)
    setMusicVolume(next)
    writeMusicVolume(next)
  }

  const pickSfxVolume = (value: number): void => {
    const next = clampVolume(value)
    setSfxVolume(next)
    writeSfxVolume(next)
  }

  const toggleShowFps = (): void => {
    const next = !showFps()
    setShowFps(next)
    writeShowFps(next)
  }

  const toggleEdgePan = (): void => {
    const next = !edgePan()
    setEdgePan(next)
    writeEdgePan(next)
  }

  const toggleAutoSave = (): void => {
    const next = !autoSaveOn()
    setAutoSaveOn(next)
    writeAutoSaveEnabled(next)
  }

  onCleanup(() => {
    window.clearTimeout(minTimer)
    window.clearTimeout(fillTimer)
  })

  return (
    <div class="start_root">
      <Show
        when={game()}
        keyed
        children={(started) => (
          <HomeView
            seed={started.seed}
            name={started.name}
            terrain={started.terrain}
            mapSize={started.mapSize}
            save={started.save}
            paused={loading()}
            onSettled={handleSettled}
            onRestart={(failed) => {
              setSaveFailed(failed)
              setGame(null)
            }}
          />
        )}
      />
      <Show when={game() === null}>
        <Show when={saveFailed()}>
          <div class="home_toast" role="status">
            {strings.save.saveFailed}
          </div>
        </Show>
        <div class="start">
          <aside class="start_side">
            <h1 class="start_logo-title">
              <StartLogo />
            </h1>
            <p class="start_subtitle">{strings.start.subtitle}</p>
            <p class="start_tagline">{strings.start.tagline}</p>
            <button
              type="button"
              class="start_card start_card-primary"
              classList={{ 'start_card-active': panel() === 'new' }}
              onClick={openNewGame}
            >
              <span class="start_card-label">
                <IconTent size={20} />
                <span>{strings.start.newGame}</span>
              </span>
            </button>
            <button
              type="button"
              class="start_card"
              classList={{ 'start_card-active': panel() === 'load' }}
              onClick={openLoadGame}
            >
              <span class="start_card-label">
                <IconLoad size={20} />
                <span>{strings.start.loadGame}</span>
              </span>
            </button>
            <button
              type="button"
              class="start_card"
              onClick={openSettings}
            >
              <span class="start_card-label">
                <IconSettings size={20} />
                <span>{strings.start.settings}</span>
              </span>
            </button>
            <div class="start_foot">
              <span>
                {strings.start.copyright} · v{version}
              </span>
              <a
                class="start_foot-link"
                href={strings.start.githubUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={strings.start.githubAria}
              >
                <IconGithub size={16} />
                <span>{strings.start.github}</span>
              </a>
            </div>
          </aside>
          <main class="start_main">
            <Show when={panel() === 'new'}>
              <NewGamePanel
                state={state()}
                nameError={nameError()}
                onRefresh={handleRefresh}
                onRename={handleRename}
                onRandomName={handleRandomName}
                onTerrain={(terrain) => setState({ ...state(), terrain })}
                onStart={handleStart}
              />
            </Show>
            <Show when={panel() === 'load'}>
              <LoadGamePanel
                saves={readSaves()}
                onLoad={handleLoadSlot}
                onLoadSave={handleLoadSave}
              />
            </Show>
            <Show when={panel() === null}>
              <p class="start_guide">{strings.start.guide}</p>
            </Show>
          </main>
        </div>
      </Show>
      <Show when={game() === null && settingsOpen()}>
        <SettingsModal
          startAligned
          musicVolume={musicVolume()}
          onPickMusicVolume={pickMusicVolume}
          sfxVolume={sfxVolume()}
          onPickSfxVolume={pickSfxVolume}
          showFps={showFps()}
          onToggleFps={toggleShowFps}
          edgePanOn={edgePan()}
          onToggleEdgePan={toggleEdgePan}
          autoSaveOn={autoSaveOn()}
          onToggleAutoSave={toggleAutoSave}
          onClose={() => setSettingsOpen(false)}
        />
      </Show>
      <Show when={loading()}>
        <div class="start_loading" role="status">
          <StartLogo />
          <div class="start_loading-track">
            <div
              class="start_loading-fill"
              style={{
                width: `${Math.round(progress() * 100)}%`,
                transition: `width ${progress() < 1 ? LOADING_MIN_MS : LOADING_FILL_MS}ms linear`,
              }}
            />
          </div>
          <p class="start_loading-text">{strings.start.loading}</p>
          <p class="start_loading-tip">{tip()}</p>
        </div>
      </Show>
    </div>
  )
}
