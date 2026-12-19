/**
 * map 展示页：只挂地图 + minimap + debug 工具栏，外加一排预览开关
 * （seed / 地形 / 顺逆时针 / 逐块解锁 / 补丁）。不进游戏世界、不读写存档。
 *
 * 每解锁一块都是个小动画：镜头飞到新块中心，图一次铺满、新格从边缘往里
 * **淡入显形**（只调透明度，边缘线 / 树影都跟着自己那格的 alpha 走）。
 */
import { For, Show, createMemo, createSignal, onCleanup, onMount, type Component } from 'solid-js'
import { TERRAIN_KINDS, type TerrainKind } from '@src/game/core/balance'
import { GAME_SPEEDS, type GameSpeed } from '@src/game/core/gameTime'
import { DEFAULT_WEATHER, type Weather } from '@src/game/core/weather'
import type { SeasonKind } from '@src/game/core/season'
import { tileKey, type TileCoord } from '@src/game/core/hex/coords'
import { tileResourcesOf } from '@src/game/core/hex/props'
import { formatResource } from '@src/game/core/resources'
import { strings } from '@src/strings'
import { Dropdown } from '@src/ui/Dropdown'
import { seasonOptions } from '@src/ui/seasonOptions'
import { ResourceIcon } from '@src/ui/resourceIcon'
import { IconClay, IconIronOre, IconPause, IconPlay } from '@src/ui/icons'
import { speedValue } from '@src/strings/format'
import { createHexGridScene, type HexGridScene } from '@src/game/render/hexGridScene'
import { REVEAL_FULL } from '@src/game/render/reveal'
import { WeatherSelect } from '@src/pages/home/WeatherSelect'
import { MiniMap } from '@src/pages/start/MiniMap'
import { buildPreviewMap } from '@src/pages/map/previewMap'

const DEFAULT_SEED = 20261113
/** 显形动画时长：前快后慢（见 `tick` 里的缓动） */
const REVEAL_MS = 6000
const CN = ['一', '二', '三', '四'] as const
/** 2×2 共四块 */
const PARCEL_COUNT = CN.length

export const MapView: Component = () => {
  const [seed, setSeed] = createSignal(DEFAULT_SEED)
  const [terrain, setTerrain] = createSignal<TerrainKind>('standard')
  const [direction, setDirection] = createSignal<'cw' | 'ccw'>('cw')
  /** 已解锁块数 1–4 */
  const [unlocked, setUnlocked] = createSignal(1)
  const [patch, setPatch] = createSignal(true)
  const [clearPath, setClearPath] = createSignal(true)
  const [season, setSeason] = createSignal<SeasonKind>('spring')
  const [weather, setWeather] = createSignal<Weather | 'auto' | 'paused'>('auto')
  const [selectedTile, setSelectedTile] = createSignal<TileCoord | null>(null)
  const [speed, setSpeed] = createSignal<GameSpeed>(1)
  let resumeSpeed: GameSpeed = 1

  const state = () => ({
    seed: seed(),
    terrain: terrain(),
    direction: direction(),
    unlockedCount: unlocked(),
    patch: patch(),
    clearPath: clearPath(),
  })
  const map = createMemo(() => buildPreviewMap(state()))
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
  /** 显形扫描的起始时刻；0 = 没在放 */
  let revealStart = 0

  const weatherNow = (): Weather =>
    weather() === 'auto' || weather() === 'paused' ? DEFAULT_WEATHER : (weather() as Weather)

  /** 整副重挂（seed / 地形 / 方向变了、或收起一块）：幕后建好再一帧换掉，不闪白 */
  const rebuild = (): void => {
    revealStart = 0
    setSelectedTile(null)
    const data = map()
    const mine = ++mountToken
    const host = document.createElement('div')
    host.className = 'map_canvas'
    void createHexGridScene(host, {
      grid: data.shape,
      tiles: data.tiles,
      props: data.props,
      revealOf: data.revealOf,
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
      created.setRoads(data.border)
      created.setReveal(REVEAL_FULL)
      created.setSelected(tileInfo() === null ? null : selectedTile())
      old?.dispose()
    })
  }

  /** 解锁动画：先亮土路边界做展示，镜头飞新块中心，地形再从接缝往里长 */
  const growUnlock = (): void => {
    const here = scene
    if (here === null) {
      rebuild()
      return
    }
    const full = map() // 一口气算好，动画只调透明度
    here.setRevealOf(full.revealOf) // 焦点换了块：显形序跟到新块，重建几何时按它烘焙
    here.flyToTile(full.center)
    here.setMap(full.shape, full.tiles)
    here.setProps(full.props)
    here.setRoads(full.border) // 边界先亮，地形后长
    here.setReveal(0)
    revealStart = performance.now()
  }

  /** 原地换图（补丁开关）：镜头不动 */
  const syncInPlace = (): void => {
    const data = map()
    scene?.setRevealOf(data.revealOf)
    scene?.setMap(data.shape, data.tiles)
    scene?.setProps(data.props)
    scene?.setRoads(data.border)
    scene?.setReveal(REVEAL_FULL)
  }

  // 帧循环：显形扫描、镜头 fly、云影与树摆都靠它逐帧推
  let raf = 0
  let last = performance.now()
  const tick = (now: number): void => {
    const delta = Math.min((now - last) / 1000, 0.1)
    last = now
    if (revealStart > 0 && scene !== null) {
      const t = Math.min((now - revealStart) / REVEAL_MS, 1)
      scene.setReveal(REVEAL_FULL * (1 - (1 - t) * (1 - t))) // 前快后慢
      if (t >= 1) revealStart = 0
    }
    scene?.advance(speed() * delta, delta)
    raf = requestAnimationFrame(tick)
  }

  onMount(() => {
    rebuild()
    raf = requestAnimationFrame(tick)
  })
  onCleanup(() => {
    revealStart = 0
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
  const toggleDirection = (): void => {
    setDirection(direction() === 'cw' ? 'ccw' : 'cw')
    rebuild()
  }
  /** 解锁下一块：放小动画 */
  const advance = (): void => {
    if (unlocked() >= PARCEL_COUNT) return
    setUnlocked(unlocked() + 1)
    growUnlock()
  }
  /** 收起一块（退回上一档）：直接重建，不放动画 */
  const stepBack = (): void => {
    if (unlocked() <= 1) return
    setUnlocked(unlocked() - 1)
    rebuild()
  }
  const togglePatch = (): void => {
    setPatch(!patch())
    if (scene !== null && unlocked() > 1) syncInPlace()
    else if (scene !== null) scene.setRoads(map().border)
    else rebuild()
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
        <button type="button" onClick={toggleDirection}>
          {direction() === 'cw' ? '顺时针' : '逆时针'}
        </button>
        <button
          type="button"
          disabled={unlocked() >= PARCEL_COUNT}
          onClick={advance}
        >
          {unlocked() >= PARCEL_COUNT ? '四块已全解锁' : `解锁第${CN[unlocked()]!}块`}
        </button>
        <button type="button" disabled={unlocked() <= 1} onClick={stepBack}>
          收起一块
        </button>
        <button type="button" aria-pressed={patch()} onClick={togglePatch}>
          {patch() ? '补丁开' : '补丁关'}
        </button>
        <button
          type="button"
          aria-pressed={clearPath()}
          onClick={() => {
            setClearPath(!clearPath())
            if (scene !== null) syncInPlace()
            else rebuild()
          }}
        >
          {clearPath() ? '补丁清路' : '补丁原样'}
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
          owned {map().owned.length} · patch {map().patchCells.length} · clay{' '}
          {(map().props.deposits ?? []).filter((deposit) => deposit.kind === 'clay').length} · iron{' '}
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
