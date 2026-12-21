import { expect, it } from 'vitest'
import { InstancedMesh, Scene } from 'three/webgpu'
import { buildParcelLand } from '@src/game/core/hex/parcels'
import { buildSheepPen } from '@src/game/core/hex/sheepPen'
import { SHEEP_WOOL_TONES } from '@src/game/models/villager/sheepModel'
import { createSheepPenLayer } from '@src/game/render/sceneSheepPen'
import { createSceneTint } from '@src/game/render/treeMaterial'

const SEED = 20261113

it('羊群合批：身体按毛色分通道 instanced + 影一批，draw call 不随羊数涨；推进只写矩阵不重挂', () => {
  const { tiles } = buildParcelLand({ seed: SEED, direction: 'cw', owned: [0, 1, 2, 3], terrain: 'standard' })
  const pen = buildSheepPen(SEED, tiles, 3)!
  const scene = new Scene()
  const layer = createSheepPenLayer({ scene, sceneTint: createSceneTint(), pen })
  const instanced: InstancedMesh[] = []
  scene.traverse((obj) => {
    if (obj instanceof InstancedMesh) instanced.push(obj)
  })
  const shadow = instanced.find((mesh) => mesh.count === pen.sheep.length)
  const bodies = instanced.filter((mesh) => mesh !== shadow)
  const bodySlots = bodies.reduce((sum, mesh) => sum + mesh.count, 0)
  const childrenBefore = scene.children.length
  layer.advance(0.5, true)
  layer.advance(0.5, true)
  const instancedAfter: InstancedMesh[] = []
  scene.traverse((obj) => {
    if (obj instanceof InstancedMesh) instancedAfter.push(obj)
  })
  expect({
    sheepInRange: pen.sheep.length >= 6 && pen.sheep.length <= 10,
    channelsBounded: instanced.length <= SHEEP_WOOL_TONES.length + 1,
    bodySlots,
    shadowCount: shadow?.count,
    stable: instancedAfter.length === instanced.length,
    noRemount: scene.children.length === childrenBefore,
    bodiesPositive: bodies.length > 0,
  }).toEqual({
    sheepInRange: true,
    channelsBounded: true,
    bodySlots: pen.sheep.length,
    shadowCount: pen.sheep.length,
    stable: true,
    noRemount: true,
    bodiesPositive: true,
  })
  layer.dispose()
})