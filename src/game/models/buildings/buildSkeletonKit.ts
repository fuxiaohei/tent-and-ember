/**
 * 施工骨架的共用件：一份骨的本体 / 脚下软阴影包装，营地施工与大营扩建共用。
 *
 * 只产几何数据，位置、比例、配色由各建筑的模型文件给。
 */
import type { BuildEnter } from '@src/game/core/buildMotion'
import type { BuildBone } from '@src/game/models/types'
import { buildingGeometryOf } from '@src/game/models/kit/geometry'
import { pushSoftShadow } from '@src/game/models/kit/shadow'

export interface ShadowSpot {
  readonly x: number
  readonly z: number
  readonly radius: number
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
