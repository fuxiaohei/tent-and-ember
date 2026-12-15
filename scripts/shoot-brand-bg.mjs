/**
 * 品牌取景第二步：9568（硬件 GPU）上载入 temp/start-save.json → 照片模式钉黄昏 →
 * 拖镇居中推近 → 干净截图 temp/start-bg-raw.png。先跑 make-brand-save.mjs。
 * 用法：node scripts/shoot-brand-bg.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const PORT = 9568
const save = readFileSync(resolve(ROOT, 'temp/start-save.json'), 'utf8')
const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()
const target = list.find((t) => t.type === 'page')
const ws = new WebSocket(target.webSocketDebuggerUrl)
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j })
let id = 0; const pending = new Map()
ws.onmessage = (e) => {
  const m = JSON.parse(e.data)
  if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); if (m.error) p.reject(new Error(JSON.stringify(m.error))); else p.resolve(m.result) }
}
const send = (method, params = {}) => new Promise((resolve, reject) => { const i = ++id; pending.set(i, { resolve, reject }); ws.send(JSON.stringify({ id: i, method, params })) })
const evaluate = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
  if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails))
  return r.result.value
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const clickText = (sel, re) => evaluate(`(() => {
  const el = [...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => ${re}.test(e.textContent ?? ''))
  if (!el) return 'miss'
  el.click(); return 'ok'
})()`)

await send('Runtime.enable'); await send('Page.enable')
await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false })
await send('Page.navigate', { url: 'http://localhost:6777/' })
await sleep(4000)
// 存档塞进手动槽，重载后走载入列表
await evaluate(`localStorage.setItem('tent-and-ember/save/manual', ${JSON.stringify(save)})`)
await send('Page.navigate', { url: 'http://localhost:6777/' })
await sleep(4000)
console.log('load btn:', await clickText('button', '/Load Game|载入游戏/'))
await sleep(1000)
console.log('slot row:', await evaluate(`(() => {
  const leaf = [...document.querySelectorAll('body *')].find((e) => e.children.length === 0 && /Emberwick/.test(e.textContent ?? ''))
  if (!leaf) return 'miss: ' + [...document.querySelectorAll('button')].map((b) => b.textContent.trim()).join('|')
  const row = leaf.closest('.save_slot-row') ?? leaf.parentElement.parentElement
  const load = [...row.querySelectorAll('button')].find((b) => /Load|载入/.test(b.textContent ?? ''))
  if (!load) return 'no-load-btn'
  load.click(); return 'ok'
})()`))
await sleep(800)
console.log('confirm:', await evaluate(`(() => { const b = document.querySelector('.home_modal-btn-go'); if (!b) return 'miss'; b.click(); return 'ok' })()`))
await sleep(8000)
console.log('photo btn:', await evaluate(`(() => { const b = document.querySelector('[aria-label="Photo mode"], [aria-label="照片模式"]'); if (!b) return 'miss'; b.click(); return 'ok' })()`))
await sleep(3000)
// 钉黄昏 17:30：对比过 17:10（工人收工镇子空、火无晕）弃；17:30 火光 / 人味 / 暖调完整
console.log('phase:', await evaluate(`(() => {
  const bar = document.querySelector('.home_photo-bar')
  if (!bar) return 'no-bar'
  const toggle = [...bar.querySelectorAll('.dropdown-toggle')].find((t) => /时段|Time of day/.test(t.getAttribute('aria-label') ?? ''))
  if (!toggle) return 'no-toggle'
  toggle.click()
  return 'opened'
})()`))
await sleep(600)
console.log('phase pick:', await evaluate(`(() => {
  const opt = [...document.querySelectorAll('.dropdown-option')].find((o) => /黄昏|Dusk/.test(o.textContent ?? ''))
  if (!opt) return 'miss'
  opt.click(); return 'ok'
})()`))
await sleep(1500)
// 收掉浮条与一切浮层，只留画面
await evaluate(`(() => { const s = document.createElement('style'); s.textContent = '.home_photo-bar, .home_toast, [class*=toast], [class*=bubble] { display: none !important; }'; document.head.appendChild(s); return 'ok' })()`)
await sleep(1000)
// 拖镇子到画面中心，再推近（坐标按 2560×1440）
await send('Emulation.setDeviceMetricsOverride', { width: 2560, height: 1440, deviceScaleFactor: 1, mobile: false })
await sleep(1500)
console.log('drag:', await evaluate(`(() => {
  const c = document.querySelector('canvas')
  const fire = (type, x, y, extra = {}) => c.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, button: 0, buttons: 1, clientX: x, clientY: y, pointerId: 7, ...extra }))
  fire('pointerdown', 2350, 450)
  for (let i = 1; i <= 10; i++) fire('pointermove', 2350 + (1280 - 2350) * i / 10, 450 + (720 - 450) * i / 10)
  fire('pointerup', 1280, 720, { buttons: 0 })
  return 'ok'
})()`))
await sleep(1000)
console.log('zoom:', await evaluate(`(() => {
  const c = document.querySelector('canvas')
  for (let i = 0; i < 4; i++) c.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: -240, clientX: 1280, clientY: 720 }))
  return 'ok'
})()`))
await sleep(1500)
// 镇子往左下挪一点：启动页配置卡浮在右半
console.log('nudge:', await evaluate(`(() => {
  const c = document.querySelector('canvas')
  const fire = (type, x, y, extra = {}) => c.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, button: 0, buttons: 1, clientX: x, clientY: y, pointerId: 7, ...extra }))
  fire('pointerdown', 1344, 768)
  for (let i = 1; i <= 8; i++) fire('pointermove', 1344 + (1000 - 1344) * i / 8, 768 + (800 - 768) * i / 8)
  fire('pointerup', 1000, 800, { buttons: 0 })
  return 'ok'
})()`))
await sleep(2000)
const shot = await send('Page.captureScreenshot', { format: 'png' })
writeFileSync(resolve(ROOT, 'temp/start-bg-raw.png'), Buffer.from(shot.data, 'base64'))
console.log('shot saved')
ws.close()
