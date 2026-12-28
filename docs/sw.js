// Version and asset list are filled by tools/package.mjs after Vite emits dist.
const root = self.registration.scope
const prefix = 'bunny-teahouse|' + root + '|'
const version = prefix + 'f57861688c3b6f378eba'
const paths = ["assets/index-C4HJo12U.js","assets/style-BbJZfWB3.css","assets/zcool-kuaile-chinese-simplified-400-normal-BGvnlFTV.woff2","audio/bgm.mp3","audio/fx.wav","audio/spring.mp3","img/almond.webp","img/atlas.webp","img/bake-again.webp","img/bake.webp","img/bamboo.webp","img/basket.webp","img/bath.webp","img/bean.webp","img/blossom.webp","img/book.webp","img/bookmark.webp","img/bread.webp","img/breeze.webp","img/brush.webp","img/bucket.webp","img/bun.webp","img/cake.webp","img/camera.webp","img/carrot.webp","img/cat.webp","img/ceramic.webp","img/chair.webp","img/charm.webp","img/cocoa.webp","img/compass.webp","img/crane.webp","img/cup.webp","img/cushion.webp","img/desk.webp","img/dot-action.webp","img/dot-crouch.webp","img/dot-cup.webp","img/dot-done.webp","img/dot-feed.webp","img/dot-happy.webp","img/dot-idle.webp","img/dot-land.webp","img/dot-leap.webp","img/dot-peek.webp","img/dot-ready.webp","img/dot-sip.webp","img/dot.webp","img/drum.webp","img/feast.webp","img/festival-again.webp","img/festival.webp","img/flower.webp","img/flowers.webp","img/gate.webp","img/gift.webp","img/ginger.webp","img/heart.webp","img/home.webp","img/icon-192.png","img/icon-512.png","img/ink.webp","img/invitation.jpg","img/invite-qr.webp","img/lantern.webp","img/leaf.webp","img/letter.webp","img/library-again.webp","img/library.webp","img/malt-action.webp","img/malt-crouch.webp","img/malt-cup.webp","img/malt-done.webp","img/malt-feed.webp","img/malt-happy.webp","img/malt-idle.webp","img/malt-land.webp","img/malt-leap.webp","img/malt-peek.webp","img/malt-ready.webp","img/malt-sip.webp","img/malt.webp","img/map.webp","img/milk-action.webp","img/milk-crouch.webp","img/milk-cup.webp","img/milk-done.webp","img/milk-feed.webp","img/milk-happy.webp","img/milk-idle.webp","img/milk-land.webp","img/milk-leap.webp","img/milk-peek.webp","img/milk-ready.webp","img/milk-sip.webp","img/milk.webp","img/mini-world-dusk.webp","img/mini-world-meadow.webp","img/mini-world-moon.webp","img/mist-action.webp","img/mist-crouch.webp","img/mist-cup.webp","img/mist-done.webp","img/mist-feed.webp","img/mist-happy.webp","img/mist-idle.webp","img/mist-land.webp","img/mist-leap.webp","img/mist-peek.webp","img/mist-ready.webp","img/mist-sip.webp","img/mist.webp","img/mocha.webp","img/moon-again.webp","img/moon.webp","img/night.webp","img/oven.webp","img/party.webp","img/picnic-again.webp","img/picnic.webp","img/plum.webp","img/plums-again.webp","img/plums.webp","img/pool.webp","img/post.webp","img/postcard-again.webp","img/postcard.webp","img/pot.webp","img/read-sip.webp","img/read-smile.webp","img/read-watch.webp","img/read.webp","img/rest-sip.webp","img/rest-smile.webp","img/rest-watch.webp","img/rest.webp","img/rice.webp","img/scope.webp","img/shelf.webp","img/shop.webp","img/sky.webp","img/sleep-sip.webp","img/sleep-smile.webp","img/sleep-watch.webp","img/sleep.webp","img/slice.webp","img/snow.webp","img/soak-sip.webp","img/soak-smile.webp","img/soak-watch.webp","img/soak.webp","img/spa.webp","img/stall.webp","img/stamp1.webp","img/stamp10.webp","img/stamp2.webp","img/stamp3.webp","img/stamp4.webp","img/stamp5.webp","img/stamp6.webp","img/stamp7.webp","img/stamp8.webp","img/stamp9.webp","img/stars-again.webp","img/stars.webp","img/sun.webp","img/sunflower.webp","img/table.webp","img/terrace.webp","img/weave.webp","img/world-dusk.webp","img/world-meadow.webp","img/world-moon.webp","index.html","island.html","manifest.webmanifest","social.jpg","zcool-kuaile-OFL.txt"]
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
