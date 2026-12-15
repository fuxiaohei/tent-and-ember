/**
 * 地图名字：按种子从 100 个地名里抽一个，同一个 seed 永远同一个名字；也可随机抽一个。
 *
 * 只产出数据，不依赖 three / DOM。
 */
import { hashUnit } from '@src/game/core/random'

/** 地名表：100 个，单个名字不超过 16 个字符（含空格） */
export const MAP_NAME_WORDS = [
  'Willowbrook', 'Greenhollow', 'Brookhaven', 'Maplewood', 'Stonebridge',
  'Ashenmere', 'Ravenscar', 'Elder Mill', 'Oakenford', 'Fernhill',
  'Pebblewick', 'Cloverdale', 'Misty Vale', 'Hazelbury', 'Thornfield',
  'Brightwater', 'Silverspring', 'Redwood Bend', 'Fairmeadow', 'Windmere',
  'Starfall', 'Moonbrook', 'Sunhollow', 'Rainford', 'Snowbell',
  'Cloudrest', 'Cedarwick', 'Birchgate', 'Pinehaven', 'Oakendale',
  'Elmwood', 'Acorn Ridge', 'Berryford', 'Cherrybrook', 'Applecross',
  'Plum Hollow', 'Reedhaven', 'Lakeshore', 'Riverbend', 'Hillcrest',
  'Daleview', 'Meadowgate', 'Forest End', 'Heatherglen', 'Brackenhill',
  'Clover Mill', 'Shoreside', 'Cove Landing', 'Isleview', 'Harborlight',
  'Ashford', 'Briarwood', 'Cinder Hill', 'Dawnmere', 'Eastcliff',
  'Foxglove', 'Glimmer Bay', 'Harveston', 'Ivybridge', 'Juniper Hill',
  'Kestrel Vale', 'Larkhaven', 'Lindenwood', 'Millbrook', 'Nettlefield',
  'Old Orchard', 'Pinecrest', 'Quarryside', 'Rosemead', 'Sagebrook',
  'Thistlewood', 'Upland', 'Violet Bay', 'Wrenfield', 'Yarrowdale',
  'Amberglen', 'Bramblewood', 'Copperhill', 'Dunewatch', 'Emberwick',
  'Falcon Ridge', 'Goldleaf', 'Honeysuckle', 'Ironwood', 'Jade Harbor',
  'Kingswell', 'Larkspur', 'Mossbank', 'Northgate', 'Oakhaven',
  'Primrose', 'Quickwater', 'Ridgeway', 'Saltmarsh', 'Timberline',
  'Umberfield', 'Verdant Vale', 'Wildrose', 'Yewgarden', 'Zephyr Cove',
] as const

/** 种子搅进名字哈希的盐值 */
export const MAP_NAME_SALT = 271

/** 种子 → 地图名字 */
export function mapNameOf(seed: number): string {
  return MAP_NAME_WORDS[Math.floor(hashUnit(seed, MAP_NAME_SALT) * MAP_NAME_WORDS.length)]
}

/** 随机抽一个地名；给了 current 就避开它 */
export function randomMapName(current = ''): string {
  const pool = MAP_NAME_WORDS.filter((name) => name !== current)
  return pool[Math.floor(Math.random() * pool.length)] ?? MAP_NAME_WORDS[0]
}
