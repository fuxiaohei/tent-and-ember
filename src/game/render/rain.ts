/**
 * 雨天的雨丝：一片斜着落下的短线，只落在地块上，按游戏时间往下走。
 *
 * 每滴雨记着位置、落速和长度，落到地面就换一个格子上的随机点重新落下；
 * 风的方向与斜度在整场雨里不变 —— 雨是同一种下法，不是每滴各飘各的。
 * 切天气时按现实秒淡入淡出，跟游戏倍率 / 暂停无关。
 */
import {
  BufferAttribute,
  BufferGeometry,
  Group,
  LineBasicMaterial,
  LineSegments,
} from 'three/webgpu'
import { tileCenter, type TileCoord } from '@src/game/core/hex/coords'
import { mixSeed, mulberry32 } from '@src/game/core/random'
import { WEATHER_FADE_SECONDS } from '@src/game/core/weather'

/** 每格撒几滴雨 */
const DROPS_PER_CELL = 3
/** 雨丝颜色与最浓时的不透明度 */
const RAIN_COLOR = '#e8eef6'
const RAIN_OPACITY = 0.55
/** 落区高度：从地面往上几格 */
const FALL_HEIGHT = 7
/** 落速区间（世界单位 / 游戏秒） */
const SPEED_MIN = 13
const SPEED_SPREAD = 5
/** 雨丝长度区间（世界单位） */
const LENGTH_MIN = 0.35
const LENGTH_SPREAD = 0.25
/** 风的斜度区间：每往下 1 个单位往旁边偏多少 */
const SLANT_MIN = 0.16
const SLANT_SPREAD = 0.12
/** 雨丝的撒点半径：不超过六边形的内切圆 */
const DROP_RADIUS = 0.85
/** 雨丝压在云影（10）之后画，飘雨不会被云影盖掉 */
const RAIN_RENDER_ORDER = 20
/** 风 / 速度 / 长度的盐值 */
const RAIN_SALT = 0x510e527f

/** 一滴雨：位置、落速、长度 */
interface Drop {
  x: number
  y: number
  z: number
  speed: number
  length: number
}

export interface Rain {
  readonly group: Group
  /** 雨天显示；晴天 / 多云先淡出，到 0 后整组藏起来 */
  setVisible(visible: boolean): void
  /** 推进雨丝：`scaledSeconds` 跟倍率，`realSeconds` 只给淡入淡出；返回是否需要重绘 */
  advance(scaledSeconds: number, realSeconds: number): boolean
  dispose(): void
}

export function createRain(options: {
  readonly cells: readonly TileCoord[]
  readonly seed: number
}): Rain {
  const rng = mulberry32(mixSeed(options.seed, RAIN_SALT))
  const angle = rng() * Math.PI * 2
  const slant = SLANT_MIN + rng() * SLANT_SPREAD
  const windX = Math.cos(angle)
  const windZ = Math.sin(angle)
  /** 雨丝方向：落速斜着走，线段沿这个方向画 */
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

  const drops: Drop[] = []
  for (let index = 0; index < options.cells.length * DROPS_PER_CELL; index++) {
    const at = spawn()
    drops.push({
      x: at.x,
      y: rng() * FALL_HEIGHT,
      z: at.z,
      speed: SPEED_MIN + rng() * SPEED_SPREAD,
      length: LENGTH_MIN + rng() * LENGTH_SPREAD,
    })
  }

  const positions = new Float32Array(drops.length * 6)
  const geometry = new BufferGeometry()
  const positionAttribute = new BufferAttribute(positions, 3)
  geometry.setAttribute('position', positionAttribute)
  const material = new LineBasicMaterial({
    color: RAIN_COLOR,
    transparent: true,
    depthWrite: false,
    opacity: 0,
  })
  const lines = new LineSegments(geometry, material)
  // 顶点每帧原地改写，包围球按初始位置算就够（雨一直落在地块里）
  lines.frustumCulled = false
  lines.renderOrder = RAIN_RENDER_ORDER
  const group = new Group()
  group.add(lines)
  group.visible = false

  /** 把每滴雨的线段写进顶点数组 */
  const writePositions = (): void => {
    for (let index = 0; index < drops.length; index++) {
      const drop = drops[index]!
      const half = drop.length / 2
      const offset = index * 6
      positions[offset] = drop.x - streakX * half
      positions[offset + 1] = drop.y - streakY * half
      positions[offset + 2] = drop.z - streakZ * half
      positions[offset + 3] = drop.x + streakX * half
      positions[offset + 4] = drop.y + streakY * half
      positions[offset + 5] = drop.z + streakZ * half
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
      if (group.visible && scaledSeconds > 0) {
        for (const drop of drops) {
          drop.y -= drop.speed * scaledSeconds
          drop.x += windX * slant * drop.speed * scaledSeconds
          drop.z += windZ * slant * drop.speed * scaledSeconds
          if (drop.y < 0) {
            drop.y += FALL_HEIGHT
            const at = spawn()
            drop.x = at.x
            drop.z = at.z
          }
        }
        writePositions()
        changed = true
      }
      if (Number.isFinite(realSeconds) && realSeconds > 0) {
        const direction = targetVisible ? 1 : -1
        const next = Math.min(1, Math.max(0, progress + (direction * realSeconds) / WEATHER_FADE_SECONDS))
        if (next !== progress) {
          progress = next
          const eased = progress * progress * (3 - 2 * progress)
          material.opacity = RAIN_OPACITY * eased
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
