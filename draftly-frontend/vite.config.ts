import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'path'
import { copyFileSync, mkdirSync, existsSync } from 'fs'

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'copy-manifest-and-assets',
      closeBundle() {
        // Copy manifest
        copyFileSync('public/manifest.json', 'dist/manifest.json')
        // Copy HTML files
        copyFileSync('popup.html', 'dist/popup.html')
        copyFileSync('settings.html', 'dist/settings.html')
        // Copy CSS to dist root for HTML references
        copyFileSync('src/styles/globals.css', 'dist/globals.css')
        // Copy content script CSS (declared in manifest.json)
        copyFileSync('src/content/content.css', 'dist/content.css')
        if (!existsSync('dist/src/styles')) {
          mkdirSync('dist/src/styles', { recursive: true })
        }
      },
    },
  ],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        popup: resolve(__dirname, 'src/popup/index.tsx'),
        settings: resolve(__dirname, 'src/settings/index.tsx'),
      },
      output: {
        entryFileNames: '[name].js',
        chunkFileNames: 'chunks/[name]-[hash].js',
        assetFileNames: (assetInfo) => {
          if (assetInfo.name?.endsWith('.css')) return '[name][extname]'
          return 'assets/[name][extname]'
        },
      },
    },
  },
  define: {
    'process.env.NODE_ENV': '"production"',
  },
})
