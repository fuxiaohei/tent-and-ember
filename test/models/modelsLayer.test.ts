/**
 * 分层规则测试：models 只产几何数据，不认得 render。
 * 一旦犯规，几何与材质之间就成环，所以用一条测试把规则钉住。
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const MODELS_DIR = fileURLToPath(new URL('../../src/game/models/', import.meta.url))

/** models/ 与 kit/ 里的全部 .ts（递归） */
const modelFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory()) return modelFiles(join(dir, entry.name))
    return entry.name.endsWith('.ts') ? [join(dir, entry.name)] : []
  })

/** 一个文件里所有 import 的模块路径：多行 import、动态 import 都能认出来 */
function importedModules(source: string): string[] {
  const pattern = /(?:import|from)\s*\(?\s*['"]([^'"]+)['"]/g
  return Array.from(source.matchAll(pattern), (match) => match[1]!)
}

describe('模型层', () => {
  it('文件都在、且没有任何一个 import render（依赖只许 render → models）', () => {
    const files = modelFiles(MODELS_DIR)
    expect(files.length).toBeGreaterThan(0)
    const offenders = files.filter((file) =>
      importedModules(readFileSync(file, 'utf8')).some((path) => path.includes('render')),
    )
    expect(offenders).toEqual([])
  })
})
