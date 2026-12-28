import {asset} from './assets'
import {available,visitors,type Game} from './core/game'
import {rules,stages} from './core/catalog'

export const currentLight=(s:Game)=>{
  if(s.settings.light!=='auto')return s.settings.light
  const h=new Date().getHours()
  return h<6||h>=19?'moon':h>=16?'sunset':'day'
}
export const art=(s:Game)=>'world-'+({day:'meadow',moon:'moon',sunset:'dusk'}[currentLight(s)])

function residents(s:Game){
  return [
    ...available(s).map(b=>b.id),
    ...Object.values(s.rooms).flatMap(room=>Object.keys(room)),
    ...visitors.filter(v=>v.stage<=s.stage).map(v=>v.id)
  ]
}

// All ten sights can be visited from day one. Other times of day, character
// poses and the photo album are not prerequisites for painting the first frame.
export function openingArt(s:Game,goalIcon:string,offline:boolean) {
  const world=art(s)
  return [...new Set([
    world,'sky',...residents(s),
    'carrot','leaf',world==='world-moon'?'night':'sun','compass','crane','home','mini-'+world,
    'shop','milk-peek','basket','book','camera',goalIcon,
    ...(offline?['milk-cup']:[]),
    'letter','blossom','heart',...stages.map(p=>'stamp'+p.id),
    ...rules.tiles,rules.special,'milk-happy','mist-peek'
  ])]
}

/** A completed HTTP response still has to become a usable bitmap. */
export function decodeImage(image:HTMLImageElement,timeout=25_000):Promise<void>{
  return new Promise((resolve,reject)=>{
    let settled=false
    const finish=(valid:boolean)=>{
      if(settled)return
      settled=true
      clearTimeout(timer)
      image.removeEventListener?.('load',loaded)
      image.removeEventListener?.('error',failed)
      if(valid)resolve()
      else reject(Error('Image unavailable'))
    }
    const loaded=()=>finish(image.naturalWidth>0)
    const failed=()=>finish(false)
    const timer=setTimeout(failed,timeout)
    // A decoder may reject while the network request is still in flight.
    // Keep the existing request in that case, with the original time limit.
    const fallback=()=>{
      if(settled)return
      if(image.complete){loaded();return}
      image.addEventListener('load',loaded)
      image.addEventListener('error',failed)
    }
    if(typeof image.decode==='function')image.decode().then(loaded,fallback)
    else fallback()
  })
}

export class ImageBatch {
  private pending:Set<string>
  private total:number
  constructor(ids:string[]){
    this.pending=new Set(ids)
    this.total=this.pending.size
  }
  async load(prepare:(id:string)=>Promise<void>,progress:(percent:number)=>void){
    const update=()=>progress(this.total?Math.floor(100*(this.total-this.pending.size)/this.total):100)
    update()
    await Promise.all([...this.pending].map(async id=>{
      try{await prepare(id)}catch{return}
      this.pending.delete(id)
      update()
    }))
    return this.pending.size===0
  }
}

export class Illustrations {
  readonly map=new Map<string,HTMLImageElement>()
  constructor(private create:()=>HTMLImageElement=()=>new Image()){}
  private image(id:string){
    let img=this.map.get(id)
    if(!img){
      img=this.create()
      if(id.startsWith('world-')&&!this.map.size)img.fetchPriority='high'
      img.src=asset(id)
      this.map.set(id,img)
    }
    return img
  }
  async prepare(id:string){
    const img=this.image(id)
    try{await decodeImage(img)}
    catch(e){
      if(this.map.get(id)===img)this.map.delete(id)
      throw e
    }
  }
  get(id:string){
    const img=this.image(id)
    return img.complete&&img.naturalWidth?img:undefined
  }
  preload(s:Game){
    this.get(art(s))
    for(const id of residents(s))this.get(id)
    for(const id of ['heart','letter','leaf','sleep','blossom','sky','compass'])this.get(id)
    for(const b of available(s))for(const suffix of ['-idle','-happy','-feed','-crouch','-leap','-land','-ready','-action','-done'])this.get(b.id+suffix)
    for(const p of stages)this.get('stamp'+p.id)
    for(const name of ['meadow','moon','dusk'])this.get('world-'+name)
  }
}
