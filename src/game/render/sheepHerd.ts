/**
 * 羊圈的羊群走位：白天在圈里换格、吃草，夜里停在当前位置休息，不出去。
 *
 * 走位只认羊圈格子：吃草点落在格心内圈，去别的格只沿圈内格心走，每段都在圈里；
 * 夜里一黑就停下，醒来从停下的地方接着来。这一层不碰场景对象。
 */
import {
  neighbors,
  sameCoord,
  tileAt,
  tileCenter,
  type TileCoord,
} from '@src/game/core/hex/coords'
import type { SheepPen } from '@src/game/core/hex/sheepPen'
import type { SheepAction } from '@src/game/core/sheepAction'
import { mixSeed, mulberry32 } from '@src/game/core/random'

export interface SheepPose {
  readonly seed: number
  readonly x: number
  readonly z: number
  readonly yaw: number
  readonly action: SheepAction
}

export interface SheepHerd {
  /** 推进；`awake` 为假 = 夜里原地休息。返回这一拍有没有动 */
  advance(seconds: number, awake: boolean): boolean
  /** 每只羊的当前位姿（顺序与 `SheepPen.sheep` 一致） */
  poses(): readonly SheepPose[]
}

interface Point {
  readonly x: number
  readonly z: number
}

interface Actor extends SheepPose {
  x: number
  z: number
  yaw: number
  action: SheepAction
  mode: 'graze' | 'walk' | 'rest'
  timer: number
  speed: number
  path: Point[]
  pathIndex: number
  rng: () => number
}

/** 吃草停留时长与醒来后先缓一缓（场景秒） */
const GRAZE_MIN = 2.5
const GRAZE_SPREAD = 4.5
const WAKE_GRAZE_MIN = 0.4
const WAKE_GRAZE_SPREAD = 1.6
const START_GRAZE_MIN = 0.5
const START_GRAZE_SPREAD = 2.5
/** 走路速度：羊腿短，比村民慢一点（世界单位 / 场景秒） */
const WALK_SPEED_MIN = 0.5
const WALK_SPEED_SPREAD = 0.15
/** 吃草点在格心附近的半径：离格边留出身子与围栏的空隙 */
const GRAZE_RADIUS = 0.32
/** 两只羊尽量隔开的距离；挑点试几次，取离同伴最远的 */
const SPOT_TRIES = 5
/** 每只羊走位随机数的盐 */
const HERD_SALT = 0x51ee4

const keyOf = (coord: TileCoord): string => `${coord.col},${coord.row}`

/** 目标点：格心附近随机一点，留在格子的内圈 */
function grazeSpot(center: Point, rng: () => number): Point {
  const radius = GRAZE_RADIUS * Math.sqrt(rng())
  const angle = rng() * Math.PI * 2
  return {
    x: center.x + Math.cos(angle) * radius,
    z: center.z + Math.sin(angle) * radius,
  }
}

/** 从圈内格走到另一格：BFS 找最短格路，找不到交回只有起点的一条 */
function routeOf(
  around: ReadonlyMap<string, readonly TileCoord[]>,
  from: TileCoord,
  to: TileCoord,
): readonly TileCoord[] {
  if (sameCoord(from, to)) return [from]
  const parents = new Map<string, string | null>([[keyOf(from), null]])
  const cells = new Map<string, TileCoord>([[keyOf(from), from]])
  const queue: TileCoord[] = [from]
  for (let head = 0; head < queue.length; head++) {
    const current = queue[head]!
    for (const near of around.get(keyOf(current)) ?? []) {
      const key = keyOf(near)
      if (parents.has(key)) continue
      parents.set(key, keyOf(current))
      cells.set(key, near)
      queue.push(near)
    }
  }
  const targetKey = keyOf(to)
  if (!parents.has(targetKey)) return [from]
  const route: TileCoord[] = []
  let at: string | null = targetKey
  while (at !== null) {
    route.push(cells.get(at)!)
    at = parents.get(at) ?? null
  }
  return route.reverse()
}

/** 羊圈：每格能走到哪些圈内邻格，以及里头的羊怎么走 */
export function createSheepHerd(pen: SheepPen): SheepHerd {
  const cells = pen.cells
  const cellKeys = new Set(cells.map(keyOf))
  const cellCenters = new Map<string, Point>(
    cells.map((cell) => {
      const center = tileCenter(cell.col, cell.row)
      return [keyOf(cell), { x: center.x, z: center.z }]
    }),
  )
  const around = new Map<string, TileCoord[]>(
    cells.map((cell) => [
      keyOf(cell),
      neighbors(cell.col, cell.row).filter((near) => cellKeys.has(keyOf(near))),
    ]),
  )

  const pickSpot = (
    cell: TileCoord,
    rng: () => number,
    others: readonly Actor[],
    self: Actor | null,
  ): Point => {
    const center = cellCenters.get(keyOf(cell))!
    let best = grazeSpot(center, rng)
    let bestGap = -1
    for (let tryIndex = 0; tryIndex < SPOT_TRIES; tryIndex++) {
      const spot = grazeSpot(center, rng)
      const gap = others.reduce(
        (nearest, other) =>
          other === self
            ? nearest
            : Math.min(nearest, Math.hypot(other.x - spot.x, other.z - spot.z)),
        Number.POSITIVE_INFINITY,
      )
      if (gap > bestGap) {
        bestGap = gap
        best = spot
      }
    }
    return best
  }

  const cellOf = (actor: Actor): TileCoord => {
    const found = tileAt(actor.x, actor.z)
    if (cellKeys.has(keyOf(found))) return found
    // 正常走位不会走到圈外；真踩到格子外就按最近的圈内格算
    let nearest = cells[0]!
    let best = Number.POSITIVE_INFINITY
    for (const cell of cells) {
      const at = cellCenters.get(keyOf(cell))!
      const distance = Math.hypot(actor.x - at.x, actor.z - at.z)
      if (distance < best) {
        best = distance
        nearest = cell
      }
    }
    return nearest
  }

  const beginTarget = (actor: Actor, others: readonly Actor[]): void => {
    const from = cellOf(actor)
    const options = cells.length > 1 ? cells.filter((cell) => !sameCoord(cell, from)) : cells
    const target = options[Math.floor(actor.rng() * options.length)] ?? from
    const route = routeOf(around, from, target)
    const spot = pickSpot(route[route.length - 1] ?? from, actor.rng, others, actor)
    const path: Point[] = []
    if (route.length > 1) {
      // 先回本格格心，再沿格心走，每段都落在圈里的两格之间
      for (const cell of route) path.push(cellCenters.get(keyOf(cell))!)
    }
    path.push(spot)
    actor.path = path
    actor.pathIndex = 0
    actor.mode = 'walk'
    actor.action = 'walk'
  }

  const advancePath = (actor: Actor, distance: number): boolean => {
    let left = distance
    let moved = false
    while (left > 0 && actor.pathIndex < actor.path.length) {
      const target = actor.path[actor.pathIndex]!
      const dx = target.x - actor.x
      const dz = target.z - actor.z
      const length = Math.hypot(dx, dz)
      if (length <= 0.0001) {
        actor.pathIndex++
        continue
      }
      actor.yaw = Math.atan2(dx, dz)
      if (left >= length) {
        actor.x = target.x
        actor.z = target.z
        left -= length
        actor.pathIndex++
      } else {
        actor.x += (dx / length) * left
        actor.z += (dz / length) * left
        left = 0
      }
      moved = true
    }
    return moved
  }

  const actors: Actor[] = []
  for (const sheep of pen.sheep) {
    const rng = mulberry32(mixSeed(sheep.seed, HERD_SALT))
    const cell = cellKeys.has(keyOf(sheep.cell)) ? sheep.cell : cells[0]!
    const center = cellCenters.get(keyOf(cell))!
    const actor: Actor = {
      seed: sheep.seed,
      x: center.x,
      z: center.z,
      yaw: rng() * Math.PI * 2,
      action: 'graze',
      mode: 'graze',
      timer: START_GRAZE_MIN + rng() * START_GRAZE_SPREAD,
      speed: WALK_SPEED_MIN + rng() * WALK_SPEED_SPREAD,
      path: [],
      pathIndex: 0,
      rng,
    }
    const spot = pickSpot(cell, rng, actors, null)
    actor.x = spot.x
    actor.z = spot.z
    actors.push(actor)
  }

  return {
    advance(seconds: number, awake: boolean): boolean {
      const dt = Number.isFinite(seconds) && seconds > 0 ? seconds : 0
      let changed = false
      for (const actor of actors) {
        if (!awake) {
          if (actor.mode !== 'rest') {
            actor.mode = 'rest'
            actor.action = 'rest'
            actor.path = []
            actor.pathIndex = 0
            changed = true
          }
          continue
        }
        if (actor.mode === 'rest') {
          actor.mode = 'graze'
          actor.action = 'graze'
          actor.timer = WAKE_GRAZE_MIN + actor.rng() * WAKE_GRAZE_SPREAD
          changed = true
        }
        if (dt === 0) continue
        if (actor.mode === 'graze') {
          actor.timer -= dt
          if (actor.timer <= 0) {
            beginTarget(actor, actors)
            changed = true
          }
          continue
        }
        if (actor.mode === 'walk') {
          if (advancePath(actor, dt * actor.speed)) changed = true
          if (actor.pathIndex >= actor.path.length) {
            actor.mode = 'graze'
            actor.action = 'graze'
            actor.timer = GRAZE_MIN + actor.rng() * GRAZE_SPREAD
            actor.path = []
            actor.pathIndex = 0
            changed = true
          }
        }
      }
      return changed
    },
    poses(): readonly SheepPose[] {
      return actors
    },
  }
}
