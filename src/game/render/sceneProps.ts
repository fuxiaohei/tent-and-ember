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

  const propMaterials: Material[] = []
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

  /** 一批树的两张 Mesh：本体走树材质（会摆、会换季），脚下补一层同形软阴影 */
  const treeMeshesOf = (
    trees: readonly TreeItem[],
    adopt: Adopt,
  ): { readonly batch: TreeBatch; readonly body: Mesh; readonly shadow: Mesh } => {
    const batch = buildTreeBatch(trees, TREE_SEASON_COLORS[season()])
    const shadows = new BufferGeometry().setAttribute(
      'position',
      new Float32BufferAttribute(batch.shadowPositions, 3),
    )
    return {
      batch,
      body: new Mesh(adopt(batch.geometry), treeMaterial),
      shadow: new Mesh(adopt(shadows), treeShadowMaterial),
    }
  }

  /** 画一批树：本体与阴影挂到给定的父节点下 */
  const drawTrees = (
    trees: readonly TreeItem[],
    parent: Object3D,
    adopt: Adopt,
  ): TreeBatch => {
    const { batch, body, shadow } = treeMeshesOf(trees, adopt)
    parent.add(body)
    parent.add(shadow)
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
    const { batch, body, shadow } = treeMeshesOf(trees, (geometry) => geometry)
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
    const body = new BufferGeometry().setAttribute(
      'position',
      new Float32BufferAttribute(positions, 3),
    )
    body.setAttribute('color', new Float32BufferAttribute(rockColors, 3))
    const shadow = new BufferGeometry().setAttribute(
      'position',
      new Float32BufferAttribute(shadows, 3),
    )
    const bodyMesh = new Mesh(body, rockMaterial)
    const shadowMesh = new Mesh(shadow, rockShadowMaterial)
    scene.add(bodyMesh)
    scene.add(shadowMesh)
    worldRockMeshes.push(bodyMesh, shadowMesh)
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
      for (const material of propMaterials) material.dispose()
    },
  }
}
