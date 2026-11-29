/**
 * 世界生成的黄金值：同一 seed 必须长出同一份地图。
 *
 * 夹具由 `npm run params` 生成，换实现（另一个引擎 / 另一种语言）时逐项对照：
 * PRNG 的位运算语义、地形计数、树石摆位哈希、鱼的上限、村民名单。
 */
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { collectGolden } from '../scripts/collect'

const read = (path: string): string =>
  readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

it('黄金值与 test/fixtures/golden.json 一致：生成规则改了就跑 npm run params', () => {
  expect(JSON.parse(read('test/fixtures/golden.json'))).toEqual(collectGolden())
})

it('黄金值夹具不是空壳：每张图都有地块、树和石头，营地有人', () => {
  const golden = collectGolden()
  expect({
    maps: golden.maps.every((map) => map.cells > 0 && map.trees > 0 && map.rocks > 0),
    villagers: golden.villagers.roster.length > 0,
  }).toEqual({ maps: true, villagers: true })
})
