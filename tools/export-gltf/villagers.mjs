/**
 * P3.2 村民侧：村民套件、工具、推车、驮驴、商队。
 *
 * 村民种子 = `mixSeed(mapSeed, home.col, home.row, …, id)`，随地图变 —— 整只村民烘不出来。
 * 改烘「套件」：每根骨头在每种选项组合下的一份部件，逐顶点记 调色板槽位 + 基色 + 光照乘子；
 * Go 侧按配方（移植 `villagerRecipe`）挑部件、换色、按体型缩放、挂到骨架上。
 * 驴（商队固定种子）、工具、车、牵绳、驻扎营地是静态的，照常整份烘。
 */
import { describeGeometry, partOf, partsOf, writeModel } from './bake.mjs'

/** 调色板槽位：`_SLOT` 0 = 固定色（直接用 `_BASE`），1..6 按配方下标取色板 */
const SLOTS = [
  { id: 1, name: 'skin', field: 'skin', palette: (style) => style.SKIN_TONES },
  { id: 2, name: 'hair', field: 'hairColor', palette: (style) => style.HAIR_COLORS },
  { id: 3, name: 'hat', field: 'hatColor', palette: (style, recipe) => style.HAT_COLORS[recipe.hat] },
  { id: 4, name: 'shirt', field: 'shirt', palette: (style) => style.SHIRT_COLORS },
  { id: 5, name: 'pants', field: 'pants', palette: (style) => style.PANTS_COLORS },
  { id: 6, name: 'shoe', field: 'shoe', palette: (style) => style.SHOE_COLORS },
]

/** `buildVillagerTool` 的 switch 里有几何的五个动作（`VillagerAction` 只是类型，没有清单） */
const TOOL_ACTIONS = ['build', 'chop', 'quarry', 'fish', 'harvest', 'clay']

/** 套件自检：拼装结果与 TS 整只村民的偏差上限（实测 ~6e-8，float32 舍入） */
const KIT_TOLERANCE = 1e-6

const colorEntry = (color) => ({ hex: `#${color.getHexString()}`, rgb: [color.r, color.g, color.b] })
const baseColorOf = (style, recipe, slot) => {
  const color = slot.palette(style, recipe)[recipe[slot.field]]
  return [color.r, color.g, color.b]
}

/** 配方：选项与颜色下标都可覆盖（不经过 `villagerRecipe`，直接喂 `buildVillagerGeometry`） */
const recipeOf = (options = {}, colors = {}) => ({
  seed: 0,
  build: 'regular',
  skin: 0,
  hair: 'short',
  hairColor: 0,
  hat: 'bare',
  hatColor: 0,
  coat: 'shirt',
  shirt: 0,
  pants: 0,
  foot: 'shoe',
  shoe: 0,
  pack: 'none',
  ...options,
  ...colors,
})

/**
 * 一块套件：给定选项下某根骨头的部件 + 逐顶点 slot / base / shade。
 * 槽位靠「换一个色板下标再烘一次」探测：颜色变了的顶点属于该槽位，光照乘子 = 烘焙色 ÷ 基色。
 */
function bakePiece(style, build, bone, options, label) {
  const partOfBone = (figure) => figure.parts.find((part) => part.bone === bone)
  const reference = recipeOf(options)
  const refPart = partOfBone(build(reference))
  const position = refPart.geometry.getAttribute('position').array
  const color = refPart.geometry.getAttribute('color').array
  const count = position.length / 3
  const slot = new Float32Array(count)
  const base = new Float32Array(color.length)
  const shade = new Float32Array(color.length).fill(1)
  for (const entry of SLOTS) {
    const palette = entry.palette(style, reference)
    if (palette.length < 2) continue
    // 探测下标必须与参考不同，否则探不出差异（原来相等时 skip 会漏槽位）
    let probeIndex = palette.length - 1
    if (probeIndex === reference[entry.field]) probeIndex = 0
    const probed = partOfBone(build(recipeOf(options, { [entry.field]: probeIndex })))
    const probePosition = probed.geometry.getAttribute('position').array
    const probeColor = probed.geometry.getAttribute('color').array
    for (let index = 0; index < position.length; index++) {
      if (probePosition[index] !== position[index]) throw new Error(`[bake] ${label}: 探测 ${entry.name} 时位置变了`)
    }
    const refBase = baseColorOf(style, reference, entry)
    for (let vertex = 0; vertex < count; vertex++) {
      const changed =
        color[vertex * 3] !== probeColor[vertex * 3] ||
        color[vertex * 3 + 1] !== probeColor[vertex * 3 + 1] ||
        color[vertex * 3 + 2] !== probeColor[vertex * 3 + 2]
      if (!changed) continue
      if (slot[vertex] !== 0) throw new Error(`[bake] ${label}[${vertex}]: 同时落在两个槽位`)
      slot[vertex] = entry.id
      for (let channel = 0; channel < 3; channel++) {
        base[vertex * 3 + channel] = refBase[channel]
        shade[vertex * 3 + channel] = color[vertex * 3 + channel] / refBase[channel]
      }
    }
  }
  for (let vertex = 0; vertex < count; vertex++) {
    if (slot[vertex] !== 0) continue
    for (let channel = 0; channel < 3; channel++) base[vertex * 3 + channel] = color[vertex * 3 + channel]
  }
  return { position, slot, base, shade }
}

const matches = (options, recipe) =>
  Object.entries(options).every(([key, allowed]) => (Array.isArray(allowed) ? allowed : [allowed]).includes(recipe[key]))

export async function bakeVillagers({ load, baker, header }) {
  const style = await load('/src/game/models/villager/villagerStyle.ts')
  const { buildVillagerGeometry } = await load('/src/game/models/villager/villagerModel.ts')
  const { villagerRecipe } = await load('/src/game/models/villager/villagerRecipe.ts')
  const { villagerSwatch } = await load('/src/game/models/villager/villagerSwatch.ts')
  const { buildVillagerTool } = await load('/src/game/models/villager/villagerTool.ts')
  const { buildVillagerCart } = await load('/src/game/models/villager/villagerCart.ts')
  const donkey = await load('/src/game/models/villager/donkeyModel.ts')
  const caravan = await load('/src/game/models/villager/caravanModel.ts')
  const { PALETTE } = await load('/src/game/models/kit/palette.ts')

  // —— 村民套件 ——
  const pieces = []
  const kit = []
  /** `bakeOptions` 是烘焙时喂给 TS 的配方值；`matchOptions` 是 Go 侧挑块用的条件（值可以是允许值数组） */
  const addPiece = (role, bones, bakeOptions, bakedFrom, file, matchOptions = bakeOptions) => {
    const piece = bakePiece(style, buildVillagerGeometry, bakedFrom, bakeOptions, file)
    const part = partOf(
      role,
      `villager-${role}`,
      [
        { semantic: 'POSITION', itemSize: 3, array: piece.position },
        { semantic: '_BASE', itemSize: 3, array: piece.base },
        { semantic: '_SHADE', itemSize: 3, array: piece.shade },
        { semantic: '_SLOT', itemSize: 1, array: piece.slot },
      ],
      file,
    )
    kit.push({ role, bones, options: matchOptions, piece })
    pieces.push({ role, bones, options: matchOptions, ...writeModel(baker, file, [part]) })
  }
  for (const hair of style.VILLAGER_HAIRS) {
    for (const hat of style.VILLAGER_HATS) {
      addPiece('head', ['head'], { hair, hat }, 'head', `villager.head.${hair}.${hat}.glb`)
    }
  }
  for (const coat of style.VILLAGER_COATS) {
    for (const pack of style.VILLAGER_PACKS) {
      addPiece('chest', ['chest'], { coat, pack }, 'chest', `villager.chest.${coat}.${pack}.glb`)
    }
  }
  // 背篓挂在胸骨上，髋骨用的还是「没有随身件」那一块
  addPiece('hips', ['hips'], { pack: 'none' }, 'hips', 'villager.hips.none.glb', { pack: ['none', 'basket'] })
  addPiece('hips', ['hips'], { pack: 'pouch' }, 'hips', 'villager.hips.pouch.glb')
  addPiece('shin', ['shinL', 'shinR'], { foot: 'shoe' }, 'shinL', 'villager.shin.shoe.glb')
  addPiece('shin', ['shinL', 'shinR'], { foot: 'bare' }, 'shinL', 'villager.shin.bare.glb')
  addPiece('leg', ['legL', 'legR'], {}, 'legL', 'villager.leg.glb')
  addPiece('arm', ['armL', 'armR'], {}, 'armL', 'villager.arm.glb')
  addPiece('foreArm', ['foreArmL', 'foreArmR'], {}, 'foreArmL', 'villager.fore-arm.glb')

  /** 按配方拼一只村民：每根骨头挑中选项的部件，换色、按体型缩放 —— Go 侧照此写 */
  const assemble = (recipe) => {
    const shape = style.BUILD_SHAPES[recipe.build]
    const out = new Map()
    for (const entry of kit) {
      if (!matches(entry.options, recipe)) continue
      for (const bone of entry.bones) {
        if (out.has(bone)) throw new Error(`[bake] 套件 ${bone} 同时匹配到两块（${JSON.stringify(recipe)}）`)
        const { position, slot, base, shade } = entry.piece
        const scaled = new Float32Array(position.length)
        const color = new Float32Array(position.length)
        for (let vertex = 0; vertex < slot.length; vertex++) {
          scaled[vertex * 3] = position[vertex * 3] * shape.girth
          scaled[vertex * 3 + 1] = position[vertex * 3 + 1] * shape.height
          scaled[vertex * 3 + 2] = position[vertex * 3 + 2] * shape.girth
          const entrySlot = slot[vertex] === 0 ? null : SLOTS[slot[vertex] - 1]
          const paletteColor = entrySlot === null ? null : baseColorOf(style, recipe, entrySlot)
          for (let channel = 0; channel < 3; channel++) {
            const baseValue = paletteColor === null ? base[vertex * 3 + channel] : paletteColor[channel]
            color[vertex * 3 + channel] = baseValue * shade[vertex * 3 + channel]
          }
        }
        out.set(bone, { position: scaled, color })
      }
    }
    return out
  }

  // —— 贴地影：按体型各烘一份（TS 只按 girth 缩 x/z） ——
  const shadows = {}
  for (const build of style.VILLAGER_BUILDS) {
    const figure = buildVillagerGeometry(recipeOf({ build }))
    shadows[build] = writeModel(baker, `villager.shadow.${build}.glb`, [describeGeometry('shadow', figure.shadow, `villager.shadow.${build}`)])
  }

  // —— 工具（挂在 foreArmR 上，坐标以肘关节为原点）与推车（以村民脚下为原点） ——
  const tools = {}
  for (const action of TOOL_ACTIONS) {
    const geometry = buildVillagerTool(action)
    if (geometry === null) throw new Error(`[bake] 工具 ${action} 没有几何（TOOL_ACTIONS 与 villagerTool.ts 不同步了）`)
    tools[action] = writeModel(baker, `villager-tool.${action}.glb`, [describeGeometry('tool', geometry, `tool.${action}`)])
  }
  const cart = writeModel(baker, 'villager-cart.glb', partsOf(buildVillagerCart(), 'villager-cart'))

  // —— 商队：站位 / 牵绳 / 驻扎 ——
  const setups = {}
  for (const setup of ['rest', 'walk']) {
    const one = caravan.buildCaravan(setup)
    setups[setup] = {
      people: one.people.map((person) => ({ seed: person.seed, spot: person.spot })),
      donkeys: one.donkeys.map((entry) => ({
        seed: entry.recipe.seed,
        recipe: entry.recipe,
        spot: entry.spot,
        grazing: entry.grazing,
        pennant: entry.pennant,
        ...(entry.scale === undefined ? {} : { scale: entry.scale }),
      })),
      rope: writeModel(baker, `caravan.rope.${setup}.glb`, [describeGeometry('rope', one.rope, `caravan.rope.${setup}`)]),
    }
  }
  const camp = caravan.buildCaravanCamp()
  const campDonkeys = camp.donkeys.map((entry) => ({
    seed: entry.recipe.seed,
    recipe: entry.recipe,
    spot: entry.spot,
    grazing: entry.grazing,
    pennant: entry.pennant,
    ...(entry.scale === undefined ? {} : { scale: entry.scale }),
  }))

  // —— 驮驴：商队与驻扎用到的种子各烘一头（领队插小旗） ——
  const donkeySeeds = new Map()
  for (const setup of Object.values(setups)) for (const entry of setup.donkeys) donkeySeeds.set(entry.seed, entry.pennant)
  for (const entry of campDonkeys) donkeySeeds.set(entry.seed, entry.pennant)
  const donkeyFigures = {}
  let donkeySkeleton = null
  for (const [seed, pennant] of donkeySeeds) {
    const recipe = donkey.donkeyRecipe(seed)
    const figure = donkey.buildDonkeyGeometry(recipe, pennant)
    donkeySkeleton = figure.bones.map((bone) => ({ name: bone.name, parent: bone.parent, pivot: bone.pivot }))
    const parts = figure.parts.map((part) => describeGeometry(part.bone, part.geometry, `donkey.${seed}.${part.bone}`))
    parts.push(describeGeometry('shadow', figure.shadow, `donkey.${seed}.shadow`))
    donkeyFigures[seed] = { seed, recipe, pennant, ...writeModel(baker, `donkey.${seed}.glb`, parts) }
  }

  // —— 套件自检：拼几只村民与 TS 整只对拍（含商队那两个人） ——
  const seeds = [
    ...new Set([
      ...Object.values(setups).flatMap((setup) => setup.people.map((person) => person.seed)),
      0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 42, 999, 123456, 20261113, 0xdeadbeef,
    ]),
  ]
  let kitError = 0
  let compared = 0
  for (const seed of seeds) {
    const recipe = villagerRecipe(seed)
    const expected = buildVillagerGeometry(recipe)
    const got = assemble(recipe)
    for (const part of expected.parts) {
      const mine = got.get(part.bone)
      if (mine === undefined) throw new Error(`[bake] 套件缺骨头 ${part.bone}（seed ${seed}）`)
      const position = part.geometry.getAttribute('position').array
      const color = part.geometry.getAttribute('color').array
      if (mine.position.length !== position.length) throw new Error(`[bake] 套件 ${part.bone} 顶点数不符（seed ${seed}）`)
      for (let index = 0; index < position.length; index++) {
        kitError = Math.max(kitError, Math.abs(position[index] - mine.position[index]), Math.abs(color[index] - mine.color[index]))
      }
      compared += 1
    }
  }
  if (kitError > KIT_TOLERANCE) throw new Error(`[bake] 村民套件自检超差：${kitError}`)
  console.log(`[bake] 村民套件 ${pieces.length} 块 · 自检 ${seeds.length} 只 / ${compared} 个部件，最大偏差 ${kitError.toExponential(2)}`)

  const index = {
    ...header,
    skeleton: {
      bones: style.VILLAGER_BONES.map((bone) => ({ name: bone.name, parent: bone.parent, pivot: bone.pivot })),
      builds: style.BUILD_SHAPES,
    },
    slots: SLOTS.map((slot) => ({ id: slot.id, name: slot.name, field: slot.field })),
    palettes: {
      skin: style.SKIN_TONES.map(colorEntry),
      hair: style.HAIR_COLORS.map(colorEntry),
      hat: Object.fromEntries(
        Object.entries(style.HAT_COLORS)
          .filter(([, list]) => list.length > 0)
          .map(([hat, list]) => [hat, list.map(colorEntry)]),
      ),
      shirt: style.SHIRT_COLORS.map(colorEntry),
      pants: style.PANTS_COLORS.map(colorEntry),
      shoe: style.SHOE_COLORS.map(colorEntry),
    },
    swatch: { trim: `#${PALETTE.canvasShade.getHexString()}`, blush: `#${style.BLUSH.getHexString()}` },
    pieces,
    shadows,
    tools: { bone: 'foreArmR', items: tools },
    cart,
    donkeys: {
      skeleton: donkeySkeleton,
      halter: {
        local: donkey.HALTER_LOCAL,
        grazeNeckX: donkey.GRAZE_NECK_X,
        grazeHeadX: donkey.GRAZE_HEAD_X,
        standing: donkey.halterPoint(false),
        grazing: donkey.halterPoint(true),
      },
      figures: donkeyFigures,
    },
    caravan: {
      ...setups,
      camp: { site: writeModel(baker, 'caravan-camp.glb', partsOf(camp.site, 'caravan-camp')), donkeys: campDonkeys },
    },
  }

  const goldens = {
    'villager-recipes.json': {
      note: 'villagerRecipe(seed) 与 villagerSwatch(seed) 的原样输出；Go 侧移植后逐字段对拍',
      entries: Array.from({ length: 256 }, (_, seed) => ({ seed, recipe: villagerRecipe(seed), swatch: villagerSwatch(seed) })),
    },
  }
  return { index, goldens }
}
