/**
 * 分层测试：目录之间的 import 只能朝一个方向走。
 *
 * 一条规则 = 一个目录（或单个文件）+ 几个「不许出现在 import 路径里」的片段；
 * 命中就说明依赖反了，几何 / 材质 / 界面会缠成环。
 * 页面只跟 `game/driver` 打交道，`render/` 的实现类型（镜头模式、绘制统计）由它转出去。
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const SRC = fileURLToPath(new URL('../src/', import.meta.url))

interface LayerRule {
  /** 用例名：写清这条规则守的是什么 */
  readonly name: string
  /** `src/` 下的目录或单个文件 */
  readonly path: string
  /** import 路径里出现任一条就算犯规 */
  readonly forbidden: readonly string[]
}

const RULES: readonly LayerRule[] = [
  // 几何数据不认得材质与场景
  { name: 'models 不引 render（几何不认得材质）', path: 'game/models', forbidden: ['game/render'] },
  // 玩法规则不认得几何、材质与渲染库
  {
    name: 'core 不引 models / render / three（规则不认得几何与渲染）',
    path: 'game/core',
    forbidden: ['game/models', 'game/render', 'three'],
  },
  // 驱动层是场景与页面的唯一接口：不引渲染库实现、不引 UI 框架
  {
    name: 'driver 不引 three / solid / pages / strings（驱动层不认渲染实现与 UI 框架）',
    path: 'game/driver.ts',
    forbidden: ['three', 'solid-js', 'pages/', 'strings/'],
  },
  // 渲染层不认得页面与文案
  {
    name: 'render 不引 pages / strings / solid（渲染层不认得界面）',
    path: 'game/render',
    forbidden: ['pages/', 'strings/', 'solid-js'],
  },
  // 页面不直接碰渲染库
  { name: 'pages 不引 three（渲染库只在 render）', path: 'pages', forbidden: ['three'] },
  {
    name: 'pages 不引 render / models（页面只从 driver 取类型）',
    path: 'pages',
    forbidden: ['game/render', 'game/models'],
  },
  // 界面零件与文案不认得几何与渲染
  {
    name: 'ui 不引 models / render / three（图标与控件不认得地图内容）',
    path: 'ui',
    forbidden: ['game/models', 'game/render', 'three'],
  },
  {
    name: 'strings 不引 models / render / three（文案不认得几何）',
    path: 'strings',
    forbidden: ['game/models', 'game/render', 'three'],
  },
]

/** 一个目录（或单个文件）下的全部 .ts / .tsx */
function sourceFiles(path: string): string[] {
  const full = join(SRC, path)
  if (path.endsWith('.ts') || path.endsWith('.tsx')) return [full]
  return readdirSync(full, { withFileTypes: true }).flatMap((entry) => {
    const child = join(full, entry.name)
    if (entry.isDirectory()) return sourceFiles(relative(SRC, child))
    return entry.name.endsWith('.ts') || entry.name.endsWith('.tsx') ? [child] : []
  })
}

/** 一个文件里所有 import 的模块路径：多行 import、动态 import 都能认出来，注释里提到的不算 */
function importedModules(source: string): string[] {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '')
  const pattern = /(?:import|from)\s*\(?\s*['"]([^'"]+)['"]/g
  return Array.from(code.matchAll(pattern), (match) => match[1]!)
}

describe('分层', () => {
  it('目录之间的 import 只能朝一个方向走', () => {
    const offenders = RULES.flatMap((rule) => {
      const files = sourceFiles(rule.path)
      expect(files.length).toBeGreaterThan(0)
      return files.flatMap((file) =>
        importedModules(readFileSync(file, 'utf8'))
          .filter((path) => rule.forbidden.some((bad) => path.includes(bad)))
          .map((path) => `${rule.name}：${relative(SRC, file)} → ${path}`),
      )
    })
    expect(offenders).toEqual([])
  })
})
