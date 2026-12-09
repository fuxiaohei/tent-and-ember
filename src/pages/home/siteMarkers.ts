/**
 * 工地与场地头顶的读数：采集中 +4 气泡、满仓 / 暂停 / 采空 / 想走 / 愿望 / 来客小图标、
 * 工地进度环。位置每帧按格子重投影，镜头移动时跟着格子走。
 */
import { createSignal } from 'solid-js'
import { GATHER_BUBBLE_POINTS } from '@src/game/core/balance'
import { jobSlotsOf } from '@src/game/core/construction'
import { sameCoord, tileKey, type TileCoord } from '@src/game/core/hex/coords'
import { moodBandOf } from '@src/game/core/mood'
import type { WorldView } from '@src/game/driver'
import { strings } from '@src/strings'
import type { HeadMarker } from '@src/pages/home/HeadMarkers'
import type { ShowBubble, TileBubble } from '@src/pages/home/TileBubbleView'

/** 正在施工的工地：进度环跟着这一格走 */
export interface BuildingProgress {
  readonly coord: TileCoord
  readonly progress: number
  readonly x: number
  readonly y: number
}

export interface SiteMarkerPort {
  readonly anchorOf: (coord: TileCoord) => { readonly x: number; readonly y: number } | undefined
  readonly bubble: () => TileBubble | null
  readonly showBubble: ShowBubble
  readonly clearBubble: () => void
}

export function createSiteMarkers(port: SiteMarkerPort) {
  const [headMarkers, setHeadMarkers] = createSignal<readonly HeadMarker[]>([])
  const [buildings, setBuildings] = createSignal<readonly BuildingProgress[]>([])
  /** 每座伐木场上一次报到 UI 的「每 4 点」档位 */
  const woodShown = new Map<string, number>()

  /** 采伐气泡、头顶小图标与工地进度环 */
  const syncSites = (view: WorldView): void => {
    // 没有工人的工地：地基上方常驻一条红色提示，盖掉建造进度环
    const stalled = view.sites.find(
      (site) =>
        site.stage !== 'finished' &&
        jobSlotsOf(site.building) > 0 &&
        site.workers.length === 0,
    )
    const shownBubble = port.bubble()
    if (stalled !== undefined) {
      if (
        shownBubble === null ||
        shownBubble.kind !== 'stalled' ||
        !sameCoord(shownBubble.coord, stalled.coord)
      ) {
        port.showBubble(
          'stalled',
          strings.build.stalled,
          strings.build.stalledAria,
          stalled.coord,
          true,
        )
      }
    } else if (shownBubble !== null && shownBubble.kind === 'stalled') {
      port.clearBubble()
    }
    // 采伐气泡：每跨 4 点弹一条 +4
    for (const site of view.sites) {
      const harvest = site.harvest
      if (harvest === undefined) continue
      // 暂停 / 没工人的场不再冒采集气泡；把记录也跟上，恢复后从当前档位接着算
      const key = tileKey(site.coord)
      if (site.paused || site.workers.length === 0) {
        woodShown.set(key, Math.floor(harvest.stored / GATHER_BUBBLE_POINTS))
        continue
      }
      const level = Math.floor(harvest.stored / GATHER_BUBBLE_POINTS)
      const shownLevel = woodShown.get(key)
      woodShown.set(key, level)
      if (port.bubble() === null && shownLevel !== undefined && level > shownLevel) {
        const amount = (level - shownLevel) * GATHER_BUBBLE_POINTS
        port.showBubble(
          'gather',
          `+${amount}`,
          strings.harvest.gatheredAria(strings.resources.name[harvest.resource], amount),
          site.coord,
          false,
          harvest.resource,
        )
      }
    }
    // 头顶小图标：满仓 / 暂停 / 采空的场各一枚（暂停 > 采空 > 满仓），位置跟进度环一样逐帧重投影；
    // 商队驻扎在市场边时，市场头顶再加一枚常驻的可交易药丸（去程 / 回程不给）
    const market = view.sites.find((site) => site.building === 'market')
    const trading =
      market !== undefined &&
      view.caravan !== null &&
      (view.caravan.stage === 'resting' || view.caravan.stage === 'camped')
    const wasHeads = headMarkers()
    const wasByKey = new Map(wasHeads.map((marker) => [tileKey(marker.coord), marker]))
    const nextHeads: HeadMarker[] = [
      ...view.sites
        .filter(
          (site) =>
            site.paused === true ||
            site.harvest?.exhausted === true ||
            site.harvest?.full === true ||
            site.farm?.full === true,
        )
        .map((site) => {
          const at = port.anchorOf(site.coord)
          const was = wasByKey.get(tileKey(site.coord))
          const base = {
            coord: site.coord,
            x: at?.x ?? was?.x ?? 0,
            y: at?.y ?? was?.y ?? 0,
          }
          const resource =
            site.harvest?.exhausted === true ? site.harvest.resource : undefined
          if (site.paused === true) return { ...base, kind: 'paused' as const }
          if (resource === undefined) return { ...base, kind: 'full' as const }
          return { ...base, kind: 'depleted' as const, resource }
        }),
      ...(trading && market !== undefined
        ? (() => {
            const at = port.anchorOf(market.coord)
            const was = wasByKey.get(tileKey(market.coord))
            return [
              {
                coord: market.coord,
                kind: 'trade' as const,
                x: at?.x ?? was?.x ?? 0,
                y: at?.y ?? was?.y ?? 0,
              },
            ]
          })()
        : []),
      // 「想走」小泡：有人在想走档的住处各一枚
      ...[
        ...new Map(
          view.villagers
            .filter((villager) => moodBandOf(villager.mood) === 'leaving')
            .map((villager) => [tileKey(villager.home), villager.home]),
        ).values(),
      ].map((home) => {
        const at = port.anchorOf(home)
        const was = wasByKey.get(tileKey(home))
        return {
          coord: home,
          kind: 'leaving' as const,
          x: at?.x ?? was?.x ?? 0,
          y: at?.y ?? was?.y ?? 0,
        }
      }),
      // 愿望小泡：提的人住处一枚（了结就收）
      ...(() => {
        const info = view.petition
        if (info === null || info.result !== null) return []
        const wisher = view.villagers.find((villager) => villager.id === info.villagerId)
        if (wisher === undefined) return []
        const at = port.anchorOf(wisher.home)
        const was = wasByKey.get(tileKey(wisher.home))
        return [
          {
            coord: wisher.home,
            kind: 'wish' as const,
            x: at?.x ?? was?.x ?? 0,
            y: at?.y ?? was?.y ?? 0,
          },
        ]
      })(),
      // 门外新人小泡：人在等答复期间挂在中心
      ...(() => {
        const waiting = view.guests
        if (waiting === null || waiting.phase !== 'waiting') return []
        const at = port.anchorOf(waiting.center)
        const was = wasByKey.get(tileKey(waiting.center))
        return [
          {
            coord: waiting.center,
            kind: 'guest' as const,
            x: at?.x ?? was?.x ?? 0,
            y: at?.y ?? was?.y ?? 0,
          },
        ]
      })(),
    ]
    const headsSame =
      nextHeads.length === wasHeads.length &&
      nextHeads.every((marker, index) => {
        const was = wasHeads[index]!
        if (was.kind !== marker.kind) return false
        if (was.kind === 'depleted' && marker.kind === 'depleted' && was.resource !== marker.resource) {
          return false
        }
        return (
          sameCoord(was.coord, marker.coord) && was.x === marker.x && was.y === marker.y
        )
      })
    if (!headsSame) setHeadMarkers(nextHeads)
    // 工地进度环：每个在建工地各一条，建成的收起；每帧重投影，镜头移动时跟着格子
    const rings = buildings()
    const wasRings = new Map(rings.map((ring) => [tileKey(ring.coord), ring]))
    const nextRings = view.sites
      .filter((site) => site.stage !== 'finished')
      // 没有工人的工地不画进度环：位置让给那条红色提示
      .filter((site) => !(jobSlotsOf(site.building) > 0 && site.workers.length === 0))
      .map((site) => {
        const at = port.anchorOf(site.coord)
        const was = wasRings.get(tileKey(site.coord))
        return {
          coord: site.coord,
          progress: site.progress,
          x: at?.x ?? was?.x ?? 0,
          y: at?.y ?? was?.y ?? 0,
        }
      })
    const ringsSame =
      nextRings.length === rings.length &&
      nextRings.every((ring, index) => {
        const was = rings[index]!
        return (
          sameCoord(was.coord, ring.coord) &&
          was.progress === ring.progress &&
          was.x === ring.x &&
          was.y === ring.y
        )
      })
    if (!ringsSame) setBuildings(nextRings)
  }

  return { headMarkers, buildings, syncSites }
}
