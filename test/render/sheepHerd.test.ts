import { describe, expect, it } from 'vitest'
import { buildParcelLand } from '@src/game/core/hex/parcels'
import { buildSheepPen } from '@src/game/core/hex/sheepPen'
import { tileAt, tileKey } from '@src/game/core/hex/coords'
import type { SheepAction } from '@src/game/core/sheepAction'
import { createSheepHerd } from '@src/game/render/sheepHerd'

const SEED = 20261113

function penOf(parcel = 3) {
  const land = buildParcelLand({
    seed: SEED,
    direction: 'cw',
    owned: [0, 1, 2, 3],
    terrain: 'standard',
    patch: true,
    clearPath: true,
  })
  return buildSheepPen(SEED, land.tiles, parcel)!
}

describe('羊群走位', () => {
  it('第三、第四块的圈里，白天每只羊都换格走路也吃草，任何一帧都不出圈', () => {
    const pens = [penOf(3), penOf(4)]
    const rows = pens.map((pen) => {
      const herd = createSheepHerd(pen)
      const inPen = new Set(pen.cells.map(tileKey))
      const seen = new Set<SheepAction>()
      let outside = 0
      for (let step = 0; step < 1200; step++) {
        herd.advance(0.1, true)
        for (const pose of herd.poses()) {
          seen.add(pose.action)
          if (!inPen.has(tileKey(tileAt(pose.x, pose.z)))) outside++
        }
      }
      return { parcel: pen.parcel, sheep: herd.poses().length, actions: [...seen].sort(), outside }
    })
    expect(rows).toEqual(
      pens.map((pen) => ({
        parcel: pen.parcel,
        sheep: pen.sheep.length,
        actions: ['graze', 'walk'],
        outside: 0,
      })),
    )
  })

  it('夜里停在当前格子休息，醒来还在原地并接着走动', () => {
    const pen = penOf()
    const herd = createSheepHerd(pen)
    const inPen = new Set(pen.cells.map(tileKey))
    let steps = 0
    while (steps++ < 300 && !herd.poses().some((pose) => pose.action === 'walk')) {
      herd.advance(0.1, true)
    }
    const wasWalking = herd.poses().some((pose) => pose.action === 'walk')
    const before = herd.poses().map((pose) => ({ x: pose.x, z: pose.z }))
    herd.advance(0.5, false)
    const night = herd.poses().map((pose) => ({ x: pose.x, z: pose.z, action: pose.action }))
    herd.advance(3, false)
    const later = herd.poses().map((pose) => ({ x: pose.x, z: pose.z, action: pose.action }))
    herd.advance(0.1, true)
    const awake = herd.poses().map((pose) => ({ x: pose.x, z: pose.z, action: pose.action }))
    const rested = [...night, ...later]

    let movedAfterWake = false
    let outside = 0
    for (let step = 0; step < 300; step++) {
      herd.advance(0.1, true)
      for (const [index, pose] of herd.poses().entries()) {
        if (!inPen.has(tileKey(tileAt(pose.x, pose.z)))) outside++
        if (pose.x !== awake[index]!.x || pose.z !== awake[index]!.z) movedAfterWake = true
      }
    }
    expect({
      wasWalking,
      stayedPut:
        before.length === later.length &&
        before.every(
          (spot, index) =>
            spot.x === night[index]!.x &&
            spot.z === night[index]!.z &&
            spot.x === later[index]!.x &&
            spot.z === later[index]!.z,
        ),
      rested: rested.every((spot) => spot.action === 'rest'),
      woke: awake.every((spot) => spot.action !== 'rest'),
      awakeStayed:
        before.every(
          (spot, index) => spot.x === awake[index]!.x && spot.z === awake[index]!.z,
        ),
      movedAfterWake,
      outside,
    }).toEqual({
      wasWalking: true,
      stayedPut: true,
      rested: true,
      woke: true,
      awakeStayed: true,
      movedAfterWake: true,
      outside: 0,
    })
  })
})
