import type { Actor } from './actors'

// Times are held drawings in seconds. Keep the moments of stillness between movements.
type Timing = [until: number, frame: string]
const habits: Record<string, Timing[]> = {
  milk: [[3.8,''],[4.8,'ready'],[5.7,'action'],[10.5,'done']],
  mist: [[2.5,''],[3.6,'ready'],[4.9,'action'],[6.3,'done']],
  malt: [[1.4,''],[1.61,'action'],[2.3,'ready'],[2.51,'action'],[3.51,'done'],[3.7,'action'],[5.1,'ready']],
  dot: [[3.55,''],[5.05,'ready'],[6.7,'action'],[8.7,'done']],
}
const moments: Record<string, Timing[]> = {
  read: [[1.6,''],[3.7,'watch'],[4.7,'sip'],[6.1,'smile'],[7.8,'watch'],[9.9,''],[10.9,'sip'],[12,'smile']],
  soak: [[1,''],[2.6,'watch'],[3.8,'sip'],[5.6,'smile'],[7.7,''],[9.7,'sip'],[12,'smile']],
  rest: [[2.2,''],[4.5,'watch'],[6,'sip'],[8.1,'smile'],[10.4,''],[12,'sip']],
  sleep: [[1.8,'watch'],[3,'sip'],[7.6,''],[12,'smile']],
}
const later = ['picnic','stars','plums','bake','library','postcard','festival','moon']

function timed(id:string, frames:Timing[], age:number) {
  const second=age%frames[frames.length-1][0]
  for (const [end,phase] of frames) {
    if(second<end)return phase?id+'-'+phase:id
  }
  return id
}
export function drawing(a:Actor,age:number,reduced:boolean):string {
  // The diary uses a composite with its own lamp. On the island the lamp is a separate prop.
  const id=a.sprite==='spa'?'soak':a.sprite
  if(reduced)return id
  if(a.duration){
    if(!id.endsWith('-idle'))return id
    return a.id+'-'+(a.stride<.23?'crouch':a.stride<.69?'leap':'land')
  }
  if(habits[id])return timed(id,habits[id],age)
  if(moments[id])return timed(id,moments[id],age)
  if(later.includes(id)){
    const second=age%5.2
    const active=id==='festival'?second<3.8&&second%.62>.39:second>2.36&&second<4.25
    if(active)return id+'-again'
  }
  return id
}
export function alternateFrames(){
  const ids=Object.keys(habits).flatMap(id=>['ready','action','done','crouch','leap','land'].map(k=>id+'-'+k))
  ids.push(...Object.keys(moments).flatMap(id=>['watch','sip','smile'].map(k=>id+'-'+k)))
  ids.push(...later.map(id=>id+'-again'))
  return ids
}
