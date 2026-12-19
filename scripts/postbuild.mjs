// Strips files the Sites uploader refuses (hidden files and source maps)
// from the build output, so `deploy.json` can point straight at dist/.
// Then writes 404.html for GitHub Pages: a copy of index.html that stores the
// deep link and goes to the app base, so links like /repo/quiz/qn-1 work.
import { readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

function clean(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (name.startsWith('.') || name.endsWith('.map')) {
      rmSync(path, { recursive: true, force: true })
      continue
    }
    if (statSync(path).isDirectory()) clean(path)
  }
}

clean(new URL('../dist', import.meta.url).pathname)

const client = new URL('../dist/client/', import.meta.url)
let html
try {
  html = readFileSync(new URL('index.html', client), 'utf8')
} catch {
  html = ''
}
if (html) {
  // Find the base Vite used, from an emitted asset link: "/" or "/repo/".
  const m = html.match(/(?:src|href)="([^"]*?)assets\//)
  const base = m ? m[1] : '/'
  const script = `<script>(function(){var b=${JSON.stringify(base)};var p=location.pathname+location.search+location.hash;if(p.indexOf(b)===0)p="/"+p.slice(b.length);else p="/";try{sessionStorage.setItem("codetrial:redirect",p)}catch(e){}location.replace(b)})()</script>`
  writeFileSync(new URL('404.html', client), html.replace('</head>', `${script}</head>`))
}
