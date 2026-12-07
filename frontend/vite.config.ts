import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // The Results screen is loaded on demand. Without this, the dev server first meets these
  // libraries when results open and reloads the page, which clears the app's state.
  optimizeDeps: { include: ['recharts', 'framer-motion'] },
  build: {
    rolldownOptions: {
      output: {
        // The chart library (with the d3 parts it uses) goes in its own file, so the browser can
        // keep it cached when the app's own code changes.
        codeSplitting: {
          groups: [
            {
              name: 'charts',
              test: /node_modules[\\/](recharts|d3-[^\\/]+|victory-vendor|internmap|decimal\.js-light)[\\/]/,
            },
            {
              name: 'motion',
              test: /node_modules[\\/](framer-motion|motion-dom|motion-utils)[\\/]/,
            },
          ],
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: false,
  },
})
