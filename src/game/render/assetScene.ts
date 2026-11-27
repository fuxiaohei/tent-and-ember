/**
 * 素材页的单个展示格：一格样张 + 一个固定方位角，四个格子拼成四宫格。
 *
 * 取景与地图同一套相机（35° 俯角、正交），方位角由调用方给 —— 四宫格用
 * 45° / 135° / 225° / 315°，同屏看到同一件素材的四个面。
 *
 * 一个格子一个渲染器：格子各自是独立卡片，放大某格时其余三格直接 `display: none`。
 * 画地面元素（树林 / 石滩）与建筑（基础营地）；船、居民不在这张页面。
 * 页面可以切白天 / 夜晚：底色、顶点色冷调与火光强度一起换；可以换季节：
 * 地面与树色按当季重建几何（颜色烘在顶点色里），昼夜色偏仍叠在最上面。
 */
import {
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshBasicNodeMaterial,
  type Material,
  OrthographicCamera,
  Scene,
  Sprite,
  Vector3,
  WebGPURenderer,
} from 'three/webgpu'
import { attribute, mix, uniform } from 'three/tsl'
import { HEX_CORNERS, HEX_SIZE } from '@src/game/core/hex/coords'
import type { SiteStage } from '@src/game/core/construction'
import { HEX_FILL_VERTICES, buildFillPositions } from '@src/game/core/hex/grid'
import type { AssetSpecimen } from '@src/game/core/hex/specimens'
import { TREE_SCALE_MAX, TREE_SPREAD } from '@src/game/core/hex/trees'
import {
  DEFAULT_SEASON,
  SEASON_FADE_SECONDS,
  type SeasonKind,
} from '@src/game/core/season'
import { DEFAULT_ELEVATION } from '@src/game/render/cameraRig'
import {
  FIRE_FLAME_TINT,
  FIRE_GLOW,
  FIRE_HALO_SIZE,
  campFlicker,
  createBuildingMaterials,
  createFireHaloMaterial,
  mountBuildingParts,
} from '@src/game/render/buildingMount'
import { buildCampGeometry } from '@src/game/render/campModel'
import { buildCampSiteGeometry } from '@src/game/render/campSiteModel'
import { buildFoundationGeometry } from '@src/game/render/foundationModel'
import { createFlagMaterial } from '@src/game/render/flagMaterial'
import { LINE_LAYER_Y, SHADOW_LAYER_Y } from '@src/game/render/layers'
import {
  ROCK_SHADOW_COLOR,
  ROCK_SHADOW_OPACITY,
  pushRock,
  pushRockShadow,
} from '@src/game/render/rockModel'
import { createShadowMaterial } from '@src/game/render/shadow'
import { colorOf } from '@src/game/render/terrainPalette'
import {
  createSceneTint,
  createSeasonBlend,
  createTreeMaterial,
} from '@src/game/render/treeMaterial'
import { TREE_SEASON_COLORS } from '@src/game/render/treeSeasons'
import {
  TREE_SHADOW_COLOR,
  TREE_SHADOW_OPACITY,
  TREE_TOP_Y,
  collectTreeColors,
  createTreeSway,
  pushTree,
  pushTreeShadow,
  pushTreeSway,
  withTreeProtocol,
} from '@src/game/render/treeModel'

/** 四宫格的方位角（度）：相邻两格差 90°，同屏就是四个面 */
export const PANEL_AZIMUTHS = [45, 135, 225, 315] as const

/** 任意方位角下，一格在屏幕上的最大半宽 = 外接圆半径（转起来也不会被裁） */
const CONTENT_HALF_WIDTH = HEX_SIZE + 0.15
/** 树冠顶端：树模型高度 × 最大缩放；素材页取景的上边缘按它算 */
const TREE_TOP = TREE_TOP_Y * TREE_SCALE_MAX
/** 上下留白：树顶之上、格子前沿之下各留一点，别贴着格子边 */
const VERTICAL_MARGIN = 0.2
/** 单格描边 */
const OUTLINE_COLOR = '#c5c0b6'
/** 夜空：底色、顶点色冷调与描边；白天用纯白与透明清屏 */
const NIGHT_SKY = 0x1b2433
const NIGHT_TINT = new Color('#aeb4c5')
const NIGHT_OUTLINE = '#46506a'
const DAY_TINT = new Color('#ffffff')
const DAY_FLAME = new Color('#ffffff')

export interface AssetPanelOptions {
  /** 这个格子的方位角（度） */
  azimuth: number
  /** 这一格画了多少三角形（换样张时变一次，不是每帧都报） */
  onTrianglesChange?: (triangles: number) => void
}

export interface AssetPanelHandle {
  /** 换一件样张（重建这一格的几何，材质与时钟不动） */
  setSpecimen(specimen: AssetSpecimen): void
  /** 切白天 / 夜晚（底色、色偏与火光强度一起换） */
  setNight(isNight: boolean): void
  /** 换季节（地面与树色重建） */
  setSeason(season: SeasonKind): void
  /** 换建造阶段（只对建筑样张有意义：地基 / 建造中 / 建成） */
  setStage(stage: SiteStage): void
  /** 推进树摆 / 旗面 / 火焰，单位是现实秒；每帧由页面喂进来 */
  advance(realSeconds: number): void
  /** 释放渲染器、几何与观察者 */
  dispose(): void
}

/** 一格的外框：六边形六条边，闭合成圈 */
function hexOutlinePositions(y: number): number[] {
  const positions: number[] = []
  for (let corner = 0; corner < 6; corner++) {
    const a = HEX_CORNERS[corner]!
    const b = HEX_CORNERS[(corner + 1) % 6]!
    positions.push(a.x, y, a.z, b.x, y, b.z)
  }
  return positions
}

/**
 * 取景：横向按六边形外接圆（转到哪个方位角都装得下），纵向按「格子进深 + 树顶」。
 *
 * 地面在一格里前后各占 1 个单位，35° 俯角下投影压扁到 sin(e) 倍，
 * 内容重心不在格心上（树往上长），把相机目标点沿「相机上方」挪半个差值。
 */
function frame(camera: OrthographicCamera, width: number, height: number, azimuth: number): void {
  const above =
    TREE_TOP * Math.cos(DEFAULT_ELEVATION) +
    TREE_SPREAD * Math.sin(DEFAULT_ELEVATION) +
    VERTICAL_MARGIN
  const below = HEX_SIZE * Math.sin(DEFAULT_ELEVATION) + VERTICAL_MARGIN
  const pixelsPerUnit = Math.min(
    width / (CONTENT_HALF_WIDTH * 2),
    height / (above + below),
  )
  const halfWidth = width / pixelsPerUnit / 2
  const halfHeight = height / pixelsPerUnit / 2
  camera.left = -halfWidth
  camera.right = halfWidth
  camera.top = halfHeight
  camera.bottom = -halfHeight
  camera.updateProjectionMatrix()

  const radians = (azimuth * Math.PI) / 180
  const direction = new Vector3(
    Math.cos(DEFAULT_ELEVATION) * Math.sin(radians),
    Math.sin(DEFAULT_ELEVATION),
    Math.cos(DEFAULT_ELEVATION) * Math.cos(radians),
  )
  const cameraUp = new Vector3(
    -Math.sin(DEFAULT_ELEVATION) * Math.sin(radians),
    Math.cos(DEFAULT_ELEVATION),
    -Math.sin(DEFAULT_ELEVATION) * Math.cos(radians),
  )
  const target = cameraUp.multiplyScalar((above - below) / 2)
  camera.position.copy(target).addScaledVector(direction, 40)
  camera.lookAt(target)
}

/** 建一个展示格：一个渲染器、一套素材几何，换样张时只重建几何 */
export async function createAssetPanel(
  container: HTMLElement,
  options: AssetPanelOptions,
): Promise<AssetPanelHandle> {
  const renderer = new WebGPURenderer({ antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  // 卡片底色由 CSS 给，画布透明清屏
  renderer.setClearColor(0x000000, 0)
  // 绘制量由我们自己按帧清，渲染后立刻读
  renderer.info.autoReset = false
  await renderer.init()
  container.appendChild(renderer.domElement)

  const scene = new Scene()
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 200)

  const materials: Material[] = []
  const materialOf = <T extends Material>(material: T): T => {
    materials.push(material)
    return material
  }

  const time = uniform(0)
  const sceneTint = createSceneTint()
  const seasonBlend = createSeasonBlend()
  const treeMaterial = materialOf(createTreeMaterial(time, sceneTint, seasonBlend))
  const treeShadowMaterial = materialOf(
    createShadowMaterial(TREE_SHADOW_COLOR, TREE_SHADOW_OPACITY),
  )
  const rockMaterial = materialOf(new MeshBasicMaterial({ vertexColors: true, side: DoubleSide }))
  const rockShadowMaterial = materialOf(
    createShadowMaterial(ROCK_SHADOW_COLOR, ROCK_SHADOW_OPACITY),
  )
  const outlineMaterial = materialOf(new LineBasicMaterial({ color: OUTLINE_COLOR }))
  // 地面顶点色也要吃昼夜色偏：`colorNode` 里乘 `sceneTint`，不再给材质设 color
  const fillMaterial = materialOf(new MeshBasicNodeMaterial({ side: DoubleSide }))
  fillMaterial.colorNode = mix(
    attribute('color', 'vec3'),
    attribute('colorNext', 'vec3'),
    seasonBlend,
  ).mul(sceneTint)
  // 建筑：本体 / 阴影 / 门洞暖光 / 火苗 / 光池，与旗面、光晕同一个时钟
  const buildingMaterials = createBuildingMaterials(time, sceneTint)
  for (const material of [
    buildingMaterials.body,
    buildingMaterials.shadow,
    buildingMaterials.doorGlow,
    buildingMaterials.flame,
    buildingMaterials.pool,
  ]) {
    materialOf(material)
  }
  const flagMaterial = materialOf(createFlagMaterial(time, sceneTint))
  const campHaloMaterial = materialOf(createFireHaloMaterial())

  /** 当前这一格的几何：换样张时整组丢掉 */
  let content: Group | null = null
  let geometries: BufferGeometry[] = []
  /** 树林要推树摆、营地要推火焰；纯石滩不用 */
  let animates = false
  /** 白天 / 夜晚；夜里火光更亮，环境整体压暗 */
  let night = false
  /** 当前季节：地面与树色烘进顶点色，换季按 `seasonBlend` 淡过去 */
  let season: SeasonKind = DEFAULT_SEASON
  /** 当前建造阶段：只对建筑样张有意义 */
  let stage: SiteStage = 'finished'
  let fading = false
  /** 当前样张：换季要按它重算颜色 */
  let currentSpecimen: AssetSpecimen | null = null
  /** 换色用的两份顶点色：淡完把「后」落成「前」 */
  let fillColorAttribute: Float32BufferAttribute | null = null
  let fillColorNextAttribute: Float32BufferAttribute | null = null
  let treeColorAttribute: Float32BufferAttribute | null = null
  let treeColorNextAttribute: Float32BufferAttribute | null = null
  /** 营地的活光源：火焰、光晕与地面光池一起跳 */
  let campView: {
    readonly flame: Mesh
    readonly halo: Sprite
    readonly glowMaterial: MeshBasicMaterial
  } | null = null

  const geometryOf = (positions: number[]): BufferGeometry => {
    const geometry = new BufferGeometry().setAttribute(
      'position',
      new Float32BufferAttribute(positions, 3),
    )
    geometries.push(geometry)
    return geometry
  }

  /** 营地模型建好的几何也登记进来，换样张时一起释放 */
  const adopt = <T extends BufferGeometry>(geometry: T): T => {
    geometries.push(geometry)
    return geometry
  }

  /** 一格地面的顶点色：整格同色，18 个顶点写满 */
  const fillColorsOf = (specimen: AssetSpecimen, target: SeasonKind): number[] => {
    const colors: number[] = []
    const [r, g, b] = colorOf(specimen.terrain, 0, 0, 0, target)
    for (let vertex = 0; vertex < HEX_FILL_VERTICES; vertex++) colors.push(r, g, b)
    return colors
  }

  const clearContent = (): void => {
    campView = null
    fillColorAttribute = null
    fillColorNextAttribute = null
    treeColorAttribute = null
    treeColorNextAttribute = null
    if (content === null) return
    scene.remove(content)
    for (const geometry of geometries) geometry.dispose()
    geometries = []
    content = null
    animates = false
  }

  const buildContent = (specimen: AssetSpecimen): void => {
    const group = new Group()
    content = group
    scene.add(group)
    animates = specimen.kind === 'ground' && specimen.trees.length > 0

    // 地面：一格的顶点色就是它自己的地形色；样张固定取第 0 格的花样
    const fill = geometryOf(buildFillPositions([{ col: 0, row: 0 }]))
    const fillColors = fillColorsOf(specimen, season)
    fillColorAttribute = new Float32BufferAttribute(fillColors, 3)
    fillColorNextAttribute = new Float32BufferAttribute(fillColors, 3)
    fill.setAttribute('color', fillColorAttribute)
    fill.setAttribute('colorNext', fillColorNextAttribute)
    group.add(new Mesh(fill, fillMaterial))

    // 描边：与地图的岛内网格线同色
    group.add(new LineSegments(geometryOf(hexOutlinePositions(LINE_LAYER_Y)), outlineMaterial))

    if (specimen.kind === 'building') {
      // 建造中与地基只有本体与阴影：没有火、没有旗、没有门洞暖光
      if (stage !== 'finished') {
        const site = stage === 'construction' ? buildCampSiteGeometry() : buildFoundationGeometry()
        mountBuildingParts(group, site, buildingMaterials, { track: adopt })
        return
      }
      const camp = buildCampGeometry()
      const { fire } = camp
      group.add(new Mesh(adopt(camp.body), buildingMaterials.body))
      group.add(new Mesh(adopt(camp.shadow), buildingMaterials.shadow))
      group.add(new Mesh(adopt(camp.doorGlow), buildingMaterials.doorGlow))

      // 旗面：几何以旗杆为原点，摆到杆位上再按营地的朝向转一下
      const flag = new Mesh(adopt(camp.flag), flagMaterial)
      flag.position.set(camp.flagAnchor.x, 0, camp.flagAnchor.z)
      flag.rotation.y = camp.flagYaw
      group.add(flag)

      // 火焰：坐标以火苗根部为原点，每帧缩放 / 转动；光池与光晕跟着明灭
      const flame = new Mesh(adopt(camp.flame), buildingMaterials.flame)
      flame.position.set(fire.x, fire.baseY, fire.z)
      group.add(flame)
      group.add(new Mesh(adopt(camp.glow), buildingMaterials.pool))
      const halo = new Sprite(campHaloMaterial)
      halo.position.set(fire.x, fire.baseY + 0.16, fire.z)
      group.add(halo)

      campView = { flame, halo, glowMaterial: buildingMaterials.pool }
      animates = true
      return
    }

    if (specimen.trees.length > 0) {
      const positions: number[] = []
      const treeColors: number[] = []
      const shadows: number[] = []
      const sway = createTreeSway()
      for (const tree of specimen.trees) {
        const firstVertex = positions.length / 3
        pushTree(
          positions,
          treeColors,
          tree.x,
          tree.z,
          tree.scale,
          tree.yaw,
          tree.tone,
          tree.bendX,
          tree.bendZ,
          tree.variant,
          TREE_SEASON_COLORS[season],
        )
        pushTreeSway(sway, positions, firstVertex, {
          scale: tree.scale,
          phase: tree.swayPhase,
          amp: tree.swayAmp,
          rate: tree.swayRate,
        })
        pushTreeShadow(shadows, tree.x, tree.z, SHADOW_LAYER_Y, tree.scale)
      }
      const treeGeometry = withTreeProtocol(geometryOf(positions), treeColors, sway)
      treeColorAttribute = treeGeometry.getAttribute('color') as Float32BufferAttribute
      treeColorNextAttribute = treeGeometry.getAttribute('colorNext') as Float32BufferAttribute
      group.add(new Mesh(treeGeometry, treeMaterial))
      group.add(new Mesh(geometryOf(shadows), treeShadowMaterial))
    }

    if (specimen.rocks.length > 0) {
      const positions: number[] = []
      const rockColors: number[] = []
      const shadows: number[] = []
      for (const rock of specimen.rocks) {
        pushRock(positions, rockColors, rock)
        pushRockShadow(shadows, rock.x, rock.z, SHADOW_LAYER_Y, rock.scale)
      }
      const rockGeometry = geometryOf(positions)
      rockGeometry.setAttribute('color', new Float32BufferAttribute(rockColors, 3))
      group.add(new Mesh(rockGeometry, rockMaterial))
      group.add(new Mesh(geometryOf(shadows), rockShadowMaterial))
    }
  }

  /** 营火的明灭：火焰缩放 / 转动、光晕与地面光池一起跳 */
  const animateCamp = (): void => {
    if (campView === null) return
    const seconds = Number(time.value)
    const flicker = campFlicker(seconds)
    campView.flame.scale.set(
      1 + (flicker - 0.5) * 0.14,
      1 + flicker * 0.24,
      1 + (flicker - 0.5) * 0.14,
    )
    campView.flame.rotation.y = seconds * 0.7
    const glow = night ? FIRE_GLOW.night : FIRE_GLOW.day
    campView.halo.scale.setScalar(
      FIRE_HALO_SIZE * (night ? 1.15 : 1) * (0.94 + flicker * 0.12),
    )
    campHaloMaterial.opacity = glow.halo + flicker * (night ? 0.3 : 0.16)
    buildingMaterials.doorGlow.opacity = night ? 0.52 + flicker * 0.1 : 0
    campView.glowMaterial.opacity = glow.pool + flicker * (night ? 0.2 : 0.3)
  }

  /** 切昼夜：底色、描边与所有顶点色的冷调一起换，火光反而更亮 */
  const applyNight = (isNight: boolean): void => {
    night = isNight
    renderer.setClearColor(isNight ? NIGHT_SKY : 0x000000, isNight ? 1 : 0)
    sceneTint.value.copy(isNight ? NIGHT_TINT : DAY_TINT)
    rockMaterial.color.copy(isNight ? NIGHT_TINT : DAY_TINT)
    outlineMaterial.color.set(isNight ? NIGHT_OUTLINE : OUTLINE_COLOR)
    buildingMaterials.flame.color.copy(isNight ? FIRE_FLAME_TINT : DAY_FLAME)
    buildingMaterials.doorGlow.opacity = isNight ? 0.52 : 0
    animateCamp()
    render()
  }

  /** 上一帧报给外面的三角形数：树摆每帧都渲染，数值不变就不再回调 */
  let reportedTriangles = -1
  const render = (): void => {
    renderer.info.reset()
    renderer.render(scene, camera)
    const triangles = renderer.info.render.triangles
    if (triangles === reportedTriangles) return
    reportedTriangles = triangles
    options.onTrianglesChange?.(triangles)
  }

  /** 换样张走这里：几何整组重建，材质与时钟不动 */
  const rebuild = (specimen: AssetSpecimen): void => {
    clearContent()
    buildContent(specimen)
    animateCamp()
    render()
  }

  /** 把当前显示的颜色落成新起点：过渡走完或中途换季都走这里 */
  const settleSeasonFade = (): void => {
    if (!fading) return
    const t = seasonBlend.value
    for (const [now, next] of [
      [fillColorAttribute, fillColorNextAttribute],
      [treeColorAttribute, treeColorNextAttribute],
    ] as const) {
      if (now === null || next === null) continue
      for (let index = 0; index < now.array.length; index++) {
        now.array[index] += (next.array[index]! - now.array[index]!) * t
      }
      now.needsUpdate = true
    }
    fading = false
    seasonBlend.value = 0
  }

  /** 换季：只重算「换之后」的顶点色，颜色按 `seasonBlend` 淡过去 */
  const startSeasonFade = (next: SeasonKind): void => {
    settleSeasonFade()
    if (currentSpecimen === null) return
    season = next
    fading = true
    seasonBlend.value = 0
    if (fillColorNextAttribute !== null) {
      fillColorNextAttribute.array.set(fillColorsOf(currentSpecimen, next))
      fillColorNextAttribute.needsUpdate = true
    }
    if (treeColorNextAttribute !== null && currentSpecimen.kind === 'ground') {
      treeColorNextAttribute.array.set(
        collectTreeColors(currentSpecimen.trees, TREE_SEASON_COLORS[next]),
      )
      treeColorNextAttribute.needsUpdate = true
    }
    render()
  }

  const resize = (): void => {
    const width = container.clientWidth
    const height = container.clientHeight
    // 被放大挤走的格子（display: none）没有尺寸：留着上一帧画面，等它回来再重画
    if (width === 0 || height === 0) return
    renderer.setSize(width, height, false)
    frame(camera, width, height, options.azimuth)
    render()
  }
  resize()

  const observer = new ResizeObserver(resize)
  observer.observe(container)

  return {
    setSpecimen(specimen: AssetSpecimen): void {
      currentSpecimen = specimen
      fading = false
      seasonBlend.value = 0
      rebuild(specimen)
    },
    setNight(isNight: boolean): void {
      if (isNight === night) return
      applyNight(isNight)
    },
    setSeason(next: SeasonKind): void {
      if (next === season && !fading) return
      startSeasonFade(next)
    },
    setStage(next: SiteStage): void {
      if (next === stage) return
      stage = next
      if (currentSpecimen === null || currentSpecimen.kind !== 'building') return
      // 重建的几何已经按当前季节上色：淡到一半就换阶段会跳色，停在这里
      fading = false
      seasonBlend.value = 0
      rebuild(currentSpecimen)
    },
    advance(realSeconds: number): void {
      if (!(realSeconds > 0)) return
      let seasonActive = false
      if (fading) {
        seasonBlend.value = Math.min(1, seasonBlend.value + realSeconds / SEASON_FADE_SECONDS)
        seasonActive = true
        if (seasonBlend.value >= 1) settleSeasonFade()
      }
      if (!animates && !seasonActive) return
      if (animates) time.value += realSeconds
      animateCamp()
      render()
    },
    dispose(): void {
      observer.disconnect()
      clearContent()
      campHaloMaterial.map?.dispose()
      renderer.dispose()
      renderer.domElement.remove()
      for (const material of materials) material.dispose()
    },
  }
}
