import { describe, expect, it } from 'vitest'
import { edgePanDirection } from '@src/game/render/scenePointer'

const RECT = { left: 0, top: 0, width: 1000, height: 500 }

describe('贴边平移', () => {
  it('指针贴近四边 18px 内给对应方向，离开边缘 / 画面外 / 零尺寸不动，对角归一', () => {
    expect(edgePanDirection(500, 250, RECT)).toEqual({ x: 0, y: 0 })
    expect(edgePanDirection(19, 250, RECT)).toEqual({ x: 0, y: 0 })
    expect(edgePanDirection(200, 250, RECT)).toEqual({ x: 0, y: 0 })

    expect(edgePanDirection(18, 250, RECT)).toEqual({ x: 1, y: 0 })
    expect(edgePanDirection(982, 250, RECT)).toEqual({ x: -1, y: 0 })
    expect(edgePanDirection(500, 18, RECT)).toEqual({ x: 0, y: 1 })
    expect(edgePanDirection(500, 482, RECT)).toEqual({ x: 0, y: -1 })

    const corner = edgePanDirection(0, 0, RECT)
    expect(corner.x).toBeCloseTo(Math.SQRT1_2)
    expect(corner.y).toBeCloseTo(Math.SQRT1_2)
    expect(Math.hypot(corner.x, corner.y)).toBeCloseTo(1)

    expect(edgePanDirection(-1, 250, RECT)).toEqual({ x: 0, y: 0 })
    expect(edgePanDirection(0, 0, { left: 0, top: 0, width: 0, height: 100 })).toEqual({
      x: 0,
      y: 0,
    })
  })
})
