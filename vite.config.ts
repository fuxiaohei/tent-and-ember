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
    // three/webgpu 单块 ~800kB，放宽警告
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        assets: fileURLToPath(new URL('./assets.html', import.meta.url)),
        bench: fileURLToPath(new URL('./bench.html', import.meta.url)),
        map: fileURLToPath(new URL('./map.html', import.meta.url)),
        rescard: fileURLToPath(new URL('./rescard.html', import.meta.url)),
      },
      output: {
        // 两个大依赖各自单独一块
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