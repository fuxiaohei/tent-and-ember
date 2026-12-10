/**
 * map 展示页：只挂地图 + minimap + debug 工具栏，外加一排预览开关
 * （seed / 地形 / 顺逆时针 / 解锁第二块 / 补丁）。不进游戏世界、不读写存档。
 */
import { createEffect, createMemo, createSignal, onCleanup, type Component } from 'solid-js'
import { TERRAIN_KINDS, type TerrainKind } from '@src/game/core/balance'
import { DEFAULT_WEATHER, type Weather } from '@src/game/core/weather'
import type { SeasonKind } from '@src/game/core/season'
import type { SceneStats } from '@src/game/driver'
import { createHexGridScene, type HexGridScene } from '@src/game/render/hexGridScene'
import { DebugBar } from '@src/pages/home/DebugBar'
import { MiniMap } from '@src/pages/start/MiniMap'
import { buildPreviewMap } from '@src/pages/map/previewMap'

const DEFAULT_SEED = 20261113

export const MapView: Component = () => {
  const [seed, setSeed] = createSignal(DEFAULT_SEED)
  const [terrain, setTerrain] = createSignal<TerrainKind>('standard')
  const [direction, setDirection] = createSignal<'cw' | 'ccw'>('cw')
  const [unlocked, setUnlocked] = createSignal(false)
  const [patch, setPatch] = createSignal(true)
  const [stats, setStats] = createSignal<SceneStats | null>(null)
  const [season, setSeason] = createSignal<SeasonKind>('spring')
  const [weather, setWeather] = createSignal<Weather | 'auto'>('auto')

  const map = createMemo(() =>
    buildPreviewMap({
      seed: seed(),
      terrain: terrain(),
      direction: direction(),
      unlocked: unlocked(),
      patch: patch(),
    }),
  )

  let container!: HTMLDivElement
  let scene: HexGridScene | null = null
  let token = 0

  createEffect(() => {
    const data = map()
    const mine = ++token
    scene?.dispose()
    scene = null
    void createHexGridScene(container, {
      grid: data.shape,
      tiles: data.tiles,
      props: data.props,
      onStatsChange: setStats,
    }).then((created) => {
      if (mine !== token) {
        created.dispose()
        return
      }
      scene = created
      created.setSeason(season())
      created.setWeather(weather() === 'auto' ? DEFAULT_WEATHER : (weather() as Weather))
    })
  })
  onCleanup(() => {
    token++
    scene?.dispose()
  })

  const pickSeason = (next: SeasonKind): void => {
    setSeason(next)
    scene?.setSeason(next)
  }
  const pickWeather = (next: Weather | 'auto'): void => {
    setWeather(next)
    scene?.setWeather(next === 'auto' ? DEFAULT_WEATHER : next)
  }

  return (
    <div class="map_page">
      <div ref={container} class="map_canvas" />
      <div class="map_controls" role="group" aria-label="map preview controls">
        <label class="map_field">
          seed
          <input
            type="number"
            value={seed()}
            onChange={(event) => setSeed(Number(event.currentTarget.value) || DEFAULT_SEED)}
          />
        </label>
        <button
          type="button"
          onClick={() =>
            setTerrain(
              TERRAIN_KINDS[(TERRAIN_KINDS.indexOf(terrain()) + 1) % TERRAIN_KINDS.length]!,
            )
          }
        >
          {terrain()}
        </button>
        <button type="button" onClick={() => setDirection(direction() === 'cw' ? 'ccw' : 'cw')}>
          {direction() === 'cw' ? '顺时针' : '逆时针'}
        </button>
        <button type="button" aria-pressed={unlocked()} onClick={() => setUnlocked(!unlocked())}>
          {unlocked() ? '已解锁第二块' : '解锁第二块'}
        </button>
        <button type="button" aria-pressed={patch()} onClick={() => setPatch(!patch())}>
          {patch() ? '补丁开' : '补丁关'}
        </button>
        <span class="map_readout">
          owned {map().owned.length} · patch {map().patchCells.length}
        </span>
      </div>
      <div class="map_debug">
        <DebugBar
          stats={stats()}
          season={season()}
          onPickSeason={pickSeason}
          weather={weather()}
          onPickWeather={pickWeather}
          weatherHint=""
          hideMapLink
        />
      </div>
      <div class="map_minimap">
        <MiniMap
          seed={seed()}
          terrain={terrain()}
          override={{ shape: map().shape, terrain: map().terrain }}
        />
      </div>
    </div>
  )
}
