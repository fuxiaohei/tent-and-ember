/**
 * 多云 / 雨天的云影：一片片不规则的软边影子铺在地块上，朝一个随机方向匀速飘。
 * 切到多云时淡入、切回晴天时淡出，过渡按现实秒走，跟游戏倍率 / 暂停无关。
 *
 * 影子的轮廓与柔边在片元里算（径向正弦起伏 + 一圈噪声毛边），漂移与绕回在顶点里算
 * （沿方向匀速 + 区域取模）—— 28 片合一份几何、一个 draw call，CPU 不再逐帧挪位置。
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
import { attribute, float, fract, mx_noise_float, positionLocal, positionWorld, select, sin, smoothstep, atan, texture, uniform, vec2, vec3 } from 'three/tsl'
import { clamp01 } from '@src/game/core/math'
import { WEATHER_FADE_SECONDS } from '@src/game/core/weather'
import { mixSeed, mulberry32 } from '@src/game/core/random'
import type { ShadowField } from '@src/game/render/cloudLayout'
import type { MapMask } from '@src/game/render/mapMask'

/** 影子颜色与最深处的透明度 */
const SHADOW_COLOR = '#3f3f46'
const SHADOW_OPACITY = 0.2
/** 影子贴着地面；关深度测试后画在所有地面 / 树之上，不做抬高 */
const SHADOW_Y = 0.03
/** 压在其他透明物体之后画，云影连树影一起压暗 */
const SHADOW_RENDER_ORDER = 10

/**
 * 轮廓的起伏：几个正弦波叠起来，每片的瓣数 / 幅度 / 相位都由形状种子抽
 * （式子与旧版 `blobGeometry` 的 `radiusAt` 同一份，搬到片元里）。
 */
const LOBES = [
  { waves: 2, min: 0.08, spread: 0.14 },
  { waves: 3, min: 0.05, spread: 0.09 },
  { waves: 5, min: 0.02, spread: 0.05 },
] as const
/** 形状种子的盐值 */
const BLOB_SALT = 0x9e3779b9
/** 轮廓内收：中心亮、边上透（旧版三圈顶点 alpha 的口径） */
const SOFT_INNER = 0.55
/** 边上一圈噪声毛边的幅度（比例） */
const NOISE_EDGE = 0.12
/** 毛边噪声的世界尺度 */
const NOISE_SCALE = 1.6
/** 一片影子的方片边长（半径的几倍）：罩住波瓣外扩、毛边与雨天覆盖放大 */
const QUAD_SPAN = 2

/** 一片影子的方片：位置是绕原点的局部偏移，随身带自己的中心 / 半径 / 波瓣参数 */
function blobQuads(field: ShadowField): BufferGeometry {
  const positions: number[] = []
  const centers: number[] = []
  const radii: number[] = []
  const amps: number[] = []
  const phases: number[] = []
  const indices: number[] = []
  for (const blob of field.blobs) {
    const rng = mulberry32(mixSeed(blob.shape, BLOB_SALT))
    const lobes = LOBES.map((lobe) => ({
      amp: lobe.min + rng() * lobe.spread,
      phase: rng() * Math.PI * 2,
    }))
    const half = blob.radius * QUAD_SPAN
    const base = positions.length / 3
    for (const [cx, cz] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ] as const) {
      positions.push(cx * half, SHADOW_Y, cz * half)
      centers.push(blob.x, blob.z)
      radii.push(blob.radius)
      for (const lobe of lobes) amps.push(lobe.amp)
      for (const lobe of lobes) phases.push(lobe.phase)
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3)
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('aCenter', new Float32BufferAttribute(centers, 2))
  geometry.setAttribute('aRadius', new Float32BufferAttribute(radii, 1))
  geometry.setAttribute('aAmp', new Float32BufferAttribute(amps, 3))
  geometry.setAttribute('aPhase', new Float32BufferAttribute(phases, 3))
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
    // 贴地平面：背面那遍画不出像素，单遍即可
    forceSinglePass: true,
  })

  // 漂移与绕回：沿方向匀速，出界从对面绕回（`cloudLayout` 把「地块 + 边距」算成漂移范围）
  const rect = options.mask.rect
  const maskUv = vec2(positionWorld.x, positionWorld.z)
    .sub(vec2(rect.minX, rect.minZ))
    .div(vec2(rect.maxX - rect.minX, rect.maxZ - rect.minZ))
  const mask = texture(options.mask.texture, maskUv).r
  const fade = uniform(0)
  /** 面积倍率（边长口径：开方后进轮廓半径） */
  const coverage = uniform(1)
  /** 漂移累计的缩放秒 */
  const driftTime = uniform(0)
  const drift = vec2(options.field.direction.x, options.field.direction.z)
    .mul(float(options.field.speed))
    .mul(driftTime)
  const center = attribute('aCenter', 'vec2').add(drift)
  const wrapped = vec2(options.field.area.minX, options.field.area.minZ).add(
    fract(
      center
        .sub(vec2(options.field.area.minX, options.field.area.minZ))
        .div(vec2(options.field.area.maxX - options.field.area.minX, options.field.area.maxZ - options.field.area.minZ)),
    ).mul(vec2(options.field.area.maxX - options.field.area.minX, options.field.area.maxZ - options.field.area.minZ)),
  )
  material.positionNode = positionLocal.add(vec3(wrapped.x, float(0), wrapped.y))

  // 轮廓：径向正弦起伏 + 毛边，中心亮、边上透
  const off = attribute('position', 'vec3').xz
  const radius = off.length()
  const angle = select(
    radius.greaterThan(float(1e-5)),
    atan(off.x, off.y),
    float(0),
  )
  const amp = attribute('aAmp', 'vec3')
  const phase = attribute('aPhase', 'vec3')
  const lobe = amp.x.mul(sin(angle.mul(2).add(phase.x)))
    .add(amp.y.mul(sin(angle.mul(3).add(phase.y))))
    .add(amp.z.mul(sin(angle.mul(5).add(phase.z))))
  const edge = attribute('aRadius', 'float')
    .mul(float(1).add(lobe).max(float(0.45)))
    .mul(coverage)
    .mul(
      float(1).add(
        mx_noise_float(positionWorld.mul(NOISE_SCALE)).mul(NOISE_EDGE),
      ),
    )
  const alpha = float(1).sub(smoothstep(float(SOFT_INNER), float(1), radius.div(edge)))
  material.opacityNode = alpha.mul(mask).mul(SHADOW_OPACITY).mul(fade)

  const geometry = blobQuads(options.field)
  const mesh = new Mesh(geometry, material)
  mesh.renderOrder = SHADOW_RENDER_ORDER
  group.add(mesh)

  group.visible = false
  let elapsed = 0
  /** 淡入淡出进度 0~1；材质里再做 smoothstep */
  let progress = 0
  let targetVisible = false
  /** 覆盖面积倍率：在 1.6 秒里从 `coverageFrom` 补到 `coverageTo` */
  let coverageValue = 1
  let coverageFrom = 1
  let coverageTo = 1
  let coverageProgress = 1

  const applyFade = (): void => {
    fade.value = progress * progress * (3 - 2 * progress)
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
      coverageFrom = coverageValue
      coverageTo = next
      coverageProgress = 0
    },
    advance(scaledSeconds: number, realSeconds: number): boolean {
      let changed = false
      if (group.visible && scaledSeconds > 0) {
        elapsed += scaledSeconds
        driftTime.value = elapsed
        changed = true
      }
      if (Number.isFinite(realSeconds) && realSeconds > 0) {
        const directionSign = targetVisible ? 1 : -1
        const next = clamp01(progress + (directionSign * realSeconds) / WEATHER_FADE_SECONDS)
        if (next !== progress) {
          progress = next
          applyFade()
          changed = true
        }
        if (coverageProgress < 1) {
          coverageProgress = Math.min(1, coverageProgress + realSeconds / WEATHER_FADE_SECONDS)
          const t = coverageProgress * coverageProgress * (3 - 2 * coverageProgress)
          coverageValue = coverageFrom + (coverageTo - coverageFrom) * t
          // 面积倍率开方后才是每片影子的边长缩放
          coverage.value = Math.sqrt(coverageValue)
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
