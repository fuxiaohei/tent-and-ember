/**
 * P5.1 图标烘焙：TS `src/ui/icons.tsx`（24×24 线性图标）+ `src/ui/buildMarks.tsx`
 * （48×48 建筑图）+ `src/ui/iconCatalog.ts`（四档分桶）→ Go 侧 `internal/ui/icons/svg/`：
 * 一图一 `.svg` 文件（icons/ 线性图标、marks/ 建筑图）+ `catalog.json` 分桶，
 * 由 `go:embed` 打包进二进制（assets/fonts 同款惯例）。
 *
 * 图标是纯静态 JSX（只有 type 导入、无响应式原语），不走浏览器：
 * esbuild 按 classic JSX 变换成 `__h(...)` 树（harness 在本文件定义），
 * 组件当普通函数调用，序列化成 SVG 文档——TS 的 JSX 与产物
 * 逐属性同源，没有二次创作。唯一的手笔：根 `<svg>` 去掉 width/height
 * （尺寸由 Go 侧 Style 给）+ 补 xmlns。
 *
 * 顺带产出对照表：`out/icons-sheet.html`（带标签）+ `out/icons-ts.png`
 * （系统 Chrome 截图，playwright-core），与 Go 侧 `TestIconSheet` 的
 * `out/icons-go.png` 逐格目检对照。
 *
 * 用法：`npm install && npm run bake`（TINY_TOWN_TS_ROOT 覆盖 TS 参考仓，
 * 缺省上两级 `../tiny-town`，v0.4.0 冻结拷贝）。TS 源变动（参考仓升级）时重烘。
 */
import { createRequire } from 'node:module'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const TOOL_DIR = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(TOOL_DIR, '..', '..')
const TS_ROOT = process.env.TINY_TOWN_TS_ROOT
  ? resolve(process.env.TINY_TOWN_TS_ROOT)
  : resolve(REPO_ROOT, '..', 'tiny-town')
const OUT_DIR = join(TOOL_DIR, 'out')
const SVG_DIR = process.argv[2]
  ? resolve(process.argv[2])
  : join(REPO_ROOT, 'internal', 'ui', 'icons', 'svg')

// —— JSX harness：h() 树 + 序列化 ————————————————————————————————

const FRAG = Symbol('frag')

/** classic JSX 的 factory：函数组件就地调用（props 平凡对象），元素成节点。 */
function h(tag, attrs, ...children) {
  if (typeof tag === 'function') {
    return tag({ ...(attrs ?? {}), children })
  }
  return { tag, attrs: attrs ?? {}, children }
}

globalThis.__h = h
globalThis.__frag = FRAG

function escapeText(s) {
  return String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;')
}

function escapeAttr(s) {
  return String(s).replaceAll('&', '&amp;').replaceAll('"', '&quot;')
}

/** 节点 → XML。数组子节点摊平；null/false 子节点跳过。 */
function serialize(node) {
  if (node == null || node === false || node === true) return ''
  if (Array.isArray(node)) return node.map(serialize).join('')
  if (typeof node === 'string' || typeof node === 'number') return escapeText(node)
  if (node.tag === FRAG) return serialize(node.children)
  const attrs = Object.entries(node.attrs)
    .filter(([, v]) => v != null && v !== false)
    .map(([k, v]) => ` ${k}="${escapeAttr(v)}"`)
    .join('')
  const inner = serialize(node.children)
  return inner ? `<${node.tag}${attrs}>${inner}</${node.tag}>` : `<${node.tag}${attrs}/>`
}

/** 根节点 → 完整 SVG 文档：去 width/height（尺寸归 Go 侧 Style），补 xmlns。 */
function svgDoc(root) {
  if (root == null || root.tag !== 'svg') throw new Error(`根节点不是 svg：${JSON.stringify(root)}`)
  const attrs = { xmlns: 'http://www.w3.org/2000/svg' }
  for (const [k, v] of Object.entries(root.attrs)) {
    if (k === 'width' || k === 'height' || k === 'aria-hidden') continue
    attrs[k] = v
  }
  return serialize({ tag: 'svg', attrs, children: root.children })
}

// —— 打包 TS 模块（esbuild，solid-js 只有 type 导入不进包）————————————

const require = createRequire(import.meta.url)
const esbuild = require('esbuild')

const entry = `
export * as icons from './src/ui/icons.tsx'
export * as marks from './src/ui/buildMarks.tsx'
export * as catalog from './src/ui/iconCatalog.ts'
export * as logo from './src/pages/start/StartLogo.tsx'
`
const built = await esbuild.build({
  stdin: { contents: entry, resolveDir: TS_ROOT, loader: 'ts' },
  bundle: true,
  write: false,
  format: 'esm',
  target: 'esnext',
  jsx: 'transform',
  jsxFactory: '__h',
  jsxFragment: '__frag',
  loader: { '.tsx': 'tsx', '.ts': 'ts' },
})
const code = 'const __h = globalThis.__h, __frag = globalThis.__frag;\n' + built.outputFiles[0].text
const mod = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'))

// —— 烘焙三张表 ————————————————————————————————————————————————

const iconDocs = {} // 键 = TS IconXxx 去掉 Icon 前缀
for (const [name, fn] of Object.entries(mod.icons)) {
  if (!name.startsWith('Icon') || name === 'IconProps' || typeof fn !== 'function') continue
  iconDocs[name.slice(4)] = svgDoc(fn({}))
}

const markDocs = {} // 键 = BUILDING_MARKS 的建筑 id
for (const [id, fn] of Object.entries(mod.marks.BUILDING_MARKS)) {
  markDocs[id] = svgDoc(fn({}))
}

// iconCatalog.ts 的四档分桶（键序 = 侧栏顺序）
const catalogGroups = {}
for (const [group, entries] of Object.entries(mod.catalog.ICON_ENTRIES)) {
  catalogGroups[group] = entries.map((e) => e.name)
}

// 自检：分桶与图标集正好相等（TS test/ui/iconCatalog.test.ts 的镜像）
const bucketed = Object.values(catalogGroups).flat()
const sortedA = [...bucketed].sort().join(',')
const sortedB = Object.keys(iconDocs).sort().join(',')
if (sortedA !== sortedB) {
  throw new Error(`分桶与图标集不齐：桶 ${sortedA} / 图标 ${sortedB}`)
}
for (const [id, doc] of [...Object.entries(iconDocs), ...Object.entries(markDocs)]) {
  if (!/^[A-Za-z0-9-]+$/.test(id)) throw new Error(`${id} 不是合法文件名`)
  if (doc.includes('`')) throw new Error(`${id} 的 SVG 含反引号`)
}

// —— 产物 1：一图一 .svg + catalog.json（go:embed 的资产目录）————————

mkdirSync(join(SVG_DIR, 'icons'), { recursive: true })
mkdirSync(join(SVG_DIR, 'marks'), { recursive: true })
for (const [name, doc] of Object.entries(iconDocs)) {
  writeFileSync(join(SVG_DIR, 'icons', `${name}.svg`), doc + '\n')
}
for (const [id, doc] of Object.entries(markDocs)) {
  writeFileSync(join(SVG_DIR, 'marks', `${id}.svg`), doc + '\n')
}
// 分桶是数组保序（TS ICON_GROUP_IDS 顺序 = 侧栏顺序），Go 侧按序读
const catalog = Object.entries(catalogGroups).map(([id, names]) => ({ id, names }))
writeFileSync(join(SVG_DIR, 'catalog.json'), JSON.stringify(catalog, null, 2) + '\n')
console.log(
  `svg: ${SVG_DIR}（图标 ${Object.keys(iconDocs).length}、建筑图 ${Object.keys(markDocs).length} + catalog.json）`,
)

// 产物 1b：启动页 logo（StartLogo.tsx）→ internal/ui/start/logo.svg。
// 标题字的 class 样式在 app.css（.start_logo-text），烘焙时注入 <style>；
// .start_logo-float 的浮动动画不进文档（P5.7 动画预算）。
const logoRoot = mod.logo.StartLogo({})
// 品牌 SVG 源码用 CSS 变量取 --brand-*；独立 SVG 文档吃不到 CSS 变量，烘进字面量
const BRAND_HEX = {
  canvas: '#dbd3bf', paper: '#f6f5f2', grass: '#cad89f', pine: '#526f46',
  wood: '#9c704f', ember: '#e0894c', flag: '#bf563c', ink: '#3f4a36', gold: '#d1a547',
}
const resolveBrand = (doc) => doc.replace(/var\(--brand-([a-z]+)\)/g, (_, key) => BRAND_HEX[key] ?? '')
// 标题字样式：TS app.css .start_logo-text（v0.4.8 起 40px/800/0.5px 字距/ink 墨色）
const logoDoc = resolveBrand(svgDoc(logoRoot)).replace(
  '>',
  `><style>.start_logo-text{font-family:'Baloo 2',ui-rounded,sans-serif;font-size:40px;font-weight:800;letter-spacing:0.5px;fill:#3f4a36}</style>`,
)
const LOGO_OUT = join(REPO_ROOT, 'internal', 'ui', 'start', 'logo.svg')
mkdirSync(dirname(LOGO_OUT), { recursive: true })
writeFileSync(LOGO_OUT, logoDoc + '\n')
console.log(`svg: ${LOGO_OUT}`)

// —— 产物 2：TS 侧对照表（带标签）+ 截图 ——————————————————————————

mkdirSync(OUT_DIR, { recursive: true })
const cells = [
  ...Object.entries(catalogGroups).flatMap(([group, names]) =>
    names.map((n) => ({ group, name: n, svg: iconDocs[n] })),
  ),
  ...Object.entries(markDocs).map(([id, svg]) => ({ group: 'marks', name: id, svg })),
]
const rows = []
for (let i = 0; i < cells.length; i += 10) {
  rows.push(`<div class="row">${cells
    .slice(i, i + 10)
    .map(
      (c) =>
        `<div class="cell"><div class="box ${c.group === 'marks' ? 'mark' : ''}">${c.svg}</div><div class="label">${c.name}</div></div>`,
    )
    .join('')}</div>`)
}
const html = `<!doctype html><meta charset="utf-8"><title>icons-ts</title>
<style>
body { margin: 16px; background: #eaeaea; font: 11px/1.3 monospace; }
.row { display: flex; gap: 8px; margin-bottom: 8px; }
.cell { width: 96px; text-align: center; }
.box { height: 56px; display: flex; align-items: center; justify-content: center;
  background: #fff; border: 1px solid #d4d4d8; border-radius: 8px; color: #3f3f46; }
.box.mark { height: 64px; }
.label { color: #71717a; overflow: hidden; }
</style>
${rows.join('\n')}
`
const sheetHTML = join(OUT_DIR, 'icons-sheet.html')
writeFileSync(sheetHTML, html)
console.log(`html: ${sheetHTML}`)

try {
  const { chromium } = require('playwright-core')
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  const page = await browser.newPage({ viewport: { width: 1040, height: 800 }, deviceScaleFactor: 2 })
  await page.goto('file://' + sheetHTML)
  await page.screenshot({ path: join(OUT_DIR, 'icons-ts.png'), fullPage: true })
  await browser.close()
  console.log(`png: ${join(OUT_DIR, 'icons-ts.png')}`)
} catch (err) {
  console.warn(`截图跳过（对照表 HTML 照常可用）：${err.message}`)
}
