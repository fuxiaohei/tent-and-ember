/**
 * 照片模式：藏 HUD、暂停世界、只留底部浮条。
 *
 * 进入时记下倍率 / 季节 / 天气档，退出原样还原；拍照按世界日历命名下载。
 */
import { createSignal } from 'solid-js'
import { clockSecondsOfPhase, dayPhaseAt, type DayPhase } from '@src/game/core/dayPhase'
import type { GameCalendar, GameSpeed } from '@src/game/core/gameTime'
import type { SeasonKind } from '@src/game/core/season'
import type { Weather } from '@src/game/core/weather'
import type { GameDriver } from '@src/game/driver'
import { strings } from '@src/strings'
import { downloadPhoto, photoFileName } from '@src/pages/home/photoName'

export interface PhotoModeDeps {
  driver(): GameDriver | null
  season(): SeasonKind
  weatherPick(): Weather | 'auto' | 'paused'
  calendar(): GameCalendar
  mapName(): string
  setSpeed(next: GameSpeed): void
  pickSeason(next: SeasonKind): void
  pickWeather(next: Weather | 'auto' | 'paused'): void
  cancelPlacing(): void
  closeDock(): void
}

export function createPhotoMode(deps: PhotoModeDeps) {
  const [photo, setPhoto] = createSignal(false)
  /** 浮条的时段档：进来从当前时段起手 */
  const [photoPhase, setPhotoPhase] = createSignal<DayPhase>('day')
  /** 拍照进行中：浮条按钮禁用 */
  const [photoCapturing, setPhotoCapturing] = createSignal(false)
  /** 浮条内的提示：存不下时 2 秒自收，照片模式不弹 toast */
  const [photoHint, setPhotoHint] = createSignal('')
  /** 进照片模式前的倍率 / 季节 / 天气档：退出原样还原 */
  let speedBeforePhoto: GameSpeed = 0
  let seasonBeforePhoto: SeasonKind = 'spring'
  let weatherPickBeforePhoto: Weather | 'auto' | 'paused' = 'auto'
  let photoHintTimer = 0

  /** 进照片模式：记下倍率 / 季节 / 天气档，收掉选中与面板，世界暂停 */
  const enterPhoto = (): void => {
    const driver = deps.driver()
    if (driver === null || photo()) return
    speedBeforePhoto = driver.speed()
    seasonBeforePhoto = deps.season()
    weatherPickBeforePhoto = deps.weatherPick()
    driver.setSpeed(0)
    deps.setSpeed(driver.speed())
    driver.select(null)
    driver.focusVillager(null)
    deps.cancelPlacing()
    deps.closeDock()
    setPhotoPhase(dayPhaseAt(driver.view().seconds).phase)
    setPhoto(true)
  }

  /** 退照片模式：清时钟覆盖，季节 / 天气档还原（自动档当场重算），倍率还原 */
  const exitPhoto = (): void => {
    if (!photo()) return
    setPhoto(false)
    deps.driver()?.setClockOverride(null)
    deps.pickSeason(seasonBeforePhoto)
    deps.pickWeather(weatherPickBeforePhoto)
    const driver = deps.driver()
    if (driver !== null) {
      driver.setSpeed(speedBeforePhoto)
      deps.setSpeed(driver.speed())
    }
  }

  /** 取景时段：只换场景色调，世界时钟不动 */
  const pickPhotoPhase = (phase: DayPhase): void => {
    setPhotoPhase(phase)
    deps.driver()?.setClockOverride(clockSecondsOfPhase(phase))
  }

  /** 拍照：PNG 按世界日历命名下载；存不下在浮条提示 2 秒 */
  const takePhoto = (): void => {
    const driver = deps.driver()
    if (driver === null || photoCapturing()) return
    setPhotoCapturing(true)
    void driver.capturePhoto().then((blob) => {
      setPhotoCapturing(false)
      if (blob === null) {
        setPhotoHint(strings.photo.failed)
        window.clearTimeout(photoHintTimer)
        photoHintTimer = window.setTimeout(() => setPhotoHint(''), 2000)
        return
      }
      const calendar = deps.calendar()
      downloadPhoto(
        blob,
        photoFileName(deps.mapName(), calendar.year, calendar.season, calendar.day),
      )
    })
  }

  const dispose = (): void => {
    window.clearTimeout(photoHintTimer)
  }

  return {
    photo,
    photoPhase,
    photoCapturing,
    photoHint,
    enterPhoto,
    exitPhoto,
    pickPhotoPhase,
    takePhoto,
    dispose,
  }
}
