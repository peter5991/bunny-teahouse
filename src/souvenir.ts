import { asset } from './assets'

type Pen = CanvasRenderingContext2D
const W = 2048, H = 1152, center = 1839
const titleFont = 'TeaTitle,"PingFang SC","Microsoft YaHei",sans-serif'

async function picture(id: string) {
  const image = new Image()
  image.src = asset(id)
  if (!image.complete || !image.naturalWidth) await image.decode()
  return image
}

function paper(c: Pen) {
  const wash = c.createLinearGradient(0, 0, W, H)
  wash.addColorStop(0, '#f9e7c7')
  wash.addColorStop(.5, '#fff2d5')
  wash.addColorStop(1, '#fae6c0')
  c.fillStyle = wash
  c.fillRect(0, 0, W, H)
  c.fillStyle = '#fff9e497'
  c.fillRect(1640, 0, W-1640, H)

  // Tile a fine paper grain on the backing only. Keep the player's painting untouched.
  const tile = document.createElement('canvas')
  tile.width = tile.height = 160
  const grain = tile.getContext('2d')!
  const pixels = grain.createImageData(tile.width, tile.height)
  let seed = 89
  for (let i = 0; i < pixels.data.length; i += 4) {
    seed = (seed * 1664525 + 1013904223) >>> 0
    const light = seed & 0x10000
    pixels.data[i] = light ? 255 : 140
    pixels.data[i+1] = light ? 249 : 88
    pixels.data[i+2] = light ? 238 : 52
    pixels.data[i+3] = seed >>> 28
  }
  grain.putImageData(pixels, 0, 0)
  c.fillStyle = c.createPattern(tile, 'repeat')!
  c.fillRect(0, 0, W, H)

  // The two narrow airmail edges and the perforated collector's stub.
  for (const y of [0, H-14]) {
    for (let x = -40; x < W; x += 52) {
      c.fillStyle = (x+40) % 104 === 0 ? '#cc7355' : '#829975'
      c.beginPath()
      c.moveTo(x,y+14)
      c.lineTo(x+32,y+14)
      c.lineTo(x+46,y)
      c.lineTo(x+14,y)
      c.fill()
    }
  }
  c.save()
  c.strokeStyle = '#b58a548c'
  c.lineWidth = 2
  c.lineCap = 'round'
  c.setLineDash([6, 10])
  c.beginPath()
  c.moveTo(1640, 38)
  c.lineTo(1640, H-38)
  c.stroke()
  c.restore()
}

function tape(c: Pen, x: number, y: number, ink: string) {
  c.save()
  c.translate(x,y)
  c.scale(.82,.82)
  c.rotate(-Math.PI / 4)
  c.beginPath()
  c.moveTo(-82,-21)
  c.lineTo(82,-21)
  for (let i=1; i<=14; i++) c.lineTo(82-i%2*3,-21+i*3)
  c.lineTo(-82,21)
  for (let i=1; i<=14; i++) c.lineTo(-82+i%2*3,21-i*3)
  c.clip()
  c.globalAlpha = .84
  c.fillStyle = ink
  c.fillRect(-83,-22,166,44)
  c.fillStyle = '#fff9d84d'
  for (let j=-86; j<84; j+=19) c.fillRect(j,-22,8,44)
  for (let j=-23; j<22; j+=19) c.fillRect(-83,j,166,8)
  c.restore()
}

function sprig(c: Pen, direction: number) {
  c.save()
  c.translate(center, 110)
  c.scale(direction, 1)
  c.beginPath()
  c.moveTo(54, 0)
  c.quadraticCurveTo(87,-3,121,-29)
  c.strokeStyle = '#71835a'
  c.lineWidth = 3
  c.stroke()
  for (const [x,y,a] of [[65,-3,-1.06],[76,-6,.32],[92,-11,-1.27],[98,-16,.15],[112,-23,-.6]]) {
    c.save()
    c.translate(x,y)
    c.rotate(a)
    c.beginPath()
    c.moveTo(0,0)
    c.quadraticCurveTo(12,-11,26,-2)
    c.quadraticCurveTo(12,9,0,0)
    c.fillStyle = a > 0 ? '#8a9652' : '#688457'
    c.fill()
    c.restore()
  }
  c.fillStyle = '#d99841'
  for (const [x,y] of [[81,-38],[138,-14],[61,-25]]) {
    c.beginPath()
    c.arc(x,y,3.8,0,Math.PI*2)
    c.fill()
  }
  c.restore()
}

function sticker(c: Pen, image: HTMLImageElement, x: number, y: number, size: number, angle = 0) {
  const scale = size / Math.max(image.naturalWidth, image.naturalHeight)
  const w = image.naturalWidth * scale, h = image.naturalHeight * scale
  c.save()
  c.translate(x,y)
  c.rotate(angle)
  c.shadowColor = '#66351537'
  c.shadowBlur = 5
  c.shadowOffsetY = 3
  c.drawImage(image,-w/2,-h/2,w,h)
  c.restore()
}

function heading(c: Pen, rabbit: HTMLImageElement, date: string) {
  sprig(c, -1)
  sprig(c, 1)
  sticker(c, rabbit, center, 83, 92)
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.fillStyle = '#62402b'
  c.font = '70px ' + titleFont
  c.fillText('兔兔茶屋', center, 173, 320)
  c.fillStyle = '#ae5539'
  c.font = '40px ' + titleFont
  c.fillText('云游纪念照', center, 231, 242)
  c.fillStyle = '#b0794d'
  for (const side of [-1, 1]) {
    c.fillRect(center + side*135 - 15, 229, 30, 2)
    c.fillRect(center + side*135 - 14, 1074, 28, 2)
  }
  c.fillStyle = '#875331'
  c.font = 'bold 37px Georgia,"Times New Roman",serif'
  c.fillText(date, center, 1077, 223)
}

/** The panorama and the ten place stamps share one export, with no HUD or cropping. */
export async function souvenir(world: HTMLCanvasElement, date: string): Promise<string> {
  const ids = Array.from({ length: 10 }, (_, i) => 'stamp' + (i + 1))
  const [[rabbit, ...stamps]] = await Promise.all([
    Promise.all(['milk-peek', ...ids].map(picture)),
    document.fonts?.load('70px TeaTitle', '兔兔茶屋云游纪念照').catch(() => undefined),
  ])
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const c = canvas.getContext('2d', { alpha: false })!
  c.imageSmoothingQuality = 'high'
  paper(c)
  c.save()
  c.shadowColor = '#7b481943'
  c.shadowBlur = 15
  c.shadowOffsetY = 6
  c.fillStyle = '#fffdf1'
  c.fillRect(40, 46, 1572, 1060)
  c.restore()
  c.drawImage(world, 58, 64, 1536, 1024)
  tape(c, 73, 78, '#89925d')
  tape(c, 1575, 1072, '#cb7956')
  heading(c, rabbit, date)

  const tilts = [-.08,.052,.066,-.05,-.05,.04,.08,-.06,-.04,.056]
  for (const [i, stamp] of stamps.entries()) {
    const x = center + (i%2 ? 87 : -87)
    const y = 341 + Math.floor(i/2)*154 + (i%2 ? 2 : -2)
    sticker(c, stamp, x, y, 150, tilts[i])
  }
  return canvas.toDataURL('image/jpeg', .96)
}
