/**
 * 驮驴的挂载与动作：骨架数据（`donkeyModel.ts` 的 DONKEY_BONES）→ 一棵骨头树，
 * 全身几何合成一份蒙皮（`models/kit/skin.ts`）绑在这副骨头上 ——
 * 转骨头就带着对应的一堆顶点走（套路同 `villagerMount.ts`）。
 *
 * 三个姿态（待机 / 走路 / 趴着歇）每帧直接写在关节旋转上，不用动画剪辑；
 * 走 / 站用村民的词表（休息 = idle、走动 = walk），趴着是驴自己的（驻扎的驴），
 * 待机再分站姿与啃草（`grazing`）。走路是侧向序列四拍步：一脚落、下一脚错半拍，
 * 支撑相脚贴地往后扫、摆动相才抬脚屈膝；身子两步一起伏，头颈点、尾耳慢半拍。
 * 啃草的转角与 `donkeyModel` 的 `halterPoint` 同源，牵绳的驴端才对得上。
 */
import {
  Bone,
  Mesh,
  Object3D,
  Skeleton,
  SkinnedMesh,
  type BufferGeometry,
  type Group,
  type Material,
} from 'three/webgpu'
import { buildSkinGeometry } from '@src/game/models/kit/skin'
import type { VillagerAction } from '@src/game/core/villagerAction'
import {
  GRAZE_DROP,
  GRAZE_HEAD_X,
  GRAZE_NECK_X,
  WALK_HEAD_X,
  type DonkeyFigure,
} from '@src/game/models/villager/donkeyModel'
import { eyeOpenness, flick, walkLeg, type QuadrupedLeg } from '@src/game/render/quadrupedGait'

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

/** 驴驮着货缓步走的步频（弧度/秒） */
const WALK_RATE = 4.2

/** 四条腿的摆幅与屈膝：前腿摆幅小、后腿屈膝浅（相位走 `quadrupedGait` 的四拍） */
const LEG_GAIT = {
  FL: { swing: 0.34, knee: 0.62 },
  FR: { swing: 0.34, knee: 0.62 },
  BL: { swing: 0.4, knee: 0.52 },
  BR: { swing: 0.4, knee: 0.52 },
} as const satisfies Record<QuadrupedLeg, { swing: number; knee: number }>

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

  const joint = (name: string): Object3D => joints.get(name)!
  const bodyJoint = joint('body')
  const neck = joint('neck')
  const head = joint('head')
  const eyes = joint('eyes')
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
  const neckY = bindY.get('neck')!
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
      neck.position.y = neckY
      eyes.scale.y = eyeOpenness(seconds, lying && action !== 'walk')

      if (action === 'walk') {
        const step = (leg: QuadrupedLeg, thigh: Object3D, shin: Object3D): void => {
          const angles = walkLeg(seconds, WALK_RATE, leg, LEG_GAIT[leg].swing, LEG_GAIT[leg].knee)
          thigh.rotation.x = angles.thigh
          shin.rotation.x = angles.shin
        }
        step('FL', legFL, shinFL)
        step('FR', legFR, shinFR)
        step('BL', legBL, shinBL)
        step('BR', legBR, shinBR)
        // 一个步周期身子起伏两下、左右轻摆一下；头颈跟着前腿落地点头
        const w = seconds * WALK_RATE
        bodyJoint.position.y = bodyY + Math.sin(w * 2 + 0.8) * 0.007
        bodyJoint.rotation.x = 0.02 + Math.sin(w * 2 + 0.3) * 0.006
        bodyJoint.rotation.z = Math.sin(w + 0.4) * 0.016
        neck.rotation.x = -0.04 + Math.sin(w * 2 + 0.6) * 0.022
        neck.rotation.y = Math.sin(w + 0.2) * 0.02
        head.rotation.x = WALK_HEAD_X - Math.sin(w * 2 + 0.15) * 0.044
        head.rotation.y = Math.sin(w + 1.1) * 0.05
        head.rotation.z = Math.sin(w - 0.3) * 0.04
        // 尾巴和耳朵慢半拍跟上
        tail.rotation.x = -0.3 + Math.sin(w - 0.5) * 0.1
        tail.rotation.z = Math.sin(w + 1.3) * 0.12
        earL.rotation.x = Math.sin(w * 2 - 0.7) * 0.095
        earR.rotation.x = Math.sin(w * 2 - 0.45) * 0.095
        earL.rotation.z = -0.12 + flick(seconds, 1.7, 0.3) * 0.23
        earR.rotation.z = 0.12 - flick(seconds, 1.3, 2.1) * 0.23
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
        head.rotation.x = -0.1 + Math.sin(seconds * 0.4) * 0.055
        head.rotation.z = Math.sin(seconds * 0.37 + 0.8) * 0.12
        head.rotation.y = Math.sin(seconds * 0.26 + 1.1) * 0.2
        tail.rotation.x = Math.sin(seconds * 0.5) * 0.12
        tail.rotation.z = Math.sin(seconds * 0.4 + 2) * 0.1
        earL.rotation.x = -0.3 + Math.sin(seconds * 0.42) * 0.08
        earR.rotation.x = -0.3 + Math.sin(seconds * 0.42 + 1.7) * 0.08
        earL.rotation.z = -0.54 + flick(seconds, 1.1, 0.4) * 0.12
        earR.rotation.z = 0.54 - flick(seconds, 0.8, 1.2) * 0.12
        return
      }

      // 待机：呼吸起伏 + 耳尾微动 + 偶尔抖一下耳朵
      bodyJoint.position.y = bodyY + Math.sin(seconds * 1.8) * 0.004
      bodyJoint.rotation.z = Math.sin(seconds * 0.45) * 0.01
      tail.rotation.x = Math.sin(seconds * 0.9) * 0.18
      tail.rotation.z = Math.sin(seconds * 0.7 + 2) * 0.12
      earL.rotation.x = Math.sin(seconds * 0.7) * 0.1
      earR.rotation.x = Math.sin(seconds * 0.7 + 1.7) * 0.1

      if (grazing) {
        // 啃草：头转到底，嚼动带一点点头；转角与 `halterPoint` 同源
        neck.position.y = neckY - GRAZE_DROP
        neck.rotation.x = GRAZE_NECK_X + Math.sin(seconds * 2.6) * 0.03
        head.rotation.x = GRAZE_HEAD_X + Math.sin(seconds * 2.6) * 0.05
        earL.rotation.x = 0.22 - flick(seconds, 1.1, 0.3) * 0.2
        earR.rotation.x = 0.22 - flick(seconds, 0.9, 2.1) * 0.2
        // 站着低头吃草的四蹄也在交替承重
        legFL.rotation.x = Math.sin(seconds * 0.9) * 0.02
        legBR.rotation.x = -Math.sin(seconds * 0.9) * 0.02
        legFR.rotation.x = -Math.sin(seconds * 0.9) * 0.02
        legBL.rotation.x = Math.sin(seconds * 0.9) * 0.02
        return
      }

      earL.rotation.x -= flick(seconds, 1.7, 0.3) * 0.2
      earR.rotation.x -= flick(seconds, 1.3, 2.1) * 0.2
      // 站着的驴东张西望，四蹄交替承重
      head.rotation.y = Math.sin(seconds * 0.42 + 1.1) * 0.28
      head.rotation.x = -0.155 + Math.sin(seconds * 0.55) * 0.06
      head.rotation.z = Math.sin(seconds * 0.65) * 0.08
      legFL.rotation.x = Math.sin(seconds * 0.9) * 0.02
      legBR.rotation.x = -Math.sin(seconds * 0.9) * 0.02
      legFR.rotation.x = -Math.sin(seconds * 0.9) * 0.02
      legBL.rotation.x = Math.sin(seconds * 0.9) * 0.02
    },
  }
}
