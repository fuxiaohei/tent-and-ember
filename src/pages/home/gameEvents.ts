/**
 * 驱动层事件 → 页面动作：选格 / 选中人 / 统计、自动存档、经验与大事记 toast、
 * 建镇总结、落不下去的气泡。只收纯数据，不碰世界与场景。
 */
import type { Setter } from 'solid-js'
import type { AudioEngine } from '@src/game/audio/engine'
import type { PlaceableBuilding } from '@src/game/core/construction'
import type {
  GameDriver,
  GameEvent,
  SceneStats,
  SelectedVillagerView,
  TileSelection,
} from '@src/game/driver'
import { writeSave } from '@src/game/saveStore'
import { strings } from '@src/strings'
import type { ShowBubble } from '@src/pages/home/TileBubbleView'

export interface GameEventPort {
  readonly setTile: Setter<TileSelection | null>
  readonly setVillager: Setter<SelectedVillagerView | null>
  readonly setZoom: Setter<number>
  readonly setStats: Setter<SceneStats | null>
  readonly setFailure: Setter<string | null>
  readonly setPlacing: Setter<PlaceableBuilding | null>
  readonly setCampBuilt: Setter<boolean>
  readonly driver: () => GameDriver | null
  readonly audio: () => AudioEngine | null
  readonly dropAudio: () => void
  readonly musicOn: () => boolean
  readonly sfxOn: () => boolean
  readonly autoSaveOn: () => boolean
  readonly showToast: (text: string) => void
  readonly showBubble: ShowBubble
  /** 建镇成功：抽纪念图并弹总结（弹框状态留在壳里） */
  readonly onTownFounded: () => void
  /** 建城收尾达成：自动拍镇子照片并弹建城总结（弹框状态留在壳里） */
  readonly onCityCompleted: () => void
  readonly onSettled: (ok: boolean) => void
}

export function createGameEventHandler(port: GameEventPort): (event: GameEvent) => void {
  return (event) => {
    switch (event.type) {
      case 'tile-selected':
        port.setTile(event.tile)
        if (event.changed && event.tile?.building !== undefined) {
          port.audio()?.playBuilding(event.tile.building)
        }
        break
      case 'villager-selected':
        port.setVillager(event.villager)
        break
      case 'zoom-changed':
        port.setZoom(event.zoom)
        break
      case 'stats-changed':
        port.setStats(event.stats)
        break
      case 'scene-failed':
        port.setFailure(strings.render.unsupported)
        port.onSettled(false)
        port.dropAudio()
        break
      case 'scene-ready':
        port.onSettled(true)
        if (port.musicOn() || port.sfxOn()) void port.audio()?.unlock()
        break
      case 'day-started': {
        if (!port.autoSaveOn()) break
        // 自动存档：只写自动槽，写完顶部弹一条提示
        const driver = port.driver()
        if (driver !== null && writeSave('auto', driver.saveGame())) {
          port.showToast(strings.save.autoSaved)
        }
        break
      }
      case 'experience-changed':
        port.showToast(
          event.reason === 'milestone'
            ? strings.goals.toast(strings.goals.name[event.goal], event.delta)
            : event.reason === 'order'
              ? strings.trade.order.toast(
                  event.order.map((kind) => strings.resources.name[kind]).join(' + '),
                  event.delta,
                )
              : strings.experience.toast[event.reason](event.delta),
        )
        break
      case 'chronicle-entry':
        port.showToast(
          event.entry.type === 'departure'
            ? strings.mood.departToast(event.entry.name)
            : strings.guests.joined(event.entry.name),
        )
        break
      case 'guests-arrived':
        port.showToast(strings.guests.arrived(event.count))
        break
      case 'guests-expired':
        port.showToast(strings.guests.gone)
        break
      case 'building-placed':
        port.setPlacing(null)
        if (event.building === 'base-camp') port.setCampBuilt(true)
        break
      case 'town-founded':
        port.onTownFounded()
        break
      case 'city-completed':
        port.onCityCompleted()
        break
      case 'build-blocked':
        port.showBubble(
          'blocked',
          strings.build.blocked[event.reason],
          strings.build.blocked[event.reason],
          event.coord,
        )
        break
    }
  }
}
