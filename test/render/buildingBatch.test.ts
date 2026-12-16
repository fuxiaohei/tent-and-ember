import { describe, expect, it } from 'vitest'
import {
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Scene,
  Vector3,
  type BufferGeometry,
} from 'three/webgpu'
import { BUILDINGS } from '@src/game/models/buildings/registry'
import type { BuildingId } from '@src/game/core/hex/specimens'
import { createBuildingBatch, type BatchPlacement } from '@src/game/render/buildingBatch'
import type { BuildingMaterials } from '@src/game/render/buildingMount'

/** 合批只认材质本身，不读夜色 / 时钟那几根 uniform：给一份光板材质就够 */
function dummyMaterials(): BuildingMaterials {
  const material = (): MeshBasicMaterial => new MeshBasicMaterial()
  return {
    body: material(),
    shadow: material(),
    doorGlow: material(),
    flame: material(),
    pool: material(),
  } as unknown as BuildingMaterials
}

function verticesOf(geometry: BufferGeometry): number {
  return geometry.getAttribute('position').count
}

describe('建成建筑合批', () => {
  it('同区域两座：顶点翻倍、包围盒跨两格，draw call 只按通道数', () => {
    const building = BUILDINGS.warehouse.finished()
    const scene = new Scene()
    const batch = createBuildingBatch(scene, dummyMaterials(), new MeshBasicMaterial())
    batch.rebuild([
      { finished: building, x: 0, z: 0, yaw: 0, region: 0 },
      { finished: building, x: 2, z: 0, yaw: 0, region: 0 },
    ])
    // 仓库只有本体 / 影 / 门洞光三个通道
    expect(batch.drawCalls).toBe(3)
    expect(scene.children.map((child) => child.name)).toEqual([
      'batch-0-body',
      'batch-0-shadow',
      'batch-0-door-glow',
    ])
    const body = scene.getObjectByName('batch-0-body') as Mesh
    expect(verticesOf(body.geometry)).toBe(verticesOf(building.parts.body) * 2)

    const single = building.parts.body.clone()
    single.computeBoundingBox()
    const width = single.boundingBox!.max.x - single.boundingBox!.min.x
    body.geometry.computeBoundingBox()
    const box = body.geometry.boundingBox!
    expect(box.max.x - box.min.x).toBeCloseTo(width + 2, 5)
    expect(box.min.y).toBeCloseTo(single.boundingBox!.min.y, 5)
  })

  it('合批旋转后阴影仍从圆心淡向外沿：每个无索引三角形从首点到另两点等距', () => {
    const scene = new Scene()
    const batch = createBuildingBatch(scene, dummyMaterials(), new MeshBasicMaterial())
    batch.rebuild([
      { finished: BUILDINGS.market.finished(), x: 2, z: -3, yaw: Math.PI / 3, region: 0 },
      { finished: BUILDINGS.residence.finished(), x: -1, z: 1, yaw: 0, region: 0 },
    ])
    const { geometry } = scene.getObjectByName('batch-0-shadow') as Mesh
    const points = geometry.getAttribute('position')
    const point = (i: number) => new Vector3().fromBufferAttribute(points, i)
    let radial = points.count > 0
    for (let i = 0; i < points.count; i += 3) {
      const center = point(i)
      const r = center.distanceTo(point(i + 1))
      if (!(r > 0 && Math.abs(r - center.distanceTo(point(i + 2))) < 1e-6)) radial = false
    }
    expect({ index: geometry.index, radial }).toEqual({ index: null, radial: true })
  })

  it('空通道不建 mesh；rebuild([]) 收干净，再重建不重复占场景', () => {
    const building = BUILDINGS.warehouse.finished()
    const scene = new Scene()
    const batch = createBuildingBatch(scene, dummyMaterials(), new MeshBasicMaterial())
    batch.rebuild([{ finished: building, x: 0, z: 0, yaw: 0, region: 0 }])
    expect(scene.children.length).toBe(3)
    expect(scene.getObjectByName('batch-0-flame')).toBeUndefined()
    expect(scene.getObjectByName('batch-0-pool')).toBeUndefined()
    expect(scene.getObjectByName('batch-0-flag')).toBeUndefined()

    batch.rebuild([])
    expect(batch.drawCalls).toBe(0)
    expect(scene.children.length).toBe(0)

    batch.rebuild([{ finished: building, x: 0, z: 0, yaw: 0, region: 0 }])
    expect(batch.drawCalls).toBe(3)
    batch.rebuild([
      { finished: building, x: 0, z: 0, yaw: 0, region: 0 },
      { finished: building, x: 2, z: 0, yaw: 0, region: 0 },
    ])
    expect(scene.children.length).toBe(3)
  })

  it('带火的建筑：火苗合进一块，缩放原点写成它自己的落点', () => {
    const building = BUILDINGS.residence.finished()
    const yaw = Math.PI / 2
    const scene = new Scene()
    const batch = createBuildingBatch(scene, dummyMaterials(), new MeshBasicMaterial())
    batch.rebuild([{ finished: building, x: 3, z: -1, yaw, region: 0 }])
    // 本体 / 影 / 门洞光 / 火苗 / 光池
    expect(batch.drawCalls).toBe(5)
    const flame = scene.getObjectByName('batch-0-flame') as Mesh
    const at = building.parts.flameAt!
    const base = new Vector3(at.x, at.y, at.z).applyMatrix4(
      new Matrix4().makeRotationY(yaw).setPosition(3, 0, -1),
    )
    const attribute = flame.geometry.getAttribute('flameBase')
    for (let vertex = 0; vertex < attribute.count; vertex++) {
      expect(attribute.getX(vertex)).toBeCloseTo(base.x, 5)
      expect(attribute.getY(vertex)).toBeCloseTo(base.y, 5)
      expect(attribute.getZ(vertex)).toBeCloseTo(base.z, 5)
    }
  })

  it('分区域：只重建名单变了的区域，区域清空后连 mesh 一起收掉', () => {
    const building = BUILDINGS.warehouse.finished()
    const scene = new Scene()
    const batch = createBuildingBatch(scene, dummyMaterials(), new MeshBasicMaterial())
    const region0: BatchPlacement[] = [
      { finished: building, x: 0, z: 0, yaw: 0, region: 0 },
      { finished: building, x: 2, z: 0, yaw: 0, region: 0 },
    ]
    const region1: BatchPlacement[] = [
      { finished: building, x: 0, z: 4, yaw: 0, region: 1 },
      { finished: building, x: 2, z: 4, yaw: 0, region: 1 },
    ]
    batch.rebuild([...region0, ...region1])
    expect(batch.drawCalls).toBe(6)
    const body0 = scene.getObjectByName('batch-0-body') as Mesh
    const geometry0 = body0.geometry
    const body1 = scene.getObjectByName('batch-1-body') as Mesh
    expect(verticesOf(geometry0)).toBe(verticesOf(building.parts.body) * 2)

    // 只动区域 1：区域 0 的 mesh 与几何都不重建
    batch.rebuild([...region0, ...region1, { finished: building, x: 4, z: 4, yaw: 0, region: 1 }])
    expect(scene.getObjectByName('batch-0-body')).toBe(body0)
    expect(body0.geometry).toBe(geometry0)
    expect(scene.getObjectByName('batch-1-body')).toBe(body1)
    expect(verticesOf(body1.geometry)).toBe(verticesOf(building.parts.body) * 3)
    expect(batch.drawCalls).toBe(6)

    // 区域 1 清空：它的 mesh 收掉，区域 0 还在
    batch.rebuild(region0)
    expect(scene.getObjectByName('batch-1-body')).toBeUndefined()
    expect(scene.getObjectByName('batch-0-body')).toBe(body0)
    expect(batch.drawCalls).toBe(3)
  })

  it('所有登记的建成建筑并进同一区域：各通道属性一套，合批不抛', () => {
    const scene = new Scene()
    const batch = createBuildingBatch(scene, dummyMaterials(), new MeshBasicMaterial())
    const ids = Object.keys(BUILDINGS) as BuildingId[]
    batch.rebuild(
      ids.map((id, at) => ({
        finished: BUILDINGS[id].finished(),
        x: at * 2,
        z: 0,
        yaw: 0,
        region: 0,
      })),
    )
    // 本体 / 影 / 门洞光 / 火苗 / 光池 / 旗都能合成一块：少一个属性这里就抛
    expect(scene.children.map((child) => child.name)).toEqual([
      'batch-0-body',
      'batch-0-shadow',
      'batch-0-door-glow',
      'batch-0-flame',
      'batch-0-pool',
      'batch-0-flag',
    ])
  })
})
