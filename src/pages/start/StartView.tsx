/**
 * 启动页:左栏 New Game / Load Game,右栏配置区;
 * 点开始后一段 loading(至少 1 秒,且等场景就绪)揭幕进游戏。
 * `?seed=` 直达游戏,不走启动页。
 */
import { Show, createSignal, onCleanup } from 'solid-js'
import { mapNameOf } from '@src/game/core/mapName'
import { parseSeed } from '@src/game/core/seed'
import { HomeView } from '@src/pages/home/HomeView'
import { NewGamePanel } from '@src/pages/start/NewGamePanel'
import { StartLogo } from '@src/pages/start/StartLogo'
import { parseLoadSlot } from '@src/game/core/save'
import { readSave } from '@src/game/saveStore'
import {
  hasName,
  randomSeed,
  refreshSeed,
  rename,
  type NewGameState,
} from '@src/pages/start/startState'
import { strings } from '@src/strings'
import { IconGithub } from '@src/ui/icons'

/** loading 至少走这么久(毫秒):加载快也凑满它 */
const LOADING_MIN_MS = 1000
/** 进度条收尾补满的时长(毫秒) */
const LOADING_FILL_MS = 180

export function StartView() {
  const query = new URLSearchParams(window.location.search)
  // `?seed=123` / `?seed=cove` 直达游戏(dev / 分享链接);`?load=` 有对应存档也算直达
  const direct = parseSeed(query.get('seed'))
  const loadSlot = parseLoadSlot(query.get('load'))
  const loadSave = loadSlot === null ? null : readSave(loadSlot)
  /** 这一局的开局参数:点开始时定下;直达时一开始就有,存档优先于种子 */
  const [game, setGame] = createSignal<{ readonly seed: number; readonly name: string } | null>(
    loadSave !== null
      ? { seed: loadSave.seed, name: loadSave.name }
      : direct === null
        ? null
        : { seed: direct, name: mapNameOf(direct) },
  )
  const [state, setState] = createSignal<NewGameState>({ seed: 0, name: '' })
  const [panelOpen, setPanelOpen] = createSignal(false)
  const [nameError, setNameError] = createSignal(false)
  const [loading, setLoading] = createSignal(false)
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

  /** 点 New Game:展开配置区并掷一次种子,名字从种子派生 */
  const openNewGame = (): void => {
    if (panelOpen()) return
    const seed = randomSeed()
    setState({ seed, name: mapNameOf(seed) })
    setNameError(false)
    setPanelOpen(true)
  }

  /** 换一张地图:只换种子与 minimap,名字一字不动 */
  const handleRefresh = (): void => {
    setState((current) => refreshSeed(current, randomSeed()))
  }

  const handleRename = (name: string): void => {
    setState((current) => rename(current, name))
    setNameError(false)
  }

  /** 开始:名字必填,trim 后为空只弹提示 */
  const handleStart = (): void => {
    const current = state()
    if (!hasName(current)) {
      setNameError(true)
      return
    }
    setGame({ seed: current.seed, name: current.name.trim() })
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
            paused={loading()}
            onSettled={handleSettled}
          />
        )}
      />
      <Show when={game() === null}>
        <div class="start">
          <aside class="start_side">
            <h1 class="start_logo-title">
              <StartLogo />
            </h1>
            <p class="start_tagline">{strings.start.tagline}</p>
            <button
              type="button"
              class="start_card start_card-primary"
              classList={{ 'start_card-active': panelOpen() }}
              onClick={openNewGame}
            >
              <span>{strings.start.newGame}</span>
            </button>
            <button type="button" class="start_card start_card-soon" disabled>
              <span>{strings.start.loadGame}</span>
              <span class="start_card-tag">{strings.start.comingSoon}</span>
            </button>
            <div class="start_foot">
              <span>{strings.start.copyright}</span>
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
            <Show when={panelOpen()}>
              <NewGamePanel
                state={state()}
                nameError={nameError()}
                onRefresh={handleRefresh}
                onRename={handleRename}
                onStart={handleStart}
              />
            </Show>
            <Show when={!panelOpen()}>
              <p class="start_guide">{strings.start.guide}</p>
            </Show>
          </main>
        </div>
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
