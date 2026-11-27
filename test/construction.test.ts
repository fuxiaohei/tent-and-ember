import { describe, expect, it } from 'vitest'
import { BUILD_STAGE_GAME_SECONDS, BUILD_TOTAL_GAME_SECONDS } from '@src/game/core/balance'
import {
  SITE_STAGES,
  campBuildBlock,
  facingAt,
  progressAt,
  stageAt,
  type BuildSite,
} from '@src/game/core/construction'

const site = (startedAt: number): BuildSite => ({
  building: 'base-camp',
  coord: { col: 1, row: 2 },
  startedAt,
})

describe('营地建造规则', () => {
  it('陆地空地能落；水面、树林、石滩、图外与已有营地各有原因', () => {
    const flat = { inside: true, terrain: 'flat' } as const
    expect(campBuildBlock(flat, false)).toBeNull()
    expect(campBuildBlock({ inside: true, terrain: 'lake' }, false)).toBe('water')
    expect(campBuildBlock({ inside: true, terrain: 'deeplake' }, false)).toBe('water')
    expect(campBuildBlock({ inside: true, terrain: 'forest', element: 'dense-forest' }, false)).toBe(
      'trees',
    )
    expect(campBuildBlock({ inside: true, terrain: 'grass', element: 'sparse-forest' }, false)).toBe(
      'trees',
    )
    expect(campBuildBlock({ inside: true, terrain: 'rocky', element: 'many-stones' }, false)).toBe(
      'stones',
    )
    expect(campBuildBlock({ inside: true, terrain: 'gravel', element: 'few-stones' }, false)).toBe(
      'stones',
    )
    expect(campBuildBlock({ inside: false, terrain: 'flat' }, false)).toBe('outside')
    expect(campBuildBlock(undefined, false)).toBe('outside')
    expect(campBuildBlock(flat, true)).toBe('occupied')
  })

  it('阶段按动工时刻派生：地基一小时 → 骨架一小时 → 建成', () => {
    const started = site(100)
    expect(stageAt(started, 100)).toBe('foundation')
    expect(stageAt(started, 100 + BUILD_STAGE_GAME_SECONDS - 1)).toBe('foundation')
    expect(stageAt(started, 100 + BUILD_STAGE_GAME_SECONDS)).toBe('construction')
    expect(stageAt(started, 100 + BUILD_STAGE_GAME_SECONDS * 2 - 1)).toBe('construction')
    expect(stageAt(started, 100 + BUILD_STAGE_GAME_SECONDS * 2)).toBe('finished')
  })

  it('建造过程依次经过 SITE_STAGES 里的每一态，顺序跟时间推进一致', () => {
    const started = site(100)
    const seen = [
      stageAt(started, started.startedAt),
      stageAt(started, started.startedAt + BUILD_STAGE_GAME_SECONDS),
      stageAt(started, started.startedAt + BUILD_TOTAL_GAME_SECONDS),
    ]
    expect(seen).toEqual([...SITE_STAGES])
  })

  it('进度按两段合起来算：一小时一半，建成钉在 1，时钟回跳归零', () => {
    const started = site(100)
    expect(progressAt(started, 100)).toBe(0)
    expect(progressAt(started, 100 + BUILD_STAGE_GAME_SECONDS)).toBeCloseTo(0.5)
    expect(progressAt(started, 100 + BUILD_STAGE_GAME_SECONDS * 2)).toBe(1)
    expect(progressAt(started, 100 + BUILD_STAGE_GAME_SECONDS * 5)).toBe(1)
    expect(progressAt(started, 50)).toBe(0)
  })

  it('朝向只由格子与建筑决定：同一格永远同一档，落在六档内', () => {
    const first = facingAt({ col: 3, row: 4 }, 'base-camp')
    expect(facingAt({ col: 3, row: 4 }, 'base-camp')).toBe(first)
    expect(first).toBeGreaterThanOrEqual(0)
    expect(first).toBeLessThan(6)
  })
})
