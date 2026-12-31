import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'

const bundledPackages = [
  'three',
  '@fontsource-variable/archivo',
  '@fontsource/barlow-condensed',
  '@fontsource/yellowtail',
]

export default defineConfig({
  base: './',
  esbuild: { legalComments: 'none' },
  server: { host: '127.0.0.1', port: 3000, strictPort: true, open: true },
  preview: { host: '127.0.0.1', port: 4173, strictPort: true },
  plugins: [{
    name: 'third-party-notices',
    apply: 'build',
    generateBundle() {
      const notices = bundledPackages.map(name => {
        const path = new URL(`./node_modules/${name}/LICENSE`, import.meta.url)
        return name + '\n\n' + readFileSync(path, 'utf8').trimEnd()
      })
      this.emitFile({
        type: 'asset',
        fileName: 'THIRD-PARTY-NOTICES.txt',
        source: notices.join('\n\n') + '\n',
      })
    },
  }],
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 850,
    // Release hygiene: the shipped bundle is the only artifact players get,
    // so keep it sourcemap-free and comment-free, and name chunks by hash
    // alone (no 'simulation'/'net' filenames hinting at the layout).
    sourcemap: false,
    minify: 'esbuild',
    rollupOptions: {
      output: {
        entryFileNames: 'assets/[hash].js',
        chunkFileNames: 'assets/[hash].js',
        manualChunks(id) {
          if (id.includes('/node_modules/three/')) return 'three'
          if (/\/node_modules\/peerjs\//.test(id) || /\/src\/net\//.test(id)) return 'net'
          if (/\/src\/(core|sim|world)\//.test(id)) return 'simulation'
        },
      },
    },
  },
})
