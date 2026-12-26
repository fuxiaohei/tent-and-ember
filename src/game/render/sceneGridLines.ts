/**
 * 六边形网格线、地块边界与描边环几何。
 *
 * 颜色按昼夜色调乘在场景层里做；这里只负责建线与几何。
 */
import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  LineBasicMaterial,
  LineBasicNodeMaterial,
  LineSegments,
  type Scene,
} from 'three/webgpu'
import { HEX_CORNERS, HEX_SIZE, type HexPoint } from '@src/game/core/hex/coords'
import { LINE_LAYER_Y } from '@src/game/models/layers'
import type { SceneReveal } from '@src/game/render/reveal'

/** 内部网格线（zinc-200） */
const GRID_LINE = '#e4e4e7'
/** 地块轮廓（zinc-400） */
const MAP_BOUNDARY = '#a1a1aa'
/** 线色按昼夜色调乘：白天是原色，夜里一起压暗 */
export const GRID_LINE_COLOR = new Color(GRID_LINE)
export const MAP_BOUNDARY_COLOR = new Color(MAP_BOUNDARY)

export interface GridLinesDeps {
  scene: Scene
  segments: {
    readonly inner: readonly number[]
    readonly boundary: readonly number[]
  }
  /** 逐格显形：给了就给线挂显形序、透明度走淡入 —— 线跟着自己那格的 alpha 走 */
  readonly reveal?: SceneReveal
}

export function createGridLines({ scene, segments, reveal }: GridLinesDeps) {
  type AnyLineMaterial = LineBasicMaterial | LineBasicNodeMaterial
  const addLines = (lines: readonly number[], material: AnyLineMaterial): LineSegments => {
    const positions: number[] = []
    for (let index = 0; index < lines.length; index += 4) {
      positions.push(
        lines[index]!,
        LINE_LAYER_Y,
        lines[index + 1]!,
        lines[index + 2]!,
        LINE_LAYER_Y,
        lines[index + 3]!,
      )
    }
    const geometry = new BufferGeometry().setAttribute(
      'position',
      new Float32BufferAttribute(positions, 3),
    )
    const object = new LineSegments(geometry, material)
    // 夹在地面（-2）与树 / 石头（0）之间：线永远垫在家当下面
    object.renderOrder = -1
    scene.add(object)
    return object
  }

  // 单独留引用：`object.material` 是 `Material | Material[]`，不好 dispose
  const lineMaterialOf = (color: string): AnyLineMaterial => {
    if (reveal === undefined) return new LineBasicMaterial({ color })
    const material = new LineBasicNodeMaterial({ color, transparent: true })
    material.opacityNode = reveal.alpha()
    material.depthWrite = false
    return material
  }
  const innerMaterial = lineMaterialOf(GRID_LINE)
  const boundaryMaterial = lineMaterialOf(MAP_BOUNDARY)
  const innerLines = addLines(segments.inner, innerMaterial)
  const boundaryLines = addLines(segments.boundary, boundaryMaterial)
  reveal?.attach(innerLines.geometry)
  reveal?.attach(boundaryLines.geometry)

  const dispose = (): void => {
    scene.remove(innerLines, boundaryLines)
    innerLines.geometry.dispose()
    boundaryLines.geometry.dispose()
    innerMaterial.dispose()
    boundaryMaterial.dispose()
  }

  return { innerMaterial, boundaryMaterial, innerLines, boundaryLines, dispose }
}

/** 六边形环带（选中描边 / 范围虚线）：一格边宽 `band`，铺在 `y` */
export function hexRingPositions(band: number, y: number): number[] {
  const halfBand = band / 2 / Math.cos(Math.PI / 6)
  const radiusOf = (scale: number): HexPoint[] =>
    HEX_CORNERS.map((point) => ({ x: point.x * scale, z: point.z * scale }))
  const outer = radiusOf((HEX_SIZE + halfBand) / HEX_SIZE)
  const inner = radiusOf((HEX_SIZE - halfBand) / HEX_SIZE)
  const positions: number[] = []
  for (let index = 0; index < outer.length; index++) {
    const next = (index + 1) % outer.length
    const o0 = outer[index]!
    const o1 = outer[next]!
    const i0 = inner[index]!
    const i1 = inner[next]!
    positions.push(
      o0.x,
      y,
      o0.z,
      o1.x,
      y,
      o1.z,
      i1.x,
      y,
      i1.z,
      o0.x,
      y,
      o0.z,
      i1.x,
      y,
      i1.z,
      i0.x,
      y,
      i0.z,
    )
  }
  return positions
}
