/**
 * 瞬时效果：建成彩花、动工尘土、完工弹一下。都吃现实秒 —— 暂停也播完。
 *
 * 粒子按撮走：一撮一个 `Points`，播完即毁；同时几撮封顶，满了先收最老的。
 */
import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Group,
  Points,
  PointsMaterial,
  Vector3,
  type Scene,
} from 'three/webgpu'

/** 同时在播的粒子撮数：再多先收最老的 */
const MAX_BURSTS = 6
/** 彩花：一撮几粒 / 粒子边长 / 上抛速度 / 外扩速度 / 重力 / 生命 */
const CONFETTI_COUNT = 26
const CONFETTI_SIZE = 0.12
const CONFETTI_UP: readonly [number, number] = [2.4, 3.6]
const CONFETTI_OUT: readonly [number, number] = [0.6, 1.6]
const CONFETTI_GRAVITY = 6
const CONFETTI_LIFE = 1.3
const CONFETTI_COLORS = ['#e2707f', '#e9b44c', '#7fbf8e', '#6a9fd8', '#c78bd6', '#f2e9d8']
/** 尘土：贴地低抛、短促、土色 */
const DUST_COUNT = 14
const DUST_SIZE = 0.16
const DUST_UP: readonly [number, number] = [0.3, 0.8]
const DUST_OUT: readonly [number, number] = [0.35, 0.9]
const DUST_GRAVITY = 1.6
const DUST_LIFE = 0.8
const DUST_COLOR = '#cbb894'
/** 烟花：粒多、外扩大、重力轻，彩色 */
const FIREWORK_COUNT = 90
const FIREWORK_SIZE = 0.12
const FIREWORK_UP: readonly [number, number] = [1.2, 2.4]
const FIREWORK_OUT: readonly [number, number] = [1.6, 3.2]
const FIREWORK_GRAVITY = 0.9
const FIREWORK_LIFE = 1.6
/** 完工弹一下：scale 0.85 → 1 */
const POP_FROM = 0.85
const POP_SECONDS = 0.25

export type BurstKind = 'confetti' | 'dust' | 'firework'

/** 一撮的参数表：三类各一份 */
interface BurstSpec {
  readonly count: number
  readonly size: number
  readonly up: readonly [number, number]
  readonly out: readonly [number, number]
  readonly gravity: number
  readonly life: number
  readonly colors: readonly string[]
}

const BURST_SPECS: Record<BurstKind, BurstSpec> = {
  confetti: {
    count: CONFETTI_COUNT,
    size: CONFETTI_SIZE,
    up: CONFETTI_UP,
    out: CONFETTI_OUT,
    gravity: CONFETTI_GRAVITY,
    life: CONFETTI_LIFE,
    colors: CONFETTI_COLORS,
  },
  dust: {
    count: DUST_COUNT,
    size: DUST_SIZE,
    up: DUST_UP,
    out: DUST_OUT,
    gravity: DUST_GRAVITY,
    life: DUST_LIFE,
    colors: [DUST_COLOR],
  },
  firework: {
    count: FIREWORK_COUNT,
    size: FIREWORK_SIZE,
    up: FIREWORK_UP,
    out: FIREWORK_OUT,
    gravity: FIREWORK_GRAVITY,
    life: FIREWORK_LIFE,
    colors: CONFETTI_COLORS,
  },
}

/** 一撮粒子：位置与速度各一份，落地就趴着等生命走完 */
interface Burst {
  readonly points: Points
  readonly material: PointsMaterial
  readonly positions: Float32Array
  readonly velocities: Float32Array
  readonly gravity: number
  readonly life: number
  age: number
}

export interface EffectsLayer {
  /** 喷一撮粒子：彩花（建筑顶抛散）或尘土（贴地扬尘） */
  burst(at: Vector3, kind: BurstKind): void
  /** 建成弹一下；播完（`POP_SECONDS`）回调一次，工地层在这里把建筑件并进合批 */
  pop(group: Group, onDone?: () => void): void
  /** 推进动画（现实秒）：返回还有没有在播 */
  advance(realSeconds: number): boolean
  dispose(): void
}

const between = (range: readonly [number, number]): number =>
  range[0] + Math.random() * (range[1] - range[0])

export function createEffectsLayer(scene: Scene): EffectsLayer {
  const bursts: Burst[] = []
  const pops: { group: Group; age: number; done: (() => void) | undefined }[] = []

  const drop = (burst: Burst): void => {
    scene.remove(burst.points)
    burst.points.geometry.dispose()
    burst.material.dispose()
  }

  const burst = (at: Vector3, kind: BurstKind): void => {
    const spec = BURST_SPECS[kind]
    const count = spec.count
    const positions = new Float32Array(count * 3)
    const velocities = new Float32Array(count * 3)
    const colors = new Float32Array(count * 3)
    const color = new Color()
    for (let i = 0; i < count; i += 1) {
      const angle = Math.random() * Math.PI * 2
      const out = between(spec.out)
      positions[i * 3] = at.x
      positions[i * 3 + 1] = at.y
      positions[i * 3 + 2] = at.z
      velocities[i * 3] = Math.cos(angle) * out
      velocities[i * 3 + 1] = between(spec.up)
      velocities[i * 3 + 2] = Math.sin(angle) * out
      color.set(spec.colors[Math.floor(Math.random() * spec.colors.length)] ?? '#ffffff')
      colors[i * 3] = color.r
      colors[i * 3 + 1] = color.g
      colors[i * 3 + 2] = color.b
    }
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
    geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
    const material = new PointsMaterial({
      size: spec.size,
      vertexColors: true,
      transparent: true,
      opacity: 1,
      depthWrite: false,
    })
    const points = new Points(geometry, material)
    points.frustumCulled = false
    scene.add(points)
    bursts.push({
      points,
      material,
      positions,
      velocities,
      gravity: spec.gravity,
      life: spec.life,
      age: 0,
    })
    while (bursts.length > MAX_BURSTS) {
      const oldest = bursts.shift()
      if (oldest !== undefined) drop(oldest)
    }
  }

  const pop = (group: Group, done?: () => void): void => {
    const existing = pops.find((entry) => entry.group === group)
    if (existing !== undefined) {
      existing.age = 0
      existing.done = done
      return
    }
    pops.push({ group, age: 0, done })
  }

  const advance = (realSeconds: number): boolean => {
    if (realSeconds > 0) {
      for (const burst of [...bursts]) {
        burst.age += realSeconds
        if (burst.age >= burst.life) {
          drop(burst)
          bursts.splice(bursts.indexOf(burst), 1)
          continue
        }
        const { positions, velocities } = burst
        for (let i = 0; i < positions.length; i += 3) {
          velocities[i + 1] -= burst.gravity * realSeconds
          positions[i] += velocities[i] * realSeconds
          positions[i + 1] += velocities[i + 1] * realSeconds
          positions[i + 2] += velocities[i + 2] * realSeconds
          if (positions[i + 1] < 0) {
            positions[i + 1] = 0
            velocities[i] = 0
            velocities[i + 1] = 0
            velocities[i + 2] = 0
          }
        }
        burst.points.geometry.getAttribute('position').needsUpdate = true
        // 尾段淡出；尘土整体短，淡得也快
        burst.material.opacity = Math.min(1, (burst.life - burst.age) / (burst.life * 0.4))
      }
      for (const entry of [...pops]) {
        entry.age += realSeconds
        const t = Math.min(entry.age / POP_SECONDS, 1)
        entry.group.scale.setScalar(POP_FROM + (1 - POP_FROM) * (1 - (1 - t) * (1 - t)))
        if (t >= 1) {
          pops.splice(pops.indexOf(entry), 1)
          entry.done?.()
        }
      }
    }
    return bursts.length > 0 || pops.length > 0
  }

  return {
    burst,
    pop,
    advance,
    dispose(): void {
      for (const burst of [...bursts]) drop(burst)
      bursts.length = 0
      pops.length = 0
    },
  }
}
