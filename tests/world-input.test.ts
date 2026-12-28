import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Camera } from '../src/core/camera'
import { fresh, relocate } from '../src/core/game'
import { distance, pairs, place, room, type Point } from '../src/core/layout'
import { WorldInput, type Hit } from '../src/world-input'

const plus = (p: Point, x: number, y: number) => ({ x: p.x + x, y: p.y + y })
const near = (a: Point, b: Point) => assert(distance(a, b) < 1e-6, JSON.stringify({ a, b }))
const center = { x: 768, y: 512 }
const screen = { x: 195, y: 422 }
type PointerOptions = { id?: number, dt?: number, button?: number, type?: 'touch' | 'mouse' }

// Only emulate the event surface used by WorldInput. Client coordinates include
// a fractional canvas offset, independent of resolution and device pixel ratio.
function setup() {
  const s = fresh()
  s.settings.reduced = false
  const c = new Camera()
  c.resize(390, 844)
  c.focus({ x: 732, y: 423 }, true)
  const listeners: Record<string, (event: object) => void> = {}
  const captured = new Set<number>()
  const left = 27.25, top = 41.5
  const canvas = {
    addEventListener: (name: string, fn: (event: object) => void) => { listeners[name] = fn },
    getBoundingClientRect: () => ({ left, top, width: c.width, height: c.height }),
    setPointerCapture: (id: number) => captured.add(id),
    releasePointerCapture: (id: number) => captured.delete(id),
    hasPointerCapture: (id: number) => captured.has(id)
  }
  const mode = { active: true, full: false, quiet: false, arriving: false, hit: undefined as Hit | undefined }
  const taps: { hit?: Hit, p?: Point }[] = []
  const drops: { id: string, p: Point, from: number, to: number }[] = []
  const previews: string[] = [], picked: Point[] = [], inspected: Point[] = []
  const input = new WorldInput(canvas as unknown as HTMLCanvasElement, s, c, {
    active: () => mode.active, full: () => mode.full, quiet: () => mode.quiet,
    begin: () => { const start=mode.arriving; mode.arriving=false; return start },
    free: () => {}, inspect: p => inspected.push(p),
    pick(p) { picked.push(p); return mode.hit },
    tap(hit?: Hit, p?: Point) { taps.push({ hit, p }) },
    preview(text) { previews.push(text) },
    drop(id, p, from, to) {
      drops.push({ id, p, from, to })
      assert(relocate(s, id, from, to, p))
    }
  })
  const client = (p: Point) => ({ clientX: p.x + left, clientY: p.y + top })
  let now = 1000
  function pointer(action: 'down' | 'move' | 'up' | 'cancel' | 'lost', p: Point, options: PointerOptions = {}) {
    const { id = 1, dt = 16, button = 0, type = 'touch' } = options
    const name = action === 'lost' ? 'lostpointercapture' : 'pointer' + action
    now += dt
    const e = { ...client(p), type: name, timeStamp: now, pointerId: id, pointerType: type, button }
    listeners[name](e)
    if (action === 'lost') captured.delete(id)
    if ((action === 'up' || action === 'cancel') && captured.delete(id)) listeners.lostpointercapture(e)
  }
  function wheel(p: Point, deltaY: number, deltaMode = 0) {
    let prevented = false
    listeners.wheel({ ...client(p), deltaY, deltaMode, preventDefault() { prevented = true } })
    return prevented
  }
  function furniture(id = 'table') {
    const foot = s.rooms[1][id]
    mode.hit = { kind: 'prop', id, zone: 1, center: foot, w: 52, h: 45 }
    return c.toScreen(foot)
  }
  return { s, c, input, mode, taps, drops, previews, inspected, picked, captured, furniture, pointer, wheel }
}

test('interrupting arrival can begin a pan immediately without tapping or moving hidden furniture', () => {
  const { c, mode, taps, drops, picked, furniture, pointer, wheel } = setup()
  const p=furniture()
  mode.arriving=true
  pointer('down',p)
  pointer('up',p)
  assert(!mode.arriving && !taps.length)
  mode.arriving=true
  const x=c.x
  pointer('down',p)
  pointer('move',plus(p,80,0))
  pointer('up',plus(p,80,0))
  assert(c.x<x&&!drops.length&&!picked.length)
  mode.arriving=true
  const zoom=c.zoom
  wheel(screen,-90)
  assert(!mode.arriving&&c.zoom>zoom)
})

test('a small touch remains a tap, including world coordinates for calling a rabbit on empty ground', () => {
  const { c, mode, taps, picked, drops, captured, furniture, pointer } = setup()
  const p = furniture()
  pointer('down', p)
  assert(captured.has(1))
  pointer('move', plus(p, 4, 2))
  pointer('up', plus(p, 6, 2))
  assert.equal(taps.length, 1)
  assert.equal(taps[0].hit, mode.hit)
  near(picked[0], c.toWorld(p))
  assert.equal(drops.length, 0)
  mode.hit = undefined
  const blank = { x: 116.5, y: 270 }
  pointer('down', blank)
  pointer('up', blank)
  assert.equal(taps.length, 2)
  assert.equal(taps[1].hit, undefined)
  assert(taps[1].p)
  near(taps[1].p, c.toWorld(blank))
})

test('single-finger drag preserves the grab offset, previews a pair, and commits exactly on release', () => {
  const { s, c, input, taps, drops, previews, furniture, pointer } = setup()
  const before = structuredClone(s.rooms)
  const start = plus(furniture(), -6, -24)
  const target = place(s.rooms[1], 'table', 'cushion')!
  const end = plus(c.toScreen(target), -6, -24)
  pointer('down', start)
  pointer('move', plus(start, -6, 0))
  assert(!input.moving)
  pointer('move', end)
  assert(input.moving && input.drag)
  near(input.drag.target, target)
  assert.deepEqual(input.drag.dest, target)
  assert.deepEqual(s.rooms, before)
  const combo = pairs({ ...s.rooms[1], table: target })[0]
  assert(previews.at(-1)?.includes(combo.name))
  pointer('up', end)
  assert.deepEqual(drops, [{ id: 'table', from: 1, to: 1, p: target }])
  assert.deepEqual(s.rooms[1].table, target)
  assert.equal(previews.at(-1), '')
  assert(!input.drag && !input.moving && !c.moving && !taps.length)
})

test('moving to another garden requires an open floor with no duplicate furniture', () => {
  const { s, c, drops, furniture, pointer } = setup()
  c.resize(1280, 720)
  c.focus({ x: 885, y: 462 }, true)
  const dest = place(room(2), 'cushion', 'table', 2)!
  function move(id: string) {
    pointer('down', furniture(id))
    pointer('move', c.toScreen(dest))
    pointer('up', c.toScreen(dest))
  }
  move('cushion')
  assert.equal(drops.length, 0)
  s.stage = 2
  s.rooms[2] = room(2)
  move('table')
  assert.equal(drops.length, 0)
  move('cushion')
  assert.deepEqual(drops, [{ id: 'cushion', p: dest, from: 1, to: 2 }])
  assert(!s.rooms[1].cushion)
  assert.deepEqual(s.rooms[2].cushion, dest)
})

test('a second finger cancels placement, scales around the moving midpoint and never drops on either lift order', () => {
  for (const firstUp of [1, 2]) {
    const { s, c, input, taps, drops, previews, furniture, pointer } = setup()
    const before = structuredClone(s.rooms)
    pointer('down', furniture())
    const a = c.toScreen(place(s.rooms[1], 'table', 'cushion')!)
    const b = plus(a, 120, 0)
    pointer('move', a)
    assert(input.drag?.dest)
    pointer('down', b, { id: 2 })
    assert(!input.drag && input.moving)
    assert.equal(previews.at(-1), '')
    const anchor = c.toWorld(plus(a, 60, 0))
    const zoom = c.zoom
    const next = plus(b, 48, 0)
    pointer('move', next, { id: 2 })
    near(c.toScreen(anchor), plus(a, 84, 0))
    assert(Math.abs(c.zoom / zoom - 1.4) < 1e-6)
    pointer('up', firstUp === 1 ? a : next, { id: firstUp })
    const rest = firstUp === 1 ? next : a
    const id = 3 - firstUp
    if (firstUp === 1) {
      pointer('move', plus(rest, 22, 0), { id })
      near(c.toScreen(anchor), plus(a, 106, 0))
      pointer('up', plus(rest, 22, 0), { id })
    } else pointer('up', rest, { id })
    assert(!input.moving && !taps.length && !drops.length)
    assert.deepEqual(s.rooms, before)
  }
})

test('a pinch starting at cover keeps the original world point under both fingers as the midpoint moves', () => {
  const { c, pointer } = setup()
  c.focus(center, true, .1)
  assert.equal(c.zoom, c.minZoom)
  pointer('down', plus(screen, 0, -100))
  pointer('down', plus(screen, 0, 100), { id: 2 })
  pointer('move', plus(screen, 0, -200))
  near(c.toScreen(center), plus(screen, 0, -50))
  assert(Math.abs(c.zoom - c.minZoom * 1.5) < 1e-6)
})

test('a captured drag may cross the edge and return, but releasing off-canvas never moves furniture', () => {
  for (const back of [false, true]) {
    const { s, c, input, drops, furniture, pointer } = setup()
    const before = structuredClone(s.rooms)
    const outside = { x: -6, y: c.toScreen({ x: 546, y: 526 }).y }
    const target = place(s.rooms[1], 'table', 'cushion')!
    pointer('down', furniture())
    pointer('move', c.toScreen(target))
    pointer('move', outside)
    assert(!input.drag?.dest)
    if (back) pointer('move', c.toScreen(target))
    pointer('up', back ? c.toScreen(target) : outside)
    assert.equal(drops.length, back ? 1 : 0)
    if (!back) assert.deepEqual(s.rooms, before)
  }
})

test('edge scrolling follows a dragged item, and reduced motion disables edge scrolling and flings', () => {
  for (const reduced of [false, true]) {
    const { s, c, mode, input, taps, pointer, furniture } = setup()
    s.settings.reduced = reduced
    const start = c.x
    pointer('down', furniture())
    pointer('move', { x: c.width - 1, y: 440 })
    input.tick(.05)
    assert.equal(c.x > start, !reduced)
    input.cancel()
    mode.hit = undefined
    c.focus(center, true)
    pointer('down', screen)
    pointer('move', plus(screen, 50, 24))
    near(c.toScreen(center), plus(screen, 50, 24))
    pointer('up', plus(screen, 50, 24))
    assert.equal(c.moving, !reduced)
    assert(!taps.length)
  }
})

test('a subpixel release after a long pause does not reuse the last flick velocity', () => {
  const { c, pointer } = setup()
  pointer('down', { x: 140, y: 400 })
  pointer('move', { x: 220, y: 400 }, { dt: 25 })
  pointer('up', { x: 220.5, y: 400 }, { dt: 615 })
  assert(!c.moving && !c.tick(1.5))
})

test('pointer cancellation, lost capture and explicit cancel each clear previews and ignore stale releases', () => {
  for (const cancel of ['cancel', 'lost', 'manual'] as const) {
    const { s, c, input, drops, taps, previews, pointer, furniture } = setup()
    const target = c.toScreen(place(s.rooms[1], 'table', 'cushion')!)
    pointer('down', furniture())
    pointer('move', target)
    if (cancel === 'manual') input.cancel()
    else pointer(cancel, target)
    pointer('up', target)
    assert(!input.moving && !input.drag && !drops.length && !taps.length)
    assert.equal(previews.at(-1), '')
    pointer('down', target, { id: 2 })
    pointer('up', target, { id: 2 })
    assert.equal(taps.length, 1)
  }
})

test('pausing mid-drag cancels placement, including when the very next event is release', () => {
  for (const next of ['move', 'tick', 'up']) {
    const { s, c, input, mode, drops, previews, pointer, furniture } = setup()
    const target = c.toScreen(place(s.rooms[1], 'table', 'cushion')!)
    pointer('down', furniture())
    pointer('move', target)
    assert(input.drag?.dest)
    mode.active = false
    if (next === 'move') pointer('move', plus(target, 3, 0))
    if (next === 'tick') input.tick(.02)
    if (next === 'up') pointer('up', target)
    assert(!input.moving && !input.drag && !drops.length)
    assert.equal(previews.at(-1), '')
    mode.active = true
    pointer('up', target)
    assert.equal(drops.length, 0)
  }
})

test('an interrupted pinch and a minor slip off the canvas never send a tap or summon a rabbit', () => {
  const { input, taps, drops, captured, pointer, furniture } = setup()
  const a = furniture(), b = plus(a, -120, 5)
  pointer('down', a)
  pointer('down', b, { id: 2 })
  pointer('down', screen, { id: 3 })
  assert(!captured.has(3))
  pointer('cancel', b, { id: 2 })
  pointer('up', a)
  pointer('down', { x: 2, y: 350 })
  pointer('up', { x: -2, y: 350 })
  assert(!input.moving && !input.drag && !taps.length && !drops.length)
})

test('wheel delta modes agree, preserve the point under the cursor and defer to active touches', () => {
  const p = { x: 167.75, y: 305 }
  const samples = [[-240, 0], [-15, 1], [-1, 2]]
  let zoom = 0
  for (const [dy, mode] of samples) {
    const { c, pointer, wheel } = setup()
    const anchor = c.toWorld(p)
    const before = c.zoom
    assert(wheel(p, dy, mode))
    assert(c.zoom > before)
    near(c.toScreen(anchor), p)
    if (zoom) assert.equal(c.zoom, zoom)
    zoom = c.zoom
    pointer('down', p)
    assert(wheel(p, -60))
    assert.equal(c.zoom, zoom)
    pointer('up', p)
    assert(wheel(p, -dy, mode))
    assert(Math.abs(c.zoom - before) < 1e-6)
    near(c.toScreen(anchor), p)
  }
})

test('overview ignores drags and padded margins but inspects intentional map taps and zoom-in', () => {
  const { c, mode, taps, picked, inspected, pointer, wheel } = setup()
  mode.full = true
  c.fit(true)
  const pad = { x: 175, y: 40 }
  pointer('down', screen)
  pointer('move', plus(screen, 90, 30))
  pointer('up', plus(screen, 90, 30))
  pointer('down', pad)
  pointer('up', pad)
  wheel(pad, -60)
  wheel(screen, 60)
  pointer('down', plus(pad, -50, 0))
  pointer('down', plus(pad, 50, 0), { id: 2 })
  pointer('move', plus(pad, 90, 0), { id: 2 })
  pointer('up', plus(pad, 90, 0), { id: 2 })
  pointer('up', plus(pad, -50, 0))
  assert.equal(inspected.length, 0)
  pointer('down', screen)
  pointer('up', screen)
  wheel(screen, -60)
  assert.equal(inspected.length, 2)
  for (const p of inspected) near(p, center)
  assert(!taps.length && !picked.length)
})

test('touches and zoom-out during the return from overview cannot strand the world below cover', () => {
  for (const action of ['tap', 'wheel', 'pinch']) {
    const { c, pointer, wheel, taps, inspected } = setup()
    c.fit(true)
    const destination = { x: 732, y: 423 }
    c.focus(destination)
    c.tick(.08)
    assert(c.zoom < c.minZoom && c.moving)
    if (action === 'tap') {
      pointer('down', screen)
      pointer('up', screen)
    } else if (action === 'wheel') wheel(screen, 100)
    else {
      pointer('down', plus(screen, -80, 0))
      pointer('down', plus(screen, 80, 0), { id: 2 })
      pointer('move', plus(screen, 30, 0), { id: 2 })
      pointer('up', plus(screen, 30, 0), { id: 2 })
      pointer('up', plus(screen, -80, 0))
    }
    c.tick(2)
    assert(c.zoom >= c.minZoom && !c.moving, action)
    near(c, destination)
    assert(!taps.length && !inspected.length)
  }
})

test('inactive input ignores mouse and wheel, while middle-button dragging pans over furniture', () => {
  const { c, mode, taps, picked, drops, pointer, wheel, furniture } = setup()
  const p = furniture()
  mode.active = false
  pointer('down', p)
  pointer('up', p)
  assert(!wheel(p, -60))
  mode.active = true
  const start = c.x
  const mouse = { button: 1, type: 'mouse' } as const
  pointer('down', p, mouse)
  pointer('move', plus(p, 12, 0), mouse)
  pointer('up', plus(p, 12, 0), mouse)
  assert(c.x < start && !picked.length && !taps.length && !drops.length)
})
