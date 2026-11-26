import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import solid from 'vite-plugin-solid'

export default defineConfig({
  plugins: [solid()],
  resolve: {
    alias: [
      { find: '@src', replacement: fileURLToPath(new URL('./src', import.meta.url)) },
      { find: '@test', replacement: fileURLToPath(new URL('./test', import.meta.url)) },
    ],
  },
  build: {
    // three 本身就有 500kB 上下：它是独立一块，别再报警告
    chunkSizeWarningLimit: 700,
    rollupOptions: {
      output: {
        // 两个大依赖各自单独一块：换业务代码时它们的缓存不会失效
        codeSplitting: {
          groups: [
            { name: 'three', test: /[\\/]node_modules[\\/]three[\\/]/ },
            { name: 'solid', test: /[\\/]node_modules[\\/]solid-js[\\/]/ },
          ],
        },
      },
    },
  },
})