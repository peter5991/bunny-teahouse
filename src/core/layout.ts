import { combos, prop } from './catalog'
import { onFloor, plot, plots } from './land'

export type Point = { x: number, y: number }
export type Layout = Record<string, Point>
export const RADIUS = 94
export const START:Layout={ table:plot(1).slots.table, cushion:plot(1).slots.cushion }
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
export const near = (a:Point,b:Point) => distance(a, b) <= RADIUS
export function pairs(layout: Layout) {
  return combos.filter(c => layout[c.from] && layout[c.to] && near(layout[c.from],layout[c.to]))
}
export function room(n: number): Layout {
  if(n===1)return structuredClone(START)
  // The bamboo spring needs a second tea table for the lounger. Other clearings
  // start with no duplicates, and all owned furniture remains available to place.
  if(n===2)return {table:{...plot(n).slots.table}}
  return {}
}
export const onGround=(x:number,y:number,zone=1)=>onFloor({x,y},zone)
export const grid=plots.map(({id,ground,slots,center})=>{
  const all=ground.flat()
  const x=all.map(p=>p.x), y=all.map(p=>p.y)
  const maxX=Math.max(...x), maxY=Math.max(...y)
  const points=[center,...Object.values(slots)]
  for(let b=Math.min(...y);b<=maxY;b+=7)
    for(let a=Math.min(...x);a<=maxX;a+=7)
      if(onGround(a,b,id))points.push({x:a,y:b})
  return points
})
export function overlaps(id:string,a:Point,other:string,b:Point) {
  const width=(prop[id].width+prop[other].width)*.231
  const height=id==='lantern'||other==='lantern'?45:40
  return ((a.x-b.x)/width)**2+((a.y-b.y)/height)**2<1
}
export function spots(layout:Layout,id:string,zone=1) {
  const occupied=Object.keys(layout).filter(k=>k!==id)
  return grid[zone-1].filter(p=>!occupied.some(other=>overlaps(id,p,other,layout[other])))
}
export function nearest(list:Point[], target:Point) {
  let best:Point | undefined, bestD = Infinity
  for (const p of list) {
    const d = distance(p, target)
    if (d < bestD) { best = p; bestD = d }
  }
  return best
}
export function place(layout:Layout,id:string,partner?:string,zone=1,target?:Point) {
  const available=spots(layout,id,zone)
  const {center,slots}=plot(zone)
  if(partner && layout[partner]){
    const anchor=layout[partner], side=anchor.x<center.x?1:-1
    const focus=target??(slots[id] && near(slots[id],anchor)?slots[id]:
      {x:anchor.x+73*side,y:anchor.y+(anchor.y>center.y?-17:17)})
    return nearest(available.filter(p=>near(p,anchor)),focus)
  }
  return nearest(available,target??slots[id]??center)
}
export function validLayout(data:unknown,owned:Record<string,number>,zone=1):Layout {
  const result:Layout={}
  if (data && typeof data==='object')for(const [id,p] of Object.entries(data)){
    if(!Object.hasOwn(prop,id)||!owned[id]||!p||!Number.isFinite(p.x)||!Number.isFinite(p.y))continue
    if(onFloor(p,zone)&&!Object.keys(result).some(k=>overlaps(id,p,k,result[k])))result[id]={x:p.x,y:p.y}
  }
  return result
}
// An arranged pair should still work if an unrelated decoration surrounds its old anchor.
export function together(l:Layout,from:string,to:string,zone:number,target?:Point){
  const next={...l}
  delete next[from];delete next[to]
  const initial=l[from]??place(next,from,undefined,zone)
  if(!initial)return
  const tryAt=(p:Point)=>{
    next[from]=p
    const q=place(next,to,from,zone,target)
    if(!q)return
    next[to]=q
    return next
  }
  const first=tryAt(initial)
  if(first)return first
  const candidates=spots(next,from,zone).sort((p,q)=>distance(p,initial)-distance(q,initial))
  for(const p of candidates){
    const result=tryAt(p)
    if(result)return result
  }
}
// The transfer check must be made on the original floor before fitting onto smaller decks.
export function validOldRoom(data:Layout,owned:Record<string,number>){
  const seen:Layout={}
  for(const [id,p] of Object.entries(data)){
    if(!Object.hasOwn(prop,id)||!owned[id]||!p||!Number.isFinite(p.x)||!Number.isFinite(p.y))return false
    const {x,y}=p
    const deck=y>=265&&y<=382&&x>100&&x<361&&y>404-.44*x&&y<441-.39*x
    const lawn=y>=416&&y<=706&&x<=474&&x>=65&&x>=(535-y)*2.4+48&&y<602+x*.48&&y<=911-x*.53
    if(!deck&&!lawn)return false
    for(const [other,q] of Object.entries(seen)){
      const w=(prop[id].width+prop[other].width)*.53,h=id==='lantern'||other==='lantern'?122:104
      if(((x-q.x)/w)**2+((y-q.y)/h)**2<1)return false
    }
    seen[id]=p
  }
  return true
}
/** Legacy scenes used separate 540 × 960 canvases. Retain existing combinations
 * first, then map the rest to free positions on the matching lawn or platform. */
export function migrateRoom(data:unknown,owned:Record<string,number>,zone:number) {
  if(!data||typeof data!=='object')return {}
  const items=Object.entries(data).filter(([id,p])=>Object.hasOwn(prop,id)&&owned[id]&&
    Number.isFinite(p?.x)&&Number.isFinite(p?.y)&&p.x>=0&&p.x<=540&&p.y>=0&&p.y<=960)
  if(!items.length)return validLayout(data,owned,zone)
  const old:Layout=Object.fromEntries(items)
  const {slots,center}=plot(zone)
  const mapped=(id:string)=>slots[id]??{x:center.x+.49*(old[id].x-270),y:center.y+.35*(old[id].y-518)}
  let l:Layout={}
  const preferred=[...combos].sort((a,b)=>Number(b.stage===zone)-Number(a.stage===zone))
  for(const {from,to} of preferred){
    if(!old[from]||!old[to]||distance(old[from],old[to])>178)continue
    const placed=together(l,from,to,zone,mapped(to))
    if(placed)l=placed
  }
  for(const [id] of items){
    if(l[id])continue
    const others=combos.filter(c=>c.from===id||c.to===id)
      .map(c=>id===c.from?c.to:c.from).filter(key=>l[key]&&distance(old[id],old[key])>178)
    // Preserve old non-combinations where space permits.
    const places=spots(l,id,zone)
    const p=nearest(places.filter(q=>others.every(key=>!near(q,l[key]))),mapped(id))??nearest(places,mapped(id))
    if(p)l[id]=p
  }
  return l
}

