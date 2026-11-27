/**
 * 分层规则测试：models 只产几何数据，不认得 render。
 * 一旦犯规，几何与材质之间就成环，所以用一条测试把规则钉住。
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const MODELS_DIR = fileURLToPath(new URL('../src/game/models/', import.meta.url))

describe('模型层', () => {
  it('文件都在、且没有任何一个 import render（依赖只许 render → models）', () => {
    const files = readdirSync(MODELS_DIR).filter((file) => file.endsWith('.ts'))
    expect(files.length).toBeGreaterThan(0)
    const offenders = files.filter((file) =>
      readFileSync(join(MODELS_DIR, file), 'utf8').includes("from '@src/game/render"),
    )
    expect(offenders).toEqual([])
  })
})
