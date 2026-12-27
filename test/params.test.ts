/**
 * 参数表落盘检查：`docs/params.json` 与 `docs/params.md` 由 `npm run params` 生成。
 *
 * 只守一件会坏的事：改了数值忘了重跑，导出的参考表就跟代码对不上。
 */
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { collectParams, paramsMarkdown } from '../scripts/collect'

const read = (path: string): string =>
  readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

it('docs/params 与代码一致：改了参数就跑 npm run params', () => {
  const params = collectParams()
  expect({
    json: JSON.parse(read('docs/params.json')),
    markdown: read('docs/params.md'),
  }).toEqual({ json: params, markdown: paramsMarkdown(params) })
})
