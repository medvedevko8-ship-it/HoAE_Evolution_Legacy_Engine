import { build } from 'vite'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
const result = await build({
  publicDir: false,
  build: {
    cssCodeSplit: false,
    write: false,
    assetsInlineLimit: 10000000,
    rollupOptions: { output: { inlineDynamicImports: true, format: 'iife' } },
  },
})
const files = result.output
const css = files.find((f) => f.fileName.endsWith('.css')).source
const js = files.find((f) => f.type === 'chunk').code.replace(/<\/script/gi, '<\\/script')
const notice = await readFile('public/NOTICE.txt', 'utf8')
const html = (await readFile('index.html', 'utf8'))
  .replace('</head>', () => '<style>' + css + '</style></head>')
  .replace(/<script[^>]+><\/script>/, () => '<script>' + js + '</script>')
await mkdir('offline', { recursive: true })
await writeFile('offline/Steel-and-Powder.html', html + '\n<!--\n' + notice + '\n-->')
