/**
 * 首页：ECS 世界 + 网格场景 + 左下角视角工具栏。
 * 页面每帧只把现实秒数塞进世界；场景由 `createHexGridScene` 挂到容器里，相机内部处理。
 */
import { Show, createSignal, onCleanup, onMount } from 'solid-js'
import { GRID_FRAME } from '@src/game/core/hex/grid'
import {
  createHexGridScene,
  type CameraMode,
  type HexGridScene,
  type SceneStats,
} from '@src/game/render/hexGridScene'
import { createGameWorld } from '@src/game/world/gameWorld'
import { DebugBar } from '@src/pages/home/DebugBar'
import { ViewToolbar } from '@src/pages/home/ViewToolbar'

/** 单帧最多推进的现实毫秒数：切后台回来别让世界时钟跳一大段 */
const MAX_FRAME_MS = 250

export function HomeView() {
  let container!: HTMLDivElement
  const [failure, setFailure] = createSignal<string | null>(null)
  const [mode, setMode] = createSignal<CameraMode>('pan')
  const [zoom, setZoom] = createSignal(1)
  const [stats, setStats] = createSignal<SceneStats | null>(null)
  let scene: HexGridScene | null = null

  onMount(() => {
    const world = createGameWorld({ frame: GRID_FRAME })

    // 世界每帧推进一次；场景自己不开循环，只在尺寸 / 视角变化后重绘
    let raf = 0
    let lastFrame = performance.now()
    let tickFailureReported = false
    const advance = (now: number): void => {
      raf = requestAnimationFrame(advance)
      world.input.realSeconds = Math.min(now - lastFrame, MAX_FRAME_MS) / 1000
      lastFrame = now
      const result = world.tick()
      if (!result.ok && !tickFailureReported) {
        tickFailureReported = true
        console.error('game world tick failed', result.error)
      }
    }
    raf = requestAnimationFrame(advance)

    // 场景异步就绪：卸载时可能还没回来
    let disposed = false
    createHexGridScene(container, {
      grid: world.view().grid,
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
      })
      .catch((error: unknown) => {
        console.error(error)
        setFailure('这个浏览器画不出 3D 画布。')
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
      </Show>
      <Show when={failure()}>
        <p class="home_message">{failure()}</p>
      </Show>
    </div>
  )
}