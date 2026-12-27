import { describe, expect, it } from 'vitest'
import { Group, MeshBasicNodeMaterial, type Object3D } from 'three/webgpu'
import type { SheepAction } from '@src/game/core/sheepAction'
import { buildSheepGeometry, sheepRecipe } from '@src/game/models/villager/sheepModel'
import { mountSheep } from '@src/game/render/sheepMount'

const LEGS = ['legFL', 'legFR', 'legBL', 'legBR'] as const

/** 挂一只羊，动作由用例指定 */
function mount(action: SheepAction) {
  const group = new Group()
  const material = new MeshBasicNodeMaterial()
  const mounted = mountSheep(group, buildSheepGeometry(sheepRecipe(1)), material, material, {
    action,
  })
  const bone = (name: string): Object3D => group.getObjectByName(name) as Object3D
  return { group, mounted, bone }
}

describe('绵羊动作', () => {
  it('走路四腿错开落点、有腿抬起；吃草低头，前蹄不迈步', () => {
    const walk = mount('walk')
    const legAngles = (): number[] =>
      LEGS.map((leg) => walk.bone(leg).rotation.x)
    const shinAngles = (): number[] =>
      LEGS.map((leg) => walk.bone(leg.replace('leg', 'shin')).rotation.x)
    walk.mounted.pose(0.1)
    const first = legAngles()
    const shins = shinAngles()
    walk.mounted.pose(0.6)
    const later = legAngles()

    const graze = mount('graze')
    graze.mounted.pose(0.5)
    const grazeLegs = LEGS.map((leg) => graze.bone(leg).rotation.x)

    expect({
      moving: first.some((angle, index) => angle !== later[index]),
      lifted: Math.max(...shins) > 0.3,
      diagonalApart:
        Math.abs(first[0]! - first[3]!) > 0.15 && Math.abs(first[1]! - first[2]!) > 0.15,
      grazing:
        graze.bone('neck').rotation.x > 0.8 &&
        graze.bone('head').rotation.x > 0.2 &&
        grazeLegs.every((angle) => Math.abs(angle) < 0.1),
    }).toEqual({ moving: true, lifted: true, diagonalApart: true, grazing: true })
  })

  it('从吃草转到打盹再出发，抬颈、睁眼，不残留低头或闭眼的姿势', () => {
    const sheep = mount('graze')
    const neck = sheep.bone('neck')
    const eyes = sheep.bone('eyes')
    sheep.mounted.pose(0.5)
    const low = neck.position.y
    sheep.mounted.setAction('rest')
    sheep.mounted.pose(0.5)
    const resting = { raised: neck.position.y > low, closed: eyes.scale.y < 0.25 }
    sheep.mounted.setAction('walk')
    sheep.mounted.pose(0.5)
    expect({ ...resting, awake: eyes.scale.y > 0.9 && neck.position.y > low }).toEqual({
      raised: true, closed: true, awake: true,
    })
  })

  it('休息时身子贴地、四蹄折住，换回走路不残留趴姿', () => {
    const sheep = mount('rest')
    sheep.mounted.pose(0.5)
    const legs = LEGS.map((leg) => sheep.bone(leg).rotation.x)
    const shins = LEGS.map((leg) => sheep.bone(leg.replace('leg', 'shin')).rotation.x)
    const bodyY = sheep.bone('body').position.y
    sheep.mounted.pose(1.2)
    const laterShins = LEGS.map((leg) => sheep.bone(leg.replace('leg', 'shin')).rotation.x)

    sheep.mounted.setAction('walk')
    sheep.mounted.pose(0.5)
    const afterWalk = LEGS.map((leg) => sheep.bone(leg).rotation.x)

    expect({
      onGround: bodyY < 0.16,
      folded:
        legs.every((angle) => Math.abs(angle) > 0.8) &&
        shins.every((angle) => Math.abs(angle) > 0.8),
      still: shins.every((angle, index) => angle === laterShins[index]),
      switched: sheep.bone('body').position.y > 0.2,
      walkResidueGone: afterWalk.some((angle) => Math.abs(angle) < 0.8),
    }).toEqual({
      onGround: true,
      folded: true,
      still: true,
      switched: true,
      walkResidueGone: true,
    })
  })
})
