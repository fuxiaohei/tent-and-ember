/**
 * 生成可移植资产：`docs/params.json`、`docs/params.md`、`test/fixtures/golden.json`。
 *
 * 用 vite 的 SSR 加载器跑 `scripts/collect.ts` —— 源码里有 `@src` 别名，Node 直接跑不认识。
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const ROOT = fileURLToPath(new URL('..', import.meta.url))

function write(path, text) {
  const full = resolve(ROOT, path)
  mkdirSync(dirname(full), { recursive: true })
  writeFileSync(full, text)
  console.log(`wrote ${path}`)
}

const server = await createServer({
  root: ROOT,
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'error',
})

try {
  const { collectParams, collectGolden, paramsMarkdown } = await server.ssrLoadModule(
    '/scripts/collect.ts',
  )
  const params = collectParams()
  const golden = collectGolden()
  write('docs/params.json', `${JSON.stringify(params, null, 2)}\n`)
  write('docs/params.md', paramsMarkdown(params))
  write('test/fixtures/golden.json', `${JSON.stringify(golden, null, 2)}\n`)
  console.log(
    `${Object.keys(params.modules).length} modules · ${golden.maps.length} maps · ` +
      `${golden.villagers.roster.length} villagers`,
  )
} finally {
  await server.close()
}
