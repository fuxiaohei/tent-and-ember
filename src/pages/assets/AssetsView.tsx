/**
 * 素材页：左侧栏列出四张地面样张，右侧四宫格按 45° / 135° / 225° / 315° 展示选中的那一件；
 * 第一格右上角的放大按钮可以把它铺满整块四宫格。
 *
 * 画面全部交给 `assetScene` 的四个展示格，页面只负责：选谁、四宫格还是单图、每帧喂时间。
 * 选中的素材跟地址栏同步（`?asset=dense-forest`），刷新 / 分享都能回到同一张样张。
 */
import { For, Show, createEffect, createSignal, onMount } from 'solid-js'
import {
  buildAssetGroups,
  type AssetId,
  type AssetSpecimen,
  type GroundSpecimen,
} from '@src/game/core/hex/specimens'
import { PANEL_AZIMUTHS, createAssetPanel, type AssetPanelHandle } from '@src/game/render/assetScene'
import { strings } from '@src/strings'
import {
  IconArrowLeft,
  IconExpand,
  IconShrink,
  IconTriangles,
} from '@src/ui/icons'

/** 单帧最多推进的现实毫秒数：切后台回来别让树摆跳一大段 */
const MAX_FRAME_MS = 250

export function AssetsView() {
  // 样张是纯数据、确定性的：组件建出来就有一份
  const groups = buildAssetGroups()
  const specimens = groups.flatMap((group) => group.specimens)
  /** 地址栏里指定的那一件：认得出就用它，认不出当作没给 */
  const requested = ((): AssetId | null => {
    const raw = new URLSearchParams(window.location.search).get('asset')
    return specimens.some((specimen) => specimen.id === raw) ? (raw as AssetId) : null
  })()
  const [selected, setSelected] = createSignal<AssetId>(requested ?? specimens[0]!.id)
  /** 第一格是否铺满整块四宫格 */
  const [zoomed, setZoomed] = createSignal(false)
  const [failed, setFailed] = createSignal(false)
  /** 当前样张在一格里画了多少三角形（四格一样，只取第一格报的数） */
  const [triangles, setTriangles] = createSignal<number | null>(null)

  const panels: (HTMLDivElement | undefined)[] = []
  const handles: (AssetPanelHandle | null)[] = []

  const current = (): AssetSpecimen => specimens.find((specimen) => specimen.id === selected())!

  const nameOf = (specimen: AssetSpecimen): string => strings.tile.elementName[specimen.id]

  /** 地面样张的数量：树林数树，石滩数石头 */
  const countOf = (specimen: GroundSpecimen): string =>
    specimen.trees.length > 0
      ? strings.assets.trees(specimen.trees.length)
      : strings.assets.stones(specimen.rocks.length)

  const metaOf = (specimen: AssetSpecimen): string =>
    `${strings.tile.terrainName[specimen.terrain]} · ${countOf(specimen)}`

  const noteOf = (): string => {
    const specimen = current()
    return strings.assets.note(
      nameOf(specimen),
      strings.tile.terrainName[specimen.terrain],
      countOf(specimen),
    )
  }

  onMount(() => {
    let disposed = false
    let raf = 0
    let last = performance.now()

    // 四个格子各建一个渲染器（独立卡片，放大时其余三格直接藏起来）
    void Promise.allSettled(
      PANEL_AZIMUTHS.map((azimuth, index) =>
        createAssetPanel(panels[index]!, {
          azimuth,
          onTrianglesChange: index === 0 ? setTriangles : undefined,
        }),
      ),
    ).then((results) => {
      const created = results.flatMap((result) =>
        result.status === 'fulfilled' ? [result.value] : [],
      )
      // 渲染器初始化完成前就离开了页面：直接回收
      if (disposed) {
        for (const handle of created) handle.dispose()
        return
      }
      const rejected = results.filter(
        (result): result is PromiseRejectedResult => result.status === 'rejected',
      )
      if (rejected.length > 0) {
        console.error('failed to create asset panels', rejected.map((result) => result.reason))
        for (const handle of created) handle.dispose()
        setFailed(true)
        return
      }
      created.forEach((handle, index) => {
        handles[index] = handle
        handle.setSpecimen(current())
      })
      const tick = (now: number): void => {
        raf = requestAnimationFrame(tick)
        const elapsed = Math.min(now - last, MAX_FRAME_MS) / 1000
        last = now
        // 单图模式只推进露出来的那一格
        const visible = zoomed() ? 1 : handles.length
        for (let index = 0; index < visible; index++) handles[index]?.advance(elapsed)
      }
      raf = requestAnimationFrame(tick)
    })
      .catch((error: unknown) => {
        if (disposed) return
        console.error('failed to set up asset panels', error)
        setFailed(true)
      })

    return () => {
      disposed = true
      cancelAnimationFrame(raf)
      for (const handle of handles) handle?.dispose()
    }
  })

  // 换素材就写回地址栏：用 replaceState，点十次也只留一条历史记录
  createEffect(() => {
    const id = selected()
    const url = new URL(window.location.href)
    if (url.searchParams.get('asset') === id) return
    url.searchParams.set('asset', id)
    window.history.replaceState(null, '', url)
  })

  // 换样张：四个格子一起换（各自保留自己的方位角）
  createEffect(() => {
    const specimen = current()
    for (const handle of handles) handle?.setSpecimen(specimen)
  })

  return (
    <main class="assets" aria-label={strings.assets.label}>
      <header class="assets_header">
        <a class="assets_back" href="/">
          <IconArrowLeft size={16} />
          <span>{strings.assets.back}</span>
        </a>
        <h1 class="assets_title">{strings.assets.title}</h1>
        {/* 素材用量：原始整数，不做 K/M/B 进位 */}
        <span
          class="assets_stat"
          role="img"
          title={strings.assets.triangles}
          aria-label={
            triangles() === null
              ? strings.assets.triangles
              : strings.assets.trianglesValue(triangles()!)
          }
        >
          <IconTriangles size={16} />
          <span class="assets_stat-value">
            {triangles() === null ? '--' : triangles()!.toLocaleString('en-US')}
          </span>
        </span>
        <div class="assets_subheader">
          <p class="assets_note">{noteOf()}</p>
        </div>
      </header>

      <div class="assets_body">
        <nav class="assets_sidebar" aria-label={strings.assets.gallery}>
          <section class="assets_group">
            <h2 class="assets_group-title-wrap">
              <span class="assets_group-title">{strings.assets.group}</span>
            </h2>
            <div class="assets_group-items">
              <For each={specimens}>
                {(specimen) => (
                  <button
                    type="button"
                    class="assets_item"
                    classList={{ 'assets_item-active': specimen.id === selected() }}
                    aria-pressed={specimen.id === selected() ? 'true' : 'false'}
                    onClick={() => setSelected(specimen.id)}
                  >
                    <span class="assets_item-name">{nameOf(specimen)}</span>
                    <span class="assets_item-meta">{metaOf(specimen)}</span>
                  </button>
                )}
              </For>
            </div>
          </section>
          <p class="assets_hint">{strings.assets.views}</p>
        </nav>

        <div class="assets_gallery" classList={{ 'assets_gallery-single': zoomed() }}>
          <For each={PANEL_AZIMUTHS.map((_, index) => index)}>
            {(slot) => (
              <div class="assets_panel" ref={panels[slot]}>
                <Show when={slot === 0}>
                  <button
                    type="button"
                    class="assets_zoom"
                    title={zoomed() ? strings.assets.restore : strings.assets.zoom}
                    aria-label={zoomed() ? strings.assets.restore : strings.assets.zoom}
                    aria-pressed={zoomed() ? 'true' : 'false'}
                    onClick={() => setZoomed((value) => !value)}
                  >
                    {zoomed() ? <IconShrink size={16} /> : <IconExpand size={16} />}
                  </button>
                </Show>
              </div>
            )}
          </For>
        </div>
      </div>

      <Show when={failed()}>
        <p class="assets_message">{strings.render.unsupported}</p>
      </Show>
    </main>
  )
}
