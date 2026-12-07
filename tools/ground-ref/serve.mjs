#!/usr/bin/env node
/**
 * P4.2 地面层静态对照的 TS 参考页：真实地图（seed 42）的地面 + 湖面 + 网格线，
 * 摆成与 Go `internal/render` 的 shot 测试**同一个场景**（同数据、同相机、同状态），
 * 逐张截图 POST 回来落盘 `testdata/golden/render/ground-ref/<name>.png`（入库，作为对照基线）。
 *
 * 用法：`node tools/ground-ref/serve.mjs`——vite 起页面后用系统 Chrome（playwright-core，
 * channel:'chrome'，同 tools/bake-audio）无头打开渲染并回传，无需手动开浏览器。
 * 机制同 `tools/export-gltf/export.mjs`：经 vite 加载 TS 源码，**不向 TS 仓写任何文件**
 * （vite 至多写 `node_modules/.vite` 缓存）。页面本体是虚拟模块（纯 JS，虚拟 id 不走 TS 转换）。
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(HERE, '..', '..')
const TS_ROOT = process.env.TINY_TOWN_TS_ROOT
  ? resolve(process.env.TINY_TOWN_TS_ROOT)
  : resolve(REPO_ROOT, '..', 'tiny-town')
const REF_DIR = join(REPO_ROOT, 'testdata', 'golden', 'render', 'ground-ref')
const PORT = Number(process.env.PORT ?? 5201)

const require = createRequire(join(TS_ROOT, 'package.json'))
const { createServer } = await import(pathToFileURL(require.resolve('vite')).href)

mkdirSync(REF_DIR, { recursive: true })

const server = await createServer({
  root: TS_ROOT,
  configFile: join(TS_ROOT, 'vite.config.ts'),
  logLevel: 'error',
  server: { port: PORT, strictPort: true, host: '127.0.0.1' },
  plugins: [
    {
      name: 'ground-ref',
      resolveId(id) {
        if (id === 'virtual:ground-ref.js') return '\0virtual:ground-ref.js'
        return null
      },
      load(id) {
        // 页面带 ?bust=<时间戳> 拿模块（浏览器缓存的是旧版虚拟模块时，这一招强制换新）
        if (id.split('?')[0] === '\0virtual:ground-ref.js') return readFileSync(join(HERE, 'main.js'), 'utf8')
        return null
      },
      configureServer(dev) {
        dev.middlewares.use(async (req, res, next) => {
          const url = new URL(req.url ?? '/', `http://127.0.0.1:${PORT}`)
          if (url.pathname === '/ground-ref.html') {
            const page = readFileSync(join(HERE, 'index.html'), 'utf8').replace('__BUST__', String(Date.now()))
            const html = await dev.transformIndexHtml(req.url ?? '/', page)
            res.setHeader('content-type', 'text/html; charset=utf-8')
            res.end(html)
            return
          }
          if (url.pathname === '/save' && req.method === 'POST') {
            const name = url.searchParams.get('name') ?? 'unnamed'
            if (!/^[a-z0-9.-]+$/i.test(name)) {
              res.statusCode = 400
              res.end('bad name')
              return
            }
            const chunks = []
            for await (const chunk of req) chunks.push(chunk)
            const file = join(REF_DIR, `${name}.png`)
            writeFileSync(file, Buffer.concat(chunks))
            console.log(`[ground-ref] 落盘 ${file}（${Buffer.concat(chunks).byteLength} 字节）`)
            res.setHeader('content-type', 'application/json')
            res.end('{"ok":true}')
            return
          }
          next()
        })
      },
    },
  ],
})

await server.listen()
console.log(`[ground-ref] http://127.0.0.1:${PORT}/ground-ref.html （TS 参考仓 ${TS_ROOT}）`)

// —— 无头 Chrome 打开页面渲染（playwright-core，同 tools/bake-audio） ——
const audioRequire = createRequire(join(HERE, '..', 'bake-audio', 'package.json'))
const { chromium } = audioRequire('playwright-core')
const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  const page = await browser.newPage({ viewport: { width: 820, height: 520 } })
  page.on('console', (message) => {
    if (message.type() === 'error') console.error('[page]', message.text())
  })
  await page.goto(`http://127.0.0.1:${PORT}/ground-ref.html`)
  await page.waitForFunction(() => document.title === 'done' || document.title === 'error', null, {
    timeout: 120000,
  })
  const error = await page.evaluate(() => window.__groundRef?.error ?? '')
  if (error) {
    console.error(`[ground-ref] 页面出错：\n${error}`)
    process.exitCode = 1
  } else {
    const shots = await page.evaluate(() => window.__groundRef?.shots ?? 0)
    console.log(`[ground-ref] 完成：${shots} 张 → ${REF_DIR}`)
  }
} finally {
  await browser.close()
  await server.close()
}
