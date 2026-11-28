/**
 * 树与石头：世界给位置，这里批量合成；整片林子 / 整片石滩各一个 draw call。
 */
import {
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Mesh,
  MeshBasicMaterial,
  type Material,
  type Object3D,
  type Scene,
} from 'three/webgpu'
import { SHADOW_LAYER_Y } from '@src/game/models/layers'
import type { MapProps } from '@src/game/core/hex/props'
import type { SeasonKind } from '@src/game/core/season'
import {
  ROCK_SHADOW_COLOR,
  ROCK_SHADOW_OPACITY,
  pushRock,
  pushRockShadow,
} from '@src/game/models/nature/rockModel'
import { createShadowMaterial } from '@src/game/render/shadow'
import {
  createTreeMaterial,
  type SceneClock,
  type SceneTint,
  type SeasonBlend,
} from '@src/game/render/treeMaterial'
import { TREE_SEASON_COLORS } from '@src/game/render/treeSeasons'
import {
  TREE_SHADOW_COLOR,
  TREE_SHADOW_OPACITY,
  buildTreeBatch,
  type TreeBatch,
} from '@src/game/models/nature/treeModel'
import type { RockPlacement } from '@src/game/core/hex/rocks'
import type { TreeItem } from '@src/game/models/types'

/** 建好的几何报到哪儿：整片林子报到场景级，营地边的树报到那座工地（拆工地一起释放） */
export type Adopt = <T extends BufferGeometry>(geometry: T) => T

export interface PropLayerDeps {
  readonly scene: Scene
  readonly props: MapProps
  readonly sceneTime: SceneClock
  readonly sceneTint: SceneTint
  readonly seasonBlend: SeasonBlend
  /** 当前季节：每次画树都按它取树色 */
  readonly season: () => SeasonKind
}

export interface PropLayer {
  drawTrees(trees: readonly TreeItem[], parent: Object3D, adopt: Adopt): TreeBatch
  /** 世界的整片林子换一份：先放掉旧的，再按新列表重画 */
  setTrees(trees: readonly TreeItem[]): void
  /** 世界的整片石头换一份：采石场采完一格要重画一次 */
  setRocks(rocks: readonly RockPlacement[]): void
  readonly treeBatches: TreeBatch[]
  readonly treeShadowMaterial: MeshBasicMaterial
  readonly rockMaterial: MeshBasicMaterial
  readonly rockShadowMaterial: MeshBasicMaterial
  dispose(): void
}

export function createPropLayer(deps: PropLayerDeps): PropLayer {
  const { scene, props, sceneTime, sceneTint, seasonBlend, season } = deps

  const propGeometries: BufferGeometry[] = []
  const propMaterials: Material[] = []
  /** 建好的几何登记进来：整个场景释放时一起丢 */
  const adoptPropGeometry = <T extends BufferGeometry>(geometry: T): T => {
    propGeometries.push(geometry)
    return geometry
  }
  const propGeometryOf = (positions: number[]): BufferGeometry =>
    adoptPropGeometry(
      new BufferGeometry().setAttribute('position', new Float32BufferAttribute(positions, 3)),
    )
  const propMaterialOf = <T extends Material>(material: T): T => {
    propMaterials.push(material)
    return material
  }

  const treeMaterial = propMaterialOf(createTreeMaterial(sceneTime, sceneTint, seasonBlend))
  const treeShadowMaterial = propMaterialOf(
    createShadowMaterial(TREE_SHADOW_COLOR, TREE_SHADOW_OPACITY),
  )
  const rockMaterial = propMaterialOf(
    new MeshBasicMaterial({ vertexColors: true, side: DoubleSide }),
  )
  const rockShadowMaterial = propMaterialOf(
    createShadowMaterial(ROCK_SHADOW_COLOR, ROCK_SHADOW_OPACITY),
  )

  /**
   * 这一场景里所有要换季的树：整片林子一份，每座营地边的那几棵各一份。
   * 树色烘在顶点色里，换季只重算「后」那一份，淡过去交给 `seasonBlend`。
   */
  const treeBatches: TreeBatch[] = []

  /** 画一批树：本体走树材质（会摆、会换季），脚下补一层同形软阴影 */
  const drawTrees = (
    trees: readonly TreeItem[],
    parent: Object3D,
    adopt: Adopt,
  ): TreeBatch => {
    const batch = buildTreeBatch(trees, TREE_SEASON_COLORS[season()])
    const shadows = new BufferGeometry().setAttribute(
      'position',
      new Float32BufferAttribute(batch.shadowPositions, 3),
    )
    parent.add(new Mesh(adopt(batch.geometry), treeMaterial))
    parent.add(new Mesh(adopt(shadows), treeShadowMaterial))
    treeBatches.push(batch)
    return batch
  }

  /** 世界的整片林子单独记一组：采完一格要整批重画，旧几何在这里就放掉，不累积到场景释放 */
  const worldTreeMeshes: Mesh[] = []
  let worldTreeBatch: TreeBatch | null = null
  const clearWorldTrees = (): void => {
    for (const mesh of worldTreeMeshes) {
      scene.remove(mesh)
      mesh.geometry.dispose()
    }
    worldTreeMeshes.length = 0
    if (worldTreeBatch !== null) {
      const at = treeBatches.indexOf(worldTreeBatch)
      if (at >= 0) treeBatches.splice(at, 1)
      worldTreeBatch = null
    }
  }
  const setTrees = (trees: readonly TreeItem[]): void => {
    clearWorldTrees()
    if (trees.length === 0) return
    const batch = buildTreeBatch(trees, TREE_SEASON_COLORS[season()])
    const shadows = new BufferGeometry().setAttribute(
      'position',
      new Float32BufferAttribute(batch.shadowPositions, 3),
    )
    const body = new Mesh(batch.geometry, treeMaterial)
    const shadow = new Mesh(shadows, treeShadowMaterial)
    scene.add(body)
    scene.add(shadow)
    worldTreeMeshes.push(body, shadow)
    treeBatches.push(batch)
    worldTreeBatch = batch
  }

  setTrees(props.trees)

  /** 世界的整片石头单独记一组：采完一格整批重画，旧几何在这儿放掉 */
  const worldRockMeshes: Mesh[] = []
  const clearWorldRocks = (): void => {
    for (const mesh of worldRockMeshes) {
      scene.remove(mesh)
      mesh.geometry.dispose()
    }
    worldRockMeshes.length = 0
  }
  const setRocks = (rocks: readonly RockPlacement[]): void => {
    clearWorldRocks()
    if (rocks.length === 0) return
    const positions: number[] = []
    const rockColors: number[] = []
    const shadows: number[] = []
    for (const rock of rocks) {
      pushRock(positions, rockColors, rock)
      pushRockShadow(shadows, rock.x, rock.z, SHADOW_LAYER_Y, rock.scale)
    }
    const body = propGeometryOf(positions)
    body.setAttribute('color', new Float32BufferAttribute(rockColors, 3))
    const shadow = propGeometryOf(shadows)
    scene.add(new Mesh(body, rockMaterial))
    scene.add(new Mesh(shadow, rockShadowMaterial))
    worldRockMeshes.push(body as unknown as Mesh, shadow as unknown as Mesh)
  }

  setRocks(props.rocks)

  return {
    drawTrees,
    setTrees,
    setRocks,
    treeBatches,
    treeShadowMaterial,
    rockMaterial,
    rockShadowMaterial,
    dispose(): void {
      clearWorldTrees()
      clearWorldRocks()
      for (const geometry of propGeometries) geometry.dispose()
      for (const material of propMaterials) material.dispose()
    },
  }
}
