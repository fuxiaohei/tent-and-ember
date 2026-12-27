/**
 * 模型层的词汇表：一份几何交出去时要带上、场景与材质都要认得的类型。
 * 只收跨文件的组合类型；单件自己的类型跟单件走（如 `TreeBatch` 在 `treeModel.ts`）。
 */
import type { BufferGeometry } from 'three/webgpu'
import type { TreeCover } from '@src/game/core/hex/trees'

/**
 * 一棵树要摆起来的那几个数：地图生成的 `TreePlacement` 满足它。
 * 位置以「所占那格的中心」为原点。
 */
export interface TreeItem {
  /** 只有林地长林下草，别的树脚边留空。 */
  readonly cover?: TreeCover
  readonly x: number
  readonly z: number
  readonly scale: number
  readonly yaw: number
  readonly tone: number
  readonly variant: number
  readonly bendX: number
  readonly bendZ: number
  readonly swayPhase: number
  readonly swayAmp: number
  readonly swayRate: number
  /** 雪盖 0/1：世界按雪量逐件打；没给跟色板的 `snow` */
  readonly snow?: number
  /** 幼林标：生长中的小树不参与盖雪 */
  readonly young?: boolean
}

/**
 * 一座建筑的建成几何：本体 / 贴地软影 / 门洞暖光；居所的火堆多带焰与光池。
 * 位置以「所占那格的中心」为原点。
 */
export interface BuildingFigure {
  readonly body: BufferGeometry
  readonly shadow: BufferGeometry
  /** 门洞与窗里的暖光：夜里才点 */
  readonly doorGlow: BufferGeometry
  /** 火堆焰（根在原点，摆到 `flameAt`）与地表光池 */
  readonly flame?: BufferGeometry
  readonly glow?: BufferGeometry
  readonly flameAt?: { readonly x: number; readonly y: number; readonly z: number }
}
