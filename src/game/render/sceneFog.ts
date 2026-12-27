/**
 * 未解锁地块上的雾：低矮云团铺满还没露出的格，扩大时这圈雾上飘、散开、淡出。
 *
 * 雾按「扩大环」一环一份几何：打开哪一环就放哪一份（`openRing`）；
 * 雾底盖住的树不画（`hides`），和云海同一个规矩。几何复用 `models/nature/cloudModel.ts`。
 */
import {
  BufferGeometry,
  Float32BufferAttribute,
  Mesh,
  MeshBasicMaterial,
  type Scene,
} from 'three/webgpu'
import { mixSeed, mulberry32 } from '@src/game/core/random'
import { decodeLocalKey, tileCenter } from '@src/game/core/hex/coords'
import { MAX_FRAME, MAX_TIER, ringCells } from '@src/game/core/hex/expand'
import { pushCloud, type CloudPlacement } from '@src/game/models/nature/cloudModel'
import type { SceneTint } from '@src/game/render/treeMaterial'

/** 雾朵尺寸（世界单位）：比云海的贴边云更小更扁 */
const FOG_SCALE: readonly [number, number] = [1.9, 2.7]
/** 雾的取样：每格摇一朵，簇半径大于格距，雾毯不留缝 */
const STEP = 1
const JITTER = 0.5
/** 摇号盐 */
const PLACE_SALT = 0x7c9e3b1d
/** 云底半径（相对尺寸）：剔除树石按它放宽一圈 */
const REACH = 1.2
/** 开环：雾向外扩散的时长（现实秒） */
export const FOG_OPEN_SECONDS = 1.8
/** 散开时每朵向外飘的距离与抬起的高度（世界单位） */
const OPEN_DRIFT = 3.6
const OPEN_LIFT = 0.5
/** 雾毯平时的波动：整环轻轻起伏 + 横向轻摆（振幅 / 一圈的场景秒） */
const BOB_Y = 0.12
const BOB_X = 0.08
const BOB_PERIOD = 8

export interface FogLayerDeps {
  readonly scene: Scene
  /** 地图种子：摆位同种子同一片 */
  readonly seed: number
  /** 起始档：这一档窗口之外的格全在雾里 */
  readonly tier: number
  readonly sceneTint: SceneTint
}

export interface FogLayer {
  /** 昼夜色调乘在这些材质上 */
  readonly materials: readonly MeshBasicMaterial[]
  /** 这一点在不在还没散开的雾底（雾盖住的树不画） */
  hides(x: number, z: number): boolean
  /** 打开第 tier 档新露出的那圈雾 */
  openRing(tier: number): void
  /** 推进波动与扩散；`scaledSeconds` 跟倍率给波动，`realSeconds` 给扩散淡出 */
  advance(scaledSeconds: number, realSeconds: number): boolean
  dispose(): void
}

/** 一朵云的顶点区间与向外的单位向量：开环按朵向外扩散 */
interface CloudSpan {
  readonly start: number
  readonly count: number
  readonly dirX: number
  readonly dirZ: number
}

interface Ring {
  /** 第几环 */
  readonly tier: number
  readonly spans: readonly CloudSpan[]
  /** 建几何时的基准坐标：扩散按它加位移 */
  readonly base: Float32Array
  readonly attribute: Float32BufferAttribute
  readonly mesh: Mesh
  readonly material: MeshBasicMaterial
  /** 已经打开：扩散中或已散尽 */
  opened: boolean
  /** 扩散进度 0~1；没开是 0 */
  progress: number
}

/** 一环雾的摆位：环格里每 `STEP` 格摇一朵，抖开不排成格子 */
function ringClouds(tier: number, seed: number): CloudPlacement[] {
  const clouds: CloudPlacement[] = []
  for (const key of ringCells(tier)) {
    const { col, row } = decodeLocalKey(MAX_FRAME, key)
    if (col % STEP !== 0 || row % STEP !== 0) continue
    const rng = mulberry32(mixSeed(seed, PLACE_SALT, col, row))
    if (rng() > 0.9) continue
    const at = tileCenter(col, row)
    clouds.push({
      x: at.x + (rng() - 0.5) * 2 * JITTER * Math.sqrt(3),
      z: at.z + (rng() - 0.5) * 2 * JITTER * 1.5,
      scale: FOG_SCALE[0] + rng() * (FOG_SCALE[1] - FOG_SCALE[0]),
      seed: Math.floor(rng() * 0x7fffffff),
    })
  }
  return clouds
}

/** 雾层：一环一份几何，打开就上飘散开 */
export function createFogLayer(deps: FogLayerDeps): FogLayer {
  const rings: Ring[] = []
  const footprints: { ring: Ring; x: number; z: number; radius: number }[] = []
  const center = tileCenter(MAX_FRAME.cols / 2, MAX_FRAME.rows / 2)
  /** 波动时钟：按 `scaledSeconds` 累加，暂停冻住、倍速成比例 */
  let clock = 0
  for (let tier = deps.tier + 1; tier <= MAX_TIER; tier++) {
    const clouds = ringClouds(tier, deps.seed)
    const positions: number[] = []
    const colors: number[] = []
    const spans: CloudSpan[] = []
    for (const cloud of clouds) {
      const before = positions.length
      pushCloud(positions, colors, cloud)
      const dx = cloud.x - center.x
      const dz = cloud.z - center.z
      const length = Math.hypot(dx, dz) || 1
      spans.push({
        start: before / 3,
        count: (positions.length - before) / 3,
        dirX: dx / length,
        dirZ: dz / length,
      })
    }
    const attribute = new Float32BufferAttribute(positions, 3)
    const geometry = new BufferGeometry()
      .setAttribute('position', attribute)
      .setAttribute('color', new Float32BufferAttribute(colors, 3))
    const material = new MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 1,
    })
    const mesh = new Mesh(geometry, material)
    deps.scene.add(mesh)
    const ring: Ring = {
      tier,
      spans,
      base: new Float32Array(attribute.array),
      attribute,
      mesh,
      material,
      opened: false,
      progress: 0,
    }
    rings.push(ring)
    for (const cloud of clouds) {
      footprints.push({ ring, x: cloud.x, z: cloud.z, radius: cloud.scale * REACH })
    }
  }

  return {
    materials: rings.map((ring) => ring.material),
    hides(x: number, z: number): boolean {
      return footprints.some(
        (foot) =>
          !foot.ring.opened &&
          (x - foot.x) * (x - foot.x) + (z - foot.z) * (z - foot.z) <= foot.radius * foot.radius,
      )
    },
    openRing(tier: number): void {
      for (const ring of rings) {
        if (ring.tier !== tier) continue
        ring.opened = true
        ring.mesh.position.set(0, 0, 0)
      }
    },
    advance(scaledSeconds: number, realSeconds: number): boolean {
      let active = false
      clock += scaledSeconds
      for (const ring of rings) {
        if (!ring.opened) {
          // 波动：整环轻轻起伏 + 横向轻摆
          const angle = (clock / BOB_PERIOD) * Math.PI * 2 + ring.tier * 2.1
          ring.mesh.position.set(
            BOB_X * Math.sin(angle * 0.6),
            BOB_Y * Math.sin(angle),
            0,
          )
          if (scaledSeconds > 0) active = true
          continue
        }
        if (ring.progress >= 1) continue
        ring.progress = Math.min(1, ring.progress + realSeconds / FOG_OPEN_SECONDS)
        const t = ring.progress
        // 逐朵向外扩散：沿「远离岛心」的方向飘出去，同时淡出
        for (const span of ring.spans) {
          const dx = span.dirX * t * OPEN_DRIFT
          const dz = span.dirZ * t * OPEN_DRIFT
          for (let v = span.start; v < span.start + span.count; v++) {
            ring.attribute.array[v * 3] = ring.base[v * 3]! + dx
            ring.attribute.array[v * 3 + 1] = ring.base[v * 3 + 1]! + t * OPEN_LIFT
            ring.attribute.array[v * 3 + 2] = ring.base[v * 3 + 2]! + dz
          }
        }
        ring.attribute.needsUpdate = true
        ring.material.opacity = 1 - t
        ring.mesh.visible = t < 1
        active = true
      }
      return active
    },
    dispose(): void {
      for (const ring of rings) {
        deps.scene.remove(ring.mesh)
        ring.mesh.geometry.dispose()
        ring.material.dispose()
      }
    },
  }
}
