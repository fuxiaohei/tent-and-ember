/**
 * 树与石头：世界给位置，这里批量合成；整片林子 / 院树 / 整片石滩各占一两个 draw call。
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
import { float } from 'three/tsl'
import { SHADOW_LAYER_Y } from '@src/game/models/layers'
import type { DepositPlacement } from '@src/game/core/hex/deposits'
import type { MapProps } from '@src/game/core/hex/props'
import type { SeasonKind } from '@src/game/core/season'
import {
  ROCK_SHADOW_COLOR,
  ROCK_SHADOW_OPACITY,
  pushRock,
  pushRockShadow,
} from '@src/game/models/nature/rockModel'
import {
  DEPOSIT_SHADOW_COLOR,
  DEPOSIT_SHADOW_OPACITY,
  pushDeposit,
  pushDepositShadow,
} from '@src/game/models/nature/depositModel'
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

/** 院子里的一批树：整场一块，换季名单里也记着 */
export interface YardTrees {
  readonly batch: TreeBatch
  readonly body: Mesh
  readonly shadow: Mesh
}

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
  /** 院子里的树：点位已是世界坐标，合成一批挂到场景（进 treeBatches，跟着换季） */
  drawYardTrees(trees: readonly TreeItem[]): YardTrees
  /** 拆掉上一批：场景里摘掉、几何放掉、换季名单里摘掉 */
  dropYardTrees(yard: YardTrees): void
  /** 世界的整片林子换一份：先放掉旧的，再按新列表重画 */
  setTrees(trees: readonly TreeItem[]): void
  /** 世界的整片石头换一份：采石场采完一格要重画一次 */
  setRocks(rocks: readonly RockPlacement[]): void
  /** 新土地矿点换一份（目前只在 map 预览 / 素材页用） */
  setDeposits(deposits: readonly DepositPlacement[]): void
  /** 雪量变了重上色：树批量重算顶点色，石 / 矿整批重画；布局与 draw call 都不变 */
  recolorSnow(): void
  readonly treeBatches: TreeBatch[]
  readonly treeShadowMaterial: MeshBasicMaterial | MeshBasicNodeMaterial
  readonly rockMaterial: MeshBasicMaterial | MeshBasicNodeMaterial
  readonly rockShadowMaterial: MeshBasicMaterial | MeshBasicNodeMaterial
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
  /** 显形模式下影与石走节点材质：普通材质挂不上逐顶点淡入 */
  const shadowMaterialOf = (
    color: string,
    opacity: number,
  ): MeshBasicMaterial | MeshBasicNodeMaterial => {
    if (reveal === undefined) return propMaterialOf(createShadowMaterial(color, opacity))
    const material = propMaterialOf(new MeshBasicNodeMaterial({ transparent: true }))
    material.color.setStyle(color)
    material.opacityNode = float(opacity).mul(reveal.alpha())
    material.depthWrite = false
    material.forceSinglePass = true
    return material
  }
  const treeShadowMaterial = shadowMaterialOf(TREE_SHADOW_COLOR, TREE_SHADOW_OPACITY)
  // 石色走游戏同款 vertexColors；淡入只挂 opacityNode，不碰颜色管线
  const rockMaterial: MeshBasicMaterial | MeshBasicNodeMaterial = propMaterialOf(
    reveal === undefined
      ? new MeshBasicMaterial({ vertexColors: true, side: DoubleSide })
      : new MeshBasicMaterial({ vertexColors: true, side: DoubleSide, transparent: true }),
  )
  if (reveal !== undefined) {
    const fading = rockMaterial as unknown as MeshBasicNodeMaterial
    fading.opacityNode = reveal.alpha()
    fading.forceSinglePass = true
  }
  const rockShadowMaterial = shadowMaterialOf(ROCK_SHADOW_COLOR, ROCK_SHADOW_OPACITY)
  const depositShadowMaterial = shadowMaterialOf(DEPOSIT_SHADOW_COLOR, DEPOSIT_SHADOW_OPACITY)

  /**
   * 这一场景里所有要换季的树：整片林子一份，每座营地边的那几棵各一份。
   * 树色烘在顶点色里，换季只重算「后」那一份，淡过去交给 `seasonBlend`。
   */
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
    return {
      batch,
      body: new Mesh(batch.geometry, treeMaterial),
      shadow: new Mesh(shadows, treeShadowMaterial),
    }
  }

  const drawYardTrees = (trees: readonly TreeItem[]): YardTrees => {
    const { batch, body, shadow } = treeMeshesOf(trees)
    scene.add(body, shadow)
    treeBatches.push(batch)
    return { batch, body, shadow }
  }

  const dropYardTrees = (yard: YardTrees): void => {
    scene.remove(yard.body, yard.shadow)
    yard.body.geometry.dispose()
    yard.shadow.geometry.dispose()
    const at = treeBatches.indexOf(yard.batch)
    if (at >= 0) treeBatches.splice(at, 1)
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
    const { batch, body, shadow } = treeMeshesOf(trees)
    scene.add(body)
    scene.add(shadow)
    worldTreeMeshes.push(body, shadow)
    treeBatches.push(batch)
    worldTreeBatch = batch
  }

  setTrees(props.trees)

  /** 世界的整片石头单独记一组：采完一格整批重画，旧几何在这儿放掉 */
  const worldRockMeshes: Mesh[] = []
  /** 当前这片石头 / 矿点：雪量变了重上色还要按它们重画 */
  let currentRocks: readonly RockPlacement[] = []
  let currentDeposits: readonly DepositPlacement[] = []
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
    const shadowMesh = new Mesh(shadow, rockShadowMaterial)
    scene.add(bodyMesh)
    scene.add(shadowMesh)
    worldRockMeshes.push(bodyMesh, shadowMesh)
  }

  setRocks(props.rocks)

  const worldDepositMeshes: Mesh[] = []
  const clearWorldDeposits = (): void => {
    for (const mesh of worldDepositMeshes) {
      scene.remove(mesh)
      mesh.geometry.dispose()
    }
    worldDepositMeshes.length = 0
  }
  const setDeposits = (deposits: readonly DepositPlacement[]): void => {
    currentDeposits = deposits
    clearWorldDeposits()
    if (deposits.length === 0) return
    const positions: number[] = []
    const colors: number[] = []
    const shadows: number[] = []
    for (const deposit of deposits) {
      pushDeposit(
        positions,
        colors,
        deposit,
        deposit.kind === 'iron-ore' ? snowOf('iron', deposit) : 0,
      )
      pushDepositShadow(shadows, deposit, SHADOW_LAYER_Y)
    }
    const body = new BufferGeometry().setAttribute(
      'position',
      new Float32BufferAttribute(positions, 3),
    )
    body.setAttribute('color', new Float32BufferAttribute(colors, 3))
    const shadow = new BufferGeometry().setAttribute(
      'position',
      new Float32BufferAttribute(shadows, 3),
    )
    reveal?.attach(body)
    reveal?.attach(shadow)
    const bodyMesh = new Mesh(body, rockMaterial)
    const shadowMesh = new Mesh(shadow, depositShadowMaterial)
    scene.add(bodyMesh)
    scene.add(shadowMesh)
    worldDepositMeshes.push(bodyMesh, shadowMesh)
  }

  setDeposits(props.deposits ?? [])

  /** 雪量变了重上色：树批量重算顶点色，石 / 矿整批重画；布局与 draw call 都不变 */
  const recolorSnow = (): void => {
    for (const batch of treeBatches) {
      batch.colors.array.set(
        collectTreeColors(stampTrees(batch.items), TREE_SEASON_COLORS[season()]),
      )
      batch.colors.needsUpdate = true
    }
    setRocks(currentRocks)
    setDeposits(currentDeposits)
  }

  return {
    drawYardTrees,
    dropYardTrees,
    setTrees,
    setRocks,
    setDeposits,
    recolorSnow,
    treeBatches,
    treeShadowMaterial,
    rockMaterial,
    rockShadowMaterial,
    dispose(): void {
      clearWorldTrees()
      clearWorldRocks()
      clearWorldDeposits()
      for (const material of propMaterials) material.dispose()
    },
  }
}
