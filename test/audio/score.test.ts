import { describe, expect, it } from 'vitest'
import { planSeasonPiece } from '@src/game/audio/score/plan'
import { PIECE_BARS, SEASON_STYLES, STEPS_PER_BAR } from '@src/game/audio/score/style'
import type { SeasonStyle, VoiceId } from '@src/game/audio/score/types'
import { SEASON_ORDER, type SeasonKind } from '@src/game/core/season'

const SEED = 20261205
const PITCHED = new Set<VoiceId>([
  'flute',
  'harp',
  'steel',
  'marimba',
  'vibes',
  'pad',
  'bass',
  'bell',
])
const PERCUSSION = new Set<VoiceId>(['shaker', 'conga', 'clap', 'kick', 'wood', 'triangle'])

const mod12 = (value: number): number => ((value % 12) + 12) % 12

function rangeOf(style: SeasonStyle, voice: VoiceId): readonly [number, number] | null {
  if (voice === 'bass') return style.ranges.bass
  if (voice === style.lead) return style.ranges.lead
  if (voice === style.arp) return style.ranges.arp
  if (voice === 'pad') return style.ranges.pad
  if (voice === 'bell') return style.ranges.bell ?? style.ranges.lead
  return null
}

function voicesOf(season: SeasonKind): Set<VoiceId> {
  const score = planSeasonPiece(SEED, season, 1, 0)
  return new Set(score.bars.flatMap((bar) => bar.notes.map((note) => note.voice)))
}

describe('四季排曲', () => {
  it('同一 seed / 季节 / 年份 / 段序号逐事件一致，换 seed 或年份会换一套', () => {
    const baseline = planSeasonPiece(SEED, 'spring', 1, 0)
    expect(planSeasonPiece(SEED, 'spring', 1, 0)).toEqual(baseline)
    expect(planSeasonPiece(SEED + 1, 'spring', 1, 0).bars).not.toEqual(baseline.bars)
    expect(planSeasonPiece(SEED, 'spring', 2, 0).bars).not.toEqual(baseline.bars)
    expect(planSeasonPiece(SEED, 'spring', 1, 1).bars).not.toEqual(baseline.bars)
  })

  it('四季都是 64 小节，BPM 与曲式长度符合风格表', () => {
    for (const season of SEASON_ORDER) {
      const style = SEASON_STYLES[season]
      const score = planSeasonPiece(SEED, season, 1, 0)
      expect(score.bars).toHaveLength(PIECE_BARS)
      expect(score.totalSteps).toBe(PIECE_BARS * STEPS_PER_BAR)
      expect(score.bpm).toBe(style.bpm)
      expect(score.bpm).toBeGreaterThanOrEqual(style.bpmRange[0])
      expect(score.bpm).toBeLessThanOrEqual(style.bpmRange[1])
      const expectedSections = style.form.flatMap((section) =>
        Array.from({ length: section.bars }, () => section.role),
      )
      expect(score.bars.map((bar) => bar.section)).toEqual(expectedSections)
    }
  })

  it('每小节的音高都在当前调式与声明音域内，且没有空小节', () => {
    const offenders: string[] = []
    for (const season of SEASON_ORDER) {
      const style = SEASON_STYLES[season]
      for (const pieceIndex of [0, 4, 10, 15]) {
        const score = planSeasonPiece(SEED, season, 3, pieceIndex)
        const scale = new Set(style.scale.map((step) => mod12(style.tonic + score.shift + step)))
        for (const bar of score.bars) {
          if (bar.notes.length === 0) offenders.push(`${season}/${pieceIndex} 空小节 ${bar.index}`)
          for (const note of bar.notes) {
            if (!PITCHED.has(note.voice)) continue
            if (!Number.isFinite(note.midi)) offenders.push(`${season}/${pieceIndex} 非数字 ${note.midi}`)
            if (!scale.has(mod12(note.midi))) {
              offenders.push(`${season}/${pieceIndex} 调外 ${note.voice} ${note.midi}`)
            }
            const range = rangeOf(style, note.voice)
            if (range !== null && (note.midi < range[0] || note.midi > range[1])) {
              offenders.push(`${season}/${pieceIndex} 越界 ${note.voice} ${note.midi}`)
            }
          }
        }
      }
    }
    expect(offenders).toEqual([])
  })

  it('四季靠主奏与打击区分：冬 / 秋无鼓，夏有拍手，春有沙锤', () => {
    const spring = voicesOf('spring')
    const summer = voicesOf('summer')
    const autumn = voicesOf('autumn')
    const winter = voicesOf('winter')

    expect(spring.has('flute')).toBe(true)
    expect(spring.has('shaker')).toBe(true)
    expect(summer.has('steel')).toBe(true)
    expect(summer.has('clap')).toBe(true)
    expect(summer.has('kick')).toBe(true)
    expect(autumn.has('marimba')).toBe(true)
    expect(autumn.has('wood')).toBe(true)
    expect(autumn.has('kick')).toBe(false)
    expect(autumn.has('conga')).toBe(false)
    expect(winter.has('vibes')).toBe(true)
    expect(winter.has('bell')).toBe(true)
    for (const voice of PERCUSSION) expect(winter.has(voice)).toBe(false)
  })

  it('每段都有持续声部跨过接缝，下一段从第 0 步开始', () => {
    for (const season of SEASON_ORDER) {
      const score = planSeasonPiece(SEED, season, 1, 0)
      const crossing = score.bars
        .flatMap((bar) => bar.notes)
        .filter((note) => note.startStep + note.lengthSteps > score.totalSteps)
      expect(crossing.length).toBeGreaterThan(0)
      expect(score.bars[0]!.notes.some((note) => note.startStep === 0)).toBe(true)
    }
  })

  it('旋律以级进为主，没有超过一个八度的跳进', () => {
    for (const season of SEASON_ORDER) {
      const style = SEASON_STYLES[season]
      const score = planSeasonPiece(SEED, season, 1, 0)
      const notes = score.bars
        .flatMap((bar) => bar.notes)
        .filter((note) => note.voice === style.lead)
      let within = 0
      let total = 0
      let biggest = 0
      for (let index = 1; index < notes.length; index++) {
        const previous = notes[index - 1]!
        const current = notes[index]!
        const distance = Math.abs(current.midi - previous.midi)
        biggest = Math.max(biggest, distance)
        if (previous.startStep >= 0 && Math.floor(previous.startStep / STEPS_PER_BAR) !== Math.floor(current.startStep / STEPS_PER_BAR)) {
          continue
        }
        total++
        if (distance <= 4) within++
      }
      expect(total).toBeGreaterThan(0)
      expect(within / total).toBeGreaterThan(0.6)
      expect(biggest).toBeLessThanOrEqual(12)
    }
  })
})
