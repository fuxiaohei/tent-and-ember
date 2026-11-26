/**
 * 首页：只有一块网格。
 *
 * 场景是命令式的 three 代码，这里只负责「挂上去 / 拆干净」，
 * 以及 WebGL 起不来时给一句人话。
 */
import { Show, createSignal, onCleanup, onMount } from 'solid-js'
import { createHexGridScene } from '@src/game/render/hexGridScene'

export function HomeView() {
  let container!: HTMLDivElement
  const [failure, setFailure] = createSignal<string | null>(null)

  onMount(() => {
    try {
      const scene = createHexGridScene(container)
      onCleanup(() => scene.dispose())
    } catch (error) {
      console.error(error)
      setFailure('这个浏览器画不出 WebGL 画布。')
    }
  })

  return (
    <div class="home" ref={container}>
      <Show when={failure()}>
        <p class="home_message">{failure()}</p>
      </Show>
    </div>
  )
}