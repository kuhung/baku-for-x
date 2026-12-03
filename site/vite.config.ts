import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const rootDir = dirname(fileURLToPath(import.meta.url))

function resolveBakuVersion(): string {
  const candidates = [
    resolve(rootDir, '../extension/manifest.json'),
    resolve(rootDir, 'package.json'),
  ]
  for (const filePath of candidates) {
    if (!existsSync(filePath)) continue
    try {
      const parsed = JSON.parse(readFileSync(filePath, 'utf8')) as { version?: string }
      if (typeof parsed.version === 'string' && parsed.version.trim()) {
        return parsed.version.trim()
      }
    } catch {
      // Fallback to next candidate or default version
    }
  }
  return '0.2.3'
}

const bakuVersion = resolveBakuVersion()

export default defineConfig({
  plugins: [react(), tailwindcss()],
  define: {
    __BAKU_VERSION__: JSON.stringify(bakuVersion),
  },
})
