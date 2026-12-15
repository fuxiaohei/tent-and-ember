/**
 * 植树：timber camp 每 5 个生长期日在覆盖里挑一格种幼林，每格按 8 / 12 个生长期日长成。
 *
 * 两套计时互不影响：下一格只看间隔，成熟只看这一格。冬天两边都停。
 * 幼林先摆成缩小版、木头记 0、不写地面元素 —— 砍不到；长成那一帧换回原尺寸与真实木头，
 * 再补上 forest 元素，之后就是普通林子。
 */
import { System, readResource, writeResource } from '@src/ecs'
import {
  coverageRadiusOf,
  siteCovers,
  stageAt,
} from '@src/game/core/construction'
import { coverageCells } from '@src/game/core/hex/coverage'
import { hexDistance, sameCoord, tileKey } from '@src/game/core/hex/coords'
import { roadTilesOf } from '@src/game/core/hex/roads'
import { withTrees } from '@src/game/core/hex/props'
import {
  COVER_CHANCE,
  YOUNG_TREE_SCALE,
  plantedTreesAt,
  plantingCoverOf,
} from '@src/game/core/hex/trees'
import {
  PLANTING_INTERVAL_SECONDS,
  growableSecondsBetween,
  pickWeighted,
  plantingMatureSeconds,
  plantingWeightOf,
} from '@src/game/core/planting'
import { calendarAt } from '@src/game/core/gameTime'
import { mixSeed, mulberry32 } from '@src/game/core/random'
import { isFrozenSeason } from '@src/game/core/season'
import {
  CaravanPost,
  Grid,
  Plantations,
  Plantings,
  Props,
  Roads,
  Sites,
  Tiles,
  Time,
  type GroveWork,
  type PlantingWork,
} from '@src/game/world/schema'

/** 选格摇点的盐：和营地升级 / 税收分开，换一档不会撞域 */
const PLANTING_PICK_SALT = 6899

export const growPlantings = System(
  'Game/GrowPlantings',
  {
    resources: {
      sites: readResource(Sites),
      tiles: writeResource(Tiles),
      props: writeResource(Props),
      plantings: writeResource(Plantings),
      plantations: readResource(Plantations),
      caravanPost: readResource(CaravanPost),
      roads: readResource(Roads),
      grid: readResource(Grid),
      time: readResource(Time),
    },
  },
  ({ resources }) => {
    const now = resources.time.get().seconds
    const sites = resources.sites.get()
    const states = resources.plantings.get()
    const seed = resources.grid.get().seed
    const fields = resources.plantations.get().flatMap((farm) => farm.order)
    const post = resources.caravanPost.get()?.coord ?? null
    // 土路穿过的格子不种：路面留出来
    const roadCells = new Set(roadTilesOf(resources.roads.get()).map(tileKey))
    let tiles = resources.tiles.get()
    let props = resources.props.get()
    // 冬天不种新的：计时照样冻着，但边界上到点的也不在这时种
    const frozen = isFrozenSeason(calendarAt(now).season)

    const next: PlantingWork[] = []
    for (const camp of sites) {
      if (camp.building !== 'timber-camp') continue
      // 施工中的场还没有幼林，不用记状态
      if (stageAt(camp, now) !== 'finished') continue
      const prev = states.find((state) => sameCoord(state.camp, camp.coord))
      const active = !camp.paused
      // 暂停的场：幼林照旧留着，只把 lastAt 推到当下，恢复后不从暂停那段补
      const seconds = active && prev !== undefined ? growableSecondsBetween(prev.lastAt, now) : 0
      const radius = coverageRadiusOf(camp.building) ?? 0

      // 长成的格子：换回原尺寸的树、补上 forest 元素
      const groves: GroveWork[] = []
      for (const grove of prev?.groves ?? []) {
        const grown = grove.grown + seconds
        if (grown < plantingMatureSeconds(grove.cover)) {
          groves.push({ ...grove, grown })
          continue
        }
        props = withTrees(props, grove.coord, plantedTreesAt(grove.coord, grove.cover, seed))
        tiles = tiles.withElement(
          grove.coord,
          grove.cover === 'dense' ? 'dense-forest' : 'sparse-forest',
        )
      }

      // 下一格：计时到点就挑一格；刚建成的场先把第一格种上
      let elapsed = Math.min(
        (prev?.elapsed ?? PLANTING_INTERVAL_SECONDS) + seconds,
        PLANTING_INTERVAL_SECONDS,
      )
      if (active && !frozen && elapsed >= PLANTING_INTERVAL_SECONDS) {
        const cells = coverageCells(camp.coord, radius, tiles).filter((coord) => {
          const tile = tiles.get(coord)
          if (tile === undefined) return false
          if (plantingCoverOf(coord, tile.terrain, seed) === undefined) return false
          if (siteCovers(sites, coord)) return false
          if (fields.some((field) => sameCoord(field, coord))) return false
          if (post !== null && sameCoord(post, coord)) return false
          if (roadCells.has(tileKey(coord))) return false
          return !props.trees.some((tree) => sameCoord(tree, coord))
        })
        const roll = mulberry32(
          mixSeed(seed, camp.coord.col, camp.coord.row, Math.floor(now), PLANTING_PICK_SALT),
        )()
        const pick = pickWeighted(
          cells,
          (coord) => {
            const tile = tiles.get(coord)!
            return plantingWeightOf(COVER_CHANCE[tile.terrain], hexDistance(camp.coord, coord))
          },
          roll,
        )
        if (pick !== null) {
          const cover = plantingCoverOf(pick, tiles.get(pick)!.terrain, seed)!
          const young = plantedTreesAt(pick, cover, seed).map((tree) => ({
            ...tree,
            scale: tree.scale * YOUNG_TREE_SCALE,
            wood: 0,
            young: true,
          }))
          props = withTrees(props, pick, young)
          groves.push({ coord: pick, cover, grown: 0 })
          elapsed = 0
        }
      }

      next.push({ camp: camp.coord, groves, elapsed, lastAt: now })
    }

    if (tiles !== resources.tiles.get()) resources.tiles.set(tiles)
    if (props !== resources.props.get()) resources.props.set(props)
    const unchanged =
      next.length === states.length &&
      next.every((state, index) => {
        const was = states[index]!
        return (
          sameCoord(was.camp, state.camp) &&
          was.elapsed === state.elapsed &&
          was.lastAt === state.lastAt &&
          was.groves.length === state.groves.length &&
          state.groves.every((grove, at) => {
            const old = was.groves[at]!
            return (
              grove.grown === old.grown &&
              grove.cover === old.cover &&
              sameCoord(grove.coord, old.coord)
            )
          })
        )
      })
    if (!unchanged) resources.plantings.set(next)
  },
)
