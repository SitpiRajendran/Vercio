import { createReadStream, existsSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, normalize } from 'node:path'
import { DIST_DIR } from './config.ts'

const PORT = Number(process.env.PORT ?? 4321)
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
}

createServer((request, response) => {
  const { pathname } = new URL(request.url ?? '/', 'http://localhost')
  const wanted = join(DIST_DIR, normalize(decodeURIComponent(pathname)))
  const file = pathname.endsWith('/') ? join(wanted, 'index.html') : wanted
  const found = existsSync(file) && statSync(file).isFile()
  const served = found ? file : join(DIST_DIR, '404.html')
  response.writeHead(found ? 200 : 404, {
    'Content-Type': TYPES[extname(served)] ?? 'application/octet-stream',
    'Content-Security-Policy':
      "default-src 'none'; script-src 'self' https://stats.sitpi.pro; connect-src 'self' https://stats.sitpi.pro; img-src 'self' data:; font-src 'self'; style-src 'self'",
  })
  createReadStream(served).pipe(response)
}).listen(PORT, '127.0.0.1', () => console.log(`http://127.0.0.1:${PORT}`))
