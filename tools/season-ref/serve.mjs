#!/usr/bin/env node
/**
 * P3.3 换季对照的 TS 参考页：把 tiny-town 的换季渲染（树套件四季色 + 地面 `colorOf` + `seasonBlend`）
 * 摆成与 `spike/season` **同一个场景**（同一份 `scene.json`、同一批 golden 树位、同一台相机），
 * 逐张截图 POST 回来落盘，供逐像素对照。
 *
 * 用法：`node tools/season-ref/serve.mjs`（端口 5199，可用 `PORT` 覆盖），浏览器打开
 * `http://127.0.0.1:5199/season-ref.html`；TS 参考截图落到 `spike/season/ref/<name>.png`（入库，作为对照基线）。
 * 加 query `?aa=1`（开 MSAA）/ `?scale=2`（按 2× 画）是试拍，写到 `spike/season/out/<前缀>-<name>.png`，不动基线。
 *
 * 机制同 `tools/export-gltf/export.mjs`：经 vite 加载 TS 源码，**不向 TS 仓写任何文件**
 * （vite 至多写 `node_modules/.vite` 缓存）。页面本体是虚拟模块（纯 JS，虚拟 id 不走 TS 转换），
 * 场景 / golden 经 `/tt/` 只读喂进去。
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
const REF_DIR = join(REPO_ROOT, 'spike', 'season', 'ref')
const SCRATCH_DIR = join(REPO_ROOT, 'spike', 'season', 'out')
const PORT = Number(process.env.PORT ?? 5199)

const require = createRequire(join(TS_ROOT, 'package.json'))
const { createServer } = await import(pathToFileURL(require.resolve('vite')).href)

mkdirSync(REF_DIR, { recursive: true })
mkdirSync(SCRATCH_DIR, { recursive: true })

const server = await createServer({
  root: TS_ROOT,
  configFile: join(TS_ROOT, 'vite.config.ts'),
  logLevel: 'error',
  server: { port: PORT, strictPort: true, host: '127.0.0.1' },
  plugins: [
    {
      name: 'season-ref',
      resolveId(id) {
        if (id === 'virtual:season-ref.js') return '\0virtual:season-ref.js'
        return null
      },
      load(id) {
        // 页面带 ?bust=<时间戳> 拿模块（浏览器缓存的是旧版虚拟模块时，这一招强制换新）
        if (id.split('?')[0] === '\0virtual:season-ref.js') return readFileSync(join(HERE, 'main.js'), 'utf8')
        return null
      },
      configureServer(dev) {
        dev.middlewares.use(async (req, res, next) => {
          const url = new URL(req.url ?? '/', `http://127.0.0.1:${PORT}`)
          if (url.pathname === '/season-ref.html') {
            const page = readFileSync(join(HERE, 'index.html'), 'utf8').replace('__BUST__', String(Date.now()))
            const html = await dev.transformIndexHtml(req.url ?? '/', page)
            res.setHeader('content-type', 'text/html; charset=utf-8')
            res.end(html)
            return
          }
          if (url.pathname.startsWith('/tt/')) {
            // 只读地把 tiny-town-go 里的场景与 golden 喂给页面
            const file = resolve(REPO_ROOT, url.pathname.slice('/tt/'.length))
            if (!file.startsWith(REPO_ROOT + '/')) {
              res.statusCode = 403
              res.end('forbidden')
              return
            }
            try {
              res.setHeader('content-type', 'application/json; charset=utf-8')
              res.end(readFileSync(file))
            } catch {
              res.statusCode = 404
              res.end('not found')
            }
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
            // scratch=1 是试拍（开抗锯齿 / 2× 这类非基线的组合）：写到 out/，不动入库的基线
            const file = join(url.searchParams.get('scratch') === '1' ? SCRATCH_DIR : REF_DIR, `${name}.png`)
            writeFileSync(file, Buffer.concat(chunks))
            console.log(`[season-ref] 落盘 ${file}（${Buffer.concat(chunks).byteLength} 字节）`)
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
console.log(`[season-ref] http://127.0.0.1:${PORT}/season-ref.html （TS 参考仓 ${TS_ROOT}）`)
