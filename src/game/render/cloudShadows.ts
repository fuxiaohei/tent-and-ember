/**
 * 多云 / 雨天的云影：一片片不规则的软边影子铺在地块上，朝一个随机方向匀速飘。
 * 切到多云时淡入、切回晴天时淡出，过渡按现实秒走，跟游戏倍率 / 暂停无关。
 *
 * 影子在本地坐标里烘成「中心亮、边上透」的几圈顶点，形状由 `cloudLayout` 给的种子决定；
 * 图外的部分用 `mapMask` 的地块遮罩裁掉。影子压在树顶之上，树也跟着暗下来。
 */
import {
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicNodeMaterial,
} from 'three/webgpu'
import { clamp01 } from '@src/game/core/math'
import { attribute, positionWorld, texture, uniform, vec2 } from 'three/tsl'
import { WEATHER_FADE_SECONDS } from '@src/game/core/weather'
import { mixSeed, mulberry32 } from '@src/game/core/random'
import {
  shadowPositionAt,
  type ShadowBlob,
  type ShadowField,
} from '@src/game/render/cloudLayout'
import type { MapMask } from '@src/game/render/mapMask'

/** 影子颜色与最深处的透明度 */
const SHADOW_COLOR = '#3f3f46'
const SHADOW_OPACITY = 0.2
/** 影子贴着地面；关深度测试后画在所有地面 / 树之上，不做抬高 */
const SHADOW_Y = 0.03
/** 压在其他透明物体之后画，云影连树影一起压暗 */
const SHADOW_RENDER_ORDER = 10

/** 轮廓的分段数：够圆又不至于顶点太多 */
const SEGMENTS = 36
/** 从中心到边缘的几圈：半径比例与对应透明度 */
const RINGS: readonly { readonly scale: number; readonly alpha: number }[] = [
  { scale: 0.55, alpha: 0.95 },
  { scale: 0.82, alpha: 0.5 },
  { scale: 1, alpha: 0 },
]
/** 轮廓的起伏：几个正弦波叠起来，每片的瓣数 / 幅度 / 相位都由形状种子抽 */
const LOBES = [
  { waves: 2, min: 0.08, spread: 0.14 },
  { waves: 3, min: 0.05, spread: 0.09 },
  { waves: 5, min: 0.02, spread: 0.05 },
] as const
/** 形状种子的盐值 */
const BLOB_SALT = 0x9e3779b9

/** 一片影子的几何：中心 + 几圈外扩的顶点，半径按角向正弦起伏，透明度写在 `aAlpha` 里 */
function blobGeometry(blob: ShadowBlob): BufferGeometry {
  const rng = mulberry32(mixSeed(blob.shape, BLOB_SALT))
  const lobes = LOBES.map((lobe) => ({
    waves: lobe.waves,
    amp: lobe.min + rng() * lobe.spread,
    phase: rng() * Math.PI * 2,
  }))
  /** 某个角度上的轮廓半径：各圈共用，影子才是一整块形状 */
  const radiusAt = (angle: number): number => {
    let scale = 1
    for (const lobe of lobes) scale += lobe.amp * Math.sin(angle * lobe.waves + lobe.phase)
    return blob.radius * Math.max(scale, 0.45)
  }

  const positions: number[] = [0, 0, 0]
  const alphas: number[] = [1]
  for (const ring of RINGS) {
    for (let segment = 0; segment < SEGMENTS; segment++) {
      const angle = (segment / SEGMENTS) * Math.PI * 2
      const radius = radiusAt(angle) * ring.scale
      positions.push(Math.cos(angle) * radius, 0, Math.sin(angle) * radius)
      alphas.push(ring.alpha)
    }
  }

  const indices: number[] = []
  const ringStart = (ring: number): number => 1 + ring * SEGMENTS
  for (let segment = 0; segment < SEGMENTS; segment++) {
    const next = (segment + 1) % SEGMENTS
    indices.push(0, ringStart(0) + next, ringStart(0) + segment)
  }
  for (let ring = 0; ring < RINGS.length - 1; ring++) {
    const inner = ringStart(ring)
    const outer = ringStart(ring + 1)
    for (let segment = 0; segment < SEGMENTS; segment++) {
      const next = (segment + 1) % SEGMENTS
      indices.push(inner + segment, inner + next, outer + next)
      indices.push(inner + segment, outer + next, outer + segment)
    }
  }

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('aAlpha', new Float32BufferAttribute(alphas, 1))
  geometry.setIndex(indices)
  return geometry
}

export interface CloudShadows {
  readonly group: Group
  /** 多云 / 雨天显示；晴天先淡出，到 0 后整组藏起来 */
  setVisible(visible: boolean): void
  /** 当前是否还在画面里（含淡出中的那几帧） */
  isVisible(): boolean
  /** 覆盖面积倍率：1 = 多云，雨天更大；影子整体放大，边长按开方走 */
  setCoverage(coverage: number): void
  /** 推进云影：`scaledSeconds` 跟倍率，`realSeconds` 只给淡入淡出与覆盖过渡；返回是否需要重绘 */
  advance(scaledSeconds: number, realSeconds: number): boolean
  dispose(): void
}

export function createCloudShadows(options: {
  readonly field: ShadowField
  readonly mask: MapMask
}): CloudShadows {
  const group = new Group()

  const material = new MeshBasicNodeMaterial({
    color: SHADOW_COLOR,
    transparent: true,
    depthWrite: false,
    // 影子是贴地的平面，但要让树顶也一起暗下来：关深度测试直接压在所有几何之上。
    // 抬高平面（原来的 y = 4）会因 35° 视角把影子投到地块外，边缘被遮罩裁成锯齿。
    depthTest: false,
    side: DoubleSide,
  })
  const rect = options.mask.rect
  const maskUv = vec2(positionWorld.x, positionWorld.z)
    .sub(vec2(rect.minX, rect.minZ))
    .div(vec2(rect.maxX - rect.minX, rect.maxZ - rect.minZ))
  const mask = texture(options.mask.texture, maskUv).r
  const fade = uniform(0)
  material.opacityNode = attribute('aAlpha', 'float').mul(mask).mul(SHADOW_OPACITY).mul(fade)

  const shadows = options.field.blobs.map((blob) => {
    const geometry = blobGeometry(blob)
    const mesh = new Mesh(geometry, material)
    mesh.renderOrder = SHADOW_RENDER_ORDER
    const at = shadowPositionAt(blob, options.field, 0)
    mesh.position.set(at.x, SHADOW_Y, at.z)
    group.add(mesh)
    return { mesh, geometry, blob }
  })

  group.visible = false
  let elapsed = 0
  /** 淡入淡出进度 0~1；材质里再做 smoothstep */
  let progress = 0
  let targetVisible = false
  /** 覆盖面积倍率：在 1.6 秒里从 `coverageFrom` 补到 `coverageTo` */
  let coverage = 1
  let coverageFrom = 1
  let coverageTo = 1
  let coverageProgress = 1

  const applyFade = (): void => {
    fade.value = progress * progress * (3 - 2 * progress)
  }

  /** 面积倍率开方后才是每片影子的边长缩放 */
  const applyCoverage = (): void => {
    const scale = Math.sqrt(coverage)
    for (const shadow of shadows) shadow.mesh.scale.set(scale, 1, scale)
  }

  return {
    group,
    setVisible(visible: boolean): void {
      targetVisible = visible
      // 淡入时先挂上；淡出时等进度到 0 再藏
      if (visible) group.visible = true
    },
    isVisible: () => group.visible,
    setCoverage(next: number): void {
      if (next === coverageTo) return
      coverageFrom = coverage
      coverageTo = next
      coverageProgress = 0
    },
    advance(scaledSeconds: number, realSeconds: number): boolean {
      let changed = false
      if (group.visible && scaledSeconds > 0) {
        elapsed += scaledSeconds
        for (const shadow of shadows) {
          const at = shadowPositionAt(shadow.blob, options.field, elapsed)
          shadow.mesh.position.set(at.x, SHADOW_Y, at.z)
        }
        changed = true
      }
      if (Number.isFinite(realSeconds) && realSeconds > 0) {
        const direction = targetVisible ? 1 : -1
        const next = clamp01(progress + (direction * realSeconds) / WEATHER_FADE_SECONDS)
        if (next !== progress) {
          progress = next
          applyFade()
          changed = true
        }
        if (coverageProgress < 1) {
          coverageProgress = Math.min(1, coverageProgress + realSeconds / WEATHER_FADE_SECONDS)
          const t = coverageProgress * coverageProgress * (3 - 2 * coverageProgress)
          coverage = coverageFrom + (coverageTo - coverageFrom) * t
          applyCoverage()
          changed = true
        }
      }
      if (!targetVisible && progress === 0) group.visible = false
      return changed
    },
    dispose(): void {
      for (const shadow of shadows) shadow.geometry.dispose()
      material.dispose()
    },
  }
}