/**
 * P3.3 换季对照的 TS 参考渲染：与 Go 的 `spike/season` 同一个场景、同一批截图。
 *
 * 场景来自 `spike/season/scene.json`（相机 / 地面 / 截图清单）与 `testdata/golden/models/trees.json`
 * （树位），两边读同一份；这里用 TS 自己的换季通路出图：
 *   - 树：`buildTreeBatch(items, 当季色板)` + `collectTreeColors(items, 换之后的色板)` 写 `colorNext`；
 *   - 地面：`colorOf(地形, col, row, seed, 季)` × `groundJitter`，两份顶点色；
 *   - 过渡：`seasonBlend` 一根 uniform（与 tiny-town 地图场景同一套材质）。
 * 每张图渲染完立刻 `toDataURL` 再 POST 回 `serve.mjs` 落盘（`spike/season/out/ref-<name>.png`）。
 *
 * 这份文件是**纯 JS**：它经虚拟模块喂给 vite，虚拟 id 不走 TS 转换（写成 .ts 会原样送到浏览器报语法错）。
 */
import {
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Mesh,
  MeshBasicNodeMaterial,
  OrthographicCamera,
  Scene,
  Vector3,
  WebGPURenderer,
} from 'three/webgpu'
import { attribute, mix, uniform } from 'three/tsl'
import { buildFillPositions, HEX_FILL_VERTICES } from '@src/game/core/hex/grid'
import {
  TREE_SHADOW_COLOR,
  TREE_SHADOW_OPACITY,
  buildTreeBatch,
  collectTreeColors,
} from '@src/game/models/nature/treeModel'
import { createShadowMaterial } from '@src/game/render/shadow'
import { colorOf, groundJitter } from '@src/game/render/terrainPalette'
import { createSeasonBlend, createSceneTint, createTreeMaterial } from '@src/game/render/treeMaterial'
import { TREE_SEASON_COLORS } from '@src/game/render/treeSeasons'

const state = { done: false, error: '', shots: 0 }
window.__seasonRef = state

try {
  const spec = await (await fetch('/tt/spike/season/scene.json')).json()
  const golden = await (await fetch('/tt/testdata/golden/models/trees.json')).json()
  const items = golden.items

  // 对照基线是 1×、关抗锯齿（与 Go 无头截图同条件）；`?aa=1` 开 MSAA、`?scale=2` 按 2× 画，
  // 用来单独看「分辨率」与「抗锯齿」各占多少（tiny-town 实际是 antialias: true + pixelRatio ≤ 2）
  const params = new URLSearchParams(location.search)
  const aa = params.get('aa') === '1'
  const scale = params.get('scale') === '2' ? 2 : 1
  const prefix = `${aa ? 'aa' : ''}${scale > 1 ? `${scale}x` : ''}${aa || scale > 1 ? '-' : ''}`

  const canvas = document.getElementById('c')
  const [width, height] = spec.size
  canvas.width = width * scale
  canvas.height = height * scale

  const renderer = new WebGPURenderer({ canvas, antialias: aa, alpha: false })
  renderer.setPixelRatio(scale)
  renderer.setSize(width, height, false)
  await renderer.init()
  renderer.setClearColor(0xffffff, 1)

  const scene = new Scene()
  const halfHeight = spec.camera.orthoHeight / 2
  const halfWidth = halfHeight * (width / height)
  const camera = new OrthographicCamera(-halfWidth, halfWidth, halfHeight, -halfHeight, spec.camera.near, spec.camera.far)
  const elevation = (spec.camera.elevationDeg * Math.PI) / 180
  const azimuth = (spec.camera.azimuthDeg * Math.PI) / 180
  const direction = new Vector3(
    Math.cos(elevation) * Math.sin(azimuth),
    Math.sin(elevation),
    Math.cos(elevation) * Math.cos(azimuth),
  )
  const target = new Vector3(...spec.camera.target)
  camera.position.copy(target).addScaledVector(direction, spec.camera.distance)
  camera.lookAt(target)

  const time = uniform(0)
  const sceneTint = createSceneTint()
  const seasonBlend = createSeasonBlend()
  const treeMaterial = createTreeMaterial(time, sceneTint, seasonBlend)
  const shadowMaterial = createShadowMaterial(TREE_SHADOW_COLOR, TREE_SHADOW_OPACITY)
  const fillMaterial = new MeshBasicNodeMaterial({ side: DoubleSide })
  fillMaterial.colorNode = mix(
    attribute('color', 'vec3'),
    attribute('colorNext', 'vec3'),
    seasonBlend,
  ).mul(sceneTint)

  const cells = []
  const terrains = []
  spec.grid.lines.forEach((line, index) => {
    for (let offset = 0; offset < line.length; offset++) {
      cells.push({ col: spec.grid.cols[0] + offset, row: spec.grid.rows[0] + index })
      terrains.push(spec.grid.legend[line[offset]])
    }
  })
  const fillPositions = buildFillPositions(cells)
  const fillColors = (season) => {
    const colors = []
    cells.forEach((cell, index) => {
      const [r, g, b] = colorOf(terrains[index], cell.col, cell.row, spec.seed, season)
      const jitter = groundJitter(cell.col, cell.row, spec.seed)
      for (let vertex = 0; vertex < HEX_FILL_VERTICES; vertex++) {
        colors.push(r * jitter, g * jitter, b * jitter)
      }
    })
    return colors
  }

  for (const shot of spec.shots) {
    const fill = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(fillPositions, 3))
    fill.setAttribute('color', new Float32BufferAttribute(fillColors(shot.from), 3))
    fill.setAttribute('colorNext', new Float32BufferAttribute(fillColors(shot.to), 3))

    const meshes = [new Mesh(fill, fillMaterial)]
    const disposables = [fill]
    if (shot.trees !== false) {
      const batch = buildTreeBatch(items, TREE_SEASON_COLORS[shot.from])
      batch.colorsNext.array.set(collectTreeColors(items, TREE_SEASON_COLORS[shot.to]))
      batch.colorsNext.needsUpdate = true
      const shadow = new BufferGeometry().setAttribute(
        'position',
        new Float32BufferAttribute(batch.shadowPositions, 3),
      )
      meshes.push(new Mesh(batch.geometry, treeMaterial), new Mesh(shadow, shadowMaterial))
      disposables.push(batch.geometry, shadow)
    }
    for (const mesh of meshes) scene.add(mesh)
    seasonBlend.value = shot.blend
    time.value = 0
    await renderer.renderAsync(scene, camera)

    // 渲染完立刻读画布：WebGPU 画布的内容交给合成器之后不保证还在
    const dataUrl = canvas.toDataURL('image/png')
    const blob = await (await fetch(dataUrl)).blob()
    await fetch(
      `/save?name=${encodeURIComponent(prefix + shot.name)}${prefix ? '&scratch=1' : ''}`,
      { method: 'POST', body: blob },
    )
    state.shots++

    for (const mesh of meshes) scene.remove(mesh)
    for (const geometry of disposables) geometry.dispose()
  }
  state.done = true
  document.title = 'done'
} catch (error) {
  state.error = error instanceof Error ? `${error.message}\n${error.stack ?? ''}` : String(error)
  document.title = 'error'
}
