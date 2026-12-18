/**
 * 节庆布场骨架的特有节拍：七面旗在末拍升起，全场没有帐篷铺布骨。
 * 共性时间窗 / 落定 / 拆场 / 揭开线见 buildSkeletons.test.ts。
 */
import { describe, expect, it } from 'vitest'
import { buildFestivalCenterBuildSkeleton } from '@src/game/models/buildings/festivalCenterBuildModel'

describe('节庆布场骨架', () => {
  it('七面旗在末拍升起，全场没有帐篷铺布骨', () => {
    const bones = buildFestivalCenterBuildSkeleton()
    const flags = bones.filter((bone) => bone.kind === 'flag')
    expect(flags).toHaveLength(7)
    for (const bone of flags) {
      expect(bone.enter.at).toBeGreaterThanOrEqual(0.85)
      expect(bone.enter.kind).toBe('lift')
    }
    expect(bones.some((bone) => bone.enter.kind === 'unfurl')).toBe(false)
    expect(bones.some((bone) => bone.enter.reveal !== undefined)).toBe(false)
  })
})
