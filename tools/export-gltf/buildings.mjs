/**
 * P3.1 建筑：一座建筑一个阶段一份 GLB（`building.<id>.<stage>.glb`），部件各一个节点；
 * 陆上建筑共用的夯土台只有 `building.foundation.glb` 一份。
 */
import { describeGeometry, partMeta, partsMeta, partsOf, writeModel } from './bake.mjs'

/**
 * 旗：几何以旗杆为原点，按 `anchor` / `yaw` 摆出去（`buildingBatch.ts` 的 flagPieces）。
 * 节点名不带点号：three 的 GLTFLoader 会把 `.` sanitize 掉（`flag.0` → `flag0`），
 * 节点名是 building.json 与 GLB 之间的契约，不能指望加载器原样保留。
 */
function flagsOf(finished, label) {
  return (finished.flags ?? []).map((flag, index) => ({
    ...describeGeometry(`flag-${index}`, flag.geometry, `${label}.flag-${index}`),
    anchor: flag.anchor,
    yaw: flag.yaw,
  }))
}

export async function bakeBuildings({ load, baker, header }) {
  const { BUILDINGS } = await load('/src/game/models/buildings/registry.ts')
  const { buildFoundationGeometry } = await load('/src/game/models/buildings/foundationModel.ts')

  // 注册表没登记 foundation 的建筑都指这一份，不按建筑复制
  const sharedFoundation = writeModel(baker, 'building.foundation.glb', partsOf(buildFoundationGeometry(), 'foundation'))

  const buildings = {}
  for (const [id, model] of Object.entries(BUILDINGS)) {
    const stages = {
      foundation: model.foundation
        ? writeModel(baker, `building.${id}.foundation.glb`, partsOf(model.foundation(), `${id}.foundation`))
        : sharedFoundation,
    }
    if (model.construction) {
      stages.construction = writeModel(baker, `building.${id}.construction.glb`, partsOf(model.construction(), `${id}.construction`))
    }
    const finished = model.finished()
    const finishedParts = partsOf(finished, `${id}.finished`)
    const flags = flagsOf(finished, id)
    // 旗在 GLB 里是节点，在索引里只归 `flags`（带 anchor / yaw），不进 `parts`
    stages.finished = baker.write(`building.${id}.finished.glb`, [...finishedParts, ...flags], {
      parts: partsMeta(finishedParts),
      flags: flags.map(partMeta),
      trees: finished.trees ?? [],
    })
    buildings[id] = { tiles: model.tiles ?? [{ col: 0, row: 0 }], stages }
    const triangles =
      Object.values(stages).reduce(
        (sum, stage) => sum + Object.values(stage.parts).reduce((partSum, part) => partSum + part.triangles, 0),
        0,
      ) + flags.reduce((sum, part) => sum + part.triangles, 0)
    console.log(
      `[bake] 建筑 ${id.padEnd(13)} ${Object.keys(stages).join(' / ')} · ${triangles} 三角形 · ` +
        `${flags.length} 旗 · ${stages.finished.trees.length} 树`,
    )
  }
  return { ...header, buildings }
}
