#!/usr/bin/env node
/**
 * P3.4 音频烘焙：Playwright + Chrome `OfflineAudioContext` 一次性导出 WAV。
 *
 * 用法：
 *   node tools/bake-audio/bake.mjs                    # 全量烘焙 → cmd/tiny-town/resources/audio/
 *   node tools/bake-audio/bake.mjs --only music.winter,sfx.toast --out /tmp/audio-try
 *   node tools/bake-audio/bake.mjs --out /tmp/audio-try
 *   node tools/bake-audio/bake.mjs --manifest-only    # 不渲染：按落盘 WAV 复核头部并重算 bytes/sha256
 *                                                    #（与 --only 同用时忽略 --only，审计整份清单）
 *
 * 机制同 tools/season-ref/serve.mjs：经 vite 加载 TS 源码（tiny-town 只读，vite 至多写
 * `node_modules/.vite` 缓存），页面是虚拟模块 `virtual:bake-audio.js`；渲染完逐个 WAV
 * POST 到 /bake-write 落盘，元数据经 window.__BAKE__ 收回来写 manifest.json。
 * 浏览器用系统 Chrome（playwright-core channel:'chrome'），与 tiny-town 实跑同一个 Web Audio。
 *
 * 烘焙是确定性的（噪声/混响种子固定、渲染无随机）：同一机器重跑字节一致，可 `sha256` 复核。
 */
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(HERE, '..', '..')
const TS_ROOT = process.env.TINY_TOWN_TS_ROOT
  ? resolve(process.env.TINY_TOWN_TS_ROOT)
  : resolve(REPO_ROOT, '..', 'tiny-town')

const argv = process.argv.slice(2)
const flag = (name) => {
  const at = argv.indexOf(`--${name}`)
  return at >= 0 ? argv[at + 1] : undefined
}
const OUT_DIR = resolve(REPO_ROOT, flag('out') ?? join('cmd', 'tiny-town', 'resources', 'audio'))
const ONLY = flag('only') ?? ''

if (ONLY && !flag('out') && !argv.includes('--manifest-only')) {
  // P6.1 起：--only 允许落正式目录——manifest 改为合并（旧条目剔除本次名单后 append 新条目），
  // 分批烘焙不丢条目（此前是直接拒绝）
  console.log('[bake] --only 落正式目录：manifest 将合并更新（只替换本次名单的条目）')
}
const PORT = Number(process.env.PORT ?? 5201)

if (argv.includes('--manifest-only')) {
  // 不渲染：按落盘 WAV 复核头部并重算 bytes/sha256（修元数据、审计漂移用）。
  const path = join(OUT_DIR, 'manifest.json')
  const manifest = JSON.parse(readFileSync(path, 'utf8'))
  manifest.sounds = await verifyAndHash(manifest.sounds)
  // 孤儿审计：目录里的 WAV 必须都在清单里（--only 落盘子集会留孤儿，这里抓）
  const listed = new Set(manifest.sounds.map((one) => one.file))
  const orphans = readdirSync(OUT_DIR, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.wav') && !listed.has(entry.name))
  if (orphans.length > 0) {
    throw new Error(`[bake] 目录里有清单没有的 WAV：${orphans.join(', ')}`)
  }
  writeFileSync(path, `${JSON.stringify(manifest, null, 2)}\n`)
  console.log(`[bake] manifest-only：${manifest.sounds.length} 个文件复核通过并重算 bytes/sha256 → ${path}`)
  process.exit(0)
}

const require = createRequire(join(TS_ROOT, 'package.json'))
const { createServer } = await import(pathToFileURL(require.resolve('vite')).href)

mkdirSync(OUT_DIR, { recursive: true })

// —— vite dev server：虚拟模块 + 落盘端点（同 tools/season-ref/serve.mjs 的形状）——
const server = await createServer({
  root: TS_ROOT,
  configFile: join(TS_ROOT, 'vite.config.ts'),
  logLevel: 'error',
  server: { port: PORT, strictPort: true, host: '127.0.0.1' },
  plugins: [
    {
      name: 'bake-audio',
      resolveId(id) {
        if (id === 'virtual:bake-audio.js') return '\0virtual:bake-audio.js'
        return null
      },
      load(id) {
        if (id.split('?')[0] === '\0virtual:bake-audio.js') {
          return readFileSync(join(HERE, 'main.js'), 'utf8')
        }
        return null
      },
      configureServer(dev) {
        dev.middlewares.use(async (req, res, next) => {
          const url = new URL(req.url ?? '/', `http://127.0.0.1:${PORT}`)
          if (url.pathname === '/bake.html') {
            const page = readFileSync(join(HERE, 'index.html'), 'utf8').replace('__BUST__', String(Date.now()))
            const html = await dev.transformIndexHtml(req.url ?? '/', page)
            res.setHeader('content-type', 'text/html; charset=utf-8')
            res.end(html)
            return
          }
          if (url.pathname === '/bake-write' && req.method === 'POST') {
            const name = url.searchParams.get('name') ?? ''
            if (!/^[a-z0-9.-]+\.(wav|json)$/.test(name) || name === 'manifest.json') {
              // manifest.json 由 Node 侧写，页面只许写产物本体
              res.statusCode = 400
              res.end('bad name')
              return
            }
            const chunks = []
            let size = 0
            for await (const chunk of req) {
              size += chunk.length
              if (size > 512 * 1024 * 1024) {
                res.statusCode = 413
                res.end('too large')
                req.destroy()
                return
              }
              chunks.push(chunk)
            }
            const bytes = Buffer.concat(chunks)
            writeFileSync(join(OUT_DIR, name), bytes)
            console.log(`[bake] 落盘 ${join(OUT_DIR, name)}（${bytes.byteLength} 字节）`)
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

// —— 驱动 Chrome 渲染 ——（出错也要收掉 Chrome/vite，否则留僵尸进程）
const browser = await chromium.launch({ channel: 'chrome', headless: true })
let bake
try {
  const page = await browser.newPage()
  page.on('console', (msg) => console.log(`[page] ${msg.text()}`))
  page.on('pageerror', (error) => console.error(`[page] 未捕获异常：${error.message}`))

  const query = [
    ONLY === '' ? '' : `only=${encodeURIComponent(ONLY)}`,
    argv.includes('--debug') ? 'debug=1' : '',
    argv.includes('--probe') ? 'probe=1' : '',
  ]
    .filter(Boolean)
    .join('&')
  await page.goto(`http://127.0.0.1:${PORT}/bake.html${query ? `?${query}` : ''}`)
  await page.waitForFunction(() => window.__BAKE__ && (window.__BAKE__.done || window.__BAKE__.error), null, {
    timeout: 900_000,
  })
  bake = await page.evaluate(() => window.__BAKE__)
} finally {
  await browser.close().catch(() => {})
  await server.close().catch(() => {})
}

if (!bake.done) {
  console.error(`[bake] 渲染失败：${bake.error}`)
  process.exit(1)
}

// —— 校验落盘 WAV（重读头：RIFF/fmt/data/smpl 与元数据对得上）+ 采集 sha256 ——
function readWavHeader(path) {
  const buf = readFileSync(path)
  const text = (start, length) => buf.subarray(start, start + length).toString('ascii')
  if (text(0, 4) !== 'RIFF' || text(8, 4) !== 'WAVE') throw new Error(`${path}: 不是 RIFF/WAVE`)
  let offset = 12
  let fmt = null
  let data = null
  let smpl = null
  while (offset + 8 <= buf.length) {
    const id = text(offset, 4)
    const size = buf.readUInt32LE(offset + 4)
    const body = offset + 8
    if (id === 'fmt ') {
      fmt = {
        format: buf.readUInt16LE(body),
        channels: buf.readUInt16LE(body + 2),
        sampleRate: buf.readUInt32LE(body + 4),
        bits: buf.readUInt16LE(body + 14),
      }
    } else if (id === 'data') {
      data = { bytes: size }
    } else if (id === 'smpl') {
      smpl = {
        samplePeriod: buf.readUInt32LE(body + 8),
        loops: buf.readUInt32LE(body + 28),
        startFrames: buf.readUInt32LE(body + 44), // 循环体从 body+36 起：identifier/type/start/end/…
        endFramesInclusive: buf.readUInt32LE(body + 48),
      }
    }
    offset = body + size + (size % 2)
  }
  return { fmt, data, smpl }
}

async function sha256(path) {
  const hash = createHash('sha256')
  await new Promise((resolvePromise, rejectPromise) => {
    createReadStream(path)
      .on('data', (chunk) => hash.update(chunk))
      .on('end', resolvePromise)
      .on('error', rejectPromise)
  })
  return hash.digest('hex')
}

// —— 校验落盘 WAV（重读头：RIFF/fmt/data/smpl 与元数据对得上）+ 采集 sha256 ——
// bytes 记文件字节数（与 sha256 同口径，也与 models 清单一致）；帧数由 data 块大小推。
async function verifyAndHash(soundsIn) {
  const sounds = []
  for (const sound of soundsIn) {
    if (sound.probe) {
      // ?probe=1 的最小复现结果：不落盘，只报告
      for (const [label, m] of Object.entries(sound.probe)) {
        console.log(`[probe] ${label}: max ${m.maxAbs.toExponential(2)} (${(20 * Math.log10(Math.max(m.maxAbs, 1e-12))).toFixed(1)} dBFS)  rms ${m.rms.toExponential(2)}`)
      }
      continue
    }
    const path = join(OUT_DIR, sound.file)
    const head = readWavHeader(path)
    const dataBytes = head.data.bytes
    const frames = dataBytes / 2 / head.fmt.channels
    if (frames !== sound.frames) {
      throw new Error(`${sound.file}: data 帧数 ${frames} ≠ 元数据 ${sound.frames}`)
    }
    if (Math.abs(frames / head.fmt.sampleRate - sound.durationSeconds) > 1e-4) {
      throw new Error(`${sound.file}: 时长 ${frames / head.fmt.sampleRate}s ≠ 元数据 ${sound.durationSeconds}s`)
    }
    if (head.fmt.sampleRate !== sound.sampleRate || head.fmt.bits !== 16 || head.fmt.format !== 1) {
      throw new Error(`${sound.file}: fmt 不对（${JSON.stringify(head.fmt)}）`)
    }
    if (sound.loop) {
      if (head.smpl === null || head.smpl.loops !== 1) throw new Error(`${sound.file}: 缺 smpl 循环`)
      if (head.smpl.startFrames !== sound.loop.startFrames) {
        throw new Error(`${sound.file}: smpl 起点不对`)
      }
      if (head.smpl.endFramesInclusive !== sound.loop.endFrames - 1) {
        throw new Error(`${sound.file}: smpl 终点不对`)
      }
    }
    sounds.push({ ...sound, bytes: statSync(path).size, sha256: await sha256(path) })
  }
  return sounds
}

const sounds = await verifyAndHash(bake.sounds)

// P6.1：--only 合并旧 manifest（剔除本次名单的旧条目，保留其余）
if (ONLY !== '') {
  const manifestPath = join(OUT_DIR, 'manifest.json')
  try {
    const old = JSON.parse(readFileSync(manifestPath, 'utf8'))
    const fresh = new Set(sounds.map((s) => s.name))
    const kept = (old.sounds ?? []).filter((s) => !fresh.has(s.name))
    sounds.unshift(...kept)
    console.log(`[bake] manifest 合并：保留 ${kept.length} 条旧条目 + ${fresh.size} 条新条目`)
  } catch {
    console.log('[bake] 旧 manifest 读取失败，按新条目写')
  }
}

const manifest = {
  version: 1,
  generator: 'tools/bake-audio/bake.mjs',
  source: {
    game: 'tiny-town',
    tag: tsSafe(['describe', '--tags', '--exact-match']),
    commit: tsSafe(['rev-parse', 'HEAD']),
  },
  format: {
    container: 'wav',
    codec: 'pcm_s16le',
    sampleRate: 44100,
  },
  gain:
    '每个文件 gain:1.0 播放即复现 TS 参考混音（music 0.32×0.9 / sfx 0.85×0.9 的总线增益已烘进 WAV）；' +
    'kind 决定走哪条音量总线（music/sfx），用户音量乘在 gain 之上。',
  loop:
    'music 文件 loop={startFrames,endFrames} 为整文件循环（半开区间 [start,end)），' +
    'WAV 内嵌 smpl 循环点（RIFF 约定 dwEnd 含尾帧）；sfx 为单发（loop=null）；' +
    'ambience.rain/wind 是环境音循环床（首尾 100ms 等功率交叉淡化缝合），Go 侧常开播放。',
  chain:
    'engine.ts（v0.2.16 冻结）总线链逐节复刻：dry→bus→master(0.9)→lowpass(8k)→compressor(−10dB/4:1)；' +
    'wet→send(0.32)→convolver(季节混响秒数)→return(0.45)→highpass(250)→lowpass(4500)→master。',
  sounds,
}
writeFileSync(join(OUT_DIR, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`)

function tsSafe(args) {
  try {
    return execFileSync('git', ['-C', TS_ROOT, ...args], { encoding: 'utf8' }).trim() || null
  } catch {
    return null
  }
}

// —— 报告 ——
console.log(`\n[bake] ${sounds.length} 个文件 → ${OUT_DIR}`)
console.log('name                       ch     frames      s     peak      rms   sha256')
for (const s of sounds) {
  console.log(
    `${s.file.padEnd(26)} ${String(s.channels).padStart(2)} ${String(s.frames).padStart(9)} ` +
      `${s.durationSeconds.toFixed(2).padStart(6)} ${s.peak.toFixed(3).padStart(7)} ${s.rms.toFixed(4).padStart(8)}  ${s.sha256.slice(0, 12)}`,
  )
}
const music = sounds.filter((s) => s.kind === 'music')
if (music.length > 0) {
  console.log('\n循环接缝（第 3 vs 第 4 周期逐样本差；≈0 即无缝）：')
  for (const s of music) {
    console.log(
      `  ${s.name.padEnd(16)} max ${s.seam.maxAbs.toExponential(2)} (${s.seam.dbfs.toFixed(1)} dBFS)  rms ${s.seam.rms.toExponential(2)}`,
    )
  }
}
