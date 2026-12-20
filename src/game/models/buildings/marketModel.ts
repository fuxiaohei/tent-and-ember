import { BASE_Y, GLOW_Y, PATCH_Y, PALETTE as C } from '@src/game/models/kit/palette'
import { pushBeam, pushDisc, pushSlab } from '@src/game/models/kit/primitives'
import { quadSide, tri } from '@src/game/models/kit/light'
import { pushFence } from '@src/game/models/kit/fence'
import { pushSoftShadow } from '@src/game/models/kit/shadow'
import { buildingGeometryOf, localFrame, TAU, type SwayRange, type Vec3 } from '@src/game/models/kit/geometry'
import { pushTent, pushTentGlow, tentSwayRanges } from '@src/game/models/parts/tentModel'
import { flameGeometryOf, pushFlame, pushGlow } from '@src/game/models/parts/fire'
import { buildFlagGeometry, pushFlagpoleBase, pushFlagpoleCap } from '@src/game/models/parts/flagModel'
import type { FinishedBuilding } from '@src/game/models/types'
import { pushFireplace } from './campModel'
import { pushBasketAt } from './plantationModel'
import { pushCrate } from './warehouseModel'
import { crateTop } from './warehouseStyle'
import { BASKETS, CRATE, FENCE, FENCE_TONE, FIRE, MARKET_TENT as F, SIGNPOLE, STALL, TENT, TREES } from './marketStyle'

const frame = localFrame(STALL.x, STALL.z, STALL.yaw)
function at(u: number, y: number, v: number): Vec3 {
  const [x, z] = frame(u, v)
  return [x, BASE_Y + y, z]
}

export function pushStallGround(p: number[], c: number[]): void {
  const [x, z] = frame(0, 0.072)
  pushDisc(p, c, x, z, 0.276, 11, PATCH_Y, C.dirt, 1, 9)
}

export function pushStallFrame(p: number[], c: number[]): void {
  const { halfWidth: w, halfDepth: d, yaw, counterY: y, counterZ: z, eave } = STALL
  for (const x of [-w, w]) {
    for (const v of [-d, d]) {
      pushBeam(p, c, at(x, -0.01, v), at(x, eave, v), 0.021, C.bark, 6)
    }
    pushBeam(p, c, at(x, eave, -0.137), at(x, eave, 0.137), 0.019, C.wood, 5, C.endGrain)
    pushBeam(p, c, at(x, eave, 0), at(x, STALL.ridge, 0), 0.016, C.wood, 5)
  }
  pushBeam(p, c, at(-w, eave, -d), at(w, eave, -d), 0.016, C.wood, 5)
  pushSlab(p, c, at(0, (y - 0.032) / 2, z), [0.395, y - 0.032, 0.165], yaw, C.wood)
  pushSlab(p, c, at(0, y - 0.016, z), [0.446, 0.032, 0.18], yaw, C.woodLight)
  pushSlab(p, c, at(0, y, z + 0.09), [0.446, 0.052, 0.018], yaw, C.bark)
  const front: Vec3 = [-Math.sin(yaw), 0, Math.cos(yaw)]
  for (let i = -2; i <= 2; i++) {
    const x = i * 0.078
    tri(p, c, at(x - 0.037, y - 0.026, z + 0.088), at(x, y - 0.089, z + 0.088),
      at(x + 0.037, y - 0.026, z + 0.088), i % 2 ? F.trim : F.band, 1, front)
  }
  for (const x of [-0.07, 0.07]) {
    pushSlab(p, c, at(x, y + 0.012, z), [0.012, 0.024, 0.166], yaw, C.endGrain)
  }
}

/** 棚脊与两侧斜面固定，只有檐口下的圆瓣吃风。 */
export function pushStallRoof(p: number[], c: number[]): SwayRange {
  const { span, ridge, eave, yaw, hem } = STALL
  pushBeam(p, c, at(-span - 0.01, ridge, 0), at(span + 0.01, ridge, 0), 0.018, C.wood, 6, C.endGrain)
  const start = p.length / 3
  const half = span / 5
  for (const side of [-1, 1]) {
    const normal: Vec3 = [-side * Math.sin(yaw), 0, side * Math.cos(yaw)]
    for (let i = 0; i < 5; i++) {
      const x = (i - 2) * half * 2
      const tone = i % 2 === 0 ? F.band : F.canvas
      const edge = (t: number, drop: number) => at(x + t * half, eave - drop, side * (0.157 + 0.12 * drop))
      const left = edge(-1, 0), right = edge(1, 0)
      quadSide(p, c, left, right, at(x + half, ridge + 0.015, 0), at(x - half, ridge + 0.015, 0), tone, 1, [0, 1, 0])
      const petal = [left, edge(-1, 0.033), edge(-0.63, 0.061), edge(0, hem), edge(0.63, 0.061), edge(1, 0.033), right]
      for (let j = 1; j < petal.length; j++) {
        tri(p, c, edge(0, 0), petal[j - 1]!, petal[j]!, tone, 1, normal)
      }
    }
  }
  return { start, end: p.length / 3, flex: y => Math.max(0, (BASE_Y + eave - y) / hem) }
}

/** 底排三颗托住带叶的那颗，摊面、藤筐和果箱共用。 */
function fruitPile(p: number[], c: number[], [cx, y, cz]: Vec3, r: number, yaw: number, tone: typeof C.fruit): void {
  const place = localFrame(cx, cz, yaw)
  for (const [u, v, lift] of [[-0.94, 0.55, 0], [0.94, 0.55, 0], [0, -1, 0], [0, 0, 1.26]] as const) {
    const [x, z] = place(u * r, v * r)
    const base = y + lift * r
    const ring = (i: number, h: number, scale: number): Vec3 => {
      const angle = TAU * i / 5 + yaw
      return [x + Math.cos(angle) * r * scale, base + r * h, z + Math.sin(angle) * r * scale]
    }
    for (let i = 0; i < 5; i++) {
      const angle = TAU * (i + 0.5) / 5 + yaw
      const a = ring(i, 0.7, 1), b = ring(i + 1, 0.7, 1)
      const d = ring(i, 1.51, 0.78), e = ring(i + 1, 1.51, 0.78)
      tri(p, c, [x, base, z], a, b, tone, 1, [0, -1, 0])
      quadSide(p, c, a, b, e, d, tone, 1, [Math.cos(angle), 0, Math.sin(angle)])
      tri(p, c, d, e, [x, base + 1.78 * r, z], tone, 1.08, [0, 1, 0])
    }
  }
  const leaf = (u: number, h: number, v: number): Vec3 => {
    const [x, z] = place(u * r, v * r)
    return [x, y + h * r, z]
  }
  quadSide(p, c, leaf(0, 2.96, 0), leaf(0.62, 3.41, -0.54), leaf(1.58, 3.62, -0.24),
    leaf(0.7, 3.18, 0.52), C.cropDark, 1.18, [0, 1, 0])
}

export function pushStallFruit(p: number[], c: number[], index: number): void {
  fruitPile(p, c, at((index - 1) * 0.14, STALL.counterY, STALL.counterZ + 0.016), 0.036, STALL.yaw, STALL.fruit[index]!)
}

export function pushMarketCrate(p: number[], c: number[]): void {
  pushCrate(p, c, CRATE)
  fruitPile(p, c, [CRATE.x, crateTop(CRATE), CRATE.z], 0.052, CRATE.yaw, C.fruit)
}

export function pushMarketBasket(p: number[], c: number[], index: number): void {
  const basket = BASKETS[index]!
  pushBasketAt(p, c, basket, index)
  const { x, z, height, radius } = basket
  fruitPile(p, c, [x, BASE_Y + height - radius * 0.42, z], radius * 0.422, index, basket.fruit)
}

export const MARKET_SHADOW = {
  tent: { ...TENT, radius: 0.94 },
  signpole: { ...SIGNPOLE, radius: 0.226 },
  stall: { x: STALL.x, z: STALL.z, radius: 0.608 },
  crate: { x: CRATE.x, z: CRATE.z, radius: 0.337 },
}
export const BASKET_SHADOWS = BASKETS.map(({ x, z, radius }) => ({ x, z, radius: radius * 2.14 }))

export function marketFire(name: string) {
  const flame: number[] = [], heights: number[] = [], cores: number[] = []
  pushFlame(flame, heights, cores)
  const glow: number[] = [], tint: number[] = []
  pushGlow(glow, tint, FIRE.x, FIRE.z, 0.445, GLOW_Y)
  return {
    flame: flameGeometryOf(flame, heights, cores, `${name}-flame`),
    flameAt: { x: FIRE.x, y: FIRE.baseY, z: FIRE.z },
    glow: buildingGeometryOf(glow, tint, `${name}-glow`),
  }
}

export function buildMarketFlag() {
  return buildFlagGeometry(SIGNPOLE, F.band, C.flagLight)
}

export function buildMarketGeometry(): FinishedBuilding {
  const p: number[] = [], c: number[] = [], shadow: number[] = []
  const tent = pushTent(p, c, TENT, 'family', F)
  pushStallGround(p, c)
  pushStallFrame(p, c)
  const roof = pushStallRoof(p, c)
  STALL.fruit.forEach((_, i) => pushStallFruit(p, c, i))
  pushMarketCrate(p, c)
  BASKETS.forEach((_, i) => pushMarketBasket(p, c, i))
  pushFireplace(p, c, FIRE)
  pushFlagpoleBase(p, c, SIGNPOLE)
  pushFlagpoleCap(p, c, SIGNPOLE)
  pushFence(p, c, FENCE, FENCE_TONE)
  pushSoftShadow(shadow, [...Object.values(MARKET_SHADOW), ...BASKET_SHADOWS])
  const glow: number[] = [], tint: number[] = []
  pushTentGlow(glow, tint, TENT, tent, { floorY: GLOW_Y })
  return {
    parts: {
      body: buildingGeometryOf(p, c, 'market-body', [...tentSwayRanges(tent, TENT), roof]),
      shadow: buildingGeometryOf(shadow, [], 'market-shadow'),
      doorGlow: buildingGeometryOf(glow, tint, 'market-door-glow'),
      ...marketFire('market'),
    },
    flags: [buildMarketFlag()],
    trees: TREES,
  }
}
