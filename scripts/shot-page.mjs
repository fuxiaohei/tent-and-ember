/**
 * 验收模板：连上已开调试端口的 Chrome，开页、截图、列页面控件、抓控制台。
 * 用法：node scripts/shot-page.mjs <url> [out.png]，调试端口走 CHROME_DEBUG_PORT（缺省 9568）。
 */
import { writeFileSync } from 'node:fs'

const PORT = process.env.CHROME_DEBUG_PORT ?? '9568'
const url = process.argv[2]
const out = process.argv[3] ?? 'temp/shot.png'
if (!url) throw new Error('用法：node scripts/shot-page.mjs <url> [out.png]')

const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()
const target = list.find((t) => t.type === 'page')
if (!target) throw new Error(`端口 ${PORT} 上没有页面目标（Chrome 要带 --remote-debugging-port 启动）`)
const ws = new WebSocket(target.webSocketDebuggerUrl)
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j })
let id = 0; const pending = new Map(); const logs = []
ws.onmessage = (e) => {
  const m = JSON.parse(e.data)
  if (m.method === 'Runtime.consoleAPICalled') logs.push(`[${m.params.type}] ` + m.params.args.map((a) => a.value ?? a.description ?? '').join(' '))
  if (m.method === 'Runtime.exceptionThrown') logs.push('[exception] ' + (m.params.exceptionDetails?.exception?.description ?? ''))
  if (m.id && pending.has(m.id)) {
    const p = pending.get(m.id); pending.delete(m.id)
    if (m.error) p.reject(new Error(JSON.stringify(m.error))); else p.resolve(m.result)
  }
}
const send = (method, params = {}) => new Promise((resolve, reject) => { const i = ++id; pending.set(i, { resolve, reject }); ws.send(JSON.stringify({ id: i, method, params })) })
const evaluate = async (expression) => {
  const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
  if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails))
  return result.result.value
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
/** 返回截图的 base64，可喂给文末的 diffPixels */
const shot = async (name) => {
  const s = await send('Page.captureScreenshot', { format: 'png' })
  writeFileSync(name, Buffer.from(s.data, 'base64'))
  return s.data
}

await send('Runtime.enable'); await send('Page.enable')
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 2, mobile: false })
await send('Page.navigate', { url })
await sleep(6000)
await shot(out)
console.log('controls:', await evaluate(`[...document.querySelectorAll('button,select,input')].slice(0,40).map((e) => (e.tagName) + ':' + (e.getAttribute('aria-label') ?? e.textContent ?? '').slice(0, 24) + (e.tagName === 'SELECT' ? ' [' + [...e.options].map((o) => o.value).join(',') + ']' : '')).join('\n')`))
console.log('logs:', logs.slice(-10).join('\n'))
ws.close()

// 像素比对片段：两张 shot() 的 base64 逐像素比，验「动效/交互前后画面真的变了」。用时解注释。
// const diffPixels = (a, b) => evaluate(`(async () => {
//   const load = async (src) => { const img = new Image(); img.src = 'data:image/png;base64,' + src; await img.decode()
//     const c = document.createElement('canvas'); c.width = img.width; c.height = img.height
//     const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0); return ctx.getImageData(0, 0, c.width, c.height).data }
//   const x = await load(${JSON.stringify(a)}); const y = await load(${JSON.stringify(b)})
//   let n = 0
//   for (let i = 0; i < x.length; i += 4) if (x[i] !== y[i] || x[i+1] !== y[i+1] || x[i+2] !== y[i+2]) n++
//   return { diffPixels: n, total: x.length / 4 }
// })()`)
