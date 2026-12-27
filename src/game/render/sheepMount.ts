/**
 * 绵羊的挂载与动作：骨架数据（`sheepModel.ts` 的 SHEEP_BONES）→ 一棵骨头树，
 * 全身几何合成一份蒙皮（`models/kit/skin.ts`）绑在这副骨头上。
 *
 * 三个动作（走路 / 吃草 / 趴着休息）每帧直接写在关节旋转上，不用动画剪辑；
 * 走路与驴共用 `quadrupedGait` 的四拍步（羊小腿短，步频更快、摆幅更小），
 * 吃草低头嚼草，休息把身子落低、四蹄折在身下。羊毛旺不旺是建几何时定的，不在动作里。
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
import type { SheepAction } from '@src/game/core/sheepAction'
import type { SheepFigure } from '@src/game/models/villager/sheepModel'
import { eyeOpenness, flick, walkLeg, type QuadrupedLeg } from '@src/game/render/quadrupedGait'

export interface SheepMountOptions {
  /** 建好的几何登记到哪（换样张时统一释放） */
  readonly track?: <T extends BufferGeometry>(geometry: T) => T
  /** 站位与朝向 */
  readonly x?: number
  readonly z?: number
  readonly yaw?: number
  /** 做哪个动作；缺省吃草 */
  readonly action?: SheepAction
  /** 整只羊画多大；不写 = 原大 */
  readonly scale?: number
}

export interface MountedSheep {
  /** 每帧喂现实秒：把当前动作的姿态写到关节上 */
  pose(seconds: number): void
  /** 换动作：摆姿表下一帧就换，不留上一套的残留 */
  setAction(action: SheepAction): void
}

/** 羊走路的步频（弧度/秒）：腿短，迈得比驴快一档 */
const WALK_RATE = 5

/** 四条腿的摆幅与屈膝：前腿摆幅小、后腿屈膝浅 */
const LEG_GAIT = {
  FL: { swing: 0.3, knee: 0.55 },
  FR: { swing: 0.3, knee: 0.55 },
  BL: { swing: 0.34, knee: 0.46 },
  BR: { swing: 0.34, knee: 0.46 },
} as const satisfies Record<QuadrupedLeg, { swing: number; knee: number }>

/** 趴着时给腹毛留出呼吸起伏的余量。 */
const LIE_DROP = 0.119

/** 吃草时颈与头的转角：头低到前蹄前，鼻尖对着草面 */
const GRAZE_NECK_X = 1.36
const GRAZE_HEAD_X = 0.27

export function mountSheep(
  group: Group,
  figure: SheepFigure,
  body: Material,
  shadow: Material,
  options: SheepMountOptions = {},
): MountedSheep {
  const track = options.track ?? (<T extends BufferGeometry>(geometry: T): T => geometry)

  const root = new Object3D()
  root.position.set(options.x ?? 0, 0, options.z ?? 0)
  root.rotation.y = options.yaw ?? 0
  root.scale.setScalar(options.scale ?? 1)
  group.add(root)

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
  for (const part of figure.parts) part.geometry.dispose()
  root.add(new Mesh(track(figure.shadow), shadow))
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
  const animated = [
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
  let action = options.action ?? 'graze'

  return {
    setAction(next: SheepAction): void {
      action = next
    },
    pose(seconds: number): void {
      for (const bone of animated) bone.rotation.set(0, 0, 0)
      bodyJoint.position.y = bodyY
      neck.position.y = neckY
      eyes.scale.y = eyeOpenness(seconds, action === 'rest')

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
        const w = seconds * WALK_RATE
        bodyJoint.position.y = bodyY + Math.sin(w * 2 + 0.7) * 0.008
        bodyJoint.rotation.x = 0.015 + Math.sin(w * 2 + 0.2) * 0.008
        bodyJoint.rotation.z = Math.sin(w + 0.3) * 0.014
        neck.rotation.x = -0.04 + Math.sin(w * 2 + 0.5) * 0.035
        neck.rotation.y = Math.sin(w + 0.2) * 0.02
        head.rotation.x = -0.19 - Math.sin(w * 2 + 0.1) * 0.065
        head.rotation.y = Math.sin(w + 1.1) * 0.06
        head.rotation.z = Math.sin(w - 0.4) * 0.045
        tail.rotation.x = -0.12 + Math.sin(w - 0.4) * 0.16
        tail.rotation.z = Math.sin(w + 1.2) * 0.22
        const bounce = Math.sin(w * 2 - 0.6) * 0.13
        earL.rotation.z = -0.12 - bounce + flick(seconds, 1.7, 0.3) * 0.16
        earR.rotation.z = 0.12 + bounce - flick(seconds, 1.3, 2.1) * 0.16
        return
      }

      if (action === 'rest') {
        bodyJoint.position.y = bodyY - LIE_DROP + Math.sin(seconds * 1.2) * 0.003
        bodyJoint.rotation.x = -0.03
        legFL.rotation.x = -1.35
        legFR.rotation.x = -1.3
        shinFL.rotation.x = 2.85
        shinFR.rotation.x = 2.8
        legBL.rotation.x = 1.35
        legBR.rotation.x = 1.4
        shinBL.rotation.x = -2.85
        shinBR.rotation.x = -2.9
        neck.rotation.x = 0.05 + Math.sin(seconds * 0.3) * 0.03
        head.rotation.x = -0.22 + Math.sin(seconds * 0.42) * 0.04
        head.rotation.z = Math.sin(seconds * 0.5 + 0.6) * 0.1
        head.rotation.y = Math.sin(seconds * 0.24 + 1.1) * 0.18
        tail.rotation.x = Math.sin(seconds * 0.5) * 0.12
        tail.rotation.z = Math.sin(seconds * 0.4 + 2) * 0.1
        earL.rotation.z = -0.2 + Math.sin(seconds * 0.35) * 0.03 + flick(seconds, 1.2, 0.3) * 0.16
        earR.rotation.z = 0.2 - Math.sin(seconds * 0.35 + 1.4) * 0.03 - flick(seconds, 0.9, 2.1) * 0.16
        return
      }

      // 吃草：低头、嚼草，四蹄交替承重；耳朵偶尔抖一下
      bodyJoint.position.y = bodyY + Math.sin(seconds * 1.6) * 0.003
      neck.position.y -= 0.047
      neck.rotation.x = GRAZE_NECK_X + Math.sin(seconds * 2.8) * 0.025
      neck.rotation.y = Math.sin(seconds * 0.3) * 0.03
      head.rotation.x = GRAZE_HEAD_X + Math.sin(seconds * 2.8) * 0.05
      head.rotation.y = Math.sin(seconds * 0.35 + 0.6) * 0.06
      legFL.rotation.x = Math.sin(seconds * 0.8) * 0.015
      legBR.rotation.x = -Math.sin(seconds * 0.8) * 0.015
      legFR.rotation.x = -Math.sin(seconds * 0.8) * 0.015
      legBL.rotation.x = Math.sin(seconds * 0.8) * 0.015
      tail.rotation.x = -0.15 + Math.sin(seconds * 1.2) * 0.08
      tail.rotation.z = Math.sin(seconds * 1.0 + 1.4) * 0.16
      earL.rotation.z = -0.17 + Math.sin(seconds * 1.1) * 0.03 + flick(seconds, 1.5, 0.3) * 0.18
      earR.rotation.z = 0.17 - Math.sin(seconds * 1.1 + 1.7) * 0.03 - flick(seconds, 1.1, 2.1) * 0.18
    },
  }
}
