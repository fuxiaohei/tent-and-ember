/**
 * P9.2 施工骨架：一座动画一份 GLB（`build.<animation>.glb`），骨的部件各一个节点；
 * 骨表（进场时间窗 / 旗锚点 / 树）与「建筑 → 动画 id」映射在 `build-skeletons.json`。
 *
 * 骨的几何与静态建筑同一套搬运口径（`describeGeometry` / `partsOf`）：骨是 BuildingParts /
 * FlagGeometry / TreeItem 三种之一，时间窗在 `core/buildMotion` 的 BuildEnter 上。
 * 节点名带骨号（`b<i>-<part>` / `b<i>-flag`）：一座 GLB 里多骨共用部件键，靠骨号消歧。
 */
import { describeGeometry, partsOf, writeModel } from './bake.mjs'

/** BuildEnter → JSON（可选字段只写有的，键序照 TS 对象字面量） */
function enterOf(enter) {
  const out = { kind: enter.kind, at: enter.at, span: enter.span }
  if (enter.until !== undefined) out.until = enter.until
  if (enter.drop !== undefined) out.drop = enter.drop
  if (enter.tilt !== undefined) out.tilt = enter.tilt
  if (enter.settle !== undefined) out.settle = enter.settle
  if (enter.from !== undefined) out.from = enter.from
  if (enter.reveal !== undefined) out.reveal = enter.reveal
  return out
}

export async function bakeBuildSkeletons({ load, baker, header }) {
  const { BUILD_SKELETONS } = await load('/src/game/models/buildings/buildSkeletons.ts')
  const { buildBuildingSpecimens } = await load('/src/game/core/hex/specimens.ts')

  // 建筑 → 动画 id（sceneSites 的 bonesOf 同源：样张登记的 animation，没登记的不接骨架）
  const animations = {}
  for (const specimen of buildBuildingSpecimens()) {
    if (specimen.animation !== undefined) animations[specimen.id] = specimen.animation
  }

  const skeletons = {}
  const rawBones = new Map()
  for (const [buildId, factory] of Object.entries(BUILD_SKELETONS)) {
    const bones = factory()
    rawBones.set(buildId, bones)
    const nodes = []
    const entries = []
    let triangles = 0
    bones.forEach((bone, index) => {
      const prefix = `b${index}`
      if (bone.kind === 'parts') {
        // 一骨的部件各一个节点，通道键照 BuildingParts；flameAt / 烟落点记骨级（TS BuildingParts 同形）
        const parts = {}
        const entry = { kind: 'parts', enter: enterOf(bone.enter), parts }
        for (const part of partsOf(bone.parts, `${buildId}.${prefix}`)) {
          const node = `${prefix}-${part.node}`
          nodes.push({ ...part, node })
          triangles += part.triangles
          if (part.at !== undefined) {
            // flame 的 at 是 flameAt、smoke 的 at 是烟柱落点（TS BuildingParts.flameAt / SmokeColumn.at）
            if (part.node === 'flame') entry.flameAt = part.at
            else entry.smokeAt = part.at
          }
          parts[part.node] = node
        }
        entries.push(entry)
      } else if (bone.kind === 'flag') {
        const part = describeGeometry(`${prefix}-flag`, bone.flag.geometry, `${buildId}.${prefix}`)
        nodes.push(part)
        triangles += part.triangles
        entries.push({
          kind: 'flag',
          enter: enterOf(bone.enter),
          flag: { node: `${prefix}-flag`, anchor: bone.flag.anchor, yaw: bone.flag.yaw },
        })
      } else {
        entries.push({ kind: 'trees', enter: enterOf(bone.enter), trees: bone.trees })
      }
    })
    skeletons[buildId] = {
      ...writeModel(baker, `build.${buildId}.glb`, nodes),
      bones: entries,
    }
    console.log(
      `[bake] 骨架 ${buildId.padEnd(22)} ${bones.length} 骨 · ${triangles} 三角形 · ` +
        `${nodes.length} 节点`,
    )
  }
  // golden 对拍基准：骨表与建筑映射。**enter / 旗锚点 / 树用 TS 原样对象**（JSON.stringify
  // 自动省 undefined）——与 index 里 enterOf 的转换产物对拍，序列化丢字段 / 键名错位就红。
  const goldens = {
    'build-skeletons-bones.json': {
      ...header,
      animations,
      skeletons: Object.fromEntries(
        Object.entries(skeletons).map(([id, entry]) => [
          id,
          {
            bones: entry.bones.map((bone, i) => {
              const raw = rawBones.get(id)[i]
              if (bone.kind === 'parts') return { ...bone, enter: raw.enter }
              if (bone.kind === 'flag') {
                return { ...bone, enter: raw.enter, flag: { ...bone.flag, anchor: raw.flag.anchor, yaw: raw.flag.yaw } }
              }
              return { ...bone, enter: raw.enter, trees: raw.trees }
            }),
          },
        ]),
      ),
    },
  }
  return { index: { ...header, animations, skeletons }, goldens }
}
