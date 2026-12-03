import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const siteRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const distDir = resolve(siteRoot, 'dist')
const ssrDir = resolve(siteRoot, 'dist-ssr')
const htmlPath = resolve(distDir, 'index.html')
const entryPath = resolve(ssrDir, 'entry-server.js')

const template = readFileSync(htmlPath, 'utf8')
const htmlPlaceholder = '<!--app-html-->'
const jsonLdPlaceholder = '<!--app-jsonld-->'

if (!template.includes(htmlPlaceholder)) {
  throw new Error(`Missing ${htmlPlaceholder} placeholder in ${htmlPath}`)
}
if (!template.includes(jsonLdPlaceholder)) {
  throw new Error(`Missing ${jsonLdPlaceholder} placeholder in ${htmlPath}`)
}

const { render, renderJsonLd } = await import(pathToFileURL(entryPath).href)
const finalHtml = template
  .replace(jsonLdPlaceholder, `<script type="application/ld+json">${renderJsonLd()}</script>`)
  .replace(htmlPlaceholder, render())

writeFileSync(htmlPath, finalHtml, 'utf8')
rmSync(ssrDir, { recursive: true, force: true })
console.log('[prerender] Injected JSON-LD and static HTML into dist/index.html and cleaned dist-ssr/')
