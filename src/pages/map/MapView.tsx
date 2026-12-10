/**
 * map 展示页：只挂地图 + minimap + debug 工具栏，外加一排预览开关
 * （seed / 地形 / 顺逆时针 / 解锁第二块 / 补丁）。不进游戏世界、不读写存档。
 *
 * 解锁第二块是个小动画：镜头飞到新地中心，图一次铺满、新格从边缘往里
 * **淡入显形**（只调透明度，边缘线 / 树影都跟着自己那格的 alpha 走）。
 */
import { createMemo, createSignal, onCleanup, onMount, type Component } from 'solid-js'
import { TERRAIN_KINDS, type TerrainKind } from '@src/game/core/balance'
import { DEFAULT_WEATHER, type Weather } from '@src/game/core/weather'
import type { SeasonKind } from '@src/game/core/season'
import type { SceneStats } from '@src/game/driver'
import { createHexGridScene, type HexGridScene } from '@src/game/render/hexGridScene'
import { REVEAL_FULL } from '@src/game/render/reveal'
import { DebugBar } from '@src/pages/home/DebugBar'
import { MiniMap } from '@src/pages/start/MiniMap'
import { buildPreviewMap } from '@src/pages/map/previewMap'

const DEFAULT_SEED = 20261113
/** 显形动画时长：前快后慢（见 `tick` 里的缓动） */
const REVEAL_MS = 6000

export const MapView: Component = () => {
  const [seed, setSeed] = createSignal(DEFAULT_SEED)
  const [terrain, setTerrain] = createSignal<TerrainKind>('standard')
  const [direction, setDirection] = createSignal<'cw' | 'ccw'>('cw')
  const [unlocked, setUnlocked] = createSignal(false)
  const [patch, setPatch] = createSignal(true)
  const [stats, setStats] = createSignal<SceneStats | null>(null)
  const [season, setSeason] = createSignal<SeasonKind>('spring')
  const [weather, setWeather] = createSignal<Weather | 'auto'>('auto')

  const state = () => ({
    seed: seed(),
    terrain: terrain(),
    direction: direction(),
    unlocked: unlocked(),
    patch: patch(),
  })
  const map = createMemo(() => buildPreviewMap(state()))

  let container!: HTMLDivElement
  let scene: HexGridScene | null = null
  let mountToken = 0
  /** 显形扫描的起始时刻；0 = 没在放 */
  let revealStart = 0

  const weatherNow = (): Weather =>
    weather() === 'auto' ? DEFAULT_WEATHER : (weather() as Weather)

  /** 整副重挂（seed / 地形 / 方向变了、或收起解锁）：幕后建好再一帧换掉，不闪白 */
  const rebuild = (): void => {
    revealStart = 0
    const data = map()
    const mine = ++mountToken
    const host = document.createElement('div')
    host.className = 'map_canvas'
    void createHexGridScene(host, {
      grid: data.shape,
      tiles: data.tiles,
      props: data.props,
      revealOf: data.revealOf,
      onStatsChange: setStats,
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
      old?.dispose()
    })
  }

  /** 解锁动画：镜头飞新地中心，图一次铺满，只把新格的透明度扫上去 */
  const growUnlock = async (): Promise<void> => {
    const here = scene
    if (here === null) {
      rebuild()
      return
    }
    const full = map() // 一口气算好，动画只调透明度
    here.flyToTile(full.center)
    here.setMap(full.shape, full.tiles)
    here.setProps(full.props)
    here.setReveal(0)
    revealStart = performance.now()
    await new Promise((resolve) => setTimeout(resolve, REVEAL_MS + 80))
    if (scene !== here) return
    here.setRoads(full.border)
  }

  /** 原地换图（补丁开关）：镜头不动 */
  const syncInPlace = (): void => {
    const data = map()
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
    scene?.advance(0, delta)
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

  const pickSeason = (next: SeasonKind): void => {
    setSeason(next)
    scene?.setSeason(next)
  }
  const pickWeather = (next: Weather | 'auto'): void => {
    setWeather(next)
    scene?.setWeather(next === 'auto' ? DEFAULT_WEATHER : next)
  }
  const toggleDirection = (): void => {
    setDirection(direction() === 'cw' ? 'ccw' : 'cw')
    rebuild()
  }
  const toggleUnlock = (): void => {
    const next = !unlocked()
    setUnlocked(next)
    if (next) void growUnlock()
    else rebuild()
  }
  const togglePatch = (): void => {
    setPatch(!patch())
    if (scene !== null && unlocked()) syncInPlace()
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
        <button type="button" aria-pressed={unlocked()} onClick={toggleUnlock}>
          {unlocked() ? '已解锁第二块' : '解锁第二块'}
        </button>
        <button type="button" aria-pressed={patch()} onClick={togglePatch}>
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
