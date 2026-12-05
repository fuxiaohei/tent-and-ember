/**
 * 一段配乐的播放器：按小节把事件排到 AudioContext 时间轴。
 *
 * 排程看 `currentTime`，前瞻至少一小节；迟到的小节直接跳到现在之后，
 * 不把积压的事件一次性倒出来。
 */
import type { SeasonKind } from '@src/game/core/season'
import { planSeasonPiece } from './score/plan'
import { STEPS_PER_BAR } from './score/style'
import type { ScoreBar } from './score/types'
import { scheduleNote } from './synth'

export interface MusicOutput {
  readonly dry: AudioNode
  readonly wet: AudioNode | null
}

export interface MusicTrack {
  stop(): void
}

const TICK_MS = 100
const LOOKAHEAD_SECONDS = 2

export function createMusicTrack(
  ctx: BaseAudioContext,
  output: MusicOutput,
  season: SeasonKind,
  year: number,
  seed: number,
): MusicTrack {
  const bars: ScoreBar[] = []
  let pieceIndex = 0
  let bpm = 0
  let stopped = false
  let nextBar = 0
  let nextBarStart = ctx.currentTime + 0.05
  let timer: ReturnType<typeof setInterval> | null = null

  const ensureBars = (count: number): void => {
    while (bars.length < count) {
      const piece = planSeasonPiece(seed, season, year, pieceIndex)
      pieceIndex++
      bpm = piece.bpm
      bars.push(...piece.bars)
    }
  }

  const secondsPerStep = (): number => 60 / bpm / 4
  const secondsPerBar = (): number => STEPS_PER_BAR * secondsPerStep()

  const tick = (): void => {
    if (stopped) return
    const now = ctx.currentTime
    if (nextBarStart < now) nextBarStart = now + 0.05
    const lookahead = Math.max(LOOKAHEAD_SECONDS, secondsPerBar())
    while (nextBarStart < now + lookahead) {
      ensureBars(nextBar + 2)
      const bar = bars[nextBar]
      if (bar === undefined) return
      const barStart = nextBarStart
      const step = secondsPerStep()
      for (const note of bar.notes) {
        const offset = (note.startStep - bar.index * STEPS_PER_BAR) * step
        scheduleNote(
          ctx,
          output.dry,
          output.wet,
          note.voice,
          note.midi,
          barStart + offset,
          note.lengthSteps * step,
          note.velocity,
        )
      }
      nextBarStart += secondsPerBar()
      nextBar++
    }
  }

  ensureBars(2)
  timer = setInterval(tick, TICK_MS)
  tick()

  return {
    stop(): void {
      stopped = true
      if (timer !== null) {
        clearInterval(timer)
        timer = null
      }
    },
  }
}
