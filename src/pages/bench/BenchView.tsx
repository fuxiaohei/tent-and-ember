/**
 * 压测页：三角形 / draw call 两条扫描线，逐档加量，掉到 58fps 以下就停，报上一档；
 * 混合模式按这两条测到的上限配 6 组场景，给出每组 60fps 评估。
 * 场景在 `render/benchScene.ts`，这里只管扫档、读数与结果。
 */
import { For, Show, createSignal, onCleanup, onMount } from 'solid-js'
import {
  createBenchScene,
  readGpuName,
  type BenchMode,
  type BenchScene,
  type BenchStats,
} from '@src/game/render/benchScene'

/** 低于这个帧率就算这一档没稳住 60 */
const PASS_FPS = 58
const SAMPLE_MS = 1200
const REFINE_ROUNDS = 2
/** 每档 1.2s，10 档左右 */
const TRIANGLE_TARGETS = [
  8_192, 18_432, 41_472, 93_312, 209_952, 472_392, 1_062_882, 2_097_152, 4_193_408, 8_388_608,
]
const DRAW_CALL_TARGETS = [
  64, 128, 256, 384, 512, 768, 1024, 1536, 2048, 3072, 4096, 6144, 8192, 12288, 16384,
]
const PREVIEW_TRIANGLES = 524_288
const PREVIEW_DRAW_CALLS = 1024
const PREVIEW_MIX = { triangles: 1_000_000, calls: 500 }
const LIMITS_KEY = 'tent-and-ember/bench-limits'

interface StepRow {
  readonly load: number
  readonly stats: BenchStats
  readonly pass: boolean
}

interface Summary {
  readonly headline: string
  readonly detail: string
}

interface Limits {
  readonly triangles: number
  readonly drawCalls: number
  readonly width: number
  readonly height: number
}

type MixVerdict = 'pass' | 'tight' | 'fail'

interface MixCombo {
  readonly id: string
  readonly name: string
  readonly triangles: number
  readonly calls: number
}

interface MixRow {
  readonly combo: MixCombo
  readonly stats: BenchStats
  readonly verdict: MixVerdict
}

const VERDICT_LABEL: Record<MixVerdict, string> = { pass: '稳', tight: '吃紧', fail: '掉帧' }

const formatCount = (value: number): string => {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`
  if (value >= 1_000) return `${(value / 1_000).toFixed(value >= 100_000 ? 0 : 1)}k`
  return `${value}`
}

const formatLoad = (value: number, mode: BenchMode): string =>
  mode === 'triangles'
    ? `${formatCount(value)} 三角形`
    : `${value.toLocaleString('en-US')} 个 draw call`

const mixVerdict = (fps: number): MixVerdict =>
  fps >= PASS_FPS ? 'pass' : fps >= 40 ? 'tight' : 'fail'

/** 两组基准都测到才能配比 */
const usableLimits = (limits: Limits | null): Limits | null =>
  limits && limits.triangles > 0 && limits.drawCalls > 0 ? limits : null

function readLimits(): Limits | null {
  try {
    const raw = window.localStorage.getItem(LIMITS_KEY)
    if (!raw) return null
    const value: unknown = JSON.parse(raw)
    if (typeof value !== 'object' || value === null) return null
    const record = value as Record<string, unknown>
    const { triangles, drawCalls, width, height } = record
    if (
      typeof triangles !== 'number' ||
      typeof drawCalls !== 'number' ||
      typeof width !== 'number' ||
      typeof height !== 'number'
    ) {
      return null
    }
    return { triangles, drawCalls, width, height }
  } catch {
    return null
  }
}

function writeLimits(limits: Limits): void {
  try {
    window.localStorage.setItem(LIMITS_KEY, JSON.stringify(limits))
  } catch {
    // 隐私模式写不进去，只影响下次刷新
  }
}

/** 混合组合：两边同时按 25/50/75/100% 配，再各来一条单边拉满 */
function mixCombos(limits: Limits): MixCombo[] {
  const triangles = limits.triangles
  const calls = limits.drawCalls
  return [
    { id: 'q25', name: '25%', triangles: triangles * 0.25, calls: calls * 0.25 },
    { id: 'q50', name: '50%', triangles: triangles * 0.5, calls: calls * 0.5 },
    { id: 'q75', name: '75%', triangles: triangles * 0.75, calls: calls * 0.75 },
    { id: 'q100', name: '100%', triangles, calls },
    { id: 'geo', name: '几何流', triangles, calls: calls * 0.2 },
    { id: 'calls', name: '调用流', triangles: triangles * 0.2, calls },
  ]
}

function assessMix(rows: readonly MixRow[]): Summary {
  const ladder = rows.filter((row) => row.combo.id.startsWith('q'))
  const cleared = ladder.filter((row) => row.verdict === 'pass')
  const firstFail = ladder.find((row) => row.verdict !== 'pass')
  const geo = rows.find((row) => row.combo.id === 'geo')
  const calls = rows.find((row) => row.combo.id === 'calls')
  const geoFailed = geo !== undefined && geo.verdict !== 'pass'
  const callsFailed = calls !== undefined && calls.verdict !== 'pass'
  const axis =
    geoFailed && callsFailed
      ? '两条都紧'
      : geoFailed
        ? '三角形先撞墙'
        : callsFailed
          ? 'draw call 先撞墙'
          : '两边叠加才是短板'

  if (!firstFail) {
    return { headline: '两个上限能同时吃满', detail: '100% 档仍稳 60fps，两个维度同时拉满也没撞墙。' }
  }
  const passed = cleared[cleared.length - 1]
  if (!passed) {
    return {
      headline: '混合第一档就掉帧',
      detail: `${ladder[0]!.combo.name} 只有 ${ladder[0]!.stats.fps.toFixed(1)} fps。`,
    }
  }
  const budget = `${formatCount(passed.stats.triangles)} 三角形 + ${passed.stats.drawCalls.toLocaleString('en-US')} draw call`
  return {
    headline: `${passed.combo.name} 以内两边能同时吃满`,
    detail: `约 ${budget}；${firstFail.combo.name} 掉到 ${firstFail.stats.fps.toFixed(0)} fps，${axis}。`,
  }
}

/** 屏幕刷新率：中位帧间隔的倒数 */
function readRefreshHz(): Promise<number> {
  return new Promise((resolve) => {
    const stamps: number[] = []
    const tick = (at: number): void => {
      stamps.push(at)
      if (stamps.length < 41) {
        requestAnimationFrame(tick)
        return
      }
      const gaps = stamps
        .slice(1)
        .map((value, index) => value - stamps[index]!)
        .sort((a, b) => a - b)
      const median = gaps[Math.floor(gaps.length / 2)]!
      resolve(Math.max(1, Math.round(1000 / median)))
    }
    requestAnimationFrame(tick)
  })
}

export function BenchView() {
  const [mode, setMode] = createSignal<BenchMode>('triangles')
  const [ratio, setRatio] = createSignal(Math.min(window.devicePixelRatio, 2))
  const [live, setLive] = createSignal<BenchStats | null>(null)
  const [gpu, setGpu] = createSignal('…')
  const [hz, setHz] = createSignal(0)
  const [rows, setRows] = createSignal<StepRow[]>([])
  const [mixRows, setMixRows] = createSignal<MixRow[]>([])
  const [limits, setLimits] = createSignal<Limits | null>(null)
  const [summary, setSummary] = createSignal<Summary | null>(null)
  const [phase, setPhase] = createSignal('')
  const [running, setRunning] = createSignal(false)
  const [ready, setReady] = createSignal(false)
  const [failure, setFailure] = createSignal<string | null>(null)

  let host: HTMLDivElement | undefined
  let scene: BenchScene | null = null
  let disposed = false
  let cancelled = false

  const anchors = (): Limits | null => usableLimits(limits())

  const value = (pick: (stats: BenchStats) => number, digits: number): string => {
    const stats = live()
    return stats ? pick(stats).toFixed(digits) : '—'
  }

  const count = (pick: (stats: BenchStats) => number): string => {
    const stats = live()
    return stats ? formatCount(pick(stats)) : '—'
  }

  const runScan = async (): Promise<void> => {
    const bench = scene
    const active = mode()
    if (!bench || running() || active === 'mixed') return
    cancelled = false
    setRunning(true)
    setRows([])
    setSummary(null)
    setPhase('准备')
    const targets = active === 'triangles' ? TRIANGLE_TARGETS : DRAW_CALL_TARGETS
    let best: { load: number; stats: BenchStats } | null = null
    let failedAt: number | null = null
    let failedFps = 0

    const sample = async (target: number): Promise<BenchStats | null> => {
      setPhase(`采样 ${formatLoad(target, active)}`)
      bench.setLoad(target)
      const stats = await bench.measure(SAMPLE_MS)
      if (stats) setRows((prev) => [...prev, { load: target, stats, pass: stats.fps >= PASS_FPS }])
      return stats
    }

    try {
      for (const target of targets) {
        if (cancelled) return
        const stats = await sample(target)
        if (!stats) {
          if (!cancelled) {
            setSummary({
              headline: '测量中断',
              detail: '页面切到后台时 rAF 会暂停，回到前台再测。',
            })
          }
          return
        }
        if (stats.fps >= PASS_FPS) {
          best = { load: target, stats }
        } else {
          failedAt = target
          failedFps = stats.fps
          break
        }
      }

      if (cancelled) return

      if (best && failedAt !== null) {
        let low = best
        let high = failedAt
        for (let round = 0; round < REFINE_ROUNDS; round++) {
          const mid = Math.round(Math.sqrt(low.load * high))
          if (mid <= low.load || mid >= high) break
          const stats = await sample(mid)
          if (!stats) {
            if (!cancelled) setSummary({ headline: '测量中断', detail: '最后一档没拿到帧。' })
            return
          }
          if (stats.fps >= PASS_FPS) {
            low = { load: mid, stats }
          } else {
            high = mid
            failedAt = mid
            failedFps = stats.fps
          }
        }
        best = low
      }

      if (best === null) {
        setSummary({
          headline: '第一档就不到 60fps',
          detail: `${formatLoad(targets[0]!, active)} 只有 ${failedFps.toFixed(1)} fps。`,
        })
        return
      }
      const passed = best
      if (failedAt === null) {
        setSummary({
          headline: `${formatLoad(passed.load, active)} 稳住 60fps`,
          detail: `已到压测上限，继续加量要改代码。实测 ${passed.stats.fps.toFixed(1)} fps。`,
        })
      } else {
        setSummary({
          headline: `${formatLoad(passed.load, active)} 稳住 60fps`,
          detail: `下一档 ${formatLoad(failedAt, active)} 掉到 ${failedFps.toFixed(1)} fps。`,
        })
      }

      // 记下这条上限，混合模式按两条上限配比
      const previous = limits()
      const next: Limits = {
        triangles: active === 'triangles' ? passed.load : previous?.triangles ?? 0,
        drawCalls: active === 'drawcalls' ? passed.load : previous?.drawCalls ?? 0,
        width: passed.stats.width,
        height: passed.stats.height,
      }
      setLimits(next)
      writeLimits(next)
    } finally {
      setRunning(false)
      setPhase('')
    }
  }

  const runMixed = async (): Promise<void> => {
    const bench = scene
    const anchor = anchors()
    if (!bench || running() || !anchor) return
    cancelled = false
    setRunning(true)
    setMixRows([])
    setSummary(null)
    const combos = mixCombos(anchor)
    const collected: MixRow[] = []

    try {
      for (const combo of combos) {
        if (cancelled) return
        setPhase(
          `混合 ${combo.name}：${formatCount(combo.triangles)} 三角形 + ${Math.round(
            combo.calls,
          ).toLocaleString('en-US')} draw call`,
        )
        bench.setMix({ triangles: combo.triangles, calls: combo.calls })
        const stats = await bench.measure(SAMPLE_MS)
        if (!stats) {
          if (!cancelled) {
            setSummary({
              headline: '测量中断',
              detail: '页面切到后台时 rAF 会暂停，回到前台再测。',
            })
          }
          return
        }
        const row: MixRow = { combo, stats, verdict: mixVerdict(stats.fps) }
        collected.push(row)
        setMixRows((prev) => [...prev, row])
      }
      setSummary(assessMix(collected))
    } finally {
      setRunning(false)
      setPhase('')
    }
  }

  const switchMode = (next: BenchMode): void => {
    if (running() || !scene || next === mode()) return
    setMode(next)
    scene.setMode(next)
    setRows([])
    setMixRows([])
    setSummary(null)
    if (next === 'triangles') {
      scene.setLoad(PREVIEW_TRIANGLES)
    } else if (next === 'drawcalls') {
      scene.setLoad(PREVIEW_DRAW_CALLS)
    } else {
      const anchor = anchors()
      scene.setMix(
        anchor
          ? { triangles: anchor.triangles * 0.25, calls: anchor.drawCalls * 0.25 }
          : PREVIEW_MIX,
      )
    }
  }

  const switchRatio = (next: number): void => {
    if (running() || !scene || next === ratio()) return
    setRatio(next)
    scene.setPixelRatio(next)
  }

  onMount(() => {
    setGpu(readGpuName())
    setLimits(readLimits())
    void readRefreshHz().then((value) => {
      if (!disposed) setHz(value)
    })
    void (async () => {
      if (!host) return
      try {
        const created = await createBenchScene(host, {
          onLive: (stats) => {
            if (!disposed) setLive(stats)
          },
        })
        if (disposed) {
          created.dispose()
          return
        }
        scene = created
        created.setLoad(PREVIEW_TRIANGLES)
        setReady(true)
      } catch (error) {
        setFailure(error instanceof Error ? error.message : String(error))
      }
    })()
  })

  onCleanup(() => {
    disposed = true
    cancelled = true
    scene?.dispose()
    scene = null
  })

  return (
    <main class="bench">
      <header class="bench_head">
        <div class="bench_title">
          性能压测<span class="bench_subtitle">three.js · WebGPU</span>
        </div>
        <div class="bench_meta">
          <span class="bench_meta-gpu" title={gpu()}>
            {gpu()}
          </span>
          <span class="bench_dot" />
          <span>{hz() > 0 ? `${hz()} Hz` : '…'}</span>
        </div>
      </header>

      <div class="bench_body">
        <aside class="bench_panel">
          <Show when={failure()}>
            <section class="bench_card bench_failure">
              <span class="bench_failure-title">场景没起来</span>
              <span class="bench_failure-detail">{failure()}</span>
            </section>
          </Show>

          <section class="bench_card">
            <div class="bench_tabs">
              <button
                type="button"
                class="bench_tab"
                classList={{ 'bench_tab-on': mode() === 'triangles' }}
                disabled={running()}
                onClick={() => switchMode('triangles')}
              >
                三角形
              </button>
              <button
                type="button"
                class="bench_tab"
                classList={{ 'bench_tab-on': mode() === 'drawcalls' }}
                disabled={running()}
                onClick={() => switchMode('drawcalls')}
              >
                Draw Call
              </button>
              <button
                type="button"
                class="bench_tab"
                classList={{ 'bench_tab-on': mode() === 'mixed' }}
                disabled={running()}
                onClick={() => switchMode('mixed')}
              >
                混合
              </button>
            </div>
            <Show when={mode() === 'mixed'}>
              <div class="bench_anchor">
                <Show
                  when={anchors()}
                  fallback={
                    <span class="bench_hint">
                      先跑「三角形」和「Draw Call」两条扫描，上限会记在本机，混合按它配比。
                    </span>
                  }
                >
                  {(anchor) => (
                    <>
                      <span class="bench_anchor-line">
                        基准 {formatCount(anchor().triangles)} 三角形 /{' '}
                        {anchor().drawCalls.toLocaleString('en-US')} draw call
                      </span>
                      <span class="bench_hint">
                        画布 {anchor().width}×{anchor().height}；组合按 25 / 50 / 75 / 100% 配比，另加两条单边拉满。
                      </span>
                    </>
                  )}
                </Show>
              </div>
            </Show>
            <div class="bench_controls">
              <span class="bench_label">像素比</span>
              <div class="bench_tabs bench_tabs-small">
                <For each={[1, 2]}>
                  {(value) => (
                    <button
                      type="button"
                      class="bench_tab"
                      classList={{ 'bench_tab-on': ratio() === value }}
                      disabled={running()}
                      onClick={() => switchRatio(value)}
                    >
                      {value}×
                    </button>
                  )}
                </For>
              </div>
            </div>
            <div class="bench_controls">
              <button
                type="button"
                class="bench_button"
                disabled={
                  !ready() ||
                  running() ||
                  failure() !== null ||
                  (mode() === 'mixed' && !anchors())
                }
                onClick={() => void (mode() === 'mixed' ? runMixed() : runScan())}
              >
                开始测试
              </button>
              <button
                type="button"
                class="bench_button bench_button-ghost"
                disabled={!running()}
                onClick={() => {
                  cancelled = true
                }}
              >
                停止
              </button>
            </div>
            <span class="bench_hint">
              {running()
                ? phase()
                : mode() === 'mixed'
                  ? `每次采样 ${SAMPLE_MS / 1000}s；场景 = 地面 30% 三角形 + 4 组实例 40% + 独立网格 30% + 2 层透明叠加。`
                  : `每档采样 ${SAMPLE_MS / 1000}s，低于 ${PASS_FPS}fps 即停；先粗扫再二分两轮。`}
            </span>
          </section>

          <section class="bench_card">
            <div class="bench_stats">
              <div class="bench_stat">
                <span class="bench_stat-label">fps</span>
                <span class="bench_stat-value">{value((stats) => stats.fps, 1)}</span>
              </div>
              <div class="bench_stat">
                <span class="bench_stat-label">帧时间</span>
                <span class="bench_stat-value">{value((stats) => stats.frameMs, 1)} ms</span>
              </div>
              <div class="bench_stat">
                <span class="bench_stat-label">三角形</span>
                <span class="bench_stat-value">{count((stats) => stats.triangles)}</span>
              </div>
              <div class="bench_stat">
                <span class="bench_stat-label">draw call</span>
                <span class="bench_stat-value">{value((stats) => stats.drawCalls, 0)}</span>
              </div>
              <div class="bench_stat">
                <span class="bench_stat-label">CPU</span>
                <span class="bench_stat-value">{value((stats) => stats.cpuMs, 2)} ms</span>
              </div>
              <div class="bench_stat">
                <span class="bench_stat-label">画布</span>
                <span class="bench_stat-value">
                  {live() ? `${live()!.width}×${live()!.height}` : '—'}
                </span>
              </div>
            </div>
          </section>

          <Show when={summary()}>
            <section class="bench_card bench_result">
              <span class="bench_result-headline">{summary()!.headline}</span>
              <span class="bench_result-detail">{summary()!.detail}</span>
            </section>
          </Show>

          <section class="bench_card">
            <Show
              when={mode() === 'mixed'}
              fallback={
                <>
                  <div class="bench_steps-head">
                    <span>{mode() === 'triangles' ? '三角形' : 'draw call'}</span>
                    <span>fps</span>
                    <span>CPU</span>
                    <span>判定</span>
                  </div>
                  <div class="bench_steps">
                    <For each={rows()}>
                      {(row) => (
                        <div class="bench_step" classList={{ 'bench_step-fail': !row.pass }}>
                          <span>
                            {mode() === 'triangles'
                              ? formatCount(row.stats.triangles)
                              : row.stats.drawCalls.toLocaleString('en-US')}
                          </span>
                          <span>{row.stats.fps.toFixed(1)}</span>
                          <span>{row.stats.cpuMs.toFixed(1)}</span>
                          <span>{row.pass ? '稳' : '掉帧'}</span>
                        </div>
                      )}
                    </For>
                  </div>
                  <Show when={rows().length === 0}>
                    <span class="bench_hint">还没数据，点「开始测试」。</span>
                  </Show>
                </>
              }
            >
              <div class="bench_steps-head bench_mix-head">
                <span>组合</span>
                <span>三角形</span>
                <span>draw call</span>
                <span>fps</span>
                <span>CPU</span>
                <span>结论</span>
              </div>
              <div class="bench_steps">
                <For each={mixRows()}>
                  {(row) => (
                    <div class="bench_step bench_mix-row">
                      <span>{row.combo.name}</span>
                      <span>{formatCount(row.stats.triangles)}</span>
                      <span>{row.stats.drawCalls.toLocaleString('en-US')}</span>
                      <span>{row.stats.fps.toFixed(1)}</span>
                      <span>{row.stats.cpuMs.toFixed(1)}</span>
                      <span class={`bench_mix-verdict bench_mix-${row.verdict}`}>
                        {VERDICT_LABEL[row.verdict]}
                      </span>
                    </div>
                  )}
                </For>
              </div>
              <Show when={mixRows().length === 0}>
                <span class="bench_hint">还没数据，点「开始测试」跑 6 组。</span>
              </Show>
            </Show>
          </section>
        </aside>

        <div class="bench_stage">
          <div class="bench_canvas" ref={host} />
          <div class="bench_hud">
            <span class="bench_hud-fps">{value((stats) => stats.fps, 1)}</span>
            <span class="bench_hud-unit">fps</span>
            <span class="bench_hud-sep" />
            <span class="bench_hud-detail">
              {count((stats) => stats.triangles)} 三角形 · {value((stats) => stats.drawCalls, 0)}{' '}
              draw call
            </span>
          </div>
        </div>
      </div>
    </main>
  )
}
