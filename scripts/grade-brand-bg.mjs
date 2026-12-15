/**
 * 品牌取景第三步：start-bg 调色——天空是单一平色（夜色半透叠页面灰底），
 * 键出后换黄昏渐变（顶蓝灰 → 地平暖橙），地面 / 树 / 篝火不动。
 * 用法：node scripts/grade-brand-bg.mjs（先跑 shoot-brand-bg.mjs）→ temp/start-bg-graded.png
 */
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'

const ROOT = fileURLToPath(new URL('..', import.meta.url))

const PORT = 9568
const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()
const t = list.find((x) => x.type === 'page')
const ws = new WebSocket(t.webSocketDebuggerUrl)
await new Promise((r) => (ws.onopen = r))
let id = 0; const pend = new Map()
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m.result); pend.delete(m.id) } }
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })) })
const ev = async (expression) => { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails)); return r.result.value }

const dataUrl = await ev(`(async () => {
  const img = new Image()
  img.src = '/temp/start-bg-raw.png'
  await img.decode()
  const c = document.createElement('canvas')
  c.width = img.width; c.height = img.height
  const ctx = c.getContext('2d')
  ctx.drawImage(img, 0, 0)
  const d = ctx.getImageData(0, 0, c.width, c.height)
  const px = d.data
  const sky = [px[0], px[1], px[2]]
  // 黄昏渐变：顶蓝灰 → 中段暖棕 → 地平暖橙
  const stops = [[0, [93, 107, 140]], [0.5, [201, 159, 131]], [0.85, [255, 223, 184]], [1, [255, 232, 205]]]
  const grad = (t) => {
    for (let i = 1; i < stops.length; i++) {
      if (t <= stops[i][0]) {
        const [t0, a] = stops[i - 1], [t1, b] = stops[i]
        const k = (t - t0) / (t1 - t0)
        return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]
      }
    }
    return stops[stops.length - 1][1]
  }
  let n = 0
  // 天空 = 与角连通的平色区域：泛洪填充，避免早黄昏天色接近场景高光时误键地面 / 石顶
  const seen = new Uint8Array(c.width * c.height)
  const stack = [0, c.width - 1, (c.height - 1) * c.width + c.width - 1]
  const near = (o) => Math.abs(px[o] - sky[0]) <= 6 && Math.abs(px[o + 1] - sky[1]) <= 6 && Math.abs(px[o + 2] - sky[2]) <= 6
  while (stack.length > 0) {
    const p = stack.pop()
    if (seen[p]) continue
    seen[p] = 1
    const o = p * 4
    if (!near(o)) continue
    const x = p % c.width, y = (p / c.width) | 0
    const g = grad(y / c.height)
    px[o] = g[0]; px[o + 1] = g[1]; px[o + 2] = g[2]; n++
    if (x > 0) stack.push(p - 1)
    if (x < c.width - 1) stack.push(p + 1)
    if (y > 0) stack.push(p - c.width)
    if (y < c.height - 1) stack.push(p + c.width)
  }
  ctx.putImageData(d, 0, 0)
  return c.toDataURL('image/png')
})()`)
const b64 = dataUrl.split(',')[1]
writeFileSync(resolve(ROOT, 'temp/start-bg-graded.png'), Buffer.from(b64, 'base64'))
console.log('graded bytes', b64.length)
ws.close()
