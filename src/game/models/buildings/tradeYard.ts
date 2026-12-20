import type { Color } from 'three/webgpu'
import { pushFence, pushFencePostAt, pushFenceRails, WOOD_FENCE, type FenceShape } from '@src/game/models/kit/fence'
import { buildingGeometryOf } from '@src/game/models/kit/geometry'
import { GLOW_Y, PATCH_Y, PALETTE as C } from '@src/game/models/kit/palette'
import { pushDisc } from '@src/game/models/kit/primitives'
import { canvasRollSpot } from '@src/game/models/parts/tentFrame'
import { tentRadius, type TentVariant } from '@src/game/models/parts/tentRecipe'
import { pushCanvasRoll, pushTent, pushTentCanvas, pushTentFrame, pushTentGlow, tentSwayRanges, type TentShape } from '@src/game/models/parts/tentModel'
import type { TentFabric } from '@src/game/models/parts/tentPalette'
import type { BuildBone, TreeItem } from '@src/game/models/types'
import { pushScaffoldPlank, pushScaffoldTrestle, shadowGeometryOf, skeletonBoneFactory, tentCanvasBoneFactory } from './buildSkeletonKit'
import { buildFoundationStages } from './foundationModel'

const FENCE_TONE = { ...WOOD_FENCE, girth: 1.45, cap: C.endGrain }

interface TradeYard {
  name: string
  tent: TentShape & { variant: TentVariant; fabric: TentFabric }
  rollAngle: number
  scaffold: { x: number; z: number }
  fence: FenceShape
  patches: readonly { x: number; z: number; radius: number; color: Color }[]
  trees: readonly TreeItem[]
}

function patch(p: number[], c: number[], yard: TradeYard, i: number) {
  const { x, z, radius, color } = yard.patches[i]!
  pushDisc(p, c, x, z, radius, 11, PATCH_Y + i * 0.0001, color, 1, i + 3)
}

function roll(p: number[], c: number[], { tent, rollAngle }: TradeYard) {
  pushCanvasRoll(p, c, tent, rollAngle, tent.fabric, tent.radius * 0.43)
}

export function tradeYardParts(yard: TradeYard, site: boolean) {
  const { tent, fence, name } = yard
  const p: number[] = [], c: number[] = []
  yard.patches.forEach((_, i) => patch(p, c, yard, i))
  pushFence(p, c, site ? { ...fence, sections: fence.sections.slice(0, 1) } : fence, FENCE_TONE)
  if (site) {
    pushTentFrame(p, c, tent)
    pushTentCanvas(p, c, tent, tent.fabric)
    roll(p, c, yard)
  }
  const finish = (shadows: readonly { x: number; z: number; radius: number }[]) => {
    if (site) return {
      body: buildingGeometryOf(p, c, `${name}-site-body`, []),
      shadow: shadowGeometryOf(`${name}-site-shadow`, [...shadows, { ...canvasRollSpot(tent, yard.rollAngle), radius: 0.16 }]),
    }
    const sway = pushTent(p, c, tent, tent.variant, tent.fabric)
    const glow: number[] = [], light: number[] = []
    pushTentGlow(glow, light, tent, sway, { floorY: GLOW_Y })
    return {
      body: buildingGeometryOf(p, c, `${name}-body`, tentSwayRanges(sway, tent)),
      shadow: shadowGeometryOf(`${name}-shadow`, shadows),
      doorGlow: buildingGeometryOf(glow, light, `${name}-door-glow`),
    }
  }
  return { p, c, finish }
}

export function tradeYardBones(yard: TradeYard, tentShadow: { x: number; z: number; radius: number }) {
  const { name, tent, fence, scaffold, rollAngle } = yard
  const prefix = `${name}-build`
  const bone = skeletonBoneFactory(prefix)
  const f = buildFoundationStages()
  const from = canvasRollSpot(tent, rollAngle)
  const angle = Math.atan2(scaffold.z - tent.z, scaffold.x - tent.x)
  const reach = tentRadius(tent, 0.44 / tent.height)
  const landing = { x: tent.x + reach * Math.cos(angle), z: tent.z + reach * Math.sin(angle) }
  const bones: BuildBone[] = [
    { kind: 'parts', parts: { body: f.layout, shadow: shadowGeometryOf(`${prefix}-layout-shadow`, []) },
      enter: { kind: 'grow', at: 0, span: 0.06, until: 0.86 } },
    { kind: 'parts', parts: { body: f.pad, shadow: shadowGeometryOf(`${prefix}-pad-shadow`, []) },
      enter: { kind: 'grow', at: 0.02, span: 0.08, until: 0.86 } },
    { kind: 'parts', parts: { body: f.kit, shadow: f.shadow },
      enter: { kind: 'fall', at: 0.08, span: 0.07, drop: 0.25, tilt: 0.1, until: 0.29 } },
    bone({ kind: 'grow', at: 0.18, span: 0.11, reveal: 'above' }, 'frame', (p, c) => pushTentFrame(p, c, tent), [tentShadow]),
    bone({ kind: 'fall', at: 0.61, span: 0.045, drop: 0.3, tilt: 0.12, until: 0.76 }, 'roll',
      (p, c) => roll(p, c, yard), [{ ...from, radius: 0.16 }]),
    bone({ kind: 'fall', at: 0.63, span: 0.045, drop: 0.3, until: 0.87 }, 'scaffold',
      (p, c) => pushScaffoldTrestle(p, c, scaffold), [{ ...scaffold, radius: 0.22 }]),
    bone({ kind: 'fall', at: 0.645, span: 0.045, drop: 0.3, tilt: 0.15, until: 0.885 }, 'plank',
      (p, c) => pushScaffoldPlank(p, c, scaffold, landing), []),
    tentCanvasBoneFactory(prefix)({ kind: 'unfurl', at: 0.68, span: 0.17, from, reveal: 'below' },
      'tent', tent, tent.variant, tent.fabric, [tentShadow]),
  ]
  yard.patches.forEach((_, i) => bones.push(bone({ kind: 'pop', at: 0.095 + i * 0.006, span: 0.035 },
    `patch-${i}`, (p, c) => patch(p, c, yard, i), [])))
  const posts = fence.sections.reduce((n, section) => n + section.posts, 0)
  for (let i = 0; i < posts; i++) {
    bones.push(bone({ kind: 'grow', at: 0.21 + i * 0.01, span: 0.05 }, `post-${i}`,
      (p, c) => pushFencePostAt(p, c, fence, i, FENCE_TONE), []))
  }
  fence.sections.forEach((section, i) => bones.push(bone({ kind: 'fall', at: 0.42 + i * 0.02, span: 0.05, drop: 0.2, tilt: 0.12 },
    `rails-${i}`, (p, c) => pushFenceRails(p, c, { ...fence, sections: [section] }, FENCE_TONE), [])))
  yard.trees.forEach((tree, i) => bones.push({ kind: 'trees', trees: [tree],
    enter: { kind: 'grow', at: 0.918 + i * 0.012, span: 0.054 } }))
  return { bones, bone }
}
