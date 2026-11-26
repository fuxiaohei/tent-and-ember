import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vitest/config'

// 纯逻辑测试（六边形坐标 / 网格几何）不需要 DOM
export default defineConfig({
  resolve: {
    alias: {
      '@src': fileURLToPath(new URL('./src', import.meta.url)),
      '@test': fileURLToPath(new URL('./test', import.meta.url)),
    },
  },
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
  },
})