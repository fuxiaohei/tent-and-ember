/**
 * P3.2 田地：一种田四茬各一份 GLB（`field.<field-id>.<stage>.glb`），部件 = 本体 + 贴地影。
 * 四茬只变植株，床与影子共用（`fields/registry.ts`）。
 */
import { partsOf, writeModel } from './bake.mjs'

export async function bakeFields({ load, baker, header }) {
  const { FIELDS, FIELD_OF_CROP } = await load('/src/game/models/fields/registry.ts')
  const { CROP_STAGES } = await load('/src/game/core/hex/specimens.ts')

  const fields = {}
  for (const [id, build] of Object.entries(FIELDS)) {
    const stages = {}
    for (const stage of CROP_STAGES) {
      const parts = partsOf(build(stage), `${id}/${stage}`)
      stages[stage] = writeModel(baker, `field.${id}.${stage}.glb`, parts)
    }
    const crop = Object.keys(FIELD_OF_CROP).find((key) => FIELD_OF_CROP[key] === id)
    if (crop === undefined) throw new Error(`[bake] FIELD_OF_CROP 里没有田 ${id}（crop 会静默丢键）`)
    fields[id] = { crop, stages }
    console.log(`[bake] 田地 ${id.padEnd(13)} ${CROP_STAGES.join(' / ')}`)
  }
  return { ...header, fields }
}
