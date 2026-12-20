import { BASE_Y, PALETTE as C } from '@src/game/models/kit/palette'
import { pushBeam, pushSlab, wrap } from '@src/game/models/kit/primitives'
import { pushIronVein } from '@src/game/models/nature/depositModel'
import type { FinishedBuilding } from '@src/game/models/types'
import { tradeYardParts } from './tradeYard'
import { ironFrame, IRON_TENT as F, METAL as M, pushOre, pushOreBasket, pushPickHead } from './ironYard'
import { BASKET, BUCKET_Y, CABLE, CHIPS, SHAFT, VEIN, YARD } from './ironMineStyle'

const rig = ironFrame(SHAFT)
const { half, height, yaw } = SHAFT
export function pushShaftFloor(p: number[], c: number[]) {
  const wall = (y: number, r: number) => [rig(r, y, r), rig(r, y, -r), rig(-r, y, -r), rig(-r, y, r)]
  const ledge = wall(0.039, 0.142)
  pushSlab(p, c, rig(0, -0.01, 0), [0.31, 0.014, 0.31], yaw, M.dark)
  wrap(p, c, wall(-0.003, 0.137), ledge, M.dark)
  wrap(p, c, ledge, wall(0.078, 0.155), M.steel)
}
export function pushShaftCurb(p: number[], c: number[], side: number) {
  pushSlab(p, c, rig(0, 0.042, side * 0.182), [0.445, 0.092, 0.054], yaw, C.woodDark)
  pushSlab(p, c, rig(side * 0.18, 0.042, 0), [0.051, 0.092, 0.31], yaw, C.wood)
  for (const u of [-half, half]) {
    pushSlab(p, c, rig(u, 0.047, side * 0.182), [0.045, 0.096, 0.059], yaw, M.steel)
  }
}
export function pushLeg(p: number[], c: number[], side: number) {
  const x = side * half
  for (const v of [-0.116, 0.116]) {
    pushBeam(p, c, rig(x, 0, v), rig(x, height, 0), 0.033, C.wood, 6)
    pushBeam(p, c, rig(x, 0.102, v * (1 - 0.102 / height)), rig(x, 0.167, v * (1 - 0.167 / height)), 0.037, F.band, 6)
  }
  pushBeam(p, c, rig(x, 0.625, 0), rig(x * 0.46, height, 0), 0.025, C.woodLight, 6)
  pushSlab(p, c, rig(x, 0.395, 0), [0.071, 0.046, 0.196], yaw, C.woodDark)
}
export function pushHeadBeam(p: number[], c: number[]) {
  pushSlab(p, c, rig(0, height, 0), [0.514, 0.082, 0.085], yaw, C.woodDark)
  for (const side of [-1, 1]) {
    pushSlab(p, c, rig(side * half, height, 0), [0.086, 0.099, 0.098], yaw, F.band)
    pushBeam(p, c, rig(side * half, height, -0.056), rig(side * half, height, 0.056), 0.02, M.dark, 6, F.trim)
  }
}
export function pushPulley(p: number[], c: number[]) {
  const hub = (v: number) => rig(0, CABLE.top - BASE_Y, v)
  for (const v of [-0.045, 0.045]) pushSlab(p, c, rig(0, height - 0.045, v), [0.065, 0.162, 0.019], yaw, M.dark)
  pushBeam(p, c, hub(-0.036), hub(0.036), 0.073, C.pennant, 10, F.trim)
  pushBeam(p, c, hub(-0.061), hub(0.061), 0.039, M.dark, 8, M.grip)
  pushBeam(p, c, hub(-0.066), hub(0.066), 0.016, F.trim, 6, C.trim)
}
export function pushCable(p: number[], c: number[]) {
  pushBeam(p, c, rig(0, CABLE.bottom - BASE_Y, 0), rig(0, CABLE.top - BASE_Y, 0), 0.012, C.woodDark, 6)
}
export function pushBucket(p: number[], c: number[]) {
  pushOreBasket(p, c, SHAFT, BUCKET_Y)
  const knot = rig(0, CABLE.bottom - BASE_Y, 0)
  for (const side of [-1, 1]) pushBeam(p, c, rig(side * 0.124, BUCKET_Y + 0.146, 0), knot, 0.011, M.dark, 6)
  pushBeam(p, c, rig(0, CABLE.bottom - BASE_Y - 0.034, 0), knot, 0.025, C.pennant, 6, F.trim)
}
export function pushVein(p: number[], c: number[]) {
  pushIronVein(p, c, VEIN, 0)
}
export function pushPick(p: number[], c: number[]) {
  const rock = ironFrame(VEIN)
  const at = (u: number, y: number, v: number) => rock(0.028 + 0.8 * u - 0.6 * y, 0.346 + 0.6 * u + 0.8 * y, v - 0.04)
  pushBeam(p, c, at(0, -0.066, 0), at(0, 0.411, 0), 0.024, C.woodLight, 7, C.endGrain)
  pushBeam(p, c, at(0, 0.253, 0), at(0, 0.421, 0), 0.032, M.grip, 7, M.copper)
  for (const y of [0.057, 0.244, 0.389]) pushBeam(p, c, at(0, y, 0), at(0, y + 0.024, 0), 0.035, F.trim, 7)
  pushPickHead(p, c, at)
}
export function pushChip(p: number[], c: number[], i: number) {
  const [x, z, r] = CHIPS[i]!
  pushOre(p, c, [x, BASE_Y, z], r, i)
}
export const MINE_SHADOW = {
  tent: { ...YARD.tent, radius: 0.848 }, shaft: { ...SHAFT, radius: 0.524 },
  vein: { ...VEIN, radius: 0.524 }, basket: { ...BASKET, radius: 0.305 },
}
export function buildIronMineGeometry(): FinishedBuilding {
  const { p, c, finish } = tradeYardParts(YARD, false)
  pushShaftFloor(p, c)
  for (const side of [-1, 1]) {
    pushShaftCurb(p, c, side)
    pushLeg(p, c, side)
  }
  pushHeadBeam(p, c)
  pushPulley(p, c)
  pushCable(p, c)
  pushBucket(p, c)
  pushVein(p, c)
  pushPick(p, c)
  pushOreBasket(p, c, BASKET)
  CHIPS.forEach((_, i) => pushChip(p, c, i))
  return { parts: finish(Object.values(MINE_SHADOW)), flags: [], trees: YARD.trees }
}
