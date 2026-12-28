/** Finalize Vite's dist for hosted PWA use and for double-clicking without a server. */
import { createHash } from 'node:crypto'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { dirname, extname, join, posix, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = fileURLToPath(import.meta.url)
const root = resolve(dirname(here), '..')
const worker = new URL('./sw.js', import.meta.url)
const notice = 'zcool-kuaile-OFL.txt'

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4', '.aac': 'audio/aac',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.otf': 'font/otf',
}
export const mime = name => types[extname(name).toLowerCase()] || 'application/octet-stream'

async function collect(dir, prefix = '', files = new Map()) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const path = prefix + e.name
    if (path === 'sw.js' || e.name.startsWith('.') || e.name.endsWith('.map')) continue
    if (e.isDirectory()) await collect(join(dir, e.name), path + '/', files)
    else if (e.isFile()) files.set(path, await readFile(join(dir, e.name)))
  }
  return files
}

function versionOf(files, template) {
  const hash = createHash('sha256').update(template)
  for (const [name, content] of files) {
    hash.update(JSON.stringify([name, content.length])).update(content)
  }
  return hash.digest('hex').slice(0, 20)
}

// Vite emits relative stylesheet URLs, so resolve them against the stylesheet,
// not index.html. Fail at build time if a referenced file cannot be embedded.
function localPath(url, owner = 'index.html') {
  if (/^(?:[a-z]+:|\/\/)/i.test(url)) throw new Error('External URL in portable build: ' + url)
  const path = decodeURIComponent(url.split(/[?#]/)[0])
  return path.startsWith('/') ? path.slice(1) : posix.join(posix.dirname(owner), path)
}

export function standalone(files) {
  function get(name) {
    if (!files.has(name)) throw new Error('Missing offline asset: ' + name)
    return files.get(name)
  }
  const dataURL = name => 'data:' + mime(name) + ';base64,' + get(name).toString('base64')
  const inline = (url, owner) => /^(?:data:|#)/i.test(url) ? url : dataURL(localPath(url, owner))
  const css = (text, owner) => text.replace(
    /url\(\s*(?:(["'])(.*?)\1|([^"')]*?))\s*\)/gi,
    (_, quote, quoted, plain) => 'url("' + inline(quoted ?? plain, owner) + '")',
  ).replace(/<\/style/gi, '<\\/style')

  const assets = Object.create(null)
  for (const name of files.keys()) {
    if (/^(?:img|audio)\//.test(name) && !/^img\/icon-\d+\.png$/.test(name)) assets[name] = dataURL(name)
  }
  const attr = (tag, key) => tag.match(new RegExp('\\b' + key + '\\s*=\\s*["\\x27]([^"\\x27]*)["\\x27]', 'i'))?.[1]
  let html = get('index.html').toString('utf8')
  html = html.replace(/<style\b([^>]*)>([\s\S]*?)<\/style>/gi,
    (_, attrs, text) => '<style' + attrs + '>' + css(text, 'index.html') + '</style>')
  html = html.replace(/<link\b[^>]*>/gi, tag => {
    const rel = attr(tag, 'rel')?.toLowerCase()
    const href = attr(tag, 'href')
    if (!href) return tag
    if (['manifest', 'modulepreload', 'preload', 'prefetch', 'preconnect', 'dns-prefetch'].includes(rel)) return ''
    if (rel === 'stylesheet') {
      const path = localPath(href)
      return '<style>' + css(get(path).toString('utf8'), path) + '</style>'
    }
    return tag.replace(href, () => inline(href))
  })
  html = html.replace(/<(?:img|source|audio)\b[^>]*>/gi, tag => {
    const src = attr(tag, 'src')
    return src ? tag.replace(src, () => inline(src)) : tag
  })
  // Keep module/defer semantics. Inline ES modules are supported under file://;
  // a separate JS script or chunk here would instead require an HTTP server.
  const scripts = new Set()
  html = html.replace(/<script\b[^>]*>\s*<\/script>/gi, tag => {
    const src = attr(tag, 'src')
    if (!src) return tag
    const path = localPath(src)
    scripts.add(path)
    const body = get(path).toString('utf8').replace(/<\/script/gi, '<\\/script')
    return '<script type="module">' + body + '\n</script>'
  })
  for (const path of files.keys()) {
    if (path.endsWith('.js') && !scripts.has(path)) {
      throw new Error('Portable version needs a single Vite JS bundle. Unreferenced chunk: ' + path)
    }
  }
  if (!scripts.size) throw new Error('No game script found in dist/index.html')
  if (files.has(notice)) {
    const text = get(notice).toString('utf8').replaceAll('&', '&amp;').replaceAll('<', '&lt;')
    html = html.replace(/<\/body>/i, () => '<pre hidden id="zcool-kuaile-ofl">' + text + '</pre></body>')
  }
  const bootstrap = '<script>window.__TEA_ASSETS__=' + JSON.stringify(assets).replace(/</g, '\\u003c') + '</script>'
  // Insert after the charset declaration, before any module can execute.
  return html.replace(/<script\b/i, match => bootstrap + match)
}

export async function packageGame(dist = join(root, 'dist'), output = join(root, 'release', '兔兔茶屋.html')) {
  // The new entry can load on the original origin while a previously installed
  // portrait edition still serves its cached index.html. Both share the save.
  await writeFile(join(dist, 'island.html'), await readFile(join(dist, 'index.html')))
  const content = await collect(dist)
  if ([...content.keys()].some(name => /zcool-kuaile.*\.woff2$/i.test(name))) {
    const license = await readFile(join(root, 'node_modules', '@fontsource', 'zcool-kuaile', 'LICENSE'))
    await writeFile(join(dist, notice), license)
    content.set(notice, license)
  }
  const files = new Map([...content].sort(([a], [b]) => a < b ? -1 : 1))
  const template = await readFile(worker, 'utf8')
  const version = versionOf(files, template)
  const manifest = JSON.parse(files.get('manifest.webmanifest'))
  for (const icon of manifest.icons) {
    if (!files.has(localPath(icon.src))) throw new Error('Missing app icon: ' + icon.src)
  }
  const paths = [...files.keys()].map(path => path.split('/').map(encodeURIComponent).join('/'))
  const sw = template.replace('__VERSION__', version).replace('/*__FILES__*/[]', () => JSON.stringify(paths))
  const html = standalone(files)
  await writeFile(join(dist, 'sw.js'), sw)
  await mkdir(dirname(output), { recursive: true })
  await writeFile(output, html)
  return { version, paths, output, size: Buffer.byteLength(html) }
}

if (process.argv[1] && resolve(process.argv[1]) === here) {
  const { version, paths, output, size } = await packageGame()
  console.log('PWA ' + version + ' · ' + paths.length + ' cached resources')
  console.log(output + ' · ' + (size / (1024 ** 2)).toFixed(2) + ' MiB')
}
