/**
 * 驮驴的挂载与动作：骨架数据（`donkeyModel.ts` 的 DONKEY_BONES）→ 一棵关节树，
 * 部件几何挂在各自的骨头下 —— 转骨头就带着部件走（套路同 `villagerMount.ts`）。
 *
 * 三个姿态（待机 / 走路 / 趴着歇）每帧直接写在关节旋转上，不用动画剪辑；
 * 走 / 站用村民的词表（休息 = idle、走动 = walk），趴着是驴自己的（驻扎的驴），
 * 待机再分站姿与啃草（`grazing`）。
 * 啃草的转角与 `donkeyModel` 的 `halterPoint` 同源，牵绳的驴端才对得上。
 */
import {
  Mesh,
  Object3D,
  type BufferGeometry,
  type Group,
  type Material,
} from 'three/webgpu'
import type { VillagerAction } from '@src/game/core/villagerAction'
import {
  GRAZE_HEAD_X,
  GRAZE_NECK_X,
  type DonkeyFigure,
} from '@src/game/models/villager/donkeyModel'

export interface DonkeyMountOptions {
  /** 建好的几何登记到哪（换样张时统一释放） */
  readonly track?: <T extends BufferGeometry>(geometry: T) => T
  /** 站位与朝向 */
  readonly x?: number
  readonly z?: number
  readonly yaw?: number
  /** 做哪个动作；缺省站着待机 */
  readonly action?: VillagerAction
  /** 待机时低头啃草（休息的领队） */
  readonly grazing?: boolean
  /** 趴着歇（驻扎的驴）：身子贴地、四蹄折在身下 */
  readonly lying?: boolean
  /** 整头驴画多大（驻扎的驴小一号）；不写 = 原大 */
  readonly scale?: number
}

export interface MountedDonkey {
  /** 每帧喂现实秒：把当前动作的姿态写到关节上 */
  pose(seconds: number): void
  /** 换动作：摆姿表下一帧就换，不留上一套的残留 */
  setAction(action: VillagerAction): void
}

/** 趴着：身子从站着的 0.365 贴到 0.14，四蹄折在身下 */
const LIE_DROP = 0.225

export function mountDonkey(
  group: Group,
  figure: DonkeyFigure,
  body: Material,
  shadow: Material,
  options: DonkeyMountOptions = {},
): MountedDonkey {
  const track = options.track ?? (<T extends BufferGeometry>(geometry: T): T => geometry)

  // 根节点：站位与朝向；关节树挂在它下面，整头驴一起挪
  const root = new Object3D()
  root.position.set(options.x ?? 0, 0, options.z ?? 0)
  root.rotation.y = options.yaw ?? 0
  root.scale.setScalar(options.scale ?? 1)
  group.add(root)

  // 关节树：父骨先建，位置 = 绑定姿态的关节位置
  const joints = new Map<string, Object3D>()
  const bindY = new Map<string, number>()
  for (const bone of figure.bones) {
    const joint = new Object3D()
    joint.name = bone.name
    joint.position.set(bone.pivot[0], bone.pivot[1], bone.pivot[2])
    joints.set(bone.name, joint)
    bindY.set(bone.name, bone.pivot[1])
    const parent = bone.parent === null ? null : joints.get(bone.parent)
    ;(parent ?? root).add(joint)
  }
  for (const part of figure.parts) {
    joints.get(part.bone)?.add(new Mesh(track(part.geometry), body))
  }
  root.add(new Mesh(track(figure.shadow), shadow))

  const joint = (name: string): Object3D => joints.get(name)!
  const bodyJoint = joint('body')
  const neck = joint('neck')
  const head = joint('head')
  const earL = joint('earL')
  const earR = joint('earR')
  const tail = joint('tail')
  const legFL = joint('legFL')
  const legFR = joint('legFR')
  const legBL = joint('legBL')
  const legBR = joint('legBR')
  const shinFL = joint('shinFL')
  const shinFR = joint('shinFR')
  const shinBL = joint('shinBL')
  const shinBR = joint('shinBR')
  const swing = [
    bodyJoint,
    neck,
    head,
    earL,
    earR,
    tail,
    legFL,
    legFR,
    legBL,
    legBR,
    shinFL,
    shinFR,
    shinBL,
    shinBR,
  ]
  const bodyY = bindY.get('body')!
  let action = options.action ?? 'idle'
  const grazing = options.grazing ?? false
  const lying = options.lying ?? false

  return {
    setAction(next: VillagerAction): void {
      action = next
    },
    pose(seconds: number): void {
      // 先归零再摆：换动作、换相位都不会留着上一帧的残留
      for (const bone of swing) bone.rotation.set(0, 0, 0)
      bodyJoint.position.y = bodyY

      if (action === 'walk') {
        // 对角步态：左前 + 右后一拍，右前 + 左后反一拍；后摆的腿把膝折起来
        const stride = Math.sin(seconds * 4.2)
        legFL.rotation.x = -stride * 0.42
        legBR.rotation.x = -stride * 0.42
        legFR.rotation.x = stride * 0.42
        legBL.rotation.x = stride * 0.42
        shinFL.rotation.x = Math.max(0, stride) * 0.5
        shinBR.rotation.x = Math.max(0, stride) * 0.5
        shinFR.rotation.x = Math.max(0, -stride) * 0.5
        shinBL.rotation.x = Math.max(0, -stride) * 0.5
        // 一步一起一伏，头颈跟着点
        bodyJoint.position.y = bodyY + Math.abs(Math.cos(seconds * 4.2)) * 0.012
        bodyJoint.rotation.x = 0.02
        neck.rotation.x = -0.06 + stride * 0.05
        head.rotation.x = 0.05 + stride * 0.05
        tail.rotation.x = -0.3 + Math.sin(seconds * 2.1) * 0.12
        tail.rotation.z = Math.sin(seconds * 2.1 + 1) * 0.1
        earL.rotation.x = -0.12 + stride * 0.05
        earR.rotation.x = -0.12 + stride * 0.05
        return
      }

      if (lying) {
        // 趴着歇：身子贴地、四蹄折在身下，呼吸慢，耳尾半天才动一下
        bodyJoint.position.y = bodyY - LIE_DROP + Math.sin(seconds * 1.1) * 0.003
        bodyJoint.rotation.x = -0.04
        // 前腿膝盖撑地、蹄子折回腹下；后腿折到腹下、蹄子朝后
        legFL.rotation.x = -1.35
        legFR.rotation.x = -1.3
        shinFL.rotation.x = 2.85
        shinFR.rotation.x = 2.8
        legBL.rotation.x = 1.35
        legBR.rotation.x = 1.4
        shinBL.rotation.x = -2.85
        shinBR.rotation.x = -2.9
        neck.rotation.x = 0.06 + Math.sin(seconds * 0.32) * 0.035
        head.rotation.x = 0.15 + Math.sin(seconds * 0.4) * 0.04
        head.rotation.y = Math.sin(seconds * 0.26 + 1.1) * 0.2
        tail.rotation.x = Math.sin(seconds * 0.5) * 0.12
        tail.rotation.z = Math.sin(seconds * 0.4 + 2) * 0.1
        earL.rotation.x = -0.3 + Math.sin(seconds * 0.42) * 0.08
        earR.rotation.x = -0.3 + Math.sin(seconds * 0.42 + 1.7) * 0.08
        earL.rotation.z = 0.3
        earR.rotation.z = -0.3
        return
      }

      // 待机：呼吸起伏 + 耳尾微动
      bodyJoint.position.y = bodyY + Math.sin(seconds * 1.8) * 0.004
      tail.rotation.x = Math.sin(seconds * 0.9) * 0.18
      tail.rotation.z = Math.sin(seconds * 0.7 + 2) * 0.12
      earL.rotation.x = Math.sin(seconds * 0.7) * 0.1
      earR.rotation.x = Math.sin(seconds * 0.7 + 1.7) * 0.1

      if (grazing) {
        // 啃草：头转到底，嚼动带一点点头；转角与 `halterPoint` 同源
        neck.rotation.x = GRAZE_NECK_X + Math.sin(seconds * 2.6) * 0.03
        head.rotation.x = GRAZE_HEAD_X + Math.sin(seconds * 2.6) * 0.05
        earL.rotation.x += 0.22
        earR.rotation.x += 0.22
        return
      }

      // 站着的驴东张西望，四蹄交替承重
      head.rotation.y = Math.sin(seconds * 0.42 + 1.1) * 0.28
      head.rotation.x = Math.sin(seconds * 0.55) * 0.06
      legFL.rotation.x = Math.sin(seconds * 0.9) * 0.02
      legBR.rotation.x = -Math.sin(seconds * 0.9) * 0.02
      legFR.rotation.x = -Math.sin(seconds * 0.9) * 0.02
      legBL.rotation.x = Math.sin(seconds * 0.9) * 0.02
    },
  }
}
