/**
 * 素材页截图：逐座建筑打开 `/assets.html?asset=<id>`，把右侧四宫格（四个视角）截成 webp。
 *
 * 建筑清单不写在这儿：页面里现读 `buildBuildingSpecimens()`（Vite 现编译），加建筑不用改脚本。
 * 打开的是 headless Chrome，要 WebGPU：macOS 上走 Metal，缺了 `--enable-unsafe-webgpu` 只会截到空白格。
 *
 * 页面地址走 `TENT_AND_EMBER_ASSETS_URL`（缺省本机 dev server），带什么查询参数就按什么截，
 * 只把 `asset` 换成当前这一座。用法见 `scripts/README.md`。
 */
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const CHROME = process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
/** 窗口开得比目标尺寸大：四宫格本身要够 1024，截图时再缩 */
const WINDOW = '2200,1600'
/** 等页面上限：加载 / 渲染就绪 / 季节淡入铺开 */
const NAV_TIMEOUT_MS = 15000
const READY_TIMEOUT_MS = 15000
const FADE_MS = 900

const started = Date.now()
/** 打点：跑长任务时能看出卡在加载、等画面还是截图 */
const log = (message) =>
  console.log(`${((Date.now() - started) / 1000).toFixed(1)}s  ${message}`)

const args = {
  out: 'public/images/buildings',
  edge: 1024,
  url: process.env.TENT_AND_EMBER_ASSETS_URL ?? 'http://localhost:5173/assets.html',
  only: [],
}
for (let i = 2; i < process.argv.length; i++) {
  const key = process.argv[i]
  const value = process.argv[i + 1]
  if (key === '--out') args.out = value
  else if (key === '--only') args.only = value.split(',').filter(Boolean)
  else if (key === '--edge') args.edge = Number(value)
  else if (key === '--url') args.url = value
  else throw new Error(`未知参数 ${key}（见 scripts/README.md）`)
  i++
}

/** 当前这一座的地址：沿用环境变量里的查询参数，只换 `asset` */
function assetUrl(id) {
  const url = new URL(args.url)
  url.searchParams.set('asset', id)
  return url.toString()
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** 起一个自己的 Chrome 实例，端口与调试路径交给它自己挑（读 DevToolsActivePort 拿回来） */
async function launchChrome() {
  const profile = mkdtempSync(join(tmpdir(), 'tent-and-ember-shots-'))
  const child = spawn(
    CHROME,
    [
      '--headless=new',
      '--remote-debugging-port=0',
      `--user-data-dir=${profile}`,
      `--window-size=${WINDOW}`,
      '--enable-unsafe-webgpu',
      '--enable-features=Vulkan,WebGPUDeveloperFeatures',
      '--use-angle=metal',
      '--hide-scrollbars',
      '--force-device-scale-factor=1',
      '--no-first-run',
      '--no-default-browser-check',
      'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'ignore'] },
  )
  const portFile = join(profile, 'DevToolsActivePort')
  for (let i = 0; i < 200; i++) {
    try {
      // 第一行端口，第二行浏览器调试路径（带 uuid，不是 /devtools/browser）
      const [port, wsPath] = readFileSync(portFile, 'utf8').trim().split('\n')
      if (Number(port) > 0) return { child, profile, port: Number(port), wsPath }
    } catch {
      await sleep(50)
    }
  }
  child.kill('SIGTERM')
  throw new Error('Chrome 没起来：检查 CHROME_PATH')
}

function openWebSocket(url) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url)
    const timer = setTimeout(() => {
      socket.close()
      reject(new Error(`WebSocket 连不上：${url}`))
    }, 5000)
    socket.addEventListener('open', () => {
      clearTimeout(timer)
      resolve(socket)
    }, { once: true })
    socket.addEventListener('error', () => {
      clearTimeout(timer)
      reject(new Error(`WebSocket 连不上：${url}`))
    }, { once: true })
  })
}

class CDP {
  constructor(ws) {
    this.ws = ws
    this.nextId = 1
    this.pending = new Map()
    this.handlers = new Map()
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data)
      if (msg.id !== undefined) {
        const pending = this.pending.get(msg.id)
        if (!pending) return
        this.pending.delete(msg.id)
        if (msg.error) pending.reject(new Error(JSON.stringify(msg.error)))
        else pending.resolve(msg.result)
        return
      }
      for (const handler of this.handlers.get(msg.method) ?? []) handler(msg.params)
    })
  }

  send(method, params = {}, sessionId) {
    const id = this.nextId++
    const payload = { id, method, params }
    if (sessionId) payload.sessionId = sessionId
    this.ws.send(JSON.stringify(payload))
    return new Promise((resolve, reject) => {
      // 命令不回话时别让整个脚本干等：报出是哪个方法
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new Error(`CDP ${method} 20s 没回话`))
      }, 20000)
      this.pending.set(id, {
        resolve: (value) => {
          clearTimeout(timer)
          resolve(value)
        },
        reject: (error) => {
          clearTimeout(timer)
          reject(error)
        },
      })
    })
  }

  on(method, handler) {
    if (!this.handlers.has(method)) this.handlers.set(method, [])
    this.handlers.get(method).push(handler)
  }
}

const chrome = await launchChrome()
log(`Chrome 起来（端口 ${chrome.port}）`)
const ws = await openWebSocket(`ws://127.0.0.1:${chrome.port}${chrome.wsPath}`)
log('DevTools 连上')
const cdp = new CDP(ws)

try {
  const { targetInfos } = await cdp.send('Target.getTargets')
  let pageTarget = targetInfos.find((t) => t.type === 'page')
  if (!pageTarget) {
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' })
    pageTarget = { targetId }
  }
  const { sessionId } = await cdp.send('Target.attachToTarget', {
    targetId: pageTarget.targetId,
    flatten: true,
  })
  await cdp.send('Page.enable', {}, sessionId)
  await cdp.send('Runtime.enable', {}, sessionId)

  let loaded = false
  cdp.on('Page.loadEventFired', () => {
    loaded = true
  })

  const evaluate = async (expression) => {
    const res = await cdp.send(
      'Runtime.evaluate',
      { expression, returnByValue: true, awaitPromise: true },
      sessionId,
    )
    if (res.exceptionDetails) throw new Error(JSON.stringify(res.exceptionDetails))
    return res.result.value
  }

  /** 导航到 url，返回等 load 的毫秒数 */
  const navigate = async (url) => {
    const since = Date.now()
    loaded = false
    await cdp.send('Page.navigate', { url }, sessionId)
    const deadline = Date.now() + NAV_TIMEOUT_MS
    while (Date.now() < deadline) {
      if (loaded) return Date.now() - since
      // load 事件偶尔在导航刚开始就丢了：顺便看下文档状态；导航中取不到就当没就绪
      const state = await evaluate('document.readyState').catch(() => null)
      if (state === 'complete') return Date.now() - since
      await sleep(50)
    }
    throw new Error(`页面 ${NAV_TIMEOUT_MS}ms 没加载完：${url}`)
  }

  // 建筑清单由页面里的样张表给出，脚本不另抄一份
  log(`加载 ${args.url}（${await navigate(args.url)}ms）`)
  const buildings = await evaluate(
    `import('/src/game/core/hex/specimens.ts')
      .then((m) => m.buildBuildingSpecimens().map((s) => s.id))`,
  )
  if (!Array.isArray(buildings) || buildings.length === 0) {
    throw new Error('没读到建筑清单：素材页的样张表改了？')
  }

  const picked = args.only.length > 0 ? buildings.filter((id) => args.only.includes(id)) : buildings
  const unknown = args.only.filter((id) => !buildings.includes(id))
  if (unknown.length > 0) throw new Error(`没有这些建筑：${unknown.join(', ')}`)

  log(`建筑 ${buildings.length} 座，这次截 ${picked.length} 座`)
  const outDir = resolve(args.out)
  mkdirSync(outDir, { recursive: true })

  for (const id of picked) {
    const index = String(buildings.indexOf(id) + 1).padStart(2, '0')
    const navMs = await navigate(assetUrl(id))
    const readySince = Date.now()

    // 等画面真的出来：三角形数不再是 '--'，且没有「不支持 WebGPU」的提示
    const deadline = Date.now() + READY_TIMEOUT_MS
    for (;;) {
      const state = await evaluate(`(() => {
        const stat = document.querySelector('.assets_stat-value')?.textContent?.trim() ?? ''
        const canvas = document.querySelector('.assets_gallery canvas')
        return {
          stat,
          drawn: !!canvas && canvas.width > 0,
          unsupported: document.querySelector('.assets_message')?.textContent ?? '',
        }
      })()`)
      if (state.unsupported) throw new Error(`${id}：${state.unsupported}`)
      if (state.drawn && state.stat !== '' && state.stat !== '--') break
      if (Date.now() > deadline) throw new Error(`${id}：画面一直没出来`)
      await sleep(100)
    }
    const readyMs = Date.now() - readySince
    await sleep(FADE_MS)

    // 只截四宫格本体：放大按钮压在第一格角上，先藏掉
    await evaluate(`(() => {
      const style = document.createElement('style')
      style.textContent = '.assets_zoom{display:none!important}'
      document.head.appendChild(style)
      return true
    })()`)
    await sleep(120)

    const rect = await evaluate(`(() => {
      const r = document.querySelector('.assets_gallery').getBoundingClientRect()
      return { x: r.x, y: r.y, width: r.width, height: r.height }
    })()`)
    const scale = args.edge / Math.min(rect.width, rect.height)
    const shotSince = Date.now()
    const shot = await cdp.send(
      'Page.captureScreenshot',
      { format: 'webp', quality: 92, clip: { ...rect, scale } },
      sessionId,
    )
    const file = join(outDir, `${index}-${id}.webp`)
    writeFileSync(file, Buffer.from(shot.data, 'base64'))
    log(
      `${index} ${id}  ${Math.round(rect.width * scale)}x${Math.round(rect.height * scale)}` +
        `  加载 ${navMs}ms / 就绪 ${readyMs}ms / 截图 ${Date.now() - shotSince}ms  → ${file}`,
    )
  }
} finally {
  ws.close()
  chrome.child.kill('SIGTERM')
  // 等它真退干净再清临时 profile，不然 Chrome 还在往里写
  await new Promise((resolve) => {
    const timer = setTimeout(resolve, 3000)
    chrome.child.once('exit', () => {
      clearTimeout(timer)
      resolve()
    })
  })
  rmSync(chrome.profile, { recursive: true, force: true, maxRetries: 5 })
}
