import tailwindcss from "@tailwindcss/vite"
import react from '@vitejs/plugin-react'
import path from "path"
import { visualizer } from 'rollup-plugin-visualizer'
import { fileURLToPath } from 'url'
import { defineConfig, Plugin } from 'vite'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    react({
      jsxRuntime: 'automatic' // Modern JSX transform for React 18
    }),
    visualizer({
      filename: 'dist/stats.html',
      open: false
    }) as Plugin,
    tailwindcss()
  ],
  publicDir: 'public',
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    }
  },
  // No manualChunks: naming recharts' chunk pulled its shared dependencies (clsx, React's CommonJS wrappers) in
  // with it, so every page preloaded the charts. Rollup's own split keeps them with the pages that draw charts.
  build: {
    outDir: 'dist',
  },
  server: {
    host: 'dev.localhost',
    port: 5173,
    strictPort: true
  }
})
