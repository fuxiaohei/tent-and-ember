/**
 * 构件样张表：素材页「构件」一栏每一件小件的画法 —— 帐篷八档与工地、旗杆、图腾柱、
 * 火塘三态、吊锅、行囊、路标桩、木栏、锯木架、木料堆、木桶、鱼与烟柱。
 *
 * 这些件散在各座建筑里干活（画法在 `parts/` 与各建筑的模型里），这里只是把它们
 * 单独摆到一格草地上展示：比例与配色取各自的代表建筑，位置都挪到格心、门朝 +z。
 * 每件交一份 `FinishedBuilding`（旗照飘、火照烧、烟照冒），没有工地阶段 ——
 * 「工地态」本身就是独立的构件（如 `tent-site`）。
 */
import type { FinishedBuilding } from '@src/game/models/types'
import { Color } from 'three/webgpu'
import { BASE_Y, GLOW_Y } from '@src/game/models/kit/palette'
import { buildingGeometryOf } from '@src/game/models/kit/geometry'
import { pushBarrel } from '@src/game/models/kit/primitives'
import { pushFence, pushFenceSite } from '@src/game/models/kit/fence'
import { pushSoftShadow } from '@src/game/models/kit/shadow'
import { pushFlame, pushGlow, flameGeometryOf } from '@src/game/models/parts/fire'
import { pushFish } from '@src/game/models/parts/fishModel'
import {
  buildFlagGeometry,
  pushFlagpoleBase,
  pushFlagpoleCap,
  pushFlagpoleSite,
} from '@src/game/models/parts/flagModel'
import { buildSmokeColumn } from '@src/game/models/parts/smokeModel'
import { pushSawmill, pushSawmillRough } from '@src/game/models/parts/sawmillModel'
import {
  pushLogStack,
  pushPlankStack,
  pushStump,
} from '@src/game/models/parts/lumberWood'
import {
  pushLogPile,
  pushPicketFence,
  pushSawbuck,
  pushSawbuckRough,
  pushStumpSprout,
  pushTimberCrib,
} from '@src/game/models/parts/woodwork'
import {
  pushTent,
  pushTentCanvas,
  pushTentFrame,
  pushTentGlow,
  pushCanvasRoll,
  tentSwayRanges,
  type TentShape,
  type TentVariant,
} from '@src/game/models/parts/tentModel'
import { tentFabricOf, type TentFabric } from '@src/game/models/parts/tentPalette'
import { pushTotem, pushTotemRough } from '@src/game/models/parts/totemModel'
import type { PartId } from '@src/game/core/hex/specimens'
import {
  pushFireplace,
  pushFireplaceUnlit,
  pushFirewood,
  type CampFireSpot,
} from '@src/game/models/buildings/campModel'
import {
  pushBundles,
  pushSignpost,
  pushSignpostRough,
  pushTripodPot,
} from '@src/game/models/buildings/migrantCampModel'
import {
  CAMP_TENT,
  FENCE,
  FLAGPOLE as CAMP_FLAGPOLE,
  TENT as CAMP_TENT_SHAPE,
  TOTEM as CAMP_TOTEM,
} from '@src/game/models/buildings/campStyle'
import {
  MIGRANT_TENT,
  SIGNPOST,
} from '@src/game/models/buildings/migrantCampStyle'
import {
  RESIDENCE_TENT,
  SMALL_TENT,
  TENT as RESIDENCE_TENT_SHAPE,
} from '@src/game/models/buildings/residenceStyle'
import {
  LUMBER_TENT,
  LOG_STACK,
  SAWMILL,
  TENT as LUMBER_TENT_SHAPE,
} from '@src/game/models/buildings/lumberCampStyle'
import {
  WAREHOUSE_TENT,
  TENT as WAREHOUSE_TENT_SHAPE,
} from '@src/game/models/buildings/warehouseStyle'
import {
  QUARRY_TENT,
  TENT as QUARRY_TENT_SHAPE,
} from '@src/game/models/buildings/quarryStyle'
import {
  FISHERY_TENT,
  TENT as FISHERY_TENT_SHAPE,
} from '@src/game/models/buildings/fisheryStyle'
import {
  PLANTATION_TENT,
  TENT as PLANTATION_TENT_SHAPE,
} from '@src/game/models/buildings/plantationStyle'
import {
  PLANK_STACK,
  STUMPS,
} from '@src/game/models/buildings/sawmillStyle'

type ShadowSpot = { readonly x: number; readonly z: number; readonly radius: number }

/** 火塘的位置：整件摆在格心（`CampFireSpot` 的形状就是火塘画法要的那几个数） */
const FIRE_SPOT: CampFireSpot = { x: 0, z: 0, baseY: 0.06 }

/** 一份软阴影几何 */
function shadowOf(spots: readonly ShadowSpot[]): ReturnType<typeof buildingGeometryOf> {
  const positions: number[] = []
  pushSoftShadow(positions, spots)
  return buildingGeometryOf(positions, [], 'part-shadow')
}

/**
 * 一件不动的小件：本体 + 软阴影两份几何。
 * 火 / 旗 / 烟这些带活件的自己另写。
 */
function piece(id: PartId, draw: (positions: number[], colors: number[]) => void, shadows: readonly ShadowSpot[]): () => FinishedBuilding {
  return () => {
    const positions: number[] = []
    const colors: number[] = []
    draw(positions, colors)
    return {
      parts: {
        body: buildingGeometryOf(positions, colors, `part-${id}-body`),
        shadow: shadowOf(shadows),
      },
      flags: [],
      trees: [],
    }
  }
}

/** 一顶帐篷：帆布锥 + 门洞暖光（夜里亮），吃风摆 */
function tentPiece(
  id: PartId,
  shape: TentShape,
  variant: TentVariant,
  fabric: TentFabric,
): () => FinishedBuilding {
  return () => {
    const positions: number[] = []
    const colors: number[] = []
    const sway = pushTent(positions, colors, shape, variant, fabric)
    const glowPositions: number[] = []
    const glowColors: number[] = []
    pushTentGlow(glowPositions, glowColors, shape, sway, { floorY: GLOW_Y })
    return {
      parts: {
        body: buildingGeometryOf(positions, colors, `part-${id}-body`, tentSwayRanges(sway, shape)),
        shadow: shadowOf([{ x: 0, z: 0, radius: shape.radius * 2.6 }]),
        doorGlow: buildingGeometryOf(glowPositions, glowColors, `part-${id}-door-glow`),
      },
      flags: [],
      trees: [],
    }
  }
}

/** 帐篷工地：骨架 + 半蒙的帆布 + 顶上一卷布（代表档取精致档） */
function tentSitePiece(): FinishedBuilding {
  const positions: number[] = []
  const colors: number[] = []
  pushTentFrame(positions, colors, CAMP_TENT_SHAPE)
  pushTentCanvas(positions, colors, CAMP_TENT_SHAPE, CAMP_TENT)
  pushCanvasRoll(positions, colors, CAMP_TENT_SHAPE, 0.35, CAMP_TENT)
  return {
    parts: {
      body: buildingGeometryOf(positions, colors, 'part-tent-site-body'),
      shadow: shadowOf([{ x: 0, z: 0, radius: 0.94 }]),
    },
    flags: [],
    trees: [],
  }
}

/** 火塘（点着）：泥地、围石、柴与炭 + 火苗 + 地面光池 */
function campfirePiece(): FinishedBuilding {
  const positions: number[] = []
  const colors: number[] = []
  pushFireplace(positions, colors, FIRE_SPOT)
  const flamePositions: number[] = []
  const flameHeights: number[] = []
  const flameCores: number[] = []
  pushFlame(flamePositions, flameHeights, flameCores)
  const glowPositions: number[] = []
  const glowColors: number[] = []
  pushGlow(glowPositions, glowColors, 0, 0, 0.6, GLOW_Y)
  return {
    parts: {
      body: buildingGeometryOf(positions, colors, 'part-campfire-body'),
      shadow: shadowOf([{ x: 0, z: 0, radius: 0.36 }]),
      flame: flameGeometryOf(flamePositions, flameHeights, flameCores, 'part-campfire-flame'),
      flameAt: { x: 0, y: FIRE_SPOT.baseY, z: 0 },
      glow: buildingGeometryOf(glowPositions, glowColors, 'part-campfire-glow'),
    },
    flags: [],
    trees: [],
  }
}

/** 旗杆（建成）：杆身 + 杆脚压石 + 尖帽 + 一面会飘的旗 */
function flagpolePiece(): FinishedBuilding {
  const pole = { ...CAMP_FLAGPOLE, x: 0, z: 0 }
  const positions: number[] = []
  const colors: number[] = []
  pushFlagpoleBase(positions, colors, pole)
  pushFlagpoleCap(positions, colors, pole)
  return {
    parts: {
      body: buildingGeometryOf(positions, colors, 'part-flagpole-body'),
      shadow: shadowOf([{ x: 0, z: 0, radius: 0.3 }]),
    },
    flags: [buildFlagGeometry(pole)],
    trees: [],
  }
}

/**
 * 展出三档的形状与配色：不挂哪座建筑，只在素材页的构件里展出。
 * 高帐瘦高（靛蓝灰）、圆帐矮胖（苔绿）、彩纹帐中庸（暖白 + 赭红腰带）。
 */
const TALL_TENT: TentShape = { x: 0, z: 0, radius: 0.27, height: 1, sides: 12, poles: 6 }
const ROUND_TENT: TentShape = { x: 0, z: 0, radius: 0.42, height: 0.58, sides: 14, poles: 7 }
const PAINTED_TENT: TentShape = { x: 0, z: 0, radius: 0.35, height: 0.82, sides: 12, poles: 6 }

const TALL_FABRIC: TentFabric = tentFabricOf({
  canvas: new Color('#c3ccd4'),
  canvasShade: new Color('#a9b4bf'),
  canvasDeep: new Color('#8b98a5'),
  trim: new Color('#e9edf0'),
  band: new Color('#62798f'),
  rope: new Color('#8a7350'),
  accent: [new Color('#9db0c0'), new Color('#e9edf0')],
})
const ROUND_FABRIC: TentFabric = tentFabricOf({
  canvas: new Color('#bac4a4'),
  canvasShade: new Color('#a3ae8b'),
  canvasDeep: new Color('#87926e'),
  trim: new Color('#dde1cd'),
  band: new Color('#8a7350'),
  rope: new Color('#8a7350'),
  accent: [new Color('#c9cfae'), new Color('#dde1cd')],
})
const PAINTED_FABRIC: TentFabric = tentFabricOf({
  canvas: new Color('#efdcc2'),
  canvasShade: new Color('#dcc3a0'),
  canvasDeep: new Color('#bfa27c'),
  trim: new Color('#f7eeda'),
  band: new Color('#c0553f'),
  rope: new Color('#8a7350'),
  accent: [new Color('#d98f5e'), new Color('#e8c9a0')],
})

/**
 * 构件表：每一件一格草地，位置都在格心。
 * 帐篷各取代表的形状与配色；工地态是独立的件。
 */
export const PARTS: Record<PartId, () => FinishedBuilding> = {
  'tent-living': tentPiece('tent-living', { ...CAMP_TENT_SHAPE, x: 0, z: 0 }, 'living', CAMP_TENT),
  'tent-home': tentPiece('tent-home', { ...RESIDENCE_TENT_SHAPE, x: 0, z: 0 }, 'home', RESIDENCE_TENT),
  'tent-mini': tentPiece('tent-mini', { ...SMALL_TENT, x: 0, z: 0, yaw: 0 }, 'mini', RESIDENCE_TENT),
  'tent-tall': tentPiece('tent-tall', TALL_TENT, 'tall', TALL_FABRIC),
  'tent-round': tentPiece('tent-round', ROUND_TENT, 'round', ROUND_FABRIC),
  'tent-painted': tentPiece('tent-painted', PAINTED_TENT, 'painted', PAINTED_FABRIC),
  'tent-work1': tentPiece('tent-work1', { ...LUMBER_TENT_SHAPE, x: 0, z: 0 }, 'work1', LUMBER_TENT),
  'tent-work2': tentPiece('tent-work2', { ...WAREHOUSE_TENT_SHAPE, x: 0, z: 0 }, 'work2', WAREHOUSE_TENT),
  'tent-work3': tentPiece('tent-work3', { ...QUARRY_TENT_SHAPE, x: 0, z: 0 }, 'work3', QUARRY_TENT),
  'tent-work4': tentPiece('tent-work4', { ...FISHERY_TENT_SHAPE, x: 0, z: 0 }, 'work4', FISHERY_TENT),
  'tent-work5': tentPiece('tent-work5', { ...PLANTATION_TENT_SHAPE, x: 0, z: 0 }, 'work5', PLANTATION_TENT),
  'tent-site': tentSitePiece,
  flagpole: flagpolePiece,
  'flagpole-site': piece(
    'flagpole-site',
    (positions, colors) => pushFlagpoleSite(positions, colors, { ...CAMP_FLAGPOLE, x: 0, z: 0 }),
    [{ x: 0, z: 0, radius: 0.3 }],
  ),
  totem: piece(
    'totem',
    (positions, colors) => pushTotem(positions, colors, { ...CAMP_TOTEM, x: 0, z: 0 }),
    [{ x: 0, z: 0, radius: 0.34 }],
  ),
  'totem-mask': piece(
    'totem-mask',
    (positions, colors) => pushTotem(positions, colors, { ...CAMP_TOTEM, x: 0, z: 0 }, 'mask'),
    [{ x: 0, z: 0, radius: 0.34 }],
  ),
  'totem-bird': piece(
    'totem-bird',
    (positions, colors) => pushTotem(positions, colors, { ...CAMP_TOTEM, x: 0, z: 0 }, 'bird'),
    [{ x: 0, z: 0, radius: 0.34 }],
  ),
  'totem-ribbons': piece(
    'totem-ribbons',
    (positions, colors) => pushTotem(positions, colors, { ...CAMP_TOTEM, x: 0, z: 0 }, 'ribbons'),
    [{ x: 0, z: 0, radius: 0.34 }],
  ),
  'totem-ring': piece(
    'totem-ring',
    (positions, colors) => pushTotem(positions, colors, { ...CAMP_TOTEM, x: 0, z: 0 }, 'ring'),
    [{ x: 0, z: 0, radius: 0.34 }],
  ),
  'totem-rough': piece(
    'totem-rough',
    (positions, colors) => pushTotemRough(positions, colors, { ...CAMP_TOTEM, x: 0, z: 0 }),
    [{ x: 0, z: 0, radius: 0.34 }],
  ),
  campfire: campfirePiece,
  'campfire-unlit': piece(
    'campfire-unlit',
    (positions, colors) => pushFireplaceUnlit(positions, colors, FIRE_SPOT),
    [{ x: 0, z: 0, radius: 0.36 }],
  ),
  firewood: piece(
    'firewood',
    (positions, colors) => pushFirewood(positions, colors, FIRE_SPOT),
    [{ x: -0.34, z: 0.12, radius: 0.22 }],
  ),
  'tripod-pot': piece(
    'tripod-pot',
    (positions, colors) => pushTripodPot(positions, colors, FIRE_SPOT),
    [{ x: 0, z: 0.02, radius: 0.3 }],
  ),
  bundles: piece(
    'bundles',
    (positions, colors) => pushBundles(positions, colors, { x: 0, z: 0, yaw: 0.5 }),
    [{ x: 0, z: 0, radius: 0.34 }],
  ),
  signpost: piece(
    'signpost',
    (positions, colors) => pushSignpost(positions, colors, { ...SIGNPOST, x: 0, z: 0 }),
    [{ x: 0, z: 0, radius: 0.32 }],
  ),
  'signpost-rough': piece(
    'signpost-rough',
    (positions, colors) => pushSignpostRough(positions, colors, { ...SIGNPOST, x: 0, z: 0 }),
    [{ x: 0, z: 0, radius: 0.32 }],
  ),
  fence: piece('fence', (positions, colors) => pushFence(positions, colors, FENCE), [
    { x: -0.55, z: -0.24, radius: 0.42 },
    { x: 0.55, z: 0.24, radius: 0.42 },
  ]),
  'fence-2': piece('fence-2', (positions, colors) => pushPicketFence(positions, colors, FENCE), [
    { x: -0.55, z: -0.24, radius: 0.42 },
    { x: 0.55, z: 0.24, radius: 0.42 },
  ]),
  'fence-site': piece('fence-site', (positions, colors) => pushFenceSite(positions, colors, FENCE, 5), [
    { x: -0.55, z: -0.24, radius: 0.42 },
    { x: 0.55, z: 0.24, radius: 0.42 },
  ]),
  'fence-site-2': piece('fence-site-2', (positions, colors) => pushPicketFence(positions, colors, FENCE, 5), [
    { x: -0.55, z: -0.24, radius: 0.42 },
    { x: 0.55, z: 0.24, radius: 0.42 },
  ]),
  sawhorse: piece(
    'sawhorse',
    (positions, colors) => pushSawmill(positions, colors, { ...SAWMILL, x: 0, z: 0 }),
    [{ x: 0, z: 0, radius: 0.36 }],
  ),
  'sawhorse-2': piece(
    'sawhorse-2',
    (positions, colors) => pushSawbuck(positions, colors, { x: 0, z: 0, yaw: 0.35 }),
    [{ x: 0, z: 0, radius: 0.36 }],
  ),
  'sawhorse-rough': piece(
    'sawhorse-rough',
    (positions, colors) => pushSawmillRough(positions, colors, { ...SAWMILL, x: 0, z: 0 }),
    [{ x: 0, z: 0, radius: 0.36 }],
  ),
  'sawhorse-rough-2': piece(
    'sawhorse-rough-2',
    (positions, colors) => pushSawbuckRough(positions, colors, { x: 0, z: 0, yaw: 0.35 }),
    [{ x: 0, z: 0, radius: 0.36 }],
  ),
  'log-stack': piece(
    'log-stack',
    (positions, colors) => pushLogStack(positions, colors, { ...LOG_STACK, x: 0, z: 0 }),
    [{ x: 0, z: 0, radius: 0.3 }],
  ),
  'log-stack-2': piece(
    'log-stack-2',
    (positions, colors) => pushLogPile(positions, colors, { x: 0, z: 0, yaw: 0.4 }),
    [{ x: 0, z: 0, radius: 0.32 }],
  ),
  'plank-stack': piece(
    'plank-stack',
    (positions, colors) => pushPlankStack(positions, colors, { ...PLANK_STACK, x: 0, z: 0 }),
    [{ x: 0, z: 0, radius: 0.24 }],
  ),
  'plank-stack-2': piece(
    'plank-stack-2',
    (positions, colors) => pushTimberCrib(positions, colors, { x: 0, z: 0, yaw: 0.3 }),
    [{ x: 0, z: 0, radius: 0.28 }],
  ),
  stump: piece(
    'stump',
    (positions, colors) => {
      const spot = STUMPS[0]!
      pushStump(positions, colors, 0, 0, spot.radius, spot.height)
    },
    [{ x: 0, z: 0, radius: 0.16 }],
  ),
  'stump-2': piece(
    'stump-2',
    (positions, colors) =>
      pushStumpSprout(positions, colors, { x: 0, z: 0, radius: 0.105, height: 0.075 }),
    [{ x: 0, z: 0, radius: 0.24 }],
  ),
  barrel: piece(
    'barrel',
    (positions, colors) =>
      pushBarrel(positions, colors, { x: 0, z: 0, radius: 0.1, height: 0.2, top: 'water' }),
    [{ x: 0, z: 0, radius: 0.18 }],
  ),
  'barrel-lying': piece(
    'barrel-lying',
    (positions, colors) =>
      pushBarrel(positions, colors, { x: 0, z: 0, radius: 0.1, height: 0.24, lying: true }),
    [{ x: 0, z: 0, radius: 0.2 }],
  ),
  fish: piece(
    'fish',
    (positions, colors) =>
      pushFish(positions, colors, { x: 0, z: 0, y: BASE_Y + 0.03, yaw: 0.6, length: 0.22, width: 0.09 }),
    [{ x: 0, z: 0, radius: 0.16 }],
  ),
  // 烟柱没有本体：一团团烟就是全部内容
  smoke: () => ({
    parts: {
      body: buildingGeometryOf([], [], 'part-smoke-body'),
      shadow: buildingGeometryOf([], [], 'part-smoke-shadow'),
      smoke: buildSmokeColumn({ x: 0, y: BASE_Y + 0.1, z: 0 }),
    },
    flags: [],
    trees: [],
  }),
}
