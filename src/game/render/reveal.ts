/**
 * 逐格显形：图一次铺满，动画只调透明度。
 *
 * 每顶点一个「显形序」属性（`-1` = 常显的旧图，`0..1` = 淡入的顺序），
 * 所有层的材质共用一个进度 uniform，`opacityNode` = 平滑扫过该序的量。
 * 边缘线 / 树影都跟着自己那格的 alpha 走，不会叠出来。
 */
import { Float32BufferAttribute, type BufferGeometry, type Node } from 'three/webgpu'
import { attribute, smoothstep, uniform } from 'three/tsl'

/** 显形淡入的节点类型：TSL 的浮点表达式 */
export type RevealAlpha = Node<'float'>

/** 显形序的属性名 */
const REVEAL_ORDER = 'revealOrder'
/** 淡入带宽（序的 0..1 刻度上）：波前附近这一段是半透明 */
export const REVEAL_FADE = 0.08
/** 全显的进度值：最后一档序也能扫过淡入带 */
export const REVEAL_FULL = 1 + REVEAL_FADE

export interface SceneReveal {
  /** 显形进度：`-REVEAL_FADE` = 只有旧图，`1 + REVEAL_FADE` = 全显 */
  readonly progress: ReturnType<typeof uniform>
  /** 接进材质 `opacityNode` 的平滑淡入 */
  alpha(): RevealAlpha
  /** 给一份世界坐标几何补显形序（逐顶点按建它时的 `orderOf`） */
  attach(geometry: BufferGeometry): void
  /** 换一份显形序（解锁下一块时焦点变了）：下一次 `attach` 起生效 */
  setOrderOf(orderOf: (x: number, z: number) => number): void
}

export function createSceneReveal(initial: (x: number, z: number) => number): SceneReveal {
  const progress = uniform(-REVEAL_FADE)
  let orderOf = initial
  return {
    progress,
    alpha: () => {
      const order = attribute(REVEAL_ORDER, 'float')
      return smoothstep(order, order.add(REVEAL_FADE), progress)
    },
    attach(geometry) {
      const position = geometry.getAttribute('position')
      if (position === undefined) return
      const orders = new Float32Array(position.count)
      for (let index = 0; index < position.count; index++) {
        orders[index] = orderOf(position.getX(index), position.getZ(index))
      }
      geometry.setAttribute(REVEAL_ORDER, new Float32BufferAttribute(orders, 1))
    },
    setOrderOf(next) {
      orderOf = next
    },
  }
}
