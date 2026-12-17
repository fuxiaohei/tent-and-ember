/**
 * 模型层的词汇表：一份几何交出去时要带上、场景与材质都要认得的类型。
 * 只收跨文件的组合类型；单件自己的类型跟单件走（如 `TreeBatch` 在 `treeModel.ts`）。
 */
import type { BufferGeometry } from 'three/webgpu'
import type { BuildEnter } from '@src/game/core/buildMotion'
import type { TreeCover } from '@src/game/core/hex/trees'

/**
 * 一棵树要摆起来的那几个数：地图生成的 `TreePlacement` 与建筑旁手摆的树都满足它。
 * 位置以「所占那格的中心」为原点。
 */
export interface TreeItem {
  /** 只有林地长林下草，院树脚边留给建筑。 */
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
  /** 雪盖 0/1：世界按雪量逐件打；没给跟色板的 `snow`（素材页「冬雪」档） */
  readonly snow?: number
  /** 幼林标：生长中的小树不参与盖雪 */
  readonly young?: boolean
}

/** 一面旗：几何以旗杆为原点，场景按 `anchor` / `yaw` 摆出去 */
export interface FlagGeometry {
  readonly geometry: BufferGeometry
  readonly yaw: number
  readonly anchor: { readonly x: number; readonly z: number }
}

/**
 * 一串烟：一团团烟合一份几何（一串一个 mesh），`at` 是烟根（火上）。
 * 升腾与停 / 放在渲染层（`render/smokeMaterial.ts`）：逐顶点 `smokeT` 相位 + 浓淡 uniform。
 */
export interface SmokeColumn {
  readonly geometry: BufferGeometry
  readonly at: { readonly x: number; readonly y: number; readonly z: number }
}

/** 一份建筑几何里能挂的件（后四样只有带火的建筑才有） */
export interface BuildingParts {
  readonly body: BufferGeometry
  readonly shadow: BufferGeometry
  readonly doorGlow?: BufferGeometry
  /** 火苗：几何在原点，靠 `flameAt` 挪到火种上 */
  readonly flame?: BufferGeometry
  readonly flameAt?: { readonly x: number; readonly y: number; readonly z: number }
  /** 地面光池：几何已经是世界坐标，不用挪 */
  readonly glow?: BufferGeometry
  /** 烟：烧鱼堆上那串会冒的烟；没烟的建筑不给 */
  readonly smoke?: SmokeColumn
}

/**
 * 建成的一座建筑：能挂的件 + 几面旗 + 栏内哪几棵树。
 *
 * 树不在建筑几何里：它们是树，走 `treeModel.ts` 那一套，所以会风摆、会跟着换季变色。
 */
export interface FinishedBuilding {
  readonly parts: BuildingParts
  readonly flags: readonly FlagGeometry[]
  readonly trees: readonly TreeItem[]
}

/**
 * 施工骨架的一根骨：一块进场的件 —— 建筑件、一面旗或一片树。
 * 骨按 `enter` 在施工进度轴上进场 / 退场，顺序与时间窗在 `campBuildModel.ts` 里排。
 */
export type BuildBone =
  | { readonly kind: 'parts'; readonly parts: BuildingParts; readonly enter: BuildEnter }
  | { readonly kind: 'flag'; readonly flag: FlagGeometry; readonly enter: BuildEnter }
  | { readonly kind: 'trees'; readonly trees: readonly TreeItem[]; readonly enter: BuildEnter }
