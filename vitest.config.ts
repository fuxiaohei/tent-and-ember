import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vitest/config'
import solid from 'vite-plugin-solid'

// 纯逻辑测试（六边形坐标 / 网格几何）不需要 DOM；图标用例要读 tsx 里的导出，带上 solid 的 JSX 转译
export default defineConfig({
  plugins: [solid()],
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