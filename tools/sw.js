// Version and asset list are filled by tools/package.mjs after Vite emits dist.
const root = self.registration.scope
const prefix = 'bunny-teahouse|' + root + '|'
const version = prefix + '__VERSION__'
const paths = /*__FILES__*/[]
const urls = new Set(paths.map(path => new URL(path, root).href))

self.addEventListener('install', event => {
  // addAll is atomic. An incomplete download cannot displace the working version.
  // Wait for old tabs to close before activating a new bundle.
  // On first install the decoded scenery is already in the browser's HTTP
  // cache. Reuse fresh images and revalidate unversioned art on upgrades.
  const upgrading = Boolean(self.registration.active)
  event.waitUntil(caches.open(version).then(cache =>
    cache.addAll([...urls].map(url => new Request(url, {
      cache: !upgrading && /\.(?:webp|woff2)$/.test(url) ? 'default' : 'reload',
    })))))
})

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(prefix) && key !== version) await caches.delete(key)
    }
    await self.clients.claim()
  })())
})

// Mobile audio elements may issue byte-range requests even for short local clips.
async function sliceAudio(response, range) {
  const parts = /^bytes=(\d*)-(\d*)$/.exec(range)
  if (!parts || !(parts[1] || parts[2])) return response
  const data = await response.arrayBuffer()
  const total = data.byteLength
  const first = parts[1] ? +parts[1] : Math.max(0, total - Number(parts[2]))
  const last = parts[1] && parts[2] ? Math.min(total - 1, +parts[2]) : total - 1
  if (first > last) {
    return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + total } })
  }
  return new Response(data.slice(first, last + 1), {
    status: 206,
    headers: {
      'Content-Type': response.headers.get('Content-Type'),
      'Content-Length': String(last - first + 1),
      'Accept-Ranges': 'bytes',
      'Content-Range': 'bytes ' + first + '-' + last + '/' + total,
    },
  })
}

async function respond(request, url) {
  const cached = await caches.match(url, { cacheName: version }).catch(() => undefined)
  if (!cached) return fetch(request)
  const range = request.headers.get('Range')
  if (range && cached.headers.get('Content-Type')?.startsWith('audio/')) return sliceAudio(cached, range)
  return cached
}

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return
  const url = new URL(event.request.url)
  url.search = ''
  url.hash = ''
  if (url.href === root) url.pathname += 'index.html'
  if (urls.has(url.href)) event.respondWith(respond(event.request, url.href))
})
