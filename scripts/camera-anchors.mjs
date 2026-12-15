#!/usr/bin/env node
/**
 * P4.1 相机对拍基准生成器（TS 侧组交付物）。
 *
 * 用法：`node scripts/camera-anchors.mjs [outfile]`，缺省写 `testdata/golden/render/camera-anchors.json`。
 *
 * 机制同 `scripts/trace.mjs`：经 vite SSR 加载 `../tiny-town` 的 TS 源码执行
 * （TS 仓只读，vite 至多写 `node_modules/.vite` 缓存）。TS 侧是权威语义：
 * 基准直接采 TS `CameraRig` 跑出来的状态与投影。
 *
 * 场景：bounds = `gridBounds(32, 40)`（TS 自家 cameraRig.test.ts 同款）、
 * 像素刻度 = `PIXELS_PER_UNIT`（TS hexGridScene：TILE_WIDTH_PX / TILE_WIDTH = 70 / √3）、
 * 固定脚本驱动 resize / pan / rotate / zoomByWheel / reset，每步落：
 *   view（方位 / 俯角 / 缩放）、相机位置、near / far、有效正交高度（(top−bottom)/zoom）、
 *   一组格心（高 BUBBLE_ANCHOR_Y）的 NDC 与屏幕投影（TS anchorOf 同式）。
 *
 * Go 侧对拍：`internal/render/camera_test.go` 按 `steps[].calls` 重放同一脚本。
 */
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(SCRIPT_DIR, '..')
const TS_ROOT = process.env.TINY_TOWN_TS_ROOT
  ? resolve(process.env.TINY_TOWN_TS_ROOT)
  : resolve(SCRIPT_DIR, '..', '..', 'tiny-town')
const OUT = process.argv[2]
  ? resolve(process.argv[2])
  : join(REPO_ROOT, 'testdata', 'golden', 'render', 'camera-anchors.json')

if (!existsSync(join(TS_ROOT, 'package.json'))) {
  throw new Error(`[camera-anchors] 找不到 TS 参考仓：${TS_ROOT}（可用环境变量 TINY_TOWN_TS_ROOT 覆盖）`)
}

// ================================================================
// 经 vite SSR 加载 TS 源码（@src 别名由 TS 自己的 vite.config.ts 提供）
// ================================================================
const require = createRequire(join(TS_ROOT, 'package.json'))
const { createServer } = await import(pathToFileURL(require.resolve('vite')).href)

const server = await createServer({
  root: TS_ROOT,
  configFile: join(TS_ROOT, 'vite.config.ts'),
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'error',
})
const load = (path) => server.ssrLoadModule(path)

const { CameraRig } = await load('/src/game/render/cameraRig.ts')
const { gridBounds, tileCenter } = await load('/src/game/core/hex/coords.ts')

// ================================================================
// 场景与脚本（Go 侧按 steps[].calls 重放，不做第二份定义）
// ================================================================

/** TS hexGridScene 的 PIXELS_PER_UNIT：TILE_WIDTH_PX / TILE_WIDTH = 70 / (√3 · HEX_SIZE) */
const PIXELS_PER_UNIT = 70 / Math.sqrt(3)
/** TS hexGridScene 的 BUBBLE_ANCHOR_Y：格心正上方，高过营地旗杆 */
const ANCHOR_Y = 1.25
/** 取景用的网格包围盒（TS cameraRig.test.ts 同款） */
const BOUNDS = gridBounds(32, 40)
/** 投影锚点的格子（与 Go 测试共用 golden 里的这份） */
const TILES = [
  [0, 0],
  [3, 4],
  [12, 7],
  [25, 30],
  [31, 39],
]

/** 驱动脚本：每步一组调用（CameraRig 的公开方法），落盘的是调用后的状态 */
const STEPS = [
  { name: 'initial', calls: [{ method: 'resize', args: [1600, 1000] }] },
  { name: 'pan', calls: [{ method: 'pan', args: [120, -60] }] },
  { name: 'rotate', calls: [{ method: 'rotate', args: [300, -80] }] },
  { name: 'wheel-in', calls: [{ method: 'zoomByWheel', args: [-260] }] },
  { name: 'elev-max', calls: [{ method: 'rotate', args: [0, 100000] }] },
  { name: 'zoom-max', calls: [{ method: 'zoomByWheel', args: [-100000] }] },
  { name: 'zoom-min', calls: [{ method: 'zoomByWheel', args: [100000] }] },
  {
    name: 'reset',
    calls: [
      { method: 'pan', args: [400, -200] },
      { method: 'rotate', args: [500, 500] },
      { method: 'zoomByWheel', args: [-400] },
      { method: 'reset', args: [] },
    ],
  },
  {
    name: 'small-window',
    calls: [
      { method: 'resize', args: [800, 600] },
      { method: 'pan', args: [-200, 150] },
      { method: 'rotate', args: [-90, 20] },
      { method: 'zoomByWheel', args: [42] },
    ],
  },
]

// ================================================================
// 驱动 TS CameraRig 采状态
// ================================================================

const rig = new CameraRig(BOUNDS, PIXELS_PER_UNIT)
const Vector3 = rig.camera.position.constructor // three 的 Vector3（与 cameraRig 同一份类）

/** 当前视口（点）：脚本自己的 resize 记账（rig 不暴露） */
let viewport = [1, 1]

const steps = []
for (const step of STEPS) {
  for (const call of step.calls) {
    if (call.method === 'resize') viewport = call.args
    rig[call.method](...call.args)
  }
  const camera = rig.camera
  // TS anchorOf 同式：格心（高 ANCHOR_Y）project(camera) → NDC → 屏幕
  // （rect 用视口原点框，Go 侧 anchorAt 同参对拍）
  const rect = [0, 0, viewport[0], viewport[1]]
  const anchors = TILES.map(([col, row]) => {
    const center = tileCenter(col, row)
    const projected = new Vector3(center.x, ANCHOR_Y, center.z).project(camera)
    return [
      projected.x,
      projected.y,
      rect[0] + ((projected.x + 1) / 2) * rect[2],
      rect[1] + ((1 - projected.y) / 2) * rect[3],
    ]
  })
  steps.push({
    name: step.name,
    calls: step.calls,
    view: { azimuth: rig.view.azimuth, elevation: rig.view.elevation, zoom: rig.view.zoom },
    camera: {
      position: camera.position.toArray(),
      near: camera.near,
      far: camera.far,
      // 有效正交高度（三的 zoom 是投影乘数，Go 侧折进 OrthoHeight）
      orthoHeight: (camera.top - camera.bottom) / camera.zoom,
      aspect: (camera.right - camera.left) / (camera.top - camera.bottom),
    },
    rect,
    anchors,
  })
}

// ================================================================
// 落盘
// ================================================================

const tsRev = execFileSync('git', ['-C', TS_ROOT, 'rev-parse', '--short', 'HEAD'], {
  encoding: 'utf8',
}).trim()

const golden = {
  note: 'P4.1 相机对拍基准：TS CameraRig 按 steps[].calls 驱动后的状态与投影；Go 侧 internal/render/camera_test.go 重放同一脚本（禁止单侧修改）',
  tsRev,
  pixelsPerUnit: PIXELS_PER_UNIT,
  anchorY: ANCHOR_Y,
  bounds: { cols: 32, rows: 40 },
  tiles: TILES,
  steps,
}

mkdirSync(dirname(OUT), { recursive: true })
writeFileSync(OUT, JSON.stringify(golden, null, 2) + '\n')
await server.close()
console.log(`[camera-anchors] 已写 ${OUT}（${steps.length} 步 × ${TILES.length} 锚点）`)
