import { describe, expect, it } from 'vitest'
import { buildGrandLand } from '@src/game/core/hex/grandLand'
import { tileAt, tileKey, type TileCoord } from '@src/game/core/hex/coords'
import type { SheepPen } from '@src/game/core/hex/sheepPen'
import type { SheepAction } from '@src/game/core/sheepAction'
import { createSheepHerd } from '@src/game/render/sheepHerd'

const SEED = 20261113

/** 一张大图上两个扩大环各一个圈，都拿来跑 */
const pensOf = () => buildGrandLand({ seed: SEED }).pens

/** 手拼一个圈：格子不连通时走位要退回本格 */
const penOf = (cells: readonly TileCoord[]): SheepPen => ({
  cells,
  center: cells[0]!,
  fenceEdges: [],
  treeEdges: [],
  sheep: cells.map((cell, index) => ({ seed: 100 + index, cell })),
})

describe('羊群走位', () => {
  it('两个扩大环的圈里，白天每只羊都换格走路也吃草，任何一帧都不出圈', () => {
    const pens = pensOf()
    const rows = pens.map((pen, index) => {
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
      return { ring: index + 1, sheep: herd.poses().length, actions: [...seen].sort(), outside }
    })
    expect(rows).toEqual(
      pens.map((pen, index) => ({
        ring: index + 1,
        sheep: pen.sheep.length,
        actions: ['graze', 'walk'],
        outside: 0,
      })),
    )
  })

  it('夜里停在当前格子休息，醒来还在原地并接着走动', () => {
    const pen = pensOf()[0]!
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

  it('单格羊圈的羊不出格；advance(0 / 负 / NaN) 不动也不抛', () => {
    const cell: TileCoord = { col: 2, row: 2 }
    const herd = createSheepHerd(penOf([cell]))
    const before = herd.poses().map((pose) => ({ x: pose.x, z: pose.z }))
    const idle = [herd.advance(0, true), herd.advance(-1, true), herd.advance(Number.NaN, true)]
    const after = herd.poses().map((pose) => ({ x: pose.x, z: pose.z }))
    let outside = 0
    for (let step = 0; step < 200; step++) {
      herd.advance(0.1, true)
      for (const pose of herd.poses()) {
        if (tileKey(tileAt(pose.x, pose.z)) !== tileKey(cell)) outside++
      }
    }
    expect({
      idleMoved: idle.some(Boolean),
      sameSpot: before.every(
        (spot, index) => spot.x === after[index]!.x && spot.z === after[index]!.z,
      ),
      outside,
    }).toEqual({ idleMoved: false, sameSpot: true, outside: 0 })
  })

  it('圈里走不到的格：到不了就留在本格，不跑到格缝里', () => {
    const a: TileCoord = { col: 0, row: 0 }
    const b: TileCoord = { col: 5, row: 5 }
    const herd = createSheepHerd(penOf([a, b]))
    for (let step = 0; step < 300; step++) herd.advance(0.1, true)
    expect(herd.poses().map((pose) => tileKey(tileAt(pose.x, pose.z)))).toEqual([
      tileKey(a),
      tileKey(b),
    ])
  })
})
