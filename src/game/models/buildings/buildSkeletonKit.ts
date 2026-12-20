/**
 * 施工骨架的共用件：骨的本体 / 脚下软阴影包装、进场与拆场工具，
 * 以及各骨架共用的临时件（放线桩、木料、踏架、帆布帐篷骨）。
 *
 * 只产几何数据，位置、比例、配色由各建筑的模型文件给。
 */
import type { BuildEnter } from '@src/game/core/buildMotion'
import type { BuildBone, BuildingParts } from '@src/game/models/types'
import { BASE_Y, GLOW_Y, PALETTE } from '@src/game/models/kit/palette'
import { pushBeam, pushCone, pushLog } from '@src/game/models/kit/primitives'
import { buildingGeometryOf, localFrame } from '@src/game/models/kit/geometry'
import { pushSoftShadow } from '@src/game/models/kit/shadow'
import type { FenceLineShape } from '@src/game/models/kit/fence'
import {
  pushTent,
  pushTentGlow,
  tentSwayRanges,
  type TentShape,
  type TentSway,
  type TentVariant,
} from '@src/game/models/parts/tentModel'
import type { TentFabric } from '@src/game/models/parts/tentPalette'

const C = PALETTE

export interface ShadowSpot {
  readonly x: number
  readonly z: number
  readonly radius: number
}

/** 起手就在、施工全程不动的件：窗开在 0、零时长落定 */
export const STATIC_ENTER: BuildEnter = { kind: 'grow', at: 0, span: 0 }

/** 起手就有、开工后换走的旧件：零时长落定，到 `until` 硬切退场 */
export function oldPresentEnter(until: number): BuildEnter {
  return { kind: 'grow', at: 0, span: 0, until }
}

/** 给已经存在、要退场的骨补上拆场时刻 */
export function withUntil(bone: BuildBone, until: number): BuildBone {
  return { ...bone, enter: { ...bone.enter, until } }
}

const TEAR_FIRST = 1.012
/** 按进场倒序拆场，扩建在旧院回补前拆完；静件和临时件保持原窗。 */
export function finishBuildSkeleton(bones: BuildBone[], tearLast = 1.128): readonly BuildBone[] {
  bones.sort((a, b) => a.enter.at - b.enter.at)
  const builtIndices: number[] = []
  bones.forEach(({ enter }, index) => {
    if (enter.at > 0 && enter.at <= 1 && enter.until === undefined) builtIndices.push(index)
  })
  const span = Math.max(1, builtIndices.length - 1)
  builtIndices.forEach((index, rank) => {
    const until = tearLast - (rank / span) * (tearLast - TEAR_FIRST)
    bones[index] = withUntil(bones[index]!, until)
  })
  return bones
}

/** 一份软阴影几何：按影点撒；没影子的件给空表（BuildingParts 的 shadow 必填） */
export function shadowGeometryOf(
  name: string,
  spots: readonly ShadowSpot[],
): ReturnType<typeof buildingGeometryOf> {
  const positions: number[] = []
  pushSoftShadow(positions, spots)
  return buildingGeometryOf(positions, [], name)
}

/** 一份静件骨：本体一份、脚下软阴影一份；没有影子的件给空阴影 */
export function skeletonBoneFactory(
  prefix: string,
): (
  enter: BuildEnter,
  name: string,
  push: (positions: number[], colors: number[]) => void,
  shadows: readonly ShadowSpot[],
) => BuildBone {
  return (enter, name, push, shadows) => {
    const positions: number[] = []
    const colors: number[] = []
    push(positions, colors)
    return {
      kind: 'parts',
      parts: {
        body: buildingGeometryOf(positions, colors, `${prefix}-${name}`, []),
        shadow: shadowGeometryOf(`${prefix}-${name}-shadow`, shadows),
      },
      enter,
    }
  }
}

export interface TentCanvasOptions {
  /** 门洞暖光画法：缺省 `pushTentGlow` */
  readonly glow?: (positions: number[], colors: number[], sway: TentSway) => void
  /** 跟着帐篷本体一起画的附加件（如大帐的金箍） */
  readonly extra?: (positions: number[], colors: number[]) => void
}

/** 帆布帐篷骨工厂：本体（吃风区间）、脚下软阴影与门洞暖光 */
export function tentCanvasBoneFactory(
  prefix: string,
): (
  enter: BuildEnter,
  name: string,
  shape: TentShape,
  variant: TentVariant,
  fabric: TentFabric,
  shadows: readonly ShadowSpot[],
  options?: TentCanvasOptions,
) => BuildBone {
  return (enter, name, shape, variant, fabric, shadows, options = {}) => {
    const positions: number[] = []
    const colors: number[] = []
    const sway = pushTent(positions, colors, shape, variant, fabric)
    options.extra?.(positions, colors)
    const glowPositions: number[] = []
    const glowColors: number[] = []
    if (options.glow !== undefined) {
      options.glow(glowPositions, glowColors, sway)
    } else {
      pushTentGlow(glowPositions, glowColors, shape, sway, { floorY: GLOW_Y })
    }
    return {
      kind: 'parts',
      parts: {
        body: buildingGeometryOf(
          positions,
          colors,
          `${prefix}-${name}`,
          tentSwayRanges(sway, shape),
        ),
        shadow: shadowGeometryOf(`${prefix}-${name}-shadow`, shadows),
        doorGlow: buildingGeometryOf(glowPositions, glowColors, `${prefix}-${name}-door-glow`),
      },
      enter,
    }
  }
}

/** 等人到岗时骨架已显示旧院，地基只画新院的放线。 */
export function buildExtensionLayout(name: string, lines: readonly FenceLineShape[]): BuildingParts {
  const positions: number[] = []
  const colors: number[] = []
  pushPlanStakes(positions, colors, lines)
  return {
    body: buildingGeometryOf(positions, colors, `${name}-layout`, []),
    shadow: shadowGeometryOf(`${name}-layout-shadow`, []),
  }
}

/** 放线：栏线转折点各插一根小木桩、桩间拉一道细绳 */
export function pushPlanStakes(
  positions: number[],
  colors: number[],
  lines: readonly FenceLineShape[],
): void {
  const pegs = lines.flatMap((line) => line.points)
  for (const [index, peg] of pegs.entries()) {
    pushBeam(
      positions,
      colors,
      [peg.x, BASE_Y * 0.5, peg.z],
      [peg.x, BASE_Y + 0.14, peg.z],
      0.012,
      index % 2 === 0 ? C.wood : C.woodLight,
      5,
      C.endGrain,
    )
    pushCone(positions, colors, peg.x, peg.z, 0.014, BASE_Y + 0.135, 0.018, 5, C.endGrain)
  }
  for (const line of lines) {
    for (let index = 0; index < line.points.length - 1; index++) {
      const from = line.points[index]!
      const to = line.points[index + 1]!
      pushBeam(
        positions,
        colors,
        [from.x, BASE_Y + 0.1, from.z],
        [to.x, BASE_Y + 0.1, to.z],
        0.005,
        C.rope,
        4,
      )
    }
  }
}

/** 修栏的木料：三根原木码成两层，搁在工地入口；`large` 是粗料（大营 / 大帐），`small` 是细料（院子） */
export function pushTimberKit(
  positions: number[],
  colors: number[],
  spot: { readonly x: number; readonly z: number; readonly yaw: number },
  size: 'large' | 'small',
): void {
  const dims =
    size === 'large'
      ? { across: 0.055, lift: 0.05, half: 0.26, radius: 0.028, base: 0.028 }
      : { across: 0.045, lift: 0.048, half: 0.18, radius: 0.026, base: 0.026 }
  const at = localFrame(spot.x, spot.z, spot.yaw)
  for (const [across, lift] of [
    [-dims.across, 0],
    [dims.across, 0],
    [0, dims.lift],
  ] as const) {
    const [fromX, fromZ] = at(-dims.half, across)
    const [toX, toZ] = at(dims.half, across)
    pushLog(
      positions,
      colors,
      [fromX, BASE_Y + dims.base + lift, fromZ],
      [toX, BASE_Y + dims.base + lift, toZ],
      dims.radius,
      7,
      across === 0 ? C.bark : C.woodLight,
      false,
    )
  }
}

/** 施工踏架的马凳：两条 A 字腿顶一根横杠 —— 铺布时垫脚，布撑完拆走 */
export function pushScaffoldTrestle(
  positions: number[],
  colors: number[],
  spot: { readonly x: number; readonly z: number },
): void {
  const { x, z } = spot
  for (const side of [-1, 1]) {
    pushBeam(
      positions,
      colors,
      [x - 0.06, BASE_Y * 0.6, z + side * 0.15],
      [x, BASE_Y + 0.26, z + side * 0.05],
      0.016,
      side < 0 ? C.wood : C.bark,
      6,
      C.endGrain,
    )
    pushBeam(
      positions,
      colors,
      [x + 0.1, BASE_Y * 0.6, z + side * 0.15],
      [x + 0.03, BASE_Y + 0.26, z + side * 0.05],
      0.016,
      side < 0 ? C.bark : C.wood,
      6,
      C.endGrain,
    )
  }
  pushBeam(
    positions,
    colors,
    [x, BASE_Y + 0.27, z - 0.1],
    [x + 0.03, BASE_Y + 0.27, z + 0.1],
    0.014,
    C.woodLight,
    6,
    C.endGrain,
  )
}

/** 跳板：从马凳顶斜靠到帐篷的裙边上，人踩着够得着布 */
export function pushScaffoldPlank(
  positions: number[],
  colors: number[],
  from: { readonly x: number; readonly z: number },
  to: { readonly x: number; readonly z: number },
): void {
  pushLog(
    positions,
    colors,
    [from.x, BASE_Y + 0.28, from.z],
    [to.x, BASE_Y + 0.44, to.z],
    0.026,
    4,
    C.woodLight,
    false,
  )
}
