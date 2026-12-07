/**
 * 节庆装饰：盛办在营地边挂一圈灯笼、每 2 秒一发烟花；简办只有围火（人由居民层聚过去）。
 * 位置按 `setFestival` 的现值画，读档落在当晚照常。
 */
import {
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  SphereGeometry,
  Vector3,
  type Scene,
} from 'three/webgpu'
import { createEffectsLayer, type EffectsLayer } from './confetti'

/** 灯笼：一圈几盏、摆在多大半径上、杆多高 */
const LANTERN_COUNT = 8
const LANTERN_RADIUS = 3.2
const LANTERN_POLE = 1.7
/** 烟花：几秒一发、从火堆上方多高炸开 */
const FIREWORK_EVERY = 2
const FIREWORK_HEIGHT = 2.6

export interface FestivalDecor {
  /** 开席 / 散场：`grand` 决定挂不挂灯笼与烟花 */
  setFestival(at: { readonly x: number; readonly z: number } | null, grand: boolean): void
  /** 推进动画（现实秒）：返回还有没有在动 */
  advance(realSeconds: number): boolean
  dispose(): void
}

export function createFestivalDecor(scene: Scene): FestivalDecor {
  const effects: EffectsLayer = createEffectsLayer(scene)
  const group = new Group()
  group.visible = false
  scene.add(group)
  const poleGeometry = new CylinderGeometry(0.03, 0.03, LANTERN_POLE, 6)
  const lanternGeometry = new SphereGeometry(0.17, 10, 8)
  const poleMaterial = new MeshBasicMaterial({ color: '#6b4a2f' })
  /** 灯笼球不进天色乘法：入夜也亮着 */
  const lanternMaterial = new MeshBasicMaterial({ color: '#ffb45e' })
  for (let i = 0; i < LANTERN_COUNT; i += 1) {
    const angle = (i / LANTERN_COUNT) * Math.PI * 2
    const x = Math.cos(angle) * LANTERN_RADIUS
    const z = Math.sin(angle) * LANTERN_RADIUS
    const pole = new Mesh(poleGeometry, poleMaterial)
    pole.position.set(x, LANTERN_POLE / 2, z)
    const lantern = new Mesh(lanternGeometry, lanternMaterial)
    lantern.position.set(x, LANTERN_POLE + 0.1, z)
    group.add(pole, lantern)
  }

  let center: { x: number; z: number } | null = null
  let grand = false
  let timer = 0

  return {
    setFestival(at, isGrand) {
      center = at
      grand = isGrand
      group.visible = at !== null && isGrand
      if (at !== null) group.position.set(at.x, 0, at.z)
      timer = 0
    },
    advance(realSeconds) {
      if (center === null || !grand) return false
      timer += realSeconds
      if (timer >= FIREWORK_EVERY) {
        timer = 0
        effects.burst(new Vector3(center.x, FIREWORK_HEIGHT, center.z), 'firework')
      }
      return effects.advance(realSeconds)
    },
    dispose() {
      effects.dispose()
      scene.remove(group)
      poleGeometry.dispose()
      lanternGeometry.dispose()
      poleMaterial.dispose()
      lanternMaterial.dispose()
    },
  }
}
