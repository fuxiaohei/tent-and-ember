import { describe, expect, it } from 'vitest'
import { Group, MeshBasicNodeMaterial, Vector3, type Object3D } from 'three/webgpu'
import { buildDonkeyGeometry, donkeyRecipe, HALTER_LOCAL, halterPoint } from '@src/game/models/villager/donkeyModel'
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

  it('领队啃草时口鼻贴近地面，重新迈步后牵绳仍贴着颊扣', () => {
    const group = new Group()
    const material = new MeshBasicNodeMaterial()
    const figure = buildDonkeyGeometry(donkeyRecipe(7), 'leader')
    const positions = figure.parts.find((part) => part.bone === 'head')!.geometry.getAttribute('position')
    const mounted = mountDonkey(group, figure, material, material, { grazing: true })
    const head = group.getObjectByName('head')!
    const point = new Vector3()
    let maxGap = 0
    let lowest = Infinity
    let highest = -Infinity
    for (const action of ['idle', 'walk'] as const) {
      mounted.setAction(action)
      const anchor = new Vector3(...halterPoint(action === 'idle'))
      for (let frame = 0; frame < 90; frame++) {
        mounted.pose(frame / 30)
        head.updateWorldMatrix(true, false)
        const buckle = point.set(...HALTER_LOCAL).applyMatrix4(head.matrixWorld)
        maxGap = Math.max(maxGap, buckle.distanceTo(anchor))
        if (action !== 'idle') continue
        let bottom = Infinity
        for (let i = 0; i < positions.count; i++) {
          bottom = Math.min(bottom, point.fromBufferAttribute(positions, i).applyMatrix4(head.matrixWorld).y)
        }
        lowest = Math.min(lowest, bottom)
        highest = Math.max(highest, bottom)
      }
    }
    expect({ touching: lowest >= 0 && highest < 0.035, attached: maxGap < 0.02 })
      .toEqual({ touching: true, attached: true })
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

  it('走路的四拍步：对角腿错开落点，支撑相脚向后扫、摆动相才屈膝', () => {
    const group = new Group()
    const material = new MeshBasicNodeMaterial()
    const mounted = mountDonkey(group, buildDonkeyGeometry(donkeyRecipe(1)), material, material, {
      action: 'walk',
    })
    const legs = ['legFL', 'legFR', 'legBL', 'legBR'] as const
    const legAngles = (leg: (typeof legs)[number]): [number, number] => {
      const thigh = (group.getObjectByName(leg) as Object3D).rotation.x
      const shin = (group.getObjectByName(leg.replace('leg', 'shin')) as Object3D).rotation.x
      return [thigh, shin]
    }
    /** 一帧四条腿的 [大腿, 小腿] 转角，顺序同 `legs` */
    const read = (): [number, number][] => {
      mounted.pose(0.1)
      return legs.map(legAngles)
    }
    // 先看同一时刻的对角腿（左前 + 右后、右前 + 左后）：迈步不再是两对轮流
    const synced = read()
    const diagonalApart =
      Math.abs(synced[0]![0] - synced[3]![0]) > 0.2 &&
      Math.abs(synced[1]![0] - synced[2]![0]) > 0.2

    // 再采满两个周期：支撑相脚贴地匀速后扫（转角严格递增），摆动相才抬膝（转角递减、膝角 > 0）
    const samples: [number, number][][] = []
    for (let frame = 0; frame < 600; frame++) {
      mounted.pose(frame * 0.005)
      samples.push(legs.map(legAngles))
    }
    const gait = legs.map((_, leg) => {
      let stanceSteps = 0
      let swingSteps = 0
      let stanceSweepsBack = true
      let swingFolds = true
      let kneeLifts = false
      for (let frame = 1; frame < samples.length; frame++) {
        const [thigh, shin] = samples[frame]![leg]!
        const [prevThigh, prevShin] = samples[frame - 1]![leg]!
        if (shin === 0 && prevShin === 0) {
          stanceSteps++
          if (!(thigh > prevThigh)) stanceSweepsBack = false
        } else if (shin > 0 && prevShin > 0) {
          swingSteps++
          if (!(thigh < prevThigh)) swingFolds = false
          if (shin > 0.3) kneeLifts = true
        }
      }
      return { stanceSweepsBack, swingFolds, kneeLifts, moved: stanceSteps > 10 && swingSteps > 5 }
    })
    expect({ diagonalApart, gait }).toEqual({
      diagonalApart: true,
      gait: legs.map(() => ({
        stanceSweepsBack: true,
        swingFolds: true,
        kneeLifts: true,
        moved: true,
      })),
    })
  })
})
