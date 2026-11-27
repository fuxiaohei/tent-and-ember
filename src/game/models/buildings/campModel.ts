/**
 * 基础营地：彩绘锥形帐篷、两段矮木栏、火堆（火焰 + 地面光池）、一杆会飘的旗与一根图腾柱。
 *
 * 比例按一格地（`HEX_SIZE = 1`）算：两段木栏贴着格边（半径 0.78），
 * 帐篷居中偏后、图腾柱在正右、火堆在正前、旗杆在左前，
 * 四个方位角看过去每件都分得开。
 *
 * 三角形都花在五件主体上 —— 帐篷（十二面锥 + 三道彩绘腰带 + 一圈垂下的裙边 +
 * 六根支杆 + 挂饰）、木栏（两段共八根带帽的桩 + 双横杆）、火堆（八块围石 + 六根柴）、
 * 旗（八段旗面 + 杆顶尖帽）、图腾柱（短桩 + 一副带角的兽骨 + 一圈压脚石）。
 * 栏内那三棵幼树不在这里：它们是树，画法与地图的林子同一套，由场景自己挂
 * （数据在 `campStyle.ts` 的 `SAPLINGS`）。
 *
 * 与树 / 石头同一套做法：明暗按三角形法线做一次假光照烘进顶点色，不依赖灯光。
 * 整座营地拆成六份几何 —— 本体、阴影、旗面、火焰、地面光池、门洞暖光：
 * 本体与阴影是静态的；旗面靠 `flagFlex` 属性逐段摆动（见 `flagMaterial.ts`）；
 * 火焰是独立的锥体、由展示格按时间缩放跳动；光池是加色混合的地面亮斑；
 * 门洞暖光白天不点、夜里才是帐里那盏灯。
 *
 * 全部只产出 `BufferGeometry`，不含材质与场景。
 */
import { BufferGeometry, Color, Float32BufferAttribute } from 'three/webgpu'
import type { FinishedBuilding } from '@src/game/models/types'
import { quadSide, tri } from '@src/game/models/kit/light'
import { BASE_Y, GLOW_TINT, GLOW_Y, PATCH_Y, PALETTE } from '@src/game/models/kit/palette'
import {
  pushBeam,
  pushCone,
  pushDisc,
  pushLog,
  pushPebble,
  pushStoneFoot,
} from '@src/game/models/kit/primitives'
import { pushFence } from '@src/game/models/kit/fence'
import { pushSoftShadow } from '@src/game/models/kit/shadow'
import {
  TAU,
  buildingGeometryOf,
  polarPoint,
  wobble,
  type Vec3,
} from '@src/game/models/kit/geometry'
import { FIRE, FENCE, FLAGPOLE, SAPLINGS, TENT, TOTEM } from '@src/game/models/buildings/campStyle'
import { buildFlagGeometry, pushFlagpoleBase, pushFlagpoleCap } from '@src/game/models/parts/flagModel'
import { pushTent, pushTentGlow, tentSwayRanges } from '@src/game/models/parts/tentModel'
import { pushTotem } from '@src/game/models/parts/totemModel'

const C = PALETTE

/**
 * 火堆的地面与围石：一圈泥地 + 八块六边围石。
 * 两种状态共用 —— 石头搬好了就已经在圈上，区别只在点没点。
 * 位置由调用方给。
 */
export function pushFireRing(positions: number[], colors: number[], fire: CampFireSpot): void {
  pushDisc(positions, colors, fire.x, fire.z, 0.24, 12, PATCH_Y, C.dirt, 1, 2)
  for (let index = 0; index < 8; index++) {
    const angle = (index / 8) * TAU + 0.2
    const size = 0.04 + wobble(index, 17) * 0.014
    const [x, , z] = polarPoint(fire.x, fire.z, 0.176, angle, 0)
    pushPebble(
      positions,
      colors,
      x,
      z,
      size,
      size * 0.9,
      index % 3 === 0 ? C.stoneDark : C.stone,
      PATCH_Y + 0.002,
    )
  }
}

/** 营地脚下的一片软阴影：帐篷、旗杆、图腾柱各一块圆盘（两种状态共用） */
export function pushCampShadow(positions: number[]): void {
  pushSoftShadow(positions, [
    { x: TENT.x, z: TENT.z, radius: 1 },
    { x: FLAGPOLE.x, z: FLAGPOLE.z, radius: 0.3 },
    { x: TOTEM.x, z: TOTEM.z, radius: 0.34 },
  ])
}

/** 火堆的静态部分：泥地、灰烬、八块围石、六根搭成小锥的木柴、几块烧黑的炭 */
export function pushFireplace(positions: number[], colors: number[], fire: CampFireSpot): void {
  pushFireRing(positions, colors, fire)
  pushDisc(positions, colors, fire.x, fire.z, 0.16, 10, PATCH_Y + 0.001, C.ash, 1, 4)
  for (let index = 0; index < 6; index++) {
    const angle = (index / 6) * TAU + 0.5
    const radius = 0.13 + wobble(index, 19) * 0.03
    pushBeam(
      positions,
      colors,
      [fire.x + Math.cos(angle) * radius, BASE_Y * 0.7, fire.z + Math.sin(angle) * radius],
      [fire.x + Math.cos(angle) * 0.02, fire.baseY + 0.02 + wobble(index, 23) * 0.03, fire.z + Math.sin(angle) * 0.02],
      0.024,
      index % 2 === 0 ? C.wood : C.bark,
      6,
      C.endGrain,
    )
  }
  for (let index = 0; index < 2; index++) {
    const angle = (index / 2) * TAU + 1.1
    pushPebble(
      positions,
      colors,
      fire.x + Math.cos(angle) * 0.07,
      fire.z + Math.sin(angle) * 0.07,
      0.022,
      0.016,
      C.door,
      PATCH_Y + 0.004,
    )
  }
}

/**
 * 还没点着的火堆：石头围好了、柴平码在圈里（交叉两层），没有灰烬也没有炭。
 * 位置由调用方给。
 */
export function pushFireplaceUnlit(positions: number[], colors: number[], fire: CampFireSpot): void {
  pushFireRing(positions, colors, fire)
  for (let index = 0; index < 6; index++) {
    const layer = index % 2
    const along = (index < 3 ? -1 : 1) * 0.05
    const radius = 0.06 + layer * 0.05
    const angle = 0.4 + layer * 1.1
    pushBeam(
      positions,
      colors,
      [fire.x + Math.cos(angle) * radius + along, BASE_Y * 0.7 + layer * 0.03, fire.z + Math.sin(angle) * radius],
      [fire.x - Math.cos(angle) * radius + along, BASE_Y * 0.8 + layer * 0.03, fire.z - Math.sin(angle) * radius],
      0.024,
      index % 2 === 0 ? C.wood : C.bark,
      6,
      C.endGrain,
    )
  }
}

/**
 * 火堆边备的一小垛柴：三根劈好的短柴码在火堆左前，底下垫两块压石的边角。
 * 柴与火同色系、不带年轮芯 —— 是等着烧的，不是要卖的木料。
 */
export function pushFirewood(positions: number[], colors: number[]): void {
  const y = BASE_Y + 0.024
  const logs: readonly (readonly [number, number, number, number])[] = [
    [-0.3, 0.58, -0.12, 0],
    [-0.29, 0.62, -0.11, 0],
    [-0.285, 0.6, -0.115, 0.036],
  ]
  logs.forEach(([fx, fz, tx, lift], index) => {
    pushLog(
      positions,
      colors,
      [fx, y + lift, fz],
      [tx, y + lift, fz],
      0.022,
      7,
      index % 2 === 0 ? C.bark : C.wood,
      false,
    )
  })
  pushPebble(positions, colors, -0.34, 0.66, 0.032, 0.026, C.stone, PATCH_Y + 0.002)
  pushPebble(positions, colors, -0.07, 0.67, 0.026, 0.022, C.stoneDark, PATCH_Y + 0.002)
}

/**
 * 火焰：三簇锥体（外焰 + 内焰 + 两簇偏心的火舌），下窄中鼓上尖。
 * 颜色直接写满、不烘明暗 —— 火是自发光，锥体背面也不会翻出一圈暗红边。
 * 坐标以火苗根部为原点 —— 展示格把它摆在火堆位置上，缩放跳动都从根部起。
 */
export function pushFlame(positions: number[], colors: number[]): void {
  const sides = 5
  const cone = (cx: number, cz: number, radius: number, height: number, base: Color): void => {
    const belly = height * 0.28
    const at = (r: number, y: number, index: number): Vec3 => {
      const angle = (index / sides) * TAU
      return [cx + Math.cos(angle) * r, y, cz + Math.sin(angle) * r]
    }
    const apex: Vec3 = [cx, height, cz]
    for (let index = 0; index < sides; index++) {
      quadSide(
        positions,
        colors,
        at(radius * 0.66, 0, index),
        at(radius * 0.66, 0, index + 1),
        at(radius * 1.12, belly, index + 1),
        at(radius * 1.12, belly, index),
        base,
        1.02,
        [Math.cos((index / sides) * TAU), 0.8, Math.sin((index / sides) * TAU)],
        true,
      )
      tri(
        positions,
        colors,
        apex,
        at(radius * 1.12, belly, index),
        at(radius * 1.12, belly, index + 1),
        base,
        1.06,
        [0, 1, 0],
        true,
      )
    }
  }
  cone(0, 0, 0.09, 0.28, C.flame)
  cone(0, 0, 0.05, 0.19, C.flameLight)
  cone(0.05, 0.036, 0.04, 0.15, C.flameLight)
  cone(-0.045, -0.03, 0.036, 0.13, C.flameLight)
}

/**
 * 地面光池：一圈圈圆盘，颜色不变、透明度按半径衰减 —— 加色混合后就是
 * 「地上被火照亮的一片」。衰减指数越大，亮斑越集中在火心。
 */
export function pushGlow(
  positions: number[],
  colors: number[],
  cx: number,
  cz: number,
  radius: number,
  y: number,
): void {
  const rings = [0, 0.28, 0.55, 0.8, 1] as const
  const segments = 12
  const vertex = (ring: number, segment: number): Vec3 => {
    const r = rings[ring]!
    const angle = (segment / segments) * TAU
    return [cx + Math.cos(angle) * r * radius, y, cz + Math.sin(angle) * r * radius]
  }
  const pushVertex = (ring: number, segment: number): void => {
    const point = vertex(ring, segment)
    const falloff = (1 - rings[ring]!) ** 2.6
    positions.push(point[0], point[1], point[2])
    // 颜色保持满亮，第四位是透明度：加色混合按透明度衰减，
    // 边缘渐隐，透明画布上也不会留下一圈黑边
    colors.push(GLOW_TINT.r, GLOW_TINT.g, GLOW_TINT.b, falloff)
  }
  for (let ring = 0; ring < rings.length - 1; ring++) {
    for (let segment = 0; segment < segments; segment++) {
      pushVertex(ring, segment)
      pushVertex(ring + 1, segment)
      pushVertex(ring + 1, segment + 1)
      if (ring === 0) continue
      pushVertex(ring, segment)
      pushVertex(ring + 1, segment + 1)
      pushVertex(ring, segment + 1)
    }
  }
}

/** 火堆位置：火焰与光晕从这儿长出来 */
export interface CampFireSpot {
  readonly x: number
  readonly z: number
  /** 火苗根部高度（相对地面） */
  readonly baseY: number
}

/** 建一座基础营地：位置都以格心为原点 */
export function buildCampGeometry(): FinishedBuilding {
  const bodyPositions: number[] = []
  const bodyColors: number[] = []
  const tentSway = pushTent(bodyPositions, bodyColors, TENT, 'living')
  pushFence(bodyPositions, bodyColors, FENCE)
  pushFireplace(bodyPositions, bodyColors, FIRE)
  pushFirewood(bodyPositions, bodyColors)
  pushFlagpoleBase(bodyPositions, bodyColors, FLAGPOLE)
  pushFlagpoleCap(bodyPositions, bodyColors, FLAGPOLE)
  // 图腾柱排在帐篷之后：风摆的顶点区间是按「帐篷那一段」记的，别插到它前面
  pushTotem(bodyPositions, bodyColors, TOTEM)

  const flag = buildFlagGeometry(FLAGPOLE)

  const flamePositions: number[] = []
  const flameColors: number[] = []
  pushFlame(flamePositions, flameColors)

  const glowPositions: number[] = []
  const glowColors: number[] = []
  pushGlow(glowPositions, glowColors, FIRE.x, FIRE.z, 0.6, GLOW_Y)

  const doorGlowPositions: number[] = []
  const doorGlowColors: number[] = []
  pushTentGlow(doorGlowPositions, doorGlowColors, TENT, tentSway, { floorY: GLOW_Y })

  const shadowPositions: number[] = []
  pushCampShadow(shadowPositions)

  return {
    parts: {
      body: buildingGeometryOf(bodyPositions, bodyColors, 'camp-body', [
        ...tentSwayRanges(tentSway, TENT),
      ]),
      shadow: buildingGeometryOf(shadowPositions, [], 'camp-shadow'),
      doorGlow: buildingGeometryOf(doorGlowPositions, doorGlowColors, 'camp-door-glow'),
      flame: buildingGeometryOf(flamePositions, flameColors, 'camp-flame'),
      flameAt: { x: FIRE.x, y: FIRE.baseY, z: FIRE.z },
      glow: buildingGeometryOf(glowPositions, glowColors, 'camp-glow'),
    },
    flags: [flag],
    trees: SAPLINGS,
  }
}
