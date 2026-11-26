/**
 * 首页：ECS 世界 + 网格场景 + 右下角地块信息。
 * 页面每帧只把现实秒数塞进世界；场景由 `createHexGridScene` 挂到容器里，相机与拾取内部处理。
 */
import { Show, createMemo, createSignal, onCleanup, onMount } from 'solid-js'
import type { TileCoord } from '@src/game/core/hex/coords'
import { GRID_FRAME } from '@src/game/core/hex/grid'
import type { TileMap } from '@src/game/core/hex/tiles'
import {
  createHexGridScene,
  type CameraMode,
  type HexGridScene,
  type SceneStats,
} from '@src/game/render/hexGridScene'
import { createGameWorld } from '@src/game/world/gameWorld'
import { strings } from '@src/strings'
import { DebugBar } from '@src/pages/home/DebugBar'
import { TileInfoCard } from '@src/pages/home/TileInfoCard'
import { nextSelectedTile } from '@src/pages/home/tileSelection'
import { ViewToolbar } from '@src/pages/home/ViewToolbar'

/** 单帧最多推进的现实毫秒数：切后台回来别让世界时钟跳一大段 */
const MAX_FRAME_MS = 250

export function HomeView() {
  let container!: HTMLDivElement
  const [failure, setFailure] = createSignal<string | null>(null)
  const [mode, setMode] = createSignal<CameraMode>('pan')
  const [zoom, setZoom] = createSignal(1)
  const [stats, setStats] = createSignal<SceneStats | null>(null)
  const [selected, setSelected] = createSignal<TileCoord | null>(null)
  const [tileMap, setTileMap] = createSignal<TileMap | null>(null)
  let scene: HexGridScene | null = null

  /** 选中的地块 → 面板读数；地图还没就绪时先不显示 */
  const tileInfo = createMemo(() => {
    const at = selected()
    const map = tileMap()
    if (at === null || map === null) return null
    const info = map.get(at)
    return info === undefined || !info.inside
      ? null
      : { coord: at, terrain: info.terrain, element: info.element }
  })

  /** 点同一格收起，点别的格换过去；点空白保持原样 */
  const pickTile = (coord: TileCoord | null): void => {
    const current = selected()
    const next = nextSelectedTile(current, coord)
    if (next === current) return
    setSelected(next)
    scene?.setSelected(next)
  }

  onMount(() => {
    const world = createGameWorld({ frame: GRID_FRAME })

    // 世界与树摆共用页面这一个 rAF；场景自己不开循环
    let raf = 0
    let lastFrame = performance.now()
    let tickFailureReported = false
    const advance = (now: number): void => {
      raf = requestAnimationFrame(advance)
      const elapsed = Math.min(now - lastFrame, MAX_FRAME_MS) / 1000
      lastFrame = now
      world.input.realSeconds = elapsed
      const result = world.tick()
      if (!result.ok && !tickFailureReported) {
        tickFailureReported = true
        console.error('game world tick failed', result.error)
      }
      scene?.advance(elapsed)
    }
    raf = requestAnimationFrame(advance)

    // 场景异步就绪：卸载时可能还没回来
    let disposed = false
    const view = world.view()
    setTileMap(view.tiles)
    createHexGridScene(container, {
      grid: view.grid,
      tiles: view.tiles,
      props: view.props,
      onTileClick: pickTile,
      onZoomChange: setZoom,
      onStatsChange: setStats,
    })
      .then((created) => {
        if (disposed) {
          created.dispose()
          return
        }
        scene = created
        // 建场景期间点过工具栏的话，补上当前模式
        created.setMode(mode())
        created.setSelected(selected())
      })
      .catch((error: unknown) => {
        console.error(error)
        setFailure(strings.render.unsupported)
      })
    onCleanup(() => {
      disposed = true
      cancelAnimationFrame(raf)
      scene?.dispose()
      scene = null
    })
  })

  /** 切拖拽模式：场景拿它决定左键拖拽是平移还是旋转 */
  const pickMode = (next: CameraMode): void => {
    setMode(next)
    scene?.setMode(next)
  }

  return (
    <div class="home" ref={container}>
      {/* 场景没起来时不摆工具栏：里面每个按钮都靠场景干活 */}
      <Show when={failure() === null}>
        <ViewToolbar
          mode={mode()}
          zoom={zoom()}
          onPickMode={pickMode}
          onReset={() => scene?.resetView()}
        />
        <DebugBar stats={stats()} />
        <Show when={tileInfo()}>
          {(info) => <TileInfoCard coord={info().coord} terrain={info().terrain} />}
        </Show>
      </Show>
      <Show when={failure()}>
        <p class="home_message">{failure()}</p>
      </Show>
    </div>
  )
}