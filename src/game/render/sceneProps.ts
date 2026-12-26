/**
 * 树与石头：世界给位置，这里批量合成；整片林子 / 整片石滩各占一两个 draw call。
 */
import {
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Mesh,
  MeshBasicMaterial,
  MeshBasicNodeMaterial,
  type Material,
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
  collectTreeColors,
  type TreeBatch,
} from '@src/game/models/nature/treeModel'
import type { RockPlacement } from '@src/game/core/hex/rocks'
import {
  snowCoveredAt,
  type SnowCoverKind,
  type SnowCoverStamp,
} from '@src/game/core/snowCover'
import type { TreeItem } from '@src/game/models/types'
import type { SceneReveal } from '@src/game/render/reveal'

/** 显形时透明队列的分层：石头写深度在前，树随后按它做深度测试 */
const ROCK_RENDER_ORDER = 0
const TREE_RENDER_ORDER = 1

export interface PropLayerDeps {
  readonly scene: Scene
  readonly props: MapProps
  readonly sceneTime: SceneClock
  readonly sceneTint: SceneTint
  readonly seasonBlend: SeasonBlend
  /** 当前季节：每次画树都按它取树色 */
  readonly season: () => SeasonKind
  /** 积雪上下文：逐件挑盖雪的件都从这里取数 */
  readonly snow: () => SnowCoverStamp
  /** 逐格显形：给了就给树石与影挂显形序、透明度走淡入 */
  readonly reveal?: SceneReveal
}

export interface PropLayer {
  /** 整片林子换一份：先放掉旧的，再按新列表重画 */
  setTrees(trees: readonly TreeItem[]): void
  /** 整片石头换一份 */
  setRocks(rocks: readonly RockPlacement[]): void
  /** 雪量变了重上色：树批量重算顶点色，石头整批重画；布局与 draw call 都不变 */
  recolorSnow(): void
  readonly treeBatches: TreeBatch[]
  readonly treeShadowMaterial: MeshBasicNodeMaterial
  readonly rockMaterial: MeshBasicMaterial | MeshBasicNodeMaterial
  readonly rockShadowMaterial: MeshBasicNodeMaterial
  dispose(): void
}

export function createPropLayer(deps: PropLayerDeps): PropLayer {
  const { scene, props, sceneTime, sceneTint, seasonBlend, season, snow, reveal } = deps

  const propMaterials: Material[] = []
  const propMaterialOf = <T extends Material>(material: T): T => {
    propMaterials.push(material)
    return material
  }

  const treeMaterial = propMaterialOf(createTreeMaterial(sceneTime, sceneTint, seasonBlend, reveal?.alpha()))
  const shadowMaterialOf = (color: string, opacity: number): MeshBasicNodeMaterial =>
    propMaterialOf(createShadowMaterial(color, opacity, reveal?.alpha()))
  const treeShadowMaterial = shadowMaterialOf(TREE_SHADOW_COLOR, TREE_SHADOW_OPACITY)
  // 石色走 vertexColors；淡入只挂 opacityNode，不碰颜色管线。
  // 显形时石头走透明队列但写深度，树在本层画完后再做深度测试。
  const rockMaterial: MeshBasicMaterial | MeshBasicNodeMaterial = propMaterialOf(
    reveal === undefined
      ? new MeshBasicMaterial({ vertexColors: true, side: DoubleSide })
      : new MeshBasicMaterial({
          vertexColors: true,
          side: DoubleSide,
          transparent: true,
          depthWrite: true,
        }),
  )
  if (reveal !== undefined) {
    const fading = rockMaterial as unknown as MeshBasicNodeMaterial
    fading.opacityNode = reveal.alpha()
    fading.forceSinglePass = true
  }
  const rockShadowMaterial = shadowMaterialOf(ROCK_SHADOW_COLOR, ROCK_SHADOW_OPACITY)

  /** 这一场景里所有要换季的树：树色烘在顶点色里，换季淡过去交给 `seasonBlend` */
  const treeBatches: TreeBatch[] = []

  /** 逐件盖雪标：幼林不参与，其余按雪量的哈希阈值挑（`core/snowCover.ts`） */
  const snowOf = (
    kind: SnowCoverKind,
    item: { readonly x: number; readonly z: number; readonly young?: boolean },
  ): number => (snowCoveredAt(snow(), kind, item) ? 1 : 0)

  /** 一批树逐件打雪标：只盖色，摆位不动 */
  const stampTrees = (trees: readonly TreeItem[]): TreeItem[] =>
    trees.map((tree) => ({ ...tree, snow: snowOf('tree', tree) }))

  /** 一批树的两张 Mesh：本体走树材质（会摆、会换季），脚下补一层同形软阴影 */
  const treeMeshesOf = (
    trees: readonly TreeItem[],
  ): { readonly batch: TreeBatch; readonly body: Mesh; readonly shadow: Mesh } => {
    const batch = buildTreeBatch(stampTrees(trees), TREE_SEASON_COLORS[season()])
    const shadows = new BufferGeometry().setAttribute(
      'position',
      new Float32BufferAttribute(batch.shadowPositions, 3),
    )
    reveal?.attach(batch.geometry)
    reveal?.attach(shadows)
    const body = new Mesh(batch.geometry, treeMaterial)
    body.renderOrder = TREE_RENDER_ORDER
    const shadow = new Mesh(shadows, treeShadowMaterial)
    return { batch, body, shadow }
  }

  /** 整片林子单独记一组：换一份整批重画，旧几何在这里就放掉，不累积到场景释放 */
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
    const { batch, body, shadow } = treeMeshesOf(trees)
    scene.add(body)
    scene.add(shadow)
    worldTreeMeshes.push(body, shadow)
    treeBatches.push(batch)
    worldTreeBatch = batch
  }

  setTrees(props.trees)

  /** 整片石头单独记一组：换一份整批重画，旧几何在这儿放掉 */
  const worldRockMeshes: Mesh[] = []
  /** 当前这片石头：雪量变了重上色还要按它重画 */
  let currentRocks: readonly RockPlacement[] = []
  const clearWorldRocks = (): void => {
    for (const mesh of worldRockMeshes) {
      scene.remove(mesh)
      mesh.geometry.dispose()
    }
    worldRockMeshes.length = 0
  }
  const setRocks = (rocks: readonly RockPlacement[]): void => {
    currentRocks = rocks
    clearWorldRocks()
    if (rocks.length === 0) return
    const positions: number[] = []
    const rockColors: number[] = []
    const shadows: number[] = []
    for (const rock of rocks) {
      pushRock(positions, rockColors, rock, snowOf('rock', rock))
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
    reveal?.attach(body)
    reveal?.attach(shadow)
    const bodyMesh = new Mesh(body, rockMaterial)
    bodyMesh.renderOrder = ROCK_RENDER_ORDER
    const shadowMesh = new Mesh(shadow, rockShadowMaterial)
    scene.add(bodyMesh)
    scene.add(shadowMesh)
    worldRockMeshes.push(bodyMesh, shadowMesh)
  }

  setRocks(props.rocks)

  /** 雪量变了重上色：树批量重算顶点色，石头整批重画；布局与 draw call 都不变 */
  const recolorSnow = (): void => {
    for (const batch of treeBatches) {
      batch.colors.array.set(
        collectTreeColors(stampTrees(batch.items), TREE_SEASON_COLORS[season()]),
      )
      batch.colors.needsUpdate = true
    }
    setRocks(currentRocks)
  }

  return {
    setTrees,
    setRocks,
    recolorSnow,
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
