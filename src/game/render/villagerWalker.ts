/**
 * 村民的挂载与随身物件：建 / 拆一个人，换工具、挂车。
 *
 * 只管一棵人怎么挂上去；走位与状态机在 `sceneVillagers`。
 */
import { Group, type BufferGeometry, type Material } from 'three/webgpu'
import { hashUnit, mixSeed, mulberry32 } from '@src/game/core/random'
import { slotOffset, VILLAGER_SPOT_SLOTS, type Villager } from '@src/game/core/villagers'
import type { TileCoord } from '@src/game/core/hex/coords'
import { buildVillagerCart, type VillagerCart } from '@src/game/models/villager/villagerCart'
import { buildVillagerGeometry } from '@src/game/models/villager/villagerModel'
import { villagerRecipe } from '@src/game/models/villager/villagerRecipe'
import { buildVillagerTool } from '@src/game/models/villager/villagerTool'
import { mountVillager } from '@src/game/render/villagerMount'

/** 走路时往一侧让开的幅度：同一条边上来回的人不叠在一起 */
const LANE = 0.12
/** 走路快慢的个性：同一跳长短不一，不整排同起同停 */
const PACE_MIN = 0.85
const PACE_MAX = 1.15
/** 各自相位的盐：同一批人不同步 */
const WALK_SALT = 7717
const LANE_SALT = 8819
const PHASE_SALT = 9901
const PACE_SALT = 4451

export interface Walker {
  readonly id: number
  readonly seed: number
  /** 住址：营地或居住营地 */
  readonly home: TileCoord
  /** 圈上的第几个位置：同一格里的四个人各站一处，门口也按它排 */
  readonly slot: number
  /** 走路时往哪边让 */
  readonly lane: number
  /** 姿态相位：四个人不同步 */
  readonly phase: number
  readonly group: Group
  readonly geometries: BufferGeometry[]
  readonly mounted: ReturnType<typeof mountVillager>
  readonly rng: () => number
  /** hidden = 在屋里 / gone = 建完进屋；idle = 站在空位上；walk = 闲逛；
   *  backHome = 收工沿路回家；toWork / atWork / enter = 上工；
   *  toGather / gather = 去采集格 / 在采集格边上干活；staff = 站在仓库边上待机 */
  mode:
    | 'hidden'
    | 'idle'
    | 'walk'
    | 'backHome'
    | 'toWork'
    | 'atWork'
    | 'enter'
    | 'gone'
    | 'toGather'
    | 'gather'
    | 'cart'
    | 'staff'
    | 'fest'
    | 'festWalk'
  /** 站着的格子：在屋里时为 null */
  at: TileCoord | null
  /** 走到空位后站在哪儿；回门口时为 null */
  toSpot: TileCoord | null
  /** 这一段路的两头（世界坐标）与进度、时长 */
  from: { readonly x: number; readonly z: number }
  to: { readonly x: number; readonly z: number }
  /** 待机剩余 / 走路已走 / 进建筑已走（场景秒） */
  timer: number
  duration: number
  /** 出门倒计时（场景秒）：>0 时在屋里等着，到点从门口出来 */
  exitDelay: number
  /** 走路快慢的个性：同一批人每跳长短不一 */
  pace: number
  yaw: number
  /** 这一帧人在哪儿：回门口、改道时从这里接着走 */
  x: number
  z: number
  /** 工作地：null = 闲人 */
  workplace: TileCoord | null
  /** 工地上的第几个工位 */
  workSlot: number
  /** 上班路线（含起点）与当前走向第几个点 */
  route: readonly TileCoord[]
  routeIndex: number
  /** 手里那把家伙：派工挂上锤子 / 砍树换成斧子，调回闲人、进屋时摘掉 */
  tool: BufferGeometry | null
  /** 这一趟去砍哪一格（null = 正在走回去收工） */
  harvest: TileCoord | null
  /** 推车的几何：发车时挂上、回到场里摘掉 */
  cart: VillagerCart | null
  /** 正在往回走：收工路上不再重算路线，免得每帧把一段路重置 */
  returning: boolean
  /** 站在栈桥上钓鱼（`gather` 里的一种）：每次同步不重摆姿势、不重挂钓竿 */
  fishing: boolean
}

export function placeWalker(walker: Walker, yaw = walker.yaw): void {
  walker.group.position.set(walker.x, 0, walker.z)
  walker.group.rotation.y = yaw
}

export interface WalkerKitDeps {
  readonly root: Group
  readonly bodyMaterial: Material
  readonly shadowMaterial: Material
}

export function createWalkerKit({ root, bodyMaterial, shadowMaterial }: WalkerKitDeps) {
  const drop = (walker: Walker): void => {
    root.remove(walker.group)
    for (const geometry of walker.geometries) geometry.dispose()
  }

  const spawn = (villager: Villager): Walker => {
    const group = new Group()
    group.position.set(0, 0, 0)
    group.visible = false
    root.add(group)
    const geometries: BufferGeometry[] = []
    const track = <T extends BufferGeometry>(geometry: T): T => {
      geometries.push(geometry)
      return geometry
    }
    const yaw = slotOffset(villager.id, villager.seed).yaw
    // 朝向只挂在 group 上：`mountVillager` 的 yaw 是给素材页那种不带 group 旋转的用法留的，
    // 这里再传一次会与逐帧写的 group.rotation 叠成两倍
    const mounted = mountVillager(
      group,
      buildVillagerGeometry(villagerRecipe(villager.seed)),
      bodyMaterial,
      shadowMaterial,
      { track },
    )
    group.rotation.y = yaw
    return {
      id: villager.id,
      seed: villager.seed,
      home: villager.home,
      slot: villager.id % VILLAGER_SPOT_SLOTS,
      lane: (hashUnit(villager.seed, LANE_SALT) - 0.5) * 2 * LANE,
      phase: hashUnit(villager.seed, PHASE_SALT) * Math.PI * 2,
      pace: PACE_MIN + hashUnit(villager.seed, PACE_SALT) * (PACE_MAX - PACE_MIN),
      group,
      geometries,
      mounted,
      rng: mulberry32(mixSeed(villager.seed, WALK_SALT)),
      mode: 'hidden',
      at: null,
      toSpot: null,
      from: { x: 0, z: 0 },
      to: { x: 0, z: 0 },
      timer: 0,
      duration: 1,
      exitDelay: 0,
      yaw,
      x: 0,
      z: 0,
      workplace: villager.workplace,
      workSlot: 0,
      route: [],
      routeIndex: 1,
      tool: null,
      harvest: null,
      returning: false,
      cart: null,
      fishing: false,
    }
  }

  /** 换手里的家伙：旧的摘下来释放，`action` 为空就空着手；几何归这一层管 */
  const swapTool = (
    walker: Walker,
    action: 'build' | 'chop' | 'quarry' | 'fish' | 'harvest' | null,
  ): void => {
    if (walker.tool !== null) {
      walker.mounted.setTool(null)
      const index = walker.geometries.indexOf(walker.tool)
      if (index >= 0) walker.geometries.splice(index, 1)
      walker.tool.dispose()
      walker.tool = null
    }
    if (action === null) return
    const geometry = buildVillagerTool(action)
    if (geometry === null) return
    walker.tool = geometry
    walker.geometries.push(geometry)
    walker.mounted.setTool(geometry)
  }

  /** 给推车的人挂上车；几何只有一份，摘下来时才释放 */
  const attachCart = (walker: Walker): void => {
    if (walker.cart !== null) return
    const cart = buildVillagerCart()
    walker.cart = cart
    walker.geometries.push(cart.body, cart.shadow)
    walker.mounted.setCart(cart)
    walker.mounted.setAction('cart')
  }

  /** 发车：撂下锤子挂上车，位置由 `advance` 按世界给的进度摆 */
  const beginCart = (walker: Walker): void => {
    swapTool(walker, null)
    attachCart(walker)
    walker.mode = 'cart'
    walker.at = null
    walker.route = []
    walker.group.visible = true
  }

  /** 车回到场里：把车摘掉并释放 */
  const detachCart = (walker: Walker): void => {
    if (walker.cart === null) return
    walker.mounted.setCart(null)
    for (const geometry of [walker.cart.body, walker.cart.shadow]) {
      const index = walker.geometries.indexOf(geometry)
      if (index >= 0) walker.geometries.splice(index, 1)
      geometry.dispose()
    }
    walker.cart = null
  }

  return { spawn, drop, swapTool, attachCart, beginCart, detachCart }
}
