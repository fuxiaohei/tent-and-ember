import type { BuildBone } from '@src/game/models/types'
import { buildingGeometryOf } from '@src/game/models/kit/geometry'
import { pushLogStackRow } from '@src/game/models/parts/lumberWood'
import { finishBuildSkeleton, shadowGeometryOf } from './buildSkeletonKit'
import { tradeYardBones } from './tradeYard'
import {
  BRICK_KILN_SHADOW as S, FIRED, kilnFire, pushArchBrick, pushKilnCourse, pushKilnDome, pushKilnEmbers,
  pushKilnFlue, pushKilnMouth, pushMudHeap, pushRawRow, pushStackBrick, pushTray, pushWaterBarrel,
} from './brickKilnModel'
import { LOGS, RAW_ROWS, YARD } from './brickKilnStyle'

export function buildBrickKilnBuildSkeleton(): readonly BuildBone[] {
  const { bones, bone } = tradeYardBones(YARD, S.tent)
  for (let row = 0; row < 3; row++) {
    bones.push(bone({ kind: 'fall', at: 0.3 + row * 0.048, span: 0.047, drop: 0.108 },
      `course-${row}`, (p, c) => pushKilnCourse(p, c, row), row === 0 ? [S.kiln] : []))
  }
  bones.push(
    bone({ kind: 'grow', at: 0.389, span: 0.05 }, 'mouth', pushKilnMouth, []),
    bone({ kind: 'fall', at: 0.548, span: 0.068, drop: 0.19 }, 'dome', pushKilnDome, []),
    bone({ kind: 'fall', at: 0.623, span: 0.056, drop: 0.14 }, 'flue', pushKilnFlue, []),
    bone({ kind: 'fall', at: 0.338, span: 0.045, drop: 0.12 }, 'tray', pushTray, [S.tray]),
    bone({ kind: 'pop', at: 0.868, span: 0.045 }, 'mud', pushMudHeap, [S.mud]),
    bone({ kind: 'fall', at: 0.873, span: 0.05, drop: 0.16, tilt: 0.12 }, 'barrel', pushWaterBarrel, [S.barrel]),
  )
  for (const [order, i] of [0, 6, 1, 5, 2, 4, 3].entries()) {
    bones.push(bone({ kind: 'fall', at: 0.441 + order * 0.012, span: 0.032, drop: 0.068 },
      `arch-${i}`, (p, c) => pushArchBrick(p, c, i), []))
  }
  RAW_ROWS.forEach((offset, i) => bones.push(bone({ kind: 'fall', at: 0.388 + i * 0.034, span: 0.033, drop: 0.084 },
    `raw-${i}`, (p, c) => pushRawRow(p, c, offset), [])))
  LOGS.rows.forEach((_, row) => bones.push(bone({ kind: 'fall', at: 0.48 + row * 0.035, span: 0.04, drop: 0.1 },
    `logs-${row}`, (p, c) => pushLogStackRow(p, c, LOGS, row), row === 0 ? [S.logs] : [])))
  FIRED.forEach((_, i) => bones.push(bone({ kind: 'fall', at: 0.902 + i * 0.006, span: 0.031, drop: 0.08 },
    `brick-${i}`, (p, c) => pushStackBrick(p, c, i), i === 0 ? [S.stack] : [])))
  const p: number[] = [], c: number[] = []
  pushKilnEmbers(p, c)
  bones.push({ kind: 'parts', enter: { kind: 'pop', at: 0.86, span: 0.04 }, parts: {
    body: buildingGeometryOf(p, c, 'brick-kiln-build-embers', []),
    shadow: shadowGeometryOf('brick-kiln-build-embers-shadow', []), ...kilnFire('brick-kiln-build'),
  } })
  return finishBuildSkeleton(bones)
}
