/** Dependency-free, loopback-only preview of a finished build. */
import { createServer } from 'node:http'
import { createReadStream } from 'node:fs'
import { realpath, stat } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { mime } from './package.mjs'

const here = fileURLToPath(import.meta.url)
const defaultDist = resolve(dirname(here), '..', 'dist')

function parseRange(header, total) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header)
  if (!m || !(m[1] || m[2])) return null
  const start = m[1] ? +m[1] : Math.max(0, total - Number(m[2]))
  const end = m[1] && m[2] ? Math.min(total - 1, +m[2]) : total - 1
  return { start, end }
}

async function send(dir, req, res) {
  const stop = (status, headers) => res.writeHead(status, headers).end()
  if (req.method !== 'GET' && req.method !== 'HEAD') return stop(405, { Allow: 'GET, HEAD' })

  let path
  try {
    path = decodeURIComponent(req.url.split('?')[0])
  } catch {
    return stop(400)
  }
  if (!path.startsWith('/') || /[\\:\x00-\x1f]/.test(path)) return stop(400)
  const name = path.slice(1) + (path.endsWith('/') ? 'index.html' : '')
  if (name.split('/').some(part => !part || part.startsWith('.'))) return stop(404)
  // realpath also resolves symlinks and Windows directory junctions.
  const file = await realpath(join(dir, name))
  const rel = relative(dir, file)
  if (rel === '..' || rel.startsWith('..' + sep) || isAbsolute(rel)) return stop(404)
  const info = await stat(file)
  if (!info.isFile()) return stop(404)
  const range = parseRange(req.headers.range, info.size)
  if (range && range.end < range.start) {
    return stop(416, { 'Content-Range': 'bytes */' + info.size })
  }
  res.setHeader('Content-Type', mime(name))
  res.setHeader('Cache-Control', 'no-cache')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Content-Length', range ? range.end - range.start + 1 : info.size)
  res.setHeader('Accept-Ranges', 'bytes')
  if (range) {
    res.statusCode = 206
    res.setHeader('Content-Range', 'bytes ' + range.start + '-' + range.end + '/' + info.size)
  }
  if (req.method === 'HEAD') return res.end()
  const stream = createReadStream(file, range ?? {})
  stream.on('error', () => res.destroy())
  res.on('close', () => stream.destroy())
  stream.pipe(res)
}

export async function serve({ dist = defaultDist, port = 4173 } = {}) {
  const dir = await realpath(dist)
  const server = createServer((req, res) => {
    send(dir, req, res).catch(() => {
      if (res.headersSent) res.destroy()
      else res.writeHead(404).end()
    })
  })
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, '127.0.0.1', () => {
      server.off('error', reject)
      resolve()
    })
  })
  return { server, url: 'http://127.0.0.1:' + server.address().port + '/' }
}

function openBrowser(url) {
  const [cmd, ...args] = process.platform === 'win32'
    ? ['rundll32.exe', 'url.dll,FileProtocolHandler', url]
    : [process.platform === 'darwin' ? 'open' : 'xdg-open', url]
  const child = spawn(cmd, args, { detached: true, windowsHide: true, stdio: 'ignore' })
  child.on('error', () => console.warn('请手动打开 ' + url))
  child.unref()
}

if (process.argv[1] && resolve(process.argv[1]) === here) {
  try {
    const { url } = await serve()
    console.log('兔兔茶屋  ' + url + '   按 Ctrl+C 关闭服务')
    if (process.argv.includes('--open')) openBrowser(url)
  } catch (error) {
    if (error.code === 'EADDRINUSE') console.error('本机 4173 端口已被占用。')
    else if (error.code === 'ENOENT') console.error('找不到 dist 文件夹，请先执行 npm run build。')
    else console.error(error.message)
    process.exitCode = 1
  }
}
