/**
 * 商队层：走动 / 歇脚 / 扎营 / 回程四段的队形与走位。
 *
 * 走动 = `caravanModel` 的人牵驮驴纵队沿路线逐帧挪（队形整体跟着转向），歇脚 = 聚拢的休息姿态，
 * 扎营 = 帐篷 + 火堆 + 趴着的驴（挂法与素材页同源），回程反着走同一串点。
 * 阶段与位置由世界按时刻算好送进来，这里只负责摆与动：阶段一换整组重挂，位置逐帧跟。
 */
import {
  Color,
  Group,
  Mesh,
  type BufferGeometry,
  type Scene,
} from 'three/webgpu'
import type { TileCoord } from '@src/game/core/hex/coords'
import { caravanSpotOf } from '@src/game/core/caravan'
import { villagerRecipe } from '@src/game/models/villager/villagerRecipe'
import { buildCaravan, buildCaravanCamp } from '@src/game/models/villager/caravanModel'
import { buildDonkeyGeometry } from '@src/game/models/villager/donkeyModel'
import { buildVillagerGeometry } from '@src/game/models/villager/villagerModel'
import {
  FIRE_FLAME_TINT,
  FIRE_GLOW,
  campFlicker,
  createBuildingMaterials,
  createBuildingShadowMaterial,
  createFireHaloMaterial,
  mountFinishedBuilding,
  type MountedBuilding,
} from '@src/game/render/buildingMount'
import { createFlagMaterial } from '@src/game/render/flagMaterial'
import {
  createVillagerBodyMaterial,
  mountVillager,
  type MountedVillager,
} from '@src/game/render/villagerMount'
import { mountDonkey, type MountedDonkey } from '@src/game/render/donkeyMount'
import type { SceneClock, SceneTint } from '@src/game/render/treeMaterial'

const DAY_FLAME = new Color('#ffffff')

/** 世界送进来的行程读数：阶段 / 路线 / 进度（与 `WorldView.caravan` 同构） */
export interface CaravanOnIsland {
  readonly stage: 'walking' | 'resting' | 'camped' | 'returning'
  readonly route: readonly TileCoord[]
  readonly progress: number
}

export interface CaravanLayerDeps {
  readonly scene: Scene
  readonly sceneTime: SceneClock
  readonly sceneTint: SceneTint
}

export interface CaravanLayer {
  /** 同步行程：阶段一换整组重挂，返回有没有变；位置每帧都跟 */
  applyCaravan(view: CaravanOnIsland | null): boolean
  /** 每帧摆姿态：走路的步态 / 呼吸 / 火光 */
  step(): void
  setNightness(nightness: number): void
  dispose(): void
}

/** 走 / 停的分家：走动与回程共用一套纵队挂件 */
function movingOf(stage: CaravanOnIsland['stage']): boolean {
  return stage === 'walking' || stage === 'returning'
}

export function createCaravanLayer(deps: CaravanLayerDeps): CaravanLayer {
  const { scene, sceneTime, sceneTint } = deps
  const buildingMaterials = createBuildingMaterials(sceneTime, sceneTint)
  const campFlagMaterial = createFlagMaterial(sceneTime, sceneTint)
  const fireHaloMaterial = createFireHaloMaterial()
  const bodyMaterial = createVillagerBodyMaterial(sceneTint)
  const shadowMaterial = createBuildingShadowMaterial()

  const root = new Group()
  scene.add(root)

  /** 当前挂上的队形：阶段一换整组丢掉重建 */
  let group: Group | null = null
  let geometries: BufferGeometry[] = []
  let villagers: MountedVillager[] = []
  let donkeys: MountedDonkey[] = []
  let camp: MountedBuilding | null = null
  let hasDoor = false
  let shown: CaravanOnIsland | null = null
  let nightness = 0

  const track = <T extends BufferGeometry>(geometry: T): T => {
    geometries.push(geometry)
    return geometry
  }

  const clear = (): void => {
    camp = null
    villagers = []
    donkeys = []
    if (group !== null) {
      root.remove(group)
      for (const geometry of geometries) geometry.dispose()
      geometries = []
      group = null
    }
  }

  /** 队形挂在格心：走动时整体转向跟着路线走，停着时按素材的摆位正放 */
  const place = (view: CaravanOnIsland): void => {
    if (group === null) return
    const spot = movingOf(view.stage)
      ? caravanSpotOf(view.route, view.progress, view.stage === 'returning')
      : caravanSpotOf(view.route, 1, false)
    group.position.set(spot.x, 0, spot.z)
    group.rotation.y = movingOf(view.stage) ? spot.yaw : 0
  }

  const mount = (view: CaravanOnIsland): void => {
    clear()
    const holder = new Group()
    group = holder
    root.add(holder)
    if (view.stage === 'camped') {
      // 扎营：帐篷 + 火堆 + 趴着的驴，摆位与素材页同源
      const site = buildCaravanCamp()
      camp = mountFinishedBuilding(holder, site.site, buildingMaterials, campFlagMaterial, fireHaloMaterial, {
        track,
      })
      hasDoor = site.site.parts.doorGlow !== undefined
      donkeys = site.donkeys.map((donkey) =>
        mountDonkey(holder, buildDonkeyGeometry(donkey.recipe, donkey.pennant), bodyMaterial, shadowMaterial, {
          track,
          x: donkey.spot.x,
          z: donkey.spot.z,
          yaw: donkey.spot.yaw,
          lying: true,
          scale: donkey.scale,
        }),
      )
      place(view)
      return
    }
    hasDoor = false
    // 走动 / 歇脚：人牵驮驴 + 牵绳；走路迈步，歇脚原地喘
    const moving = movingOf(view.stage)
    const caravan = buildCaravan(moving ? 'walk' : 'rest')
    villagers = caravan.people.map((person) =>
      mountVillager(holder, buildVillagerGeometry(villagerRecipe(person.seed)), bodyMaterial, shadowMaterial, {
        track,
        x: person.spot.x,
        z: person.spot.z,
        yaw: person.spot.yaw,
        action: moving ? 'walk' : 'idle',
      }),
    )
    donkeys = caravan.donkeys.map((donkey) =>
      mountDonkey(holder, buildDonkeyGeometry(donkey.recipe, donkey.pennant), bodyMaterial, shadowMaterial, {
        track,
        x: donkey.spot.x,
        z: donkey.spot.z,
        yaw: donkey.spot.yaw,
        action: moving ? 'walk' : 'idle',
        grazing: donkey.grazing,
        scale: donkey.scale,
      }),
    )
    holder.add(new Mesh(track(caravan.rope), bodyMaterial))
    place(view)
  }

  return {
    applyCaravan(view: CaravanOnIsland | null): boolean {
      if (view === null) {
        if (shown === null) return false
        clear()
        shown = null
        return true
      }
      const sameShape =
        shown !== null &&
        shown.route === view.route &&
        movingOf(shown.stage) === movingOf(view.stage) &&
        (shown.stage === 'camped') === (view.stage === 'camped')
      if (!sameShape) {
        mount(view)
        shown = view
        return true
      }
      shown = view
      place(view)
      return movingOf(view.stage)
    },
    step(): void {
      const seconds = Number(sceneTime.value)
      for (const villager of villagers) villager.pose(seconds)
      for (const donkey of donkeys) donkey.pose(seconds)
      if (camp === null) return
      // 火光节奏与工地那一套同款：火苗跳、光晕与光池跟着夜深补
      const flicker = campFlicker(seconds)
      for (const flame of camp.flames) {
        flame.scale.set(
          1 + (flicker - 0.5) * 0.14,
          1 + flicker * 0.24,
          1 + (flicker - 0.5) * 0.14,
        )
        flame.rotation.y = seconds * 0.7
      }
      for (const halo of camp.halos) {
        halo.sprite.scale.setScalar(halo.size * (1 + nightness * 0.15) * (0.94 + flicker * 0.12))
      }
      fireHaloMaterial.opacity =
        camp.halos.length === 0
          ? 0
          : FIRE_GLOW.day.halo +
            (FIRE_GLOW.night.halo - FIRE_GLOW.day.halo) * nightness +
            flicker * (0.16 + 0.14 * nightness)
      buildingMaterials.doorGlow.opacity = hasDoor ? nightness * (0.52 + flicker * 0.1) : 0
      buildingMaterials.pool.opacity =
        FIRE_GLOW.day.pool +
        (FIRE_GLOW.night.pool - FIRE_GLOW.day.pool) * nightness +
        flicker * (0.3 - 0.1 * nightness)
    },
    setNightness(next: number): void {
      nightness = next
      buildingMaterials.flame.color.copy(DAY_FLAME).lerp(FIRE_FLAME_TINT, nightness)
    },
    dispose(): void {
      clear()
      for (const material of [
        ...Object.values(buildingMaterials),
        campFlagMaterial,
        fireHaloMaterial,
        bodyMaterial,
        shadowMaterial,
      ]) {
        material.dispose()
      }
    },
  }
}
