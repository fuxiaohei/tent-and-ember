import { describe, expect, it } from 'vitest'
import { Group, MeshBasicNodeMaterial, type Object3D } from 'three/webgpu'
import { buildDonkeyGeometry, donkeyRecipe } from '@src/game/models/villager/donkeyModel'
import { mountDonkey } from '@src/game/render/donkeyMount'

/** 挂一头驴，按动作在两个时刻各摆一帧，读腿骨转角 */
function legAngles(action: 'idle' | 'walk', grazing = false): number[] {
  const group = new Group()
  const material = new MeshBasicNodeMaterial()
  const mounted = mountDonkey(
    group,
    buildDonkeyGeometry(donkeyRecipe(1)),
    material,
    material,
    { action, grazing },
  )
  const read = (): number[] =>
    ['legFL', 'legFR', 'legBL', 'legBR'].map(
      (name) => (group.getObjectByName(name) as Object3D).rotation.x,
    )
  mounted.pose(0.5)
  const first = read()
  mounted.pose(1.2)
  return [...first, ...read()]
}

/** 挂一头趴着的驴，两个时刻各摆一帧，读身子高度与腿骨转角 */
function lieState(): { bodyY: number; legs: number[]; legsLater: number[] } {
  const group = new Group()
  const material = new MeshBasicNodeMaterial()
  const mounted = mountDonkey(group, buildDonkeyGeometry(donkeyRecipe(1)), material, material, {
    lying: true,
  })
  const read = (): number[] =>
    ['legFL', 'legFR', 'legBL', 'legBR'].map(
      (name) => (group.getObjectByName(name) as Object3D).rotation.x,
    )
  mounted.pose(0.5)
  const legs = read()
  const bodyY = (group.getObjectByName('body') as Object3D).position.y
  mounted.pose(1.2)
  return { bodyY, legs, legsLater: read() }
}

describe('驮驴动作', () => {
  it('走动时四条腿在迈步、待机不迈腿（动作接错会坏）', () => {
    const walk = legAngles('walk')
    const firstHalf = walk.slice(0, 4)
    const secondHalf = walk.slice(4)
    // 走路两帧之间腿骨在变，四条腿都摆得出角度
    expect(firstHalf.some((angle, index) => angle !== secondHalf[index])).toBe(true)
    expect(firstHalf.some((angle) => Math.abs(angle) > 0.1)).toBe(true)

    const idle = legAngles('idle')
    for (const angle of idle) expect(Math.abs(angle)).toBeLessThan(0.1)
    // 啃草也是待机：腿不迈，头转到底
    const grazing = legAngles('idle', true)
    for (const angle of grazing) expect(Math.abs(angle)).toBeLessThan(0.1)
  })

  it('趴着的驴身子贴地、四蹄折住且不迈步（趴姿接错会坏）', () => {
    const lying = lieState()
    expect({
      // 站着的身子是 0.365，趴下要贴到 0.2 以下
      onGround: lying.bodyY < 0.2,
      folded: lying.legs.every((angle) => Math.abs(angle) > 0.8),
      still: lying.legs.every((angle, index) => angle === lying.legsLater[index]),
    }).toEqual({ onGround: true, folded: true, still: true })
  })
})
