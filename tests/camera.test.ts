import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Camera, WORLD_HEIGHT as H, WORLD_WIDTH as W, type CameraPoint } from '../src/core/camera'

const center = { x: W / 2, y: H / 2 }
const screens = [
  [320, 580], [390, 844], [428, 926], [375, 1024], [768, 1024],
  [1280, 720], [1920, 1080], [2100, 1400], [2560, 1400], [320, 1400],
  [844, 390], [1024, 1024], [1180, 820], [568, 320]
]
const camera = (w: number, h: number) => {
  const c = new Camera()
  c.resize(w, h)
  return c
}
const near = (a: number, b: number) => assert(Math.abs(a - b) < 1e-7, a + ' ≠ ' + b)
function samePoint(a: CameraPoint, b: CameraPoint) {
  near(a.x, b.x)
  near(a.y, b.y)
}
function covered(c: Camera) {
  const a = c.toWorld({ x: 0, y: 0 })
  const b = c.toWorld({ x: c.width, y: c.height })
  assert(c.zoom >= c.minZoom && c.zoom <= c.maxZoom)
  assert(a.x >= -1e-7 && a.y >= -1e-7 && b.x <= W + 1e-7 && b.y <= H + 1e-7)
}
function fitted(c: Camera) {
  const a = c.toScreen({ x: 0, y: 0 })
  const b = c.toScreen({ x: W, y: H })
  assert(a.x >= -1e-7 && a.y >= -1e-7 && b.x <= c.width + 1e-7 && b.y <= c.height + 1e-7)
  assert(Math.min(a.x, a.y) < 1e-7)
  samePoint(c, center)
  near(c.zoom, c.fitZoom)
  assert(!c.moving)
}

test('default view frames one garden on phones and more of the meadow on desktops', () => {
  assert.deepEqual([W, H], [1536, 1024])
  for (const [w, h] of screens) {
    const c = camera(w, h)
    covered(c)
    samePoint(c, center)
    near(c.zoom, c.defaultZoom)
    near(c.minZoom, Math.max(w / W, h / H))
    const span = w / c.zoom
    if (w <= h) near(span, Math.min(Math.max(360, w / h * 655), w * H / h))
    if (w >= h && w / h <= 2.5) assert(h / c.zoom >= 400 - 1e-8)
    if (w === 1280) assert(span >= 830 && span <= 910)
    if (w === 1920) assert(span >= 980 && span <= 1150)
    assert(c.maxZoom >= Math.max(2, c.defaultZoom * 2))
  }
})

test('world and screen projections round trip even beyond the viewport or in fit padding', () => {
  for (const [w, h] of screens) {
    const c = camera(w, h)
    for (const fit of [false, true]) {
      if (fit) c.fit(true)
      else c.focus({ x: 92, y: 880 }, true, 1.35)
      samePoint(c.toScreen(c), { x: w / 2, y: h / 2 })
      for (const p of [{ x: 0, y: 0 }, { x: 742.25, y: 353.5 }, { x: -80, y: 1380 }]) {
        samePoint(c.toWorld(c.toScreen(p)), p)
        samePoint(c.toScreen(c.toWorld(p)), p)
      }
    }
  }
})

test('finger drag uses screen pixels and zoom preserves an interior anchor even at the limits', () => {
  for (const [w, h] of screens) {
    const c = camera(w, h)
    c.focus(center, true, 1.35)
    c.pan(13, -21)
    samePoint(c.toScreen(center), { x: w / 2 + 13, y: h / 2 - 21 })
    c.focus(center, true)
    const at = { x: w * 0.61, y: h * 0.4 }
    const anchor = c.toWorld(at)
    for (let i = 0; i < 100; i++) {
      c.scaleAt(1.025, at)
      samePoint(c.toWorld(at), anchor)
      c.scaleAt(1 / 1.025, at)
    }
    c.scaleAt(1e20, at)
    near(c.zoom, c.maxZoom)
    samePoint(c.toScreen(anchor), at)
    c.scaleAt(1e-20, { x: w / 2, y: h / 2 })
    near(c.zoom, c.minZoom)
    covered(c)
  }
})

test('focus, pan and wheel at all four map edges never reveal a gap', () => {
  for (const [w, h] of screens) {
    const c = camera(w, h)
    for (const x of [0, W]) for (const y of [0, H]) {
      const edge = { x, y }
      const at = { x: x ? w : 0, y: y ? h : 0 }
      c.focus(edge, true, 1.25)
      samePoint(c.toScreen(edge), at)
      c.pan(x ? -1e8 : 1e8, y ? -1e8 : 1e8)
      for (const factor of [20, 0.2, 1.1, 0.05]) {
        c.scaleAt(factor, at)
        covered(c)
        samePoint(c.toScreen(edge), at)
      }
    }
  }
})

test('animated focus reaches the clamped instant pose, including after rotation', () => {
  const c = camera(390, 844)
  c.focus({ x: W, y: 0 }, true)
  const target = { x: 260, y: 690 }
  c.focus(target, false, 1.3)
  assert(c.moving)
  assert(c.tick(0.1))
  const scale = c.zoom / c.defaultZoom
  c.resize(1280, 720)
  near(c.zoom / c.defaultZoom, scale)
  c.resize(428, 926)
  near(c.zoom / c.defaultZoom, scale)
  const final = camera(428, 926)
  final.focus(target, true, 1.3)
  target.x = 1500
  for (let i = 0; i < 120 && c.moving; i++) {
    assert(c.tick(1 / 120))
    covered(c)
  }
  assert(!c.moving && !c.tick(0.1))
  samePoint(c, final)
  near(c.zoom, final.zoom)
  c.resize(1920, 1080)
  near(c.zoom, 1.3 * c.defaultZoom)
  covered(c)
})

test('fit centers the entire map, survives resize at 3:2 and returns to normal play', () => {
  const c = camera(390, 844)
  c.focus({ x: 0, y: H }, true, 1.35)
  c.fit()
  assert(c.tick(0.12))
  c.resize(1280, 720)
  assert(c.tick(1))
  fitted(c)
  for (const [w, h] of screens) {
    c.resize(w, h)
    c.pan(400, -500)
    c.fling(-600, 500)
    c.scaleAt(0.8, { x: w / 2, y: h / 2 })
    fitted(c)
  }
  c.scaleAt(1.1, { x: 160, y: 700 })
  covered(c)
  c.fit(true)
  c.focus(center)
  assert(c.tick(1))
  near(c.zoom, c.defaultZoom)
  covered(c)
})

test('interrupting the transition out of fit never leaves a partly padded play area', () => {
  const c = camera(390, 844)
  for (const gesture of [
    () => c.pan(40, 10),
    () => c.scaleAt(1.05, { x: 140, y: 400 }),
    () => c.fling(150, -44)
  ]) {
    c.fit(true)
    c.focus({ x: 620, y: 340 })
    c.tick(0.1)
    assert(c.zoom > c.fitZoom && c.zoom < c.minZoom)
    const frozen = [c.x, c.y, c.zoom]
    c.stop()
    assert.deepEqual([c.x, c.y, c.zoom], frozen)
    gesture()
    covered(c)
    c.tick(2)
    covered(c)
  }
  c.fit()
  c.tick(0.28)
  c.scaleAt(0.9, { x: 130, y: 500 })
  fitted(c)
})

test('stop and manual gestures cancel pending motion without a late jump', () => {
  const c = camera(390, 844)
  for (const cancel of [
    () => c.stop(),
    () => c.pan(-20, 3),
    () => c.scaleAt(1.25, { x: 120, y: 352 })
  ]) {
    c.focus(center, true)
    c.focus({ x: 1100, y: 630 })
    c.tick(0.05)
    assert(c.x > center.x && c.x < 1100)
    cancel()
    const pose = [c.x, c.y, c.zoom]
    assert(!c.moving && !c.tick(100))
    assert.deepEqual([c.x, c.y, c.zoom], pose)
  }
  c.fling(-500, 400)
  assert(c.moving)
  c.stop()
  assert(!c.tick(1))
})

test('inertia follows the finger, independent of frame rate, and slides along a boundary', () => {
  const a = camera(1280, 720)
  const b = camera(1280, 720)
  for (const c of [a, b]) c.fling(850, -555)
  a.tick(0.25)
  for (let i = 0; i < 30; i++) b.tick(1 / 120)
  assert(a.x < center.x && a.y > center.y)
  samePoint(a, b)
  assert(a.tick(10))
  for (let i = 0; i < 60; i++) b.tick(1 / 30)
  samePoint(a, b)
  assert(!a.moving && !b.moving)
  a.focus({ x: 0, y: center.y }, true)
  a.fling(1200, 0)
  assert(!a.moving)
  a.fling(1200, -500)
  a.tick(0.1)
  near(a.toWorld({ x: 0, y: 0 }).x, 0)
  assert(a.y > center.y && a.moving)
  covered(a)
})

test('transient zero sizes, invalid points and bad frame deltas cannot poison the camera', () => {
  const c = camera(390, 844)
  const initial = [c.x, c.y, c.zoom, c.width, c.height]
  c.focus({ x: 600, y: 520 })
  for (const bad of [NaN, Infinity, -Infinity]) {
    c.resize(bad, 500)
    c.resize(500, bad)
    c.focus({ x: 0, y: bad }, true)
    c.pan(bad, 10)
    c.fling(10, bad)
    c.scaleAt(bad, center)
    c.scaleAt(2, { x: bad, y: 0 })
    assert(!c.tick(bad))
    samePoint(c.toWorld({ x: bad, y: 10 }), c)
    samePoint(c.toScreen({ x: 80, y: bad }), { x: 195, y: 422 })
  }
  c.resize(0, 0)
  c.scaleAt(-0.1, center)
  assert(!c.tick(-1) && !c.tick(0) && c.moving)
  assert.deepEqual([c.x, c.y, c.zoom, c.width, c.height], initial)
  c.tick(Number.MAX_VALUE)
  samePoint(c, { x: 600, y: 520 })
  covered(c)
  const huge = { x: Number.MAX_VALUE, y: -Number.MAX_VALUE }
  samePoint(c.toScreen(huge), { x: 195, y: 422 })
  c.fit(true)
  samePoint(c.toWorld(huge), center)
  c.scaleAt(Number.MAX_VALUE, huge)
  c.pan(huge.x, huge.y)
  covered(c)
})

test('mixed play remains covered through 3000 deterministic gestures, transitions and resizes', () => {
  let seed = 385
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32
  const c = new Camera()
  for (let i = 0; i < 3000; i++) {
    const dx = random() - 0.5
    const dy = random() - 0.5
    switch (i % 6) {
      case 0: c.resize(320 + random() * 1920, 580 + random() * 820); break
      case 1: c.focus({ x: W * random(), y: H * random() }, random() < 0.3, random() * 3); break
      case 2: c.pan(dx * 1600, dy * 1400); break
      case 3: c.scaleAt(10 ** (dx * 4), { x: random() * c.width, y: random() * c.height }); break
      case 4: c.fling(dx * 12000, dy * 12000); break
      case 5: c.tick(random() * 2); break
    }
    covered(c)
    for (let j = 0; j < 5 && c.moving; j++) {
      c.tick(random() * 0.1)
      covered(c)
    }
  }
})
