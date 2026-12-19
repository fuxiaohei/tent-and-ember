/**
 * 村民的挂载与动作：骨架数据（`villagerStyle.ts` 的 VILLAGER_BONES）→ 一棵骨头树，
 * 全身几何合成一份蒙皮（`models/kit/skin.ts`）绑在这副骨头上 ——
 * 转骨头就带着对应的一堆顶点走，整具人只占一个 draw call。
 *
 * 八个动作（待机 / 走路 / 推车 / 伐木 / 采石 / 钓鱼 / 摘果 / 建造）每帧直接写在关节旋转上，不用动画剪辑；
 * 同一秒数 → 同一姿态，四宫格共用一份节奏。手上的家伙（`models/villager/villagerTool.ts`）
 * 挂在右手小臂上，跟着手臂一起抬落；推车（`models/villager/villagerCart.ts`）挂在脚下，
 * 把手落在两手之间。
 */
import {
  Bone,
  DoubleSide,
  Mesh,
  MeshBasicNodeMaterial,
  Object3D,
  Skeleton,
  SkinnedMesh,
  type BufferGeometry,
  type Group,
  type Material,
} from 'three/webgpu'
import { attribute } from 'three/tsl'
import { buildSkinGeometry } from '@src/game/models/kit/skin'
import { eyeOpenness } from '@src/game/render/quadrupedGait'
import type { VillagerFigure } from '@src/game/models/villager/villagerModel'
import { CART_AXLE_Z, CART_RADIUS, type VillagerCart } from '@src/game/models/villager/villagerCart'
import type { VillagerAction } from '@src/game/core/villagerAction'
import type { SceneTint } from '@src/game/render/treeMaterial'

/** 村民本体材质：顶点色 × 场景色调（昼夜压暗跟着场景走），不吃风 */
export function createVillagerBodyMaterial(tint: SceneTint): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial({ side: DoubleSide })
  material.colorNode = attribute('color', 'vec3').mul(tint)
  return material
}

export interface VillagerMountOptions {
  /** 建好的几何登记到哪（换样张时统一释放） */
  readonly track?: <T extends BufferGeometry>(geometry: T) => T
  /** 站位与朝向（一格里站多个人时各自给） */
  readonly x?: number
  readonly z?: number
  readonly yaw?: number
  /** 做哪个动作；缺省站着待机 */
  readonly action?: VillagerAction
  /** 手上的家伙（以右手小臂为原点），没有就空着手 */
  readonly tool?: BufferGeometry | null
  /** 推车（以村民脚下为原点，+z 是面朝方向）；推车动作才给 */
  readonly cart?: VillagerCart | null
}

export interface MountedVillager {
  /** 每帧喂现实秒：把当前动作的姿态写到关节上 */
  pose(seconds: number, cartDistance?: number): void
  /** 换动作：摆姿表下一帧就换，不留上一套的残留 */
  setAction(action: VillagerAction): void
  /** 换手里的家伙；几何归调用方管（摘下来的由调用方释放），null = 空手 */
  setTool(tool: BufferGeometry | null): void
  /** 推车挂不挂；几何同样归调用方管 */
  setCart(cart: VillagerCart | null): void
}

export function mountVillager(
  group: Group,
  figure: VillagerFigure,
  body: Material,
  shadow: Material,
  options: VillagerMountOptions = {},
): MountedVillager {
  const track = options.track ?? (<T extends BufferGeometry>(geometry: T): T => geometry)

  // 根节点：站位与朝向；关节树挂在它下面，整人一起挪
  const root = new Object3D()
  root.position.set(options.x ?? 0, 0, options.z ?? 0)
  root.rotation.y = options.yaw ?? 0
  group.add(root)

  // 骨头树：父骨先建，位置 = 绑定姿态的关节位置；全身顶点按骨头序号绑上去
  const bones: Bone[] = []
  const joints = new Map<string, Bone>()
  const bindY = new Map<string, number>()
  const skin = new SkinnedMesh(track(buildSkinGeometry(figure.bones, figure.parts)), body)
  root.add(skin)
  for (const bone of figure.bones) {
    const joint = new Bone()
    joint.name = bone.name
    joint.position.set(bone.pivot[0], bone.pivot[1], bone.pivot[2])
    joints.set(bone.name, joint)
    bones.push(joint)
    bindY.set(bone.name, bone.pivot[1])
    const parent = bone.parent === null ? null : joints.get(bone.parent)
    ;(parent ?? root).add(joint)
  }
  // 各 part 的顶点已经并进蒙皮几何，原几何在这里就放掉
  for (const part of figure.parts) part.geometry.dispose()
  root.add(new Mesh(track(figure.shadow), shadow))
  // 绑定矩阵按这一刻的世界矩阵算：先把根节点与骨头树更新到世界，再绑
  root.updateMatrixWorld(true)
  skin.bind(new Skeleton(bones))
  // 推车：几何归调用方管，`setCart(null)` 只是摘下来，不释放
  let cartMeshes: Mesh[] = []
  let wheels: Mesh | null = null
  const setCart = (cart: VillagerCart | null): void => {
    for (const mesh of cartMeshes) mesh.removeFromParent()
    cartMeshes = []
    wheels = null
    if (cart === null) return
    wheels = new Mesh(cart.wheels, body)
    wheels.position.set(0, CART_RADIUS, CART_AXLE_Z)
    cartMeshes = [new Mesh(cart.body, body), wheels, new Mesh(cart.shadow, shadow)]
    root.add(...cartMeshes)
  }
  setCart(options.cart ?? null)

  const joint = (name: string): Object3D => joints.get(name)!
  const hips = joint('hips')
  const chest = joint('chest')
  const head = joint('head')
  const eyes = joint('eyes')
  const armL = joint('armL')
  const armR = joint('armR')
  const foreArmL = joint('foreArmL')
  const foreArmR = joint('foreArmR')
  const legL = joint('legL')
  const legR = joint('legR')
  const shinL = joint('shinL')
  const shinR = joint('shinR')
  const swing = [hips, chest, head, armL, armR, foreArmL, foreArmR, legL, legR, shinL, shinR]
  const hipsY = bindY.get('hips')!
  let action = options.action ?? 'idle'
  // 工具几何归调用方管（换下时由它释放），这里只摘不扔
  let toolMesh: Mesh | null = null
  const setTool = (tool: BufferGeometry | null): void => {
    if (toolMesh !== null) toolMesh.removeFromParent()
    toolMesh = tool === null ? null : new Mesh(tool, body)
    if (toolMesh !== null) foreArmR.add(toolMesh)
  }
  setTool(options.tool ?? null)

  /** 0 → 1 的来回节拍：举起再落下，一个周期一次 */
  const beat = (seconds: number, speed: number): number =>
    0.5 - 0.5 * Math.cos(seconds * speed)

  return {
    setAction(next: VillagerAction): void {
      action = next
    },
    setTool,
    setCart,
    pose(seconds: number, cartDistance?: number): void {
      // 先归零再摆：换动作、换相位都不会留着上一帧的残留
      for (const bone of swing) bone.rotation.set(0, 0, 0)
      hips.position.y = hipsY
      eyes.scale.y = eyeOpenness(seconds, false)

      if (action === 'idle') {
        // 重心左右换脚 + 呼吸起伏
        hips.rotation.z = Math.sin(seconds * 0.9) * 0.025
        hips.position.y = hipsY + Math.sin(seconds * 1.8) * 0.004
        // 胸口呼吸、肩随重心微转
        chest.rotation.x = Math.sin(seconds * 1.8) * 0.022
        chest.rotation.y = Math.sin(seconds * 0.6) * 0.05
        // 东张西望
        head.rotation.y = Math.sin(seconds * 0.42 + 1.1) * 0.3
        head.rotation.x = -0.17 + Math.sin(seconds * 0.55) * 0.055
        head.rotation.z = Math.sin(seconds * 0.67 + 0.4) * 0.065
        // 双臂交替轻摆，肘微屈
        armL.rotation.x = Math.sin(seconds * 1.1 + 0.5) * 0.12
        armR.rotation.x = Math.sin(seconds * 1.1 + 0.5 + Math.PI) * 0.12
        armL.rotation.z = 0.07 + Math.sin(seconds * 1.1) * 0.03
        armR.rotation.z = -0.07 - Math.sin(seconds * 1.1) * 0.03
        foreArmL.rotation.x = -0.12 + Math.sin(seconds * 1.1 + 1) * 0.06
        foreArmR.rotation.x = -0.12 + Math.sin(seconds * 1.1 + 1 + Math.PI) * 0.06
        // 站姿：双腿交替承重
        legL.rotation.x = Math.sin(seconds * 0.9) * 0.02
        legR.rotation.x = -Math.sin(seconds * 0.9) * 0.02
        return
      }

      if (action === 'walk') {
        // 摆到前面的大腿往前送，后摆的那条腿把膝盖折起来
        const stride = Math.sin(seconds * 5.4)
        legL.rotation.x = -stride * 0.52
        legR.rotation.x = stride * 0.52
        shinL.rotation.x = Math.max(0, stride) * 0.75
        shinR.rotation.x = Math.max(0, -stride) * 0.75
        // 手臂反着摆，肘始终留着一点弯
        armL.rotation.x = stride * 0.42
        armR.rotation.x = -stride * 0.42
        armL.rotation.z = 0.06
        armR.rotation.z = -0.06
        foreArmL.rotation.x = -0.28 - Math.max(0, -stride) * 0.2
        foreArmR.rotation.x = -0.28 - Math.max(0, stride) * 0.2
        // 一步一起一伏，上身微微前倾
        hips.position.y = hipsY + Math.abs(Math.cos(seconds * 5.4)) * 0.012
        chest.rotation.x = 0.08
        chest.rotation.y = stride * 0.05
        head.rotation.x = -0.23 + Math.sin(seconds * 10.8 + 0.5) * 0.025
        head.rotation.y = stride * 0.06
        head.rotation.z = stride * 0.044
        return
      }

      if (action === 'cart') {
        // 素材页原地踏步，岛上按实际路程滚动。
        if (wheels) wheels.rotation.x = (cartDistance ?? seconds * 0.32) / CART_RADIUS
        // 双手搭在把手上推着走：身子前倾、步子放缓，头抬起来看路
        const stride = Math.sin(seconds * 3.6)
        armL.rotation.x = -1.16
        armR.rotation.x = -1.16
        armL.rotation.z = 0.28
        armR.rotation.z = -0.28
        foreArmL.rotation.x = -0.3
        foreArmR.rotation.x = -0.3
        chest.rotation.x = 0.2 + stride * 0.012
        head.rotation.x = -0.29
        head.rotation.y = stride * 0.06
        legL.rotation.x = -stride * 0.42
        legR.rotation.x = stride * 0.42
        shinL.rotation.x = Math.max(0, stride) * 0.6
        shinR.rotation.x = Math.max(0, -stride) * 0.6
        hips.position.y = hipsY + Math.abs(Math.cos(seconds * 3.6)) * 0.008
        return
      }

      if (action === 'cheer') {
        // 双手举过头顶左右挥、跟着节奏踊，头仰着
        const bounce = Math.abs(Math.sin(seconds * 3.2))
        hips.position.y = hipsY + bounce * 0.018
        armL.rotation.x = -2.5 + Math.sin(seconds * 3.2) * 0.18
        armR.rotation.x = -2.5 - Math.sin(seconds * 3.2) * 0.18
        armL.rotation.z = 0.42
        armR.rotation.z = -0.42
        foreArmL.rotation.x = -0.35 + Math.sin(seconds * 3.2 + 1) * 0.12
        foreArmR.rotation.x = -0.35 + Math.sin(seconds * 3.2 + 1 + Math.PI) * 0.12
        chest.rotation.x = -0.08
        head.rotation.x = -0.16
        head.rotation.y = Math.sin(seconds * 1.2) * 0.16
        legL.rotation.x = 0.03 * bounce
        legR.rotation.x = -0.03 * bounce
        return
      }

      if (action === 'chop') {
        // 斧头从脑后抡到木桩上：举起慢、落下快，靠 beat 的余弦曲线
        const strike = beat(seconds, 2.4)
        armR.rotation.x = -2.35 + strike * 2.7
        armR.rotation.z = -0.33 + strike * 0.21
        foreArmR.rotation.x = -0.32 - strike * 0.18
        // 左手扶着木头
        armL.rotation.x = -0.55 + strike * 0.15
        armL.rotation.z = 0.18
        foreArmL.rotation.x = -0.85
        chest.rotation.x = 0.1 + strike * 0.26
        chest.rotation.y = 0.08
        head.rotation.x = -0.12 + strike * 0.21
        hips.position.y = hipsY - strike * 0.012
        legL.rotation.x = -0.14
        legR.rotation.x = 0.14
        return
      }

      if (action === 'quarry') {
        // 双手抡镐：举得更高、砸得更沉，上身跟着带一点扭腰
        const strike = beat(seconds, 2)
        armR.rotation.x = -2.6 + strike * 2.95
        armR.rotation.z = -0.42 + strike * 0.16
        foreArmR.rotation.x = -0.4 - strike * 0.15
        armL.rotation.x = -2.45 + strike * 2.75
        armL.rotation.z = 0.42 - strike * 0.16
        foreArmL.rotation.x = -0.4 - strike * 0.15
        chest.rotation.x = 0.08 + strike * 0.3
        chest.rotation.y = -0.1 + strike * 0.06
        head.rotation.x = -0.13 + strike * 0.25
        hips.position.y = hipsY - strike * 0.016
        legL.rotation.x = -0.2
        legR.rotation.x = 0.2
        return
      }

      if (action === 'fish') {
        // 竿子往前伸着，人跟着水面轻轻起伏；左手搭在竿上
        const breathe = Math.sin(seconds * 0.9)
        armR.rotation.x = -1.18 + breathe * 0.05
        armR.rotation.z = -0.16
        foreArmR.rotation.x = -0.3
        armL.rotation.x = -1.02 + breathe * 0.04
        armL.rotation.z = 0.22
        foreArmL.rotation.x = -0.55
        chest.rotation.x = 0.05 + breathe * 0.015
        chest.rotation.y = 0.04
        head.rotation.x = 0.045 + breathe * 0.03
        head.rotation.y = breathe * 0.12
        legL.rotation.x = -0.07
        legR.rotation.x = 0.07
        return
      }

      if (action === 'harvest' || action === 'clay') {
        // 右手拎着家伙垂在身前（摘果是莓篓、挖黏土是铲），左手探进叶丛 / 土丘里一摘一放；头跟着看、上身微微前探（两个动作同一条曲线）
        const pick = beat(seconds, 1.9)
        armR.rotation.x = -0.3
        armR.rotation.z = -0.12
        foreArmR.rotation.x = -0.2
        armL.rotation.x = -0.72 - pick * 0.32
        armL.rotation.z = 0.2
        foreArmL.rotation.x = -0.4 - pick * 0.28
        chest.rotation.x = 0.17 + pick * 0.05
        chest.rotation.y = -0.07 + pick * 0.1
        head.rotation.x = 0.04 + pick * 0.08
        head.rotation.y = -0.1 + pick * 0.05
        hips.position.y = hipsY - pick * 0.008
        legL.rotation.x = -0.09
        legR.rotation.x = 0.09
        return
      }

      // build：锤子一下一下敲，左手按着要钉的东西
      const strike = beat(seconds, 3.4)
      armR.rotation.x = -1.3 + strike * 0.95
      armR.rotation.z = -0.2
      foreArmR.rotation.x = -0.5 + strike * 0.25
      armL.rotation.x = -0.72
      armL.rotation.z = 0.24
      foreArmL.rotation.x = -0.72
      chest.rotation.x = 0.12 + strike * 0.06
      head.rotation.x = 0.03 + strike * 0.08
      hips.position.y = hipsY - strike * 0.006
      legL.rotation.x = -0.1
      legR.rotation.x = 0.1
    },
  }
}
