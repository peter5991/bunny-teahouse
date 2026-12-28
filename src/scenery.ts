// Local motion painted over world-meadow. Coordinates are in the original
// 1536 × 1024 illustration, independent of the camera and device pixel ratio.
type Ctx = CanvasRenderingContext2D
type Point = readonly [number, number]
const tau = Math.PI * 2
const cycle = (x: number) => x - Math.floor(x)
const envelope = (u: number) => Math.sin(Math.PI * u)

function brushes(c: Ctx) {
  const glow = c.createRadialGradient(0, 0, 0, 0, 0, 1)
  glow.addColorStop(0, '#ffda8c')
  glow.addColorStop(.19, '#ffc063bc')
  glow.addColorStop(.56, '#ff982845')
  glow.addColorStop(1, '#ff8e1300')
  const mist = c.createRadialGradient(0, 0, 0, 0, 0, 1)
  mist.addColorStop(0, '#fffef6')
  mist.addColorStop(.36, '#fffdf5ba')
  mist.addColorStop(1, '#fffdf300')
  return { glow, mist }
}
const palette = new WeakMap<Ctx, ReturnType<typeof brushes>>()

type Paint = {
  c: Ctx
  t: number
  alpha: number
  dusk: number
  water: string
  visible: (x: number, y: number, width: number, height: number) => boolean
} & ReturnType<typeof brushes>

function dab(p: Paint, brush: CanvasGradient, x: number, y: number, rx: number, ry: number, opacity: number) {
  const { c } = p
  c.save()
  c.translate(x, y)
  c.scale(rx, ry)
  c.fillStyle = brush
  c.globalAlpha = p.alpha * opacity
  c.fillRect(-1, -1, 2, 2)
  c.restore()
}

// Lanterns, then windows. Positions correspond to the lit paper, not the posts.
const lanterns = [
  [602.5,300,39], [704.5,304,39], [830.5,250,37],
  [906,91,32], [999,85,32], [1022.5,128,28], [1253,106,26],
  [985.5,419,29], [1026,741,28],
  [633,312,32,.51], [668,320,31,.52], [768,271,31,.51], [793,271,34,.45],
  [1385,100,25,.46], [1082,735,34,.52], [1403,575,32,.49], [1462,574,25,.48],
] as const

const bulbs: readonly Point[] = [
  [277,606], [298.5,600], [395,622],
  [439.5,734.5], [458,720.5], [477,699.5], [484,690], [503,678],
  [591.5,664], [613,654.5], [641,656], [666,666.5], [700,671], [718,668], [740,667], [764.5,675.5],
  [828,722.5], [843,810.5], [829,828.5], [810,842.5], [784,857], [767,868.5], [747,879],
  [567,881], [540.5,874], [516,861], [486.5,846], [464.5,836], [446.5,822], [424,806],
]

function lights(p: Paint) {
  const { c, visible, dusk, t } = p
  c.globalCompositeOperation = 'lighter'
  for (const [x, y, r, strength = 1] of lanterns) {
    if (!visible(x - r, y - r, 2*r, 2*r)) continue
    const breath = .76 + .24 * Math.sin(t * 1.47 + x * .045 + y * .017)
    dab(p, p.glow, x, y, r, r, (.16 + dusk * .15) * breath * strength)
  }
  if (visible(253, 577, 616, 330)) {
    for (const [x, y] of bulbs) {
      if (!visible(x - 21, y - 21, 42, 42)) continue
      const strength = .73 + .27 * Math.cos(t * 1.52 + x * .018 + y * .021)
      dab(p, p.glow, x, y, 21, 21, (.18 + .16 * dusk) * strength)
    }
  }
  c.globalCompositeOperation = 'source-over'
}

// A trail of soft overlapping puffs. Wind takes effect gradually, keeping
// the source anchored even as each wisp grows and disperses above it.
function vapor(p: Paint, x: number, y: number, height: number, width: number,
  wind: number, rate: number, density: number) {
  const { t } = p
  const count = 10
  for (let i = 0; i < count; i++) {
    const u = cycle(t * rate + i / count)
    const sway = Math.sin(10.7*u - t * rate * 6.2 + x) + .48 * Math.sin(15*u - t * 1.48)
    const dx = wind * u * u + width * sway * u
    const r = width * (.48 + 1.25 * u)
    const opacity = density * (1 - u) * Math.min(1, u * 7)
    dab(p, p.mist, x + dx, y - height * u, r, r * 1.58, opacity)
  }
}

function oven(p: Paint) {
  const { c, t, alpha } = p
  vapor(p, 137.6, 309.5, 68, 7.7, 22, .265, .45)
  const flicker = .84 + .1*Math.sin(t*6.2) + .06*Math.cos(t*10.8)
  c.globalCompositeOperation = 'lighter'
  dab(p, p.glow, 145, 382, 30, 23, (.3 + p.dusk*.15) * flicker)
  // Only the embers behind the loaves are visible inside the little arch.
  for (let i = 0; i < 3; i++) {
    const u = t * (5 + i*.75) + i*3.3
    const x = 138 + 5*i
    const y = 384 - i
    const height = 5.6 + 1.7 * Math.sin(u) + .9 * Math.cos(2.1 * u)
    c.globalAlpha = alpha * (.28 + .09 * Math.sin(u))
    c.fillStyle = '#ffb138'
    c.beginPath()
    c.moveTo(x - 3, y)
    c.quadraticCurveTo(x - 3.2, y - 4, x + 1.8 * Math.sin(u), y - height)
    c.quadraticCurveTo(x + 3.2, y - 2, x + 1.8, y)
    c.fill()
  }
  c.globalCompositeOperation = 'source-over'
}

// A tapered stroke, like the narrow ends of the painted highlights in the water.
function glint(c: Ctx, x0: number, y0: number, midX: number, midY: number,
  x1: number, y1: number, width: number) {
  const dx = x1 - x0, dy = y1 - y0
  const scale = width / Math.max(1, Math.sqrt(dx*dx + dy*dy))
  c.beginPath()
  c.moveTo(x0, y0)
  c.quadraticCurveTo(midX - dy*scale, midY + dx*scale, x1, y1)
  c.quadraticCurveTo(midX + dy*scale, midY - dx*scale, x0, y0)
  c.fill()
}

function arc(p: Paint, x: number, y: number, rx: number, ry: number, start: number,
  end: number, opacity: number, width = 1) {
  const { c } = p
  c.globalAlpha = p.alpha * opacity
  if (end - start < 2.5) {
    c.fillStyle = p.water
    const mid = (end + start) / 2
    const k = 2 - Math.cos((end - start) / 2)
    glint(c, x + rx*Math.cos(start), y + ry*Math.sin(start), x + k*rx*Math.cos(mid),
      y + k*ry*Math.sin(mid), x + rx*Math.cos(end), y + ry*Math.sin(end), width*1.24)
    return
  }
  c.strokeStyle = p.water
  c.lineWidth = width
  c.beginPath()
  c.ellipse(x, y, rx, ry, 0, start, end)
  c.stroke()
}

function spout(p: Paint, x: number, y: number, bend: number, h: number, radius: number) {
  const { c, t } = p
  const phase = t + x
  const drop = cycle(phase * 2.38)
  c.strokeStyle = p.water
  c.globalAlpha = p.alpha * .74
  c.lineWidth = 1.55
  c.beginPath()
  c.moveTo(x + bend*drop, y + h*drop*drop)
  c.lineTo(x + bend*(drop+.16), y + h*Math.min(1, drop*drop + .25))
  c.stroke()
  const u = cycle(phase * 1.13)
  for (const v of [u, cycle(u + .5)]) {
    const r = 1 + radius*v
    arc(p, x+bend, y+h, r, r*.29, -.45, 4.12, .78 * envelope(v), 1.24 - v*.54)
  }
}

// Isolated highlights follow the open stretches of water between the banks.
// Each tuple gives a start point and the displacement of one short current.
const currents = [
  [1450,232,-24,9], [1422,246,-26,10], [1394,264,-17,10],
  [1018,286,17,12], [1040,302,29,5], [1095,314,22,13], [1125,333,29,8],
  [1154,342,24,16], [1176,367,21,12], [1204,384,23,7], [1246,395,22,12],
  [1321,385,24,11], [1404,392,-27,9], [1373,400,-22,10], [1294,427,30,6],
  [1346,434,17,17], [1414,450,-26,10], [1367,461,-22,1], [1321,501,-28,5],
  [1288,503,-27,17], [1252,523,-28,7], [1163,555,-23,15], [1138,575,-27,8],
  [1055,605,-19,9], [1068,631,-22,6], [1105,631,-16,5],
] as const

function river(p: Paint) {
  const { c, visible, t } = p
  c.fillStyle = p.water
  for (const [x, y, dx, dy] of currents) {
    if (!visible(x-39, y-5, 81, 27)) continue
    const phase = t * (.33 + cycle(x*.26)*.32) + x*.117
    const u = cycle(phase)
    const cx = x + dx*u
    const cy = y + dy*u + 1.25*Math.sin(u*tau)
    const r = 1 + 4.5*envelope(u)
    c.globalAlpha = p.alpha * .72 * envelope(u)
    glint(c, cx-r, cy, cx, cy+1.35, cx+r, cy-.55, 1.4 + .5*Math.cos(t * 2.3 + y))
  }
  // Broken front arcs clear the painted pads, petals and banks.
  for (const [x,y,rx,ry] of [[1390,433,32,16], [1341,482,32,15], [1090,614,33,18]]) {
    if (!visible(x-48, y-16, 96, 46)) continue
    const u = cycle(t * .42 + x*.128)
    const a = envelope(u) * .54
    arc(p, x, y, rx+14*u, ry+6*u, .86+u*.27, 2.49+u*.21, a)
    arc(p, x, y, rx+9*u, ry+4*u, 2.63, 3.36, a*.82)
    arc(p, x, y, rx+16*u, ry+9*u, 1.62, 2.19, a*.68, .88)
  }
}

function waterfall(p: Paint) {
  const { c, t, alpha } = p
  // Each thread rolls over the lip, then gathers speed as it falls.
  for (let i = 0; i < 15; i++) {
    const span = (i + .5) / 15
    const u = cycle(t * (1.04 + .29 * cycle(i * .61)) + i*.382)
    const x = 1353 + 46*span + .85 * Math.cos(t*3 + i)
    const y = 275 + 7*span
    const v = Math.max(0, u - .12 - .09 * cycle(i*.28))
    const start = x - 10*(1 - (1-v)**5) - 8*v
    const end = x - 10*(1 - (1-u)**5) - 8*u
    const top = y + v*(30 + v*53)
    c.fillStyle = i % 4 ? p.water : '#419ca5'
    c.globalAlpha = alpha * (i % 4 ? .72 : .21) * envelope(u)
    glint(c, start, top, (start + end)*.5 - .65, top + 2, end, y + u*(30 + u*53),
      i % 4 ? 1.7 + .85*Math.sin(i*2) : 3.3)
  }
  for (let i = 0; i < 9; i++) {
    const u = cycle(t*.91 + i*.38)
    const x = 1317 + i*10
    const y = 362 + i*1.8 - 11*u
    dab(p, p.mist, x, y, 8 + u*6, 7 + u*8, .5 * envelope(u))
  }
  c.fillStyle = p.water
  for (let i = 0; i < 18; i++) {
    const u = cycle(t * (1.34 + .51 * cycle(i*.81)) + i*.619)
    const side = i % 2 ? 1 : -1
    const x = 1356 + side * (26*cycle(i*.71) + u*25)
    const y = 364 + (x - 1356)*.16 - 4*u*(1-u)*(9 + 15*cycle(i*.3))
    const r = .66 + .94*cycle(i*.84)
    c.globalAlpha = alpha * .84 * envelope(u)
    c.beginPath()
    c.ellipse(x, y, r, r*(1 + Math.abs(u-.5)*1.3), side*.24, 0, tau)
    c.fill()
  }
  for (let i = 0; i < 3; i++) {
    const u = cycle(t*.82 + i*.366)
    arc(p, 1338+i*16, 364+4*i+9*u, 10+u*28, 5+9*u, .61, 2.67, .66*envelope(u), 1.35)
  }
}

/** Caller has already positioned the camera. t is elapsed time in seconds. */
export function drawScenery(ctx: CanvasRenderingContext2D, t: number, night: number,
  sunset: number, reduced: boolean): void {
  const { a, b, c, d, e, f } = ctx.getTransform()
  const aligned = a > 0 && d > 0 && b === 0 && c === 0
  const left = -e/a, top = -f/d
  const right = (ctx.canvas.width-e)/a, bottom = (ctx.canvas.height-f)/d
  const visible = (x: number, y: number, w: number, h: number) =>
    !aligned || (x+w >= left && y+h >= top && x <= right && y <= bottom)
  if (!palette.has(ctx)) palette.set(ctx, brushes(ctx))
  const p: Paint = {
    ...palette.get(ctx)!, c: ctx, t: reduced ? 1.7 : t, alpha: ctx.globalAlpha,
    dusk: Math.min(1, night + .7*sunset), visible,
    water: 'rgb(' + Math.round(239-42*night) + ',' + Math.round(255-12*night) + ',255)',
  }
  ctx.save()
  try {
    ctx.lineCap = 'round'
    lights(p)
    if (visible(100, 213, 102, 198)) oven(p)
    if (visible(703, 297, 70, 61)) vapor(p, 723.5, 355, 41, 4.1, 8, .46, .53)
    if (visible(1238, 0, 120, 146)) {
      vapor(p, 1311, 100, 72, 8.7, 13, .23, .31)
      vapor(p, 1281, 120, 44, 5.8, 7, .28, .3)
      const u = cycle(p.t * .65)
      arc(p, 1302, 118, 6 + 22*u, 2 + 6*u, .6, 3, .63*envelope(u))
    }
    if (visible(744, 397, 34, 24)) spout(p, 757, 402, 2.5, 13.8, 9)
    if (visible(958, 464, 41, 31)) spout(p, 980, 471, -4, 16, 11)
    if (visible(990, 215, 500, 452)) river(p)
    if (visible(1280, 253, 146, 148)) waterfall(p)
  } finally {
    ctx.restore()
  }
}
