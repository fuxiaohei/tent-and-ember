#!/usr/bin/env node
/**
 * P4.5 村民姿态对拍基准生成器（TS 侧组交付物）。
 *
 * 用法：`node scripts/villager-poses.mjs [outfile]`，缺省写 `testdata/golden/render/villager-poses.json`。
 *
 * 机制同 `scripts/camera-anchors.mjs`：经 vite SSR 加载 `../tiny-town` 的 TS 源码执行
 * （TS 仓只读）。TS 侧是权威语义：基准直接采 TS `mountVillager` 的骨骼树跑出来的
 * 关节世界坐标（纯 three 数学，不需要渲染器）。
 *
 * 场景：种子 × 动作 × 秒数三重积，每格摆一次姿、读全部 11 根骨头的关节世界坐标。
 * Go 侧对拍：`internal/render/villager_pose_test.go` 按同一配方拼装、同一姿态表
 * 重算关节链（欧拉 XYZ 组合 + pivot 累积），逐关节比较（≤1e-5 世界单位）。
 * 姿态表、欧拉序、pivot 缩放哪一环错了都会在这里翻车。
 */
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
  : join(REPO_ROOT, 'testdata', 'golden', 'render', 'villager-poses.json')

if (!existsSync(join(TS_ROOT, 'package.json'))) {
  throw new Error(`[villager-poses] 找不到 TS 参考仓：${TS_ROOT}（可用环境变量 TINY_TOWN_TS_ROOT 覆盖）`)
}

// ================================================================
// 经 vite SSR 加载 TS 源码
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

const { Group, MeshBasicNodeMaterial } = await import(
  pathToFileURL(require.resolve('three/webgpu')).href
)
const { buildVillagerGeometry } = await load('/src/game/models/villager/villagerModel.ts')
const { villagerRecipe } = await load('/src/game/models/villager/villagerRecipe.ts')
const { mountVillager } = await load('/src/game/render/villagerMount.ts')

// ================================================================
// 采样矩阵（Go 侧逐 case 重放，不做第二份定义）
// ================================================================
const SEEDS = [0, 1, 2, 7, 42, 0xdeadbeef]
const ACTIONS = ['idle', 'walk', 'cart', 'chop', 'quarry', 'fish', 'harvest', 'clay', 'build', 'cheer']
const SECONDS = [0, 0.7, 1.3, 2.9]
const YAW = 0.7 // 朝向不为零：根旋转参与关节世界坐标，藏不住转序错误

const cases = []
for (const seed of SEEDS) {
  const recipe = villagerRecipe(seed >>> 0)
  const figure = buildVillagerGeometry(recipe)
  for (const action of ACTIONS) {
    for (const seconds of SECONDS) {
      const group = new Group()
      const material = new MeshBasicNodeMaterial()
      // figure.parts 的几何在挂载时被 dispose 重建，每 case 重新拼一只
      const fresh = buildVillagerGeometry(villagerRecipe(seed >>> 0))
      const mounted = mountVillager(group, fresh, material, material, {
        x: 1.5,
        z: -2.25,
        yaw: YAW,
        action,
      })
      mounted.pose(seconds)
      group.updateMatrixWorld(true)
      const joints = {}
      group.traverse((node) => {
        if (node.isBone) {
          const p = node.getWorldPosition(new node.position.constructor())
          joints[node.name] = [p.x, p.y, p.z]
        }
      })
      const order = fresh.bones.map((bone) => bone.name)
      if (order.length !== Object.keys(joints).length) {
        throw new Error(`[villager-poses] 骨头数不符：${order.length} vs ${Object.keys(joints).length}`)
      }
      cases.push({ seed, action, seconds, yaw: YAW, at: [1.5, -2.25], joints })
    }
  }
  void recipe
  void figure
}

const out = {
  note: 'TS mountVillager 骨骼树关节世界坐标（种子 × 动作 × 秒数）；Go 侧 villager_pose_test.go 重算对拍。生成器 scripts/villager-poses.mjs',
  cases,
}
mkdirSync(dirname(OUT), { recursive: true })
writeFileSync(OUT, JSON.stringify(out, null, 1) + '\n')
console.log(`[villager-poses] ${cases.length} 个 case 写入 ${OUT}`)
await server.close()
