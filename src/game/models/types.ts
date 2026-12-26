/**
 * 模型层的词汇表：一份几何交出去时要带上、场景与材质都要认得的类型。
 * 只收跨文件的组合类型；单件自己的类型跟单件走（如 `TreeBatch` 在 `treeModel.ts`）。
 */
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
