import { defineConfig } from 'vite'
import { resolve } from 'path'

export default defineConfig({
  build: {
    outDir: 'dist',
    emptyOutDir: false,
    rollupOptions: {
      input: {
        background: resolve(__dirname, 'src/background/index.ts')
      },
      output: {
        format: 'iife',
        entryFileNames: '[name].js',
      },
    },
  },
  define: {
    'process.env.NODE_ENV': '"production"',
  },
})
