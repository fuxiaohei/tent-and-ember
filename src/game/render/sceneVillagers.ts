/**
 * 营地与四个村民：帐篷住处、火堆（火苗 / 光池 / 光晕）、走位状态机、动作与工具。
 *
 * 位姿跟场景钟（`advance` 的 `scaledSeconds`）走；世界账（派工 / 产量）在
 * `game/driver.ts`，这里只管画面。作息跟快照的 `out`：白天出门上工，
 * 晚上回帐篷（走到门口隐入），早上在门口现身。
 */
import {
  Group,
  Mesh,
  Sprite,
  type BufferGeometry,
  type Scene,
} from 'three/webgpu'
import { sameCoord, tileAt, tileCenter, tileKey, type TileCoord } from '@src/game/core/hex/coords'
import { routeBetween, type RoadLink } from '@src/game/core/hex/roads'
import type { TileMap } from '@src/game/core/hex/tiles'
import type { GatherResource } from '@src/game/core/resources'
import type { WorkPhase } from '@src/game/core/work'
import {
  homeSpots,
  slotOffset,
  walkTargets,
  workSpot,
  type VillagerAction,
} from '@src/game/core/villagers'
import { buildCampGeometry, campDoorSpot, CAMP_FIRE } from '@src/game/models/nature/campModel'
import {
  createDoorGlowMaterial,
  createFireHaloMaterial,
  createFireNight,
  createFlameMaterial,
  createPoolMaterial,
  fireHaloOpacity,
  FIRE_HALO_SIZE,
  HALO_LIFT,
  HALO_OUTER,
} from '@src/game/render/fireMaterial'
import { createVillagerBodyMaterial } from '@src/game/render/villagerMount'
import {
  createWalkerKit,
  placeWalker,
  type Walker,
} from '@src/game/render/villagerWalker'
import { createSheepShadowMaterial } from '@src/game/render/sheepMaterials'
import type { SceneClock, SceneTint } from '@src/game/render/treeMaterial'

/** 一个小人的现状快照：住处 / 干活的格 / 工种循环走到哪 / 出门还是在家 */
export interface VillagerPose {
  readonly id: number
  readonly seed: number
  readonly home: TileCoord
  /** 这一步的落点：工位 / 放下点 / 住处；`null` = 闲逛 */
  readonly target: TileCoord | null
  readonly resource: GatherResource | null
  /** 出门（工作时段）/ 在帐篷里 */
  readonly out: boolean
  /** 工种循环：在格上采 / 搬货回家 / 走向格子 / 在家 */
  readonly phase: WorkPhase
}

export interface VillagerLayer {
  /** 同步现状：目标或作息变了就走过去 / 走回来 */
  setVillagers(list: readonly VillagerPose[]): void
  /** 夜色 0~1：火焰色、光池强度与光晕透明度一起跟 */
  setNight(nightness: number): void
  /** 推进走位与姿态；返回这一拍要不要重画 */
  advance(scaledSeconds: number): boolean
  dispose(): void
}

export interface VillagerLayerDeps {
  readonly scene: Scene
  readonly sceneTint: SceneTint
  /** 场景动画时钟：火苗明灭与树摆共用同一个 uniform */
  readonly sceneTime: SceneClock
  /** 格子表：闲逛圈按它取住处周围的陆地格 */
  readonly tiles: TileMap
  /** 营地那一格：帐篷摆它心上，家在营地的人走帐门 */
  readonly camp: TileCoord
  /** 路网：走路先走路上，不通再走空地 */
  readonly roads: () => readonly RoadLink[]
}

/** 走路速度（世界单位 / 场景秒） */
const WALK_SPEED = 2.2

/** 一站闲逛待多久（场景秒） */
const IDLE_WAIT_MIN = 1.5
const IDLE_WAIT_MAX = 4

/** 采集资源 → 干活的动作 */
const WORK_ACTIONS: Readonly<Record<GatherResource, VillagerAction>> = {
  wood: 'chop',
  stone: 'quarry',
  fish: 'fish',
}

/** 这个人的画面状态：上一次快照的路由口径 */
interface Route {
  target: TileCoord | null
  resource: GatherResource | null
  out: boolean
  phase: WorkPhase
}

export function createVillagerLayer(deps: VillagerLayerDeps): VillagerLayer {
  const { scene, sceneTint, sceneTime, tiles } = deps
  const campTile = deps.camp
  const roads = deps.roads
  const root = new Group()
  scene.add(root)

  const geometries: BufferGeometry[] = []
  const track = <T extends BufferGeometry>(geometry: T): T => {
    geometries.push(geometry)
    return geometry
  }
  const bodyMaterial = createVillagerBodyMaterial(sceneTint)
  const shadowMaterial = createSheepShadowMaterial()
  /** 火堆的发光件：火苗 / 光池 / 门洞暖光 / 内外两圈光晕，夜色一根 uniform 一起跟 */
  const fireNight = createFireNight()
  const flameMaterial = createFlameMaterial(sceneTime, fireNight)
  const poolMaterial = createPoolMaterial(sceneTime, fireNight)
  const doorGlowMaterial = createDoorGlowMaterial(sceneTime, fireNight)
  const haloMaterial = createFireHaloMaterial()
  const haloOuterMaterial = createFireHaloMaterial(HALO_OUTER.dim)

  /** 营地住处：帐篷 / 火堆 / 柴，落在营地格心 */
  let camp: { center: { x: number; z: number }; body: Mesh; shadow: Mesh } | null = null
  /** 每个住处周围的闲逛格 */
  const spotCache = new Map<string, readonly TileCoord[]>()
  const spotsOf = (home: TileCoord): readonly TileCoord[] => {
    const key = tileKey(home)
    const found = spotCache.get(key)
    if (found !== undefined) return found
    const spots = homeSpots(home, tiles)
    spotCache.set(key, spots)
    return spots
  }
  const placeCamp = (home: TileCoord): void => {
    if (camp !== null) return
    const center = tileCenter(home.col, home.row)
    const figure = buildCampGeometry()
    const body = new Mesh(track(figure.body), bodyMaterial)
    const shadow = new Mesh(track(figure.shadow), shadowMaterial)
    body.position.set(center.x, 0, center.z)
    shadow.position.set(center.x, 0, center.z)
    // 火苗根在原点、摆到火堆上；光池按营地局部坐标烘好，跟本体同位
    const flame = new Mesh(track(figure.flame), flameMaterial)
    flame.position.set(center.x + CAMP_FIRE.x, CAMP_FIRE.baseY, center.z + CAMP_FIRE.z)
    const glow = new Mesh(track(figure.glow), poolMaterial)
    glow.position.set(center.x, 0, center.z)
    // 门洞与窗里的暖光：几何按营地局部坐标烘好，跟本体同位
    const doorGlow = new Mesh(track(figure.doorGlow), doorGlowMaterial)
    doorGlow.position.set(center.x, 0, center.z)
    // 光晕两圈贴片（假 bloom）：跟火苗同位，内层亮、外层大而淡
    const halo = new Sprite(haloMaterial)
    halo.position.set(center.x + CAMP_FIRE.x, CAMP_FIRE.baseY + HALO_LIFT, center.z + CAMP_FIRE.z)
    halo.scale.setScalar(FIRE_HALO_SIZE)
    const haloOuter = new Sprite(haloOuterMaterial)
    haloOuter.position.copy(halo.position)
    haloOuter.scale.setScalar(FIRE_HALO_SIZE * HALO_OUTER.size)
    root.add(body, shadow, flame, glow, doorGlow, halo, haloOuter)
    camp = { center, body, shadow }
  }

  const kit = createWalkerKit({ root, bodyMaterial, shadowMaterial })
  const walkers = new Map<number, Walker>()
  const routes = new Map<number, Route>()
  /** 第一次出现的人直接站到位上，不从原点走过来 */
  const placed = new Set<number>()
  let elapsed = 0

  /** 营地门口的世界站位 */
  const doorSpot = (): { x: number; z: number; yaw: number } => {
    const center = camp?.center ?? { x: 0, z: 0 }
    const door = campDoorSpot()
    return { x: center.x + door.x, z: center.z + door.z, yaw: door.yaw }
  }

  /** 住处的站位：家在营地走帐门，居所走格心门脸 */
  const homeSpot = (home: TileCoord): { x: number; z: number; yaw: number } => {
    if (sameCoord(home, campTile)) return doorSpot()
    const center = tileCenter(home.col, home.row)
    return { x: center.x, z: center.z + 0.5, yaw: Math.PI }
  }

  /** 一格上的落位（放下点用）：站格心 */
  const standSpot = (coord: TileCoord): { x: number; z: number; yaw: number } => {
    const center = tileCenter(coord.col, coord.row)
    return { x: center.x, z: center.z, yaw: 0 }
  }

  /** 闲逛站位：站在这一格自己的站位点上 */
  const wanderSpot = (walker: Walker): { x: number; z: number; yaw: number } => {
    const spots = spotsOf(walker.home)
    const at = walker.at ?? spots[walker.slot % spots.length]
    if (at === undefined) return homeSpot(walker.home)
    const center = tileCenter(at.col, at.row)
    const offset = slotOffset(walker.slot, walker.seed)
    return { x: center.x + offset.x, z: center.z + offset.z, yaw: offset.yaw }
  }

  /** 每人剩下的路点：走完一段接着下一段，走完整条才落姿态 */
  const trails = new Map<number, { x: number; z: number; yaw: number }[]>()

  /**
   * 走向站位：沿可达空地走折线（林 / 石 / 水绕开），最后一段迈进站位；
   * 没路（不该发生）直连。逐段走，段与段之间不落姿态。
   */
  const walkTrail = (
    walker: Walker,
    goal: TileCoord,
    spot: { x: number; z: number; yaw: number },
  ): void => {
    const path = routeBetween(tileAt(walker.x, walker.z), goal, roads(), tiles)
    const hops = path.slice(1, -1).map((coord) => {
      const center = tileCenter(coord.col, coord.row)
      return { x: center.x, z: center.z, yaw: 0 }
    })
    hops.push(spot)
    for (let index = 0; index < hops.length - 1; index++) {
      const leg = hops[index]!
      const to = hops[index + 1]!
      leg.yaw = Math.atan2(to.x - leg.x, to.z - leg.z)
    }
    trails.set(walker.id, hops.slice(1))
    walkTo(walker, hops[0] ?? spot)
  }

  /** 这份快照该去哪：在格上采 / 走向格子去工位，送放下点，收工回住处，闲着在住处周围逛 */
  const spotOf = (pose: VillagerPose, walker: Walker): { x: number; z: number; yaw: number } => {
    if (!pose.out) return homeSpot(pose.home)
    if (pose.phase === 'haul') {
      return pose.target === null || sameCoord(pose.target, pose.home)
        ? homeSpot(pose.home)
        : standSpot(pose.target)
    }
    if (pose.target !== null && pose.resource !== null) {
      return sameCoord(pose.target, pose.home) ? homeSpot(pose.home) : workSpot(pose.target, pose.home, pose.resource)
    }
    return wanderSpot(walker)
  }

  /** 到站后的姿态：干活（只在 `work` 态）/ 待命（有工种没到点）/ 待机 / 隐入帐篷 */
  const settleMode = (walker: Walker, pose: VillagerPose): void => {
    if (!pose.out) {
      walker.mode = 'hidden'
      walker.group.visible = false
      return
    }
    walker.group.visible = true
    if (pose.phase === 'work' && pose.target !== null && pose.resource !== null) {
      walker.mode = 'work'
      walker.mounted.setAction(WORK_ACTIONS[pose.resource])
      kit.swapTool(walker, WORK_ACTIONS[pose.resource])
      return
    }
    // 有工种、没到点（账上还在 commute / 搬运）：原地待命等账转过来，不进闲逛 ——
    // 画面比账快，早到的那几秒一旦闲逛就会被人从工位拽走、账到了再拽回来
    if (pose.resource !== null && pose.phase !== 'off') {
      walker.mode = 'work'
      walker.mounted.setAction('idle')
      kit.swapTool(walker, WORK_ACTIONS[pose.resource])
      return
    }
    walker.mode = 'idle'
    walker.mounted.setAction('idle')
    // 工具随工种：在路上家伙不离手，闲着空手
    kit.swapTool(walker, pose.phase === 'off' || pose.resource === null ? 'idle' : WORK_ACTIONS[pose.resource])
    const spots = spotsOf(walker.home)
    if (walker.at === null || !spots.some((spot) => sameCoord(spot, walker.at))) {
      walker.at = spots[walker.slot % spots.length] ?? null
    }
    walker.wait = IDLE_WAIT_MIN + walker.rng() * (IDLE_WAIT_MAX - IDLE_WAIT_MIN)
  }

  /** 起步走一段：从当前站位到目标站位 */
  const walkTo = (walker: Walker, spot: { x: number; z: number; yaw: number }): void => {
    walker.from = { x: walker.x, z: walker.z }
    walker.to = { x: spot.x, z: spot.z }
    walker.toYaw = spot.yaw
    walker.timer = 0
    walker.duration = Math.hypot(spot.x - walker.x, spot.z - walker.z) / (WALK_SPEED * walker.pace)
    walker.mode = 'walk'
    walker.mounted.setAction('walk')
  }

  return {
    setVillagers(list: readonly VillagerPose[]): void {
      placeCamp(campTile)
      for (const [id, walker] of [...walkers]) {
        if (list.some((pose) => pose.id === id)) continue
        kit.drop(walker)
        walkers.delete(id)
        routes.delete(id)
        placed.delete(id)
      }
      for (const pose of list) {
        let walker = walkers.get(pose.id)
        if (walker === undefined) {
          walker = kit.spawn({
            id: pose.id,
            name: '',
            seed: pose.seed,
            home: pose.home,
          })
          walkers.set(pose.id, walker)
        }
        const route = routes.get(pose.id)
        const moved =
          route === undefined ||
          route.out !== pose.out ||
          route.target?.col !== pose.target?.col ||
          route.target?.row !== pose.target?.row ||
          route.resource !== pose.resource ||
          route.phase !== pose.phase
        routes.set(pose.id, {
          target: pose.target,
          resource: pose.resource,
          out: pose.out,
          phase: pose.phase,
        })
        if (!moved) continue
        const spot = spotOf(pose, walker)
        if (!placed.has(pose.id)) {
          // 第一次站到位上：人从帐篷口现身，不从世界原点走过来
          placed.add(pose.id)
          walker.x = pose.out ? spot.x : doorSpot().x
          walker.z = pose.out ? spot.z : doorSpot().z
          walker.yaw = spot.yaw
          placeWalker(walker)
          settleMode(walker, pose)
          continue
        }
        // 从帐篷里出来：先站到门口，再走向工位 / 火堆
        if (walker.mode === 'hidden') {
          const door = homeSpot(pose.home)
          walker.x = door.x
          walker.z = door.z
          walker.group.visible = true
        }
        // 工具随工种：在路上（上工 / 搬货）家伙不离手，闲着空手
        if (pose.out && pose.resource !== null && pose.phase !== 'off') {
          kit.swapTool(walker, WORK_ACTIONS[pose.resource])
        } else {
          kit.swapTool(walker, 'idle')
        }
        // 闲逛只走邻格、直走；带着工位目标的 off（派工那一瞬）与上工 / 搬运 / 回家一样走路网
        if (pose.out && pose.phase === 'off' && pose.target === null) {
          walkTo(walker, spot)
        } else {
          const goal = pose.target !== null && pose.out ? pose.target : pose.home
          walkTrail(walker, goal, spot)
        }
      }
    },
    setNight(nightness: number): void {
      fireNight.value = nightness
      haloMaterial.opacity = fireHaloOpacity(nightness)
      haloOuterMaterial.opacity = fireHaloOpacity(nightness, HALO_OUTER.dim)
    },
    advance(scaledSeconds: number): boolean {
      if (walkers.size === 0) return false
      elapsed += scaledSeconds
      let active = false
      for (const walker of walkers.values()) {
        // 闲站一会，再走到营地周围的下一格
        if (walker.mode === 'idle') {
          walker.wait -= scaledSeconds
          if (walker.wait <= 0) {
            const spots = spotsOf(walker.home)
            const around = walkTargets(spots, walker.at)
            const pool = around.length > 0 ? around : spots
            const next = pool[Math.floor(walker.rng() * pool.length)] ?? null
            if (next === null || sameCoord(next, walker.at)) {
              walker.wait = IDLE_WAIT_MIN
            } else {
              walker.at = next
              walkTo(walker, wanderSpot(walker))
            }
          }
        }
        if (walker.mode === 'walk') {
          walker.timer += scaledSeconds
          const t = walker.duration <= 0 ? 1 : Math.min(1, walker.timer / walker.duration)
          const dx = walker.to.x - walker.from.x
          const dz = walker.to.z - walker.from.z
          // 走路让开半条道，两头都收到正位上
          const length = Math.hypot(dx, dz)
          const inv = length > 0 ? 1 / length : 0
          const side = walker.lane * Math.sin(Math.PI * t)
          walker.x = walker.from.x + dx * t + dz * inv * side
          walker.z = walker.from.z + dz * t - dx * inv * side
          if (length > 0) {
            walker.yaw = Math.atan2(dx, dz)
            walker.group.rotation.y = walker.yaw
          }
          if (t >= 1) {
            walker.x = walker.to.x
            walker.z = walker.to.z
            walker.yaw = walker.toYaw
            walker.group.rotation.y = walker.yaw
            // 这条路还没走完：接着走下一段，走完整条才落姿态
            const next = trails.get(walker.id)?.shift()
            if (next !== undefined) {
              walkTo(walker, next)
              active = true
              continue
            }
            const route = routes.get(walker.id)
            settleMode(walker, {
              id: walker.id,
              seed: walker.seed,
              home: walker.home,
              target: route?.target ?? null,
              resource: route?.resource ?? null,
              out: route?.out ?? true,
              phase: route?.phase ?? 'off',
            })
          }
          active = true
        }
        if (walker.mode === 'hidden') continue
        active = true
        placeWalker(walker)
        walker.mounted.pose(elapsed + walker.phase)
      }
      return active
    },
    dispose(): void {
      scene.remove(root)
      for (const walker of walkers.values()) kit.drop(walker)
      walkers.clear()
      routes.clear()
      placed.clear()
      for (const geometry of geometries) geometry.dispose()
      geometries.length = 0
      bodyMaterial.dispose()
      shadowMaterial.dispose()
      flameMaterial.dispose()
      poolMaterial.dispose()
      doorGlowMaterial.dispose()
      haloMaterial.map?.dispose()
      haloMaterial.dispose()
      haloOuterMaterial.map?.dispose()
      haloOuterMaterial.dispose()
    },
  }
}
