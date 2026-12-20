/**
 * map 展示页：四块地直接全开，只画每块地块的边界描边；不进游戏世界、不读写存档。
 * 第三、第四块地的树林边各立着一个羊圈；时钟随倍率走，白天羊在圈里走 / 吃草，
 * 夜里原地休息。
 */
import { For, Show, createMemo, createSignal, onCleanup, onMount, type Component } from 'solid-js'
import {
  START_GAME_SECONDS,
  TERRAIN_KINDS,
  type TerrainKind,
} from '@src/game/core/balance'
import {
  GAME_SPEEDS,
  advanceGameSeconds,
  clockAt,
  sceneClockRateOf,
  type GameSpeed,
} from '@src/game/core/gameTime'
import { dayPhaseAt, type DayPhase } from '@src/game/core/dayPhase'
import { DEFAULT_WEATHER, type Weather } from '@src/game/core/weather'
import type { SeasonKind } from '@src/game/core/season'
import { tileKey, type TileCoord } from '@src/game/core/hex/coords'
import { DEFAULT_MAP_SIZE, isMapSize, type MapSize } from '@src/game/core/hex/mapSize'
import { tileResourcesOf } from '@src/game/core/hex/props'
import { formatResource } from '@src/game/core/resources'
import { buildSheepPen, type SheepPen } from '@src/game/core/hex/sheepPen'
import { strings } from '@src/strings'
import { Dropdown } from '@src/ui/Dropdown'
import { seasonOptions } from '@src/ui/seasonOptions'
import { ResourceIcon } from '@src/ui/resourceIcon'
import { IconClay, IconIronOre, IconPause, IconPlay } from '@src/ui/icons'
import { clockValue, speedValue } from '@src/strings/format'
import { createHexGridScene, type HexGridScene } from '@src/game/render/hexGridScene'
import { WeatherSelect } from '@src/pages/home/WeatherSelect'
import { MiniMap } from '@src/pages/start/MiniMap'
import { buildPreviewMap } from '@src/pages/map/previewMap'

const DEFAULT_SEED = 20261113
/** 羊圈放在第三、第四块地 */
const SHEEP_PEN_PARCELS = [3, 4] as const

export const MapView: Component = () => {
  const querySize = new URLSearchParams(window.location.search).get('size')
  const mapSize: MapSize = isMapSize(querySize) ? querySize : DEFAULT_MAP_SIZE
  const [seed, setSeed] = createSignal(DEFAULT_SEED)
  const [terrain, setTerrain] = createSignal<TerrainKind>('standard')
  const [season, setSeason] = createSignal<SeasonKind>('spring')
  const [weather, setWeather] = createSignal<Weather | 'auto' | 'paused'>('auto')
  const [selectedTile, setSelectedTile] = createSignal<TileCoord | null>(null)
  const [speed, setSpeed] = createSignal<GameSpeed>(1)
  let resumeSpeed: GameSpeed = 1

  const map = createMemo(() =>
    buildPreviewMap({ seed: seed(), terrain: terrain(), size: mapSize }),
  )
  /** 第三、第四块地各一个羊圈 */
  const [sheepPens, setSheepPens] = createSignal<readonly SheepPen[]>([])
  const startClock = clockAt(START_GAME_SECONDS)
  const [clock, setClock] = createSignal<{
    readonly hours: number
    readonly minutes: number
    readonly phase: DayPhase
  }>({ ...startClock, phase: dayPhaseAt(START_GAME_SECONDS).phase })
  let shownClock = ''
  /** 游戏时刻：既给场景的日夜，也给羊群的作息；倍率 / 暂停一起管 */
  let now = START_GAME_SECONDS
  const syncClock = (): void => {
    const at = clockAt(now)
    const phase = dayPhaseAt(now).phase
    const key = `${phase}:${at.hours}:${at.minutes}`
    if (key === shownClock) return
    shownClock = key
    setClock({ ...at, phase })
  }
  const tileInfo = createMemo(() => {
    const coord = selectedTile()
    if (coord === null) return null
    const info = map().tiles.get(coord)
    if (info === undefined || !info.inside) return null
    const resources = tileResourcesOf(map().props, map().fish, coord)
    return {
      coord,
      parcel: info.parcel ?? 1,
      terrain: info.terrain,
      element: info.element,
      wood: resources.wood,
      stone: resources.stone,
      clay: resources.clay,
      iron: resources.iron,
      fish: map().fish.get(tileKey(coord)),
    }
  })

  let container!: HTMLDivElement
  let scene: HexGridScene | null = null
  let mountToken = 0
  /** 「看羊圈」挨个看：0 = 第三块，1 = 第四块 */
  let focusPen = 0

  const weatherNow = (): Weather =>
    weather() === 'auto' || weather() === 'paused' ? DEFAULT_WEATHER : (weather() as Weather)

  /** 第三、第四块地各选一处羊圈 */
  const penPlans = (): readonly SheepPen[] => {
    const plans: SheepPen[] = []
    for (const parcel of SHEEP_PEN_PARCELS) {
      const plan = buildSheepPen(seed(), map().tiles, parcel, map().shape.frame)
      if (plan !== null) plans.push(plan)
    }
    return plans
  }

  /** 整副重挂（seed / 地形变了）：幕后建好再一帧换掉，不闪白 */
  const rebuild = (): void => {
    focusPen = 0
    setSelectedTile(null)
    const data = map()
    const plans = penPlans()
    setSheepPens(plans)
    const mine = ++mountToken
    const host = document.createElement('div')
    host.className = 'map_canvas'
    void createHexGridScene(host, {
      grid: data.shape,
      tiles: data.tiles,
      props: data.props,
      freePan: true,
      onTileClick: (coord) => {
        setSelectedTile(coord)
        scene?.setSelected(coord)
      },
    }).then((created) => {
      if (mine !== mountToken) {
        created.dispose()
        return
      }
      const old = scene
      scene = created
      container.replaceChildren(host)
      created.setSeason(season())
      created.setWeather(weatherNow())
      created.setTime(now)
      created.setSheepPens(plans)
      created.setRoads(data.border)
      created.setSelected(null)
      old?.dispose()
    })
  }

  // 帧循环：游戏时钟、云影与树摆都靠它逐帧推
  let raf = 0
  let last = performance.now()
  const tick = (frameTime: number): void => {
    const delta = Math.min((frameTime - last) / 1000, 0.1)
    last = frameTime
    now = advanceGameSeconds(now, delta, speed())
    scene?.setTime(now)
    syncClock()
    scene?.advance(sceneClockRateOf(speed()) * delta, delta)
    raf = requestAnimationFrame(tick)
  }

  onMount(() => {
    rebuild()
    syncClock()
    raf = requestAnimationFrame(tick)
  })
  onCleanup(() => {
    mountToken++
    cancelAnimationFrame(raf)
    scene?.dispose()
  })

  const pickSpeed = (next: GameSpeed): void => {
    if (next !== 0) resumeSpeed = next
    setSpeed(next)
  }
  const togglePause = (): void => {
    pickSpeed(speed() === 0 ? resumeSpeed : 0)
  }

  const pickSeason = (next: SeasonKind): void => {
    setSeason(next)
    scene?.setSeason(next)
  }
  const pickWeather = (next: Weather | 'auto' | 'paused'): void => {
    setWeather(next)
    scene?.setWeather(next === 'auto' || next === 'paused' ? DEFAULT_WEATHER : next)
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
            onChange={(event) => {
              setSeed(Number(event.currentTarget.value) || DEFAULT_SEED)
              rebuild()
            }}
          />
        </label>
        <button
          type="button"
          onClick={() => {
            setTerrain(TERRAIN_KINDS[(TERRAIN_KINDS.indexOf(terrain()) + 1) % TERRAIN_KINDS.length]!)
            rebuild()
          }}
        >
          {terrain()}
        </button>
        <button
          type="button"
          disabled={sheepPens().length === 0}
          onClick={() => {
            const plans = sheepPens()
            if (plans.length === 0) return
            const plan = plans[focusPen % plans.length]!
            focusPen = (focusPen + 1) % plans.length
            scene?.flyToTile(plan.center)
          }}
        >
          看羊圈
        </button>
        <span class="map_timeline" role="group" aria-label={strings.timeline.label}>
          <button
            type="button"
            title={speed() === 0 ? strings.timeline.resume : strings.timeline.pause}
            aria-label={speed() === 0 ? strings.timeline.resume : strings.timeline.pause}
            aria-pressed={speed() === 0}
            onClick={togglePause}
          >
            {speed() === 0 ? <IconPlay size={16} /> : <IconPause size={16} />}
          </button>
          <For each={GAME_SPEEDS}>
            {(value) => (
              <button
                type="button"
                title={strings.timeline.speed(value)}
                aria-label={strings.timeline.speed(value)}
                aria-pressed={speed() === value}
                onClick={() => pickSpeed(value)}
              >
                {speedValue(value)}
              </button>
            )}
          </For>
        </span>
        <span class="map_readout">
          clay {(map().props.deposits ?? []).filter((deposit) => deposit.kind === 'clay').length} ·
          iron{' '}
          {(map().props.deposits ?? []).filter((deposit) => deposit.kind === 'iron-ore').length}
        </span>
      </div>
      <Show when={tileInfo()}>
        {(info) => (
          <aside class="home_tile map_tileinfo" role="status">
            <div class="home_tile-title">
              <span>{strings.tile.label}</span>
              <span>
                <span class="home_tile-coord">{info().parcel}</span>
                <span class="home_tile-sep">{strings.tile.separator}</span>
                <span class="home_tile-coord">{info().coord.col}</span>
                <span class="home_tile-sep">{strings.tile.separator}</span>
                <span class="home_tile-coord">{info().coord.row}</span>
              </span>
            </div>
            <div class="home_tile-row">
              <span class="home_tile-key">{strings.tile.terrain}</span>
              <span class="home_tile-value">{strings.tile.terrainName[info().terrain]}</span>
            </div>
            <Show when={info().element}>
              {(element) => (
                <div class="home_tile-row">
                  <span class="home_tile-key">{strings.tile.element}</span>
                  <span class="home_tile-value">{strings.tile.elementName[element()]}</span>
                </div>
              )}
            </Show>
            <Show
              when={
                info().wood > 0 ||
                info().stone > 0 ||
                info().clay > 0 ||
                info().iron > 0 ||
                info().fish !== undefined
              }
            >
              <div class="home_tile-row home_tile-row-res">
                <span class="home_tile-key">{strings.tile.resources}</span>
                <span class="home_tile-res">
                  <Show when={info().wood > 0}>
                    <span class="home_tile-res-item">
                      <ResourceIcon kind="wood" size={16} />
                      <span class="home_tile-value">{formatResource(info().wood)}</span>
                    </span>
                  </Show>
                  <Show when={info().stone > 0}>
                    <span class="home_tile-res-item">
                      <ResourceIcon kind="stone" size={16} />
                      <span class="home_tile-value">{formatResource(info().stone)}</span>
                    </span>
                  </Show>
                  <Show when={info().clay > 0}>
                    <span class="home_tile-res-item">
                      <IconClay size={16} />
                      <span class="home_tile-value">{formatResource(info().clay)}</span>
                    </span>
                  </Show>
                  <Show when={info().iron > 0}>
                    <span class="home_tile-res-item">
                      <IconIronOre size={16} />
                      <span class="home_tile-value">{formatResource(info().iron)}</span>
                    </span>
                  </Show>
                  <Show when={info().fish}>
                    {(fish) => (
                      <span class="home_tile-res-item">
                        <ResourceIcon kind="fish" size={16} />
                        <span class="home_tile-value">
                          {formatResource(fish().current)}/{formatResource(fish().cap)}
                        </span>
                      </span>
                    )}
                  </Show>
                </span>
              </div>
            </Show>
          </aside>
        )}
      </Show>
      <div class="map_debug">
        <div class="map_season-weather">
          <span class="map_clock">
            {strings.photo.phaseName[clock().phase]} {clockValue(clock().hours, clock().minutes)}
          </span>
          <Dropdown
            options={seasonOptions()}
            value={season()}
            label={strings.season.label}
            onChange={pickSeason}
          />
          <WeatherSelect value={weather()} onChange={pickWeather} />
        </div>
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
