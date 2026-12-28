import assert from 'node:assert/strict'
import test from 'node:test'
import { drawScenery } from '../src/scenery'

// Capture the drawing commands without introducing a native Canvas dependency.
function trace(t: number, reduced: boolean, area = [0, 0, 1536, 1024], night = 0) {
  const [x, y, w, h] = area
  const log: (number | string)[][] = []
  const stack: number[] = []
  const record = (key: string) => (...args: number[]) => {
    assert.ok(args.every(Number.isFinite))
    log.push([key, ...args])
  }
  const ctx = {
    canvas: { width: w*2, height: h*2 },
    globalAlpha: .87,
    getTransform: () => ({ a: 2, b: 0, c: 0, d: 2, e: -x*2, f: -y*2 }),
    save() { stack.push(this.globalAlpha) },
    restore() { this.globalAlpha = stack.pop()! },
    createRadialGradient: () => ({ addColorStop() {} }),
    translate: record('translate'), scale: record('scale'),
    moveTo: record('moveTo'), lineTo: record('lineTo'),
    quadraticCurveTo: record('quadraticCurveTo'), ellipse: record('ellipse'),
    beginPath() {},
    stroke() { log.push(['stroke', this.globalAlpha]) },
    fill() { log.push(['fill', this.globalAlpha]) },
    fillRect() { log.push(['fillRect', this.globalAlpha]) },
  }
  drawScenery(ctx as unknown as CanvasRenderingContext2D, t, night, 0, reduced)
  assert.equal(ctx.globalAlpha, .87)
  assert.equal(stack.length, 0)
  return log
}

test('low motion freezes all local water, steam, fire and lamp animation', () => {
  assert.deepEqual(trace(.5, true), trace(428.38, true))
  assert.notDeepEqual(trace(.5, false), trace(.91, false))
})

test('camera culling preserves world-space positions and leaves clearings alone', () => {
  assert.deepEqual(trace(1, false, [512,451,210,100]), [])
  const lamp = [829,230,20,40]
  const day = trace(1, false, lamp)
  const night = trace(1, false, lamp, 1)
  assert.deepEqual(day[0], ['translate', 830.5, 250])
  assert.notDeepEqual(day, night)
  assert.equal(day.filter(op => op[0] === 'translate').length, 1)
  const falls = trace(1, false, [1290,260,140,140])
  assert.ok(falls.some(op => op[0] === 'ellipse'))
  assert.ok(falls.some(op => op[0] === 'quadraticCurveTo'))
  assert.ok(falls.every(op => op[0] !== 'translate' || Number(op[1]) > 1300))
})
