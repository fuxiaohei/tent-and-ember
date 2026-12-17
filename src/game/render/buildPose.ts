/**
 * 施工骨架的姿态落点：本体绕锚点缩放 / 倾斜 / 抬升，影子留在地面、只跟着缩放摊开。
 * 素材页与游戏工地共用这一套写法。
 */
import type { Group } from 'three/webgpu'
import { bonePoseAt, type BuildEnter } from '@src/game/core/buildMotion'
import type { BuildBone } from '@src/game/models/types'

export interface BuildBoneAnchor {
  readonly x: number
  readonly z: number
}

/** 落 / 升的件把影子挂到单独的地面节点；被揭开线裁的骨影子留在裁剪组里 */
export function needsGroundShadow(bone: BuildBone): boolean {
  if (bone.kind !== 'parts') return false
  if (bone.enter.reveal !== undefined) return false
  if (bone.enter.kind !== 'fall' && bone.enter.kind !== 'lift') return false
  return (bone.parts.shadow.getAttribute('position')?.count ?? 0) > 0
}

export function poseBuildBone(
  node: Group,
  shadowNode: Group | null,
  anchor: BuildBoneAnchor,
  enter: BuildEnter,
  progress: number,
): void {
  const pose = bonePoseAt(enter, progress)
  node.visible = pose.visible
  if (shadowNode !== null) shadowNode.visible = pose.visible
  if (!pose.visible) return
  const s = pose.scale
  const cos = Math.cos(pose.tilt)
  const sin = Math.sin(pose.tilt)
  node.rotation.x = pose.tilt
  node.position.set(
    anchor.x * (1 - s),
    s * anchor.z * sin + pose.lift,
    anchor.z * (1 - s * cos),
  )
  node.scale.set(s, pose.scaleY, s)
  if (shadowNode !== null) {
    // 影子不跟着抬升和倾斜：钉在地面，随缩放绕同一锚点摊开
    shadowNode.rotation.set(0, 0, 0)
    shadowNode.position.set(anchor.x * (1 - s), 0, anchor.z * (1 - s))
    shadowNode.scale.set(s, 1, s)
  }
}
