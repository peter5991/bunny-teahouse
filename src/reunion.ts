import { asset } from './assets'

type Seat = [sprite:string, x:number, y:number, maxWidth:number, maxHeight:number]
export const poses=['看镜头','一起喝茶','笑一笑']
export function seating(pose:number):Seat[]{
  const front=[
    ['milk-idle','mist-idle','malt-idle','dot-idle'],
    ['milk-sip','mist-sip','malt-sip','dot-sip'],
    ['milk-happy','mist-happy','malt-happy','dot-happy']
  ][pose]!
  return [
    ['ginger',139,664,196,266],['rice',344,644,194,260],['almond',561,633,201,276],
    ['cocoa',774,644,194,262],['snow',983,664,196,266],
    ['plum',80,899,139,182],['sunflower',1046,899,127,182],
    ['breeze',230,919,212,279],['weave',448,884,220,256],
    ['ink',679,885,241,262],['mocha',916,920,219,279],
    [front[0],178,1180,217,279],[front[1],416,1147,214,284],
    [front[2],706,1147,214,284],[front[3],944,1180,217,279],
    ['feast',561,1310,315,190],
    ['letter',321,1272,104,90],['gift',808,1270,108,109],
  ]
}

const pictures=new Map<string,HTMLImageElement>()
async function illustration(id:string){
  let image=pictures.get(id)
  if(!image){
    image=new Image()
    image.src=asset(id)
    pictures.set(id,image)
  }
  if(!image.naturalWidth)await image.decode()
  return image
}

// Render with the same stickers as the live island. The chosen pose is part of the actual photo.
export async function portrait(pose:number) {
  const seats=seating(pose)
  const images=await Promise.all(['terrace',...seats.map(s=>s[0])].map(illustration))
  const canvas=document.createElement('canvas')
  canvas.width=1122
  canvas.height=1402
  const ctx=canvas.getContext('2d',{alpha:false})!
  ctx.imageSmoothingQuality='high'
  ctx.drawImage(images[0],0,0,1122,1402)
  for (const [i,[,x,y,w,h]] of seats.entries()){
    const img=images[i+1]
    const scale=Math.min(w/img.naturalWidth,h/img.naturalHeight)
    const width=Math.round(scale*img.naturalWidth),height=Math.round(scale*img.naturalHeight)
    ctx.save()
    ctx.translate(x,y)
    ctx.scale(1,.22)
    const shade=ctx.createRadialGradient(0,-44,6,0,-44,width*.59)
    shade.addColorStop(0,'#5d2606ad')
    shade.addColorStop(.65,'#65260771')
    shade.addColorStop(1,'#59290600')
    ctx.fillStyle=shade
    ctx.fillRect(-width,-width-44,2*width,2*width)
    ctx.restore()
    ctx.save()
    ctx.shadowColor='rgba(90,37,12,.3)'
    ctx.shadowBlur=8
    ctx.shadowOffsetY=4
    ctx.drawImage(img,Math.round(x-width/2),y-height,width,height)
    ctx.restore()
  }
  return canvas.toDataURL('image/jpeg',.96)
}

export async function showGroup(sheet:HTMLElement,pose:number){
  const photo=sheet.querySelector<HTMLImageElement>('.reunion img')
  const save=sheet.querySelector<HTMLButtonElement>('[data-do="saveGroup"]')
  if(!photo||!save)return
  try{
    photo.src=await portrait(pose)
    save.disabled=false
  }catch {
    photo.alt='合影还没洗好，稍后从手账里再试试。'
  }
}
