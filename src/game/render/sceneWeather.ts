/**
 * 云影与降水：地块遮罩建一次，云影每次从晴天完整切出去时重掷一套。
 */
import type { Scene } from 'three/webgpu'
import { frameRect, type TileCoord, type TileFrame } from '@src/game/core/hex/coords'
import type { TileMap } from '@src/game/core/hex/tiles'
import { DEFAULT_MAP_SIZE, mapSizeOfFrame } from '@src/game/core/hex/mapSize'
import { cloudCoverageOf, type Weather } from '@src/game/core/weather'
import { layoutCloudShadows } from '@src/game/render/cloudLayout'
import { createCloudShadows, type CloudShadows } from '@src/game/render/cloudShadows'
import { buildMapMask } from '@src/game/render/mapMask'
import { createPrecipitation } from '@src/game/render/precipitation'

export interface WeatherLayerDeps {
  readonly scene: Scene
  readonly frame: TileFrame
  readonly tiles: TileMap
  readonly cells: readonly TileCoord[]
  readonly seed: number
}

export interface WeatherLayer {
  setWeather(next: Weather): void
  advance(
    scaledSeconds: number,
    realSeconds: number,
  ): {
    readonly cloudActive: boolean
    readonly rainActive: boolean
    readonly snowActive: boolean
  }
  dispose(): void
}

export function createWeatherLayer(deps: WeatherLayerDeps): WeatherLayer {
  const { scene, frame, tiles, cells, seed } = deps

  // —— 云影：地块遮罩建一次；每次从晴天完整切到多云 / 雨天时重掷一套影子 ——
  const mask = buildMapMask(frame, tiles)
  const rect = frameRect(frame)
  const mapSize = mapSizeOfFrame(frame) ?? DEFAULT_MAP_SIZE
  let cloudShadows: CloudShadows | null = null
  const rebuildShadows = (): void => {
    if (cloudShadows !== null) {
      scene.remove(cloudShadows.group)
      cloudShadows.dispose()
    }
    const field = layoutCloudShadows(rect, Math.floor(Math.random() * 0x7fffffff), mapSize)
    cloudShadows = createCloudShadows({ field, mask })
    scene.add(cloudShadows.group)
  }
  let weather: Weather = 'sunny'

  // 降水只铺在地块格子上，图外的留白里不下雨 / 不下雪
  const rain = createPrecipitation({ cells, seed, kind: 'rain' })
  const snow = createPrecipitation({ cells, seed, kind: 'snow' })
  scene.add(rain.group)
  scene.add(snow.group)

  return {
    setWeather(next: Weather): void {
      const shadowsVisible = next !== 'sunny'
      // 只在从晴天完整切出去时重掷；快速来回切时沿用同一套云，淡入淡出反向走
      if (shadowsVisible && weather === 'sunny' && (cloudShadows === null || !cloudShadows.isVisible())) {
        rebuildShadows()
      }
      weather = next
      cloudShadows?.setVisible(shadowsVisible)
      cloudShadows?.setCoverage(cloudCoverageOf(next))
      rain.setVisible(next === 'rain')
      snow.setVisible(next === 'snow')
    },
    advance(scaledSeconds: number, realSeconds: number) {
      // 云影与降水的淡入淡出按现实秒走：暂停时也把过渡走完；云的位置与降水下落仍跟倍率
      const cloudActive = cloudShadows?.advance(scaledSeconds, realSeconds) ?? false
      const rainActive = rain.advance(scaledSeconds, realSeconds)
      const snowActive = snow.advance(scaledSeconds, realSeconds)
      return { cloudActive, rainActive, snowActive }
    },
    dispose(): void {
      // 整层会被换图重建：摘干净组，旧云影 / 降水才不会留在场景里
      if (cloudShadows !== null) {
        scene.remove(cloudShadows.group)
        cloudShadows.dispose()
      }
      scene.remove(rain.group, snow.group)
      rain.dispose()
      snow.dispose()
      mask.texture.dispose()
    },
  }
}
