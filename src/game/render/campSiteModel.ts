/**
 * 建造中的营地：同一块地上、同一批桩位，几件主体各处在自己的前一道工序。
 *
 * 建造中**不是加一堆施工道具**，而是同一批主体的早期版本 ——
 * 帐篷立起了骨架、帆布蒙了一半；木栏插了一半、横杆还没上齐；
 * 火堆的石头围好了、柴码在圈里但没点；旗杆立好了、旗还卷着；
 * 图腾柱桩立齐了、压脚石围好了，骨头还没挂。
 * 三角形同样花在主体上（地基、环杆、支杆、桩、围石、柴、卷旗），
 * 不因为"还在建"就把模型做糙 —— 精细度与建成态同一量级。
 *
 * 位置、比例、配色全部取自 `campStyle.ts`（与建成态共用）：
 * 帐篷居中偏后、图腾柱在正右、火堆在正前、旗杆在左前，两段木栏半径 0.78，
 * 插桩插的就是建成态那 8 个桩位里的连续一段（左段插满了、右段才起了头）。
 *
 * 与树 / 石头同一套做法：明暗按三角形法线做一次假光照烘进顶点色，不依赖灯光。
 * 只产出两份几何 —— 本体与阴影（没有火焰、没有光池、没有门洞暖光，
 * 夜里这座工地就是全暗的）。
 */
import { BufferGeometry } from 'three/webgpu'
import {
  BASE_Y,
  PALETTE,
  TAU,
  buildingGeometryOf,
  pushBeam,
  pushCone,
  pushFenceSite,
  quadSide,
  wobble,
  type Vec3,
} from '@src/game/render/buildingStyle'
import { FIRE, FENCE, FLAGPOLE, TENT, TOTEM } from '@src/game/render/campStyle'
import { pushCampShadow, pushFireplaceUnlit, pushFlagpoleBase } from '@src/game/render/campModel'
import { pushTotemRough } from '@src/game/render/totemModel'
import { pushCanvasRoll, pushTentCanvas, pushTentFrame } from '@src/game/render/tentModel'

const C = PALETTE

/** 旗：杆立好了、旗还卷着系在杆腰，顶上留一圈绳等挂旗 */
export function pushFlagSite(positions: number[], colors: number[]): void {
  pushFlagpoleBase(positions, colors)
  // 杆头削尖：旗帽还没装，先把杆头修出来
  pushCone(
    positions,
    colors,
    FLAGPOLE.x,
    FLAGPOLE.z,
    0.026,
    BASE_Y + FLAGPOLE.height - 0.03,
    0.06,
    8,
    C.wood,
  )
  // 杆顶一圈绳：等旗挂上来
  pushBeam(
    positions,
    colors,
    [FLAGPOLE.x, BASE_Y + FLAGPOLE.height - 0.075, FLAGPOLE.z],
    [FLAGPOLE.x, BASE_Y + FLAGPOLE.height - 0.045, FLAGPOLE.z],
    0.03,
    C.rope,
    8,
  )
  // 卷着的旗面：绕在杆腰上（旗还没升开，卷成筒捆着）
  const sides = 8
  const segments = 3
  const bottom = BASE_Y + FLAGPOLE.height * 0.46
  const length = 0.17
  const at = (segment: number, index: number): Vec3 => {
    const along = bottom + (segment / segments) * length
    const wob = 1 + (wobble(index % sides + segment * 3, 47) - 0.5) * 0.07
    const r = 0.042 * wob
    const angle = (index / sides) * TAU
    return [FLAGPOLE.x + Math.cos(angle) * r, along, FLAGPOLE.z + Math.sin(angle) * r]
  }
  for (let segment = 0; segment < segments; segment++) {
    for (let index = 0; index < sides; index++) {
      const angle = ((index + 0.5) / sides) * TAU
      const hint: Vec3 = [Math.cos(angle), 0.3, Math.sin(angle)]
      quadSide(
        positions,
        colors,
        at(segment, index),
        at(segment, index + 1),
        at(segment + 1, index + 1),
        at(segment + 1, index),
        index % 2 === 0 ? C.flag : C.flagLight,
        1,
        hint,
      )
    }
  }
  // 捆旗的两根绳
  for (const t of [0.2, 0.8]) {
    const y = bottom + length * t
    pushBeam(
      positions,
      colors,
      [FLAGPOLE.x - 0.045, y, FLAGPOLE.z],
      [FLAGPOLE.x + 0.045, y, FLAGPOLE.z],
      0.005,
      C.rope,
      4,
    )
  }
}

/** 建造中的营地：本体与阴影两份几何，位置都以格心为原点 */
export interface CampSiteGeometry {
  /** 骨架 + 半幅帆布 + 半圈木栏 + 备好的柴 + 卷着的旗：一份静态几何 */
  readonly body: BufferGeometry
  /** 贴地阴影（只有位置，颜色由材质给） */
  readonly shadow: BufferGeometry
}

/** 建一座建造中的营地 */
export function buildCampSiteGeometry(): CampSiteGeometry {
  const bodyPositions: number[] = []
  const bodyColors: number[] = []
  pushTentFrame(bodyPositions, bodyColors, TENT)
  pushTentCanvas(bodyPositions, bodyColors, TENT)
  pushCanvasRoll(bodyPositions, bodyColors, TENT, 0.35)
  pushFenceSite(bodyPositions, bodyColors, FENCE, 5)
  pushFireplaceUnlit(bodyPositions, bodyColors, FIRE)
  pushFlagSite(bodyPositions, bodyColors)
  pushTotemRough(bodyPositions, bodyColors, TOTEM)

  const shadowPositions: number[] = []
  pushCampShadow(shadowPositions)

  return {
    body: // 建造态还没挂门帘，柔度全 0：留着属性，好跟建成态共用同一份风摆材质
    buildingGeometryOf(bodyPositions, bodyColors, 'camp-site-body', []),
    shadow: buildingGeometryOf(shadowPositions, [], 'camp-site-shadow'),
  }
}
