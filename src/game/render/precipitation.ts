/**
 * 降水：雨天的雨丝、雪天的雪花。同一套结构换参数 —— 雨是斜着落的短线，
 * 雪是慢落的小点，还带着横向摇摆。
 *
 * 每片降水记着位置、落速和大小，落到地面就换一个格子上的随机点重新落下；
 * 风的方向与斜度在整场降水里不变 —— 雨与雪都是同一种下法，不是每片各飘各的。
 * 切天气时按现实秒淡入淡出，跟游戏倍率 / 暂停无关。
 */
import {
  BufferAttribute,
  BufferGeometry,
  Group,
  LineBasicMaterial,
  LineSegments,
} from 'three/webgpu'
import { clamp01, smoothstep } from '@src/game/core/math'
import { tileCenter, type TileCoord } from '@src/game/core/hex/coords'
import { mixSeed, mulberry32 } from '@src/game/core/random'
import { WEATHER_FADE_SECONDS } from '@src/game/core/weather'

/** 降水种类 */
export type PrecipitationKind = 'rain' | 'snow'

/** 一场降水的参数：雨与雪只差这张表 */
interface KindParams {
  /** 每格撒几片 */
  readonly perCell: number
  /** 落速区间（世界单位 / 秒） */
  readonly speedMin: number
  readonly speedSpread: number
  /** 线段长度区间（世界单位）：雨是雨丝有多长，雪是雪花有多大 */
  readonly lengthMin: number
  readonly lengthSpread: number
  /** 风的斜度区间：每往下 1 个单位往旁边偏多少 */
  readonly slantMin: number
  readonly slantSpread: number
  /** 颜色与最浓时的不透明度 */
  readonly color: string
  readonly opacity: number
  /** 横向摇摆的振幅（世界单位）与频率（Hz）：雪会飘，雨直着落 */
  readonly swayAmp: number
  readonly swayRate: number
  /** 撒点与形态的盐值 */
  readonly salt: number
}

const KINDS: Record<PrecipitationKind, KindParams> = {
  rain: {
    perCell: 3,
    speedMin: 13,
    speedSpread: 5,
    lengthMin: 0.35,
    lengthSpread: 0.25,
    slantMin: 0.16,
    slantSpread: 0.12,
    color: '#e8eef6',
    opacity: 0.55,
    swayAmp: 0,
    swayRate: 0,
    salt: 0x510e527f,
  },
  snow: {
    perCell: 10,
    speedMin: 1.2,
    speedSpread: 0.8,
    lengthMin: 0.08,
    lengthSpread: 0.06,
    slantMin: 0.04,
    slantSpread: 0.04,
    color: '#ffffff',
    opacity: 0.85,
    swayAmp: 0.2,
    swayRate: 1.2,
    salt: 0x2f8e4c1d,
  },
}

/** 雨丝最长的一半：线段中心贴地时，最低的顶点最多露出这么深 */
export const RAIN_STREAK_MAX_HALF_LENGTH =
  (KINDS.rain.lengthMin + KINDS.rain.lengthSpread) / 2

/** 落区高度：从地面往上几格 */
const FALL_HEIGHT = 7
/** 撒点半径：不超过六边形的内切圆 */
const DROP_RADIUS = 0.85
/** 降水压在云影（10）之后画，飘雨飘雪不会被云影盖掉 */
const PRECIPITATION_RENDER_ORDER = 20

/** 一片降水：位置、落速、大小、摇摆相位 */
interface Flake {
  x: number
  y: number
  z: number
  speed: number
  length: number
  phase: number
}

export interface Precipitation {
  readonly group: Group
  /** 降水中显示；晴天 / 多云先淡出，到 0 后整组藏起来 */
  setVisible(visible: boolean): void
  /** 推进降水：`scaledSeconds` 跟倍率，`realSeconds` 只给淡入淡出；返回是否需要重绘 */
  advance(scaledSeconds: number, realSeconds: number): boolean
  dispose(): void
}

export function createPrecipitation(options: {
  readonly cells: readonly TileCoord[]
  readonly seed: number
  readonly kind: PrecipitationKind
}): Precipitation {
  const params = KINDS[options.kind]
  const rng = mulberry32(mixSeed(options.seed, params.salt))
  const angle = rng() * Math.PI * 2
  const slant = params.slantMin + rng() * params.slantSpread
  const windX = Math.cos(angle)
  const windZ = Math.sin(angle)
  /** 降水方向：落速斜着走，线段沿这个方向画 */
  const norm = Math.sqrt(1 + slant * slant)
  const streakX = (windX * slant) / norm
  const streakY = -1 / norm
  const streakZ = (windZ * slant) / norm

  const spawn = (): { x: number; z: number } => {
    const cell = options.cells[Math.floor(rng() * options.cells.length)]!
    const center = tileCenter(cell.col, cell.row)
    const offsetAngle = rng() * Math.PI * 2
    const offsetRadius = Math.sqrt(rng()) * DROP_RADIUS
    return {
      x: center.x + Math.cos(offsetAngle) * offsetRadius,
      z: center.z + Math.sin(offsetAngle) * offsetRadius,
    }
  }

  const flakes: Flake[] = []
  for (let index = 0; index < options.cells.length * params.perCell; index++) {
    const at = spawn()
    flakes.push({
      x: at.x,
      y: rng() * FALL_HEIGHT,
      z: at.z,
      speed: params.speedMin + rng() * params.speedSpread,
      length: params.lengthMin + rng() * params.lengthSpread,
      // 相位只给带摇摆的种类抽
      phase: params.swayAmp === 0 ? 0 : rng() * Math.PI * 2,
    })
  }

  const positions = new Float32Array(flakes.length * 6)
  const geometry = new BufferGeometry()
  const positionAttribute = new BufferAttribute(positions, 3)
  geometry.setAttribute('position', positionAttribute)
  const material = new LineBasicMaterial({
    color: params.color,
    transparent: true,
    depthWrite: false,
    opacity: 0,
  })
  const lines = new LineSegments(geometry, material)
  // 顶点每帧原地改写，包围球按初始位置算就够（降水一直落在地块里）
  lines.frustumCulled = false
  lines.renderOrder = PRECIPITATION_RENDER_ORDER
  const group = new Group()
  group.add(lines)
  group.visible = false

  /** 场景动画时钟：摇摆的相位走它 */
  let elapsed = 0

  /** 把每片降水的线段写进顶点数组 */
  const writePositions = (): void => {
    for (let index = 0; index < flakes.length; index++) {
      const flake = flakes[index]!
      const half = flake.length / 2
      const sway =
        params.swayAmp === 0
          ? 0
          : Math.sin(elapsed * params.swayRate + flake.phase) * params.swayAmp
      const swayX = windX * sway
      const swayZ = windZ * sway
      const offset = index * 6
      positions[offset] = flake.x + swayX - streakX * half
      positions[offset + 1] = flake.y - streakY * half
      positions[offset + 2] = flake.z + swayZ - streakZ * half
      positions[offset + 3] = flake.x + swayX + streakX * half
      positions[offset + 4] = flake.y + streakY * half
      positions[offset + 5] = flake.z + swayZ + streakZ * half
    }
    positionAttribute.needsUpdate = true
  }
  writePositions()

  let progress = 0
  let targetVisible = false

  return {
    group,
    setVisible(visible: boolean): void {
      targetVisible = visible
      if (visible) group.visible = true
    },
    advance(scaledSeconds: number, realSeconds: number): boolean {
      let changed = false
      if (group.visible && scaledSeconds > 0 && flakes.length > 0) {
        elapsed += scaledSeconds
        for (const flake of flakes) {
          flake.y -= flake.speed * scaledSeconds
          flake.x += windX * slant * flake.speed * scaledSeconds
          flake.z += windZ * slant * flake.speed * scaledSeconds
          if (flake.y < 0) {
            // 单帧下落可能超过整个落区高度，按落区取模才不会留在地面以下
            flake.y = ((flake.y % FALL_HEIGHT) + FALL_HEIGHT) % FALL_HEIGHT
            const at = spawn()
            flake.x = at.x
            flake.z = at.z
          }
        }
        writePositions()
        changed = true
      }
      if (flakes.length > 0 && Number.isFinite(realSeconds) && realSeconds > 0) {
        const direction = targetVisible ? 1 : -1
        const next = clamp01(progress + (direction * realSeconds) / WEATHER_FADE_SECONDS)
        if (next !== progress) {
          progress = next
          const eased = smoothstep(progress)
          material.opacity = params.opacity * eased
          changed = true
        }
      }
      if (!targetVisible && progress === 0) group.visible = false
      return changed
    },
    dispose(): void {
      geometry.dispose()
      material.dispose()
    },
  }
}
