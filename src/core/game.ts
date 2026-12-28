import { stages, props, combos, combo, bunnies, bunny, gift, rules, prop, clamp, type Combo } from './catalog'
import { type Layout, type Point, pairs, place, room, validLayout, migrateRoom, together } from './layout'
import { plots } from './land'
import { WORLD_HEIGHT, WORLD_WIDTH } from './camera'
import { type Board, type Turn, isPlayable, newBoard } from './board'
import visitors from '../data/visitors.json'
import orders from '../data/orders.json'
export { visitors }

export const VERSION = 3
export const OFFLINE_CAP = 8 * 3600
export const FEED_PRICE = 6
export const CARE_PAUSE = 25
export const MAX_PROP = 4
export const lights = ['day','sunset','moon','auto'] as const
export const weather = ['breeze','petals','rain','snow'] as const
export type Settings = {
  muted:boolean, reduced:boolean, light:typeof lights[number], weather:typeof weather[number],
  auto:boolean, hints:boolean
}
export type Care = 'pet'|'brush'|'feed'
type Bond = { points:number, pet:number, brush:number, fed:number, gifted:boolean }
type Counters = { feed:number, brush:number, upgrade:number, photos:number, turns:number, totalTea:number, best:number }
export type Game = {
  saveVersion:number, lastSavedAt:number, carrot:number, tea:number,
  stage:number, visiting:number, finished:boolean, stamps:number[],
  view:(Point&{scale:number,spot:number})|null,
  owned:Record<string, number>, rooms:Record<number,Layout>,
  found:string[], letters:string[], orders:number[], bonds: Record<string, Bond>,
  boost:number, helper:number, board: Board, counter: Counters, settings: Settings,
}
export function fresh(now=Date.now()):Game {
  return {
    saveVersion: VERSION,lastSavedAt:now,carrot:90,tea:10,stage:1,visiting:1,finished:false,
    owned:{table:1,cushion:1}, rooms:{1:room(1)},found:[],letters:[],stamps:[],view:null,orders:orders.map(()=>0),
    bonds:Object.fromEntries(bunnies.map(b=>[b.id,{points:0,pet:0,brush:0,fed:0,gifted:false}])),
    boost:0,helper:0, board:newBoard(),
    counter:{feed:0,brush:0,upgrade:0,photos:0,turns:0,totalTea:0,best:0},
    settings:{muted:false,reduced:false,light:'day',weather:'breeze',auto:true,hints:true},
  }
}
const nonneg=(x:unknown, fallback=0, max=1e12) => typeof x === 'number' && Number.isFinite(x) ? clamp(x,0,max): fallback
const int=(x:unknown, fallback=0, max?:number)=>Math.floor(nonneg(x,fallback,max))
export function restore(raw:string,now=Date.now()):Game {
  const v=JSON.parse(raw)
  if(!v || ![1,2,VERSION].includes(v.saveVersion))throw Error('不支持的存档版本')
  const s=fresh(now)
  s.stage=Math.max(1,int(v.stage,1,stages.length))
  s.visiting=Math.max(1,int(v.visiting,s.stage,s.stage))
  s.finished=v.finished===true && s.stage===stages.length
  s.lastSavedAt=int(v.lastSavedAt,now,8.64e15)
  s.carrot=nonneg(v.carrot,s.carrot)
  s.tea=nonneg(v.tea,s.tea)
  s.boost=int(v.boost,0,rules.boostCosts.length)
  s.helper=int(v.helper,0,rules.helperCosts.length)
  if(isPlayable(v.board))s.board=v.board
  for(const p of props){
    const level=int(v.owned?.[p.id],0,MAX_PROP)
    if(p.stage<=s.stage && level>0)s.owned[p.id]=level
  }
  // v1 had one layout. v2 introduced chapter layouts, v3 gives each a home on the island.
  for(let i=1;i<=s.stage;i++){
    const data=v.rooms?.[i] ?? (i===s.visiting?v.layout:null)
    s.rooms[i]=data&&v.saveVersion<3?migrateRoom(data,s.owned,i):validLayout(data??room(i),s.owned,i)
  }
  if(Array.isArray(v.stamps))s.stamps=[...new Set<number>(v.stamps)].filter(id=>Number.isInteger(id)&&id>0&&id<=plots.length)
  const saved=v.view
  if(v.saveVersion>=3&&saved&&Number.isFinite(saved.x)&&Number.isFinite(saved.y)&&Number.isFinite(saved.scale)
      &&saved.x>=0&&saved.x<=WORLD_WIDTH&&saved.y>=0&&saved.y<=WORLD_HEIGHT&&saved.scale>0){
    s.view={x:saved.x,y:saved.y,scale:clamp(saved.scale,.15,5),spot:int(saved.spot,0,plots.length)}
  }
  for(const b of bunnies) {
    const a=v.bonds?.[b.id]
    if(!a || b.stage>s.stage)continue
    s.bonds[b.id]={points:int(a.points,0,9999),pet:int(a.pet,0,8.64e15),brush:int(a.brush,0,8.64e15),fed:int(a.fed),gifted:a.gifted===true}
  }
  s.found=combos.filter(c=>c.stage<=s.stage && Array.isArray(v.found)&&v.found.includes(c.id)).map(c=>c.id)
  s.letters=visitors.filter(c=>c.stage<=s.stage && Array.isArray(v.letters)&&v.letters.includes(c.id)).map(c=>c.id)
  s.orders=orders.map((o,i)=>o.stage<=s.stage?int(v.orders?.[i],0,o.total):0)
  for (const k of Object.keys(s.counter) as (keyof Counters)[]) s.counter[k]=int(v.counter?.[k])
  const prefs=v.settings
  if(prefs){
    for(const k of ['muted','reduced','auto','hints'] as const)
      if(typeof prefs[k]==='boolean')s.settings[k]=prefs[k]
    if(lights.includes(prefs.light))s.settings.light=prefs.light
    if(weather.includes(prefs.weather))s.settings.weather=prefs.weather
  }
  return s
}
export const layout=(s:Game)=>s.rooms[s.visiting]
export const chapter=(s:Game)=>stages[s.stage-1]
export const viewed=(s:Game)=>stages[s.visiting-1]
export const guest=(s:Game)=>visitors.find(v=>v.stage===s.visiting)
export function collectStamp(s:Game,id:number){
  if(!Number.isInteger(id)||!plots[id-1]||s.stamps.includes(id))return false
  s.stamps.push(id)
  s.tea+=2
  return true
}
/** One instance of an owned design per plot. Validate before changing either end. */
export function relocate(s:Game,id:string,from:number,to:number,p:Point) {
  const room=s.rooms[to]
  if(!room||!s.rooms[from]?.[id]||from!==to&&room[id])return false
  const next={...room}
  delete next[id]
  if(!validLayout({...next,[id]:p},s.owned,to)[id])return false
  delete s.rooms[from][id]
  room[id]={x:p.x,y:p.y}
  return true
}
export const reunionReady=(s:Game)=>visitors.every(v=>s.letters.includes(v.id))
export const delivered=(s:Game)=>orders.reduce((sum,o,i)=>sum+Number(s.orders[i]>=o.total),0)
export function keepLetter(s:Game,id:string){
  if(s.letters.includes(id)||!visitors.some(v=>v.id===id&&v.stage<=s.stage))return false
  s.letters.push(id)
  s.tea+=12
  return true
}
export const available=(s:Game)=>bunnies.filter(b=>b.stage<=s.stage)
export const giftsCount=(s:Game)=>available(s).filter(b=>s.bonds[b.id].gifted).length
export function rate(s:Game){
  const cents=90+s.found.length*24+props.reduce((sum,p)=>sum+(s.owned[p.id]??0)*Math.round(p.rate*100),0)
  return cents/100
}
export function accrue(s:Game,sec:number) {
  const dt=nonneg(sec,0,OFFLINE_CAP)
  const carrot=Math.round(dt*rate(s)*1e6)/1e6,tea=dt/60
  s.carrot+=carrot
  s.tea+=tea
  return {carrot,tea,sec:dt}
}
export function settle(s:Game,now:number) {
  const dt=Math.max(0,(now-s.lastSavedAt)/1000)
  s.lastSavedAt=Math.max(s.lastSavedAt,now)
  return {...accrue(s,dt),capped:dt>OFFLINE_CAP}
}
export function discover(s:Game) {
  const found=pairs(layout(s)).filter(c=>!s.found.includes(c.id))
  for(const c of found) {
    s.found.push(c.id)
    s.tea+=6
  }
  return found
}
export function buy(s:Game,id:string):boolean {
  const p=prop[id]
  if (!p || p.stage>s.stage || s.owned[id])return false
  const currency=p.currency==='tea'?'tea':'carrot'
  if(s[currency]<p.cost)return false
  s[currency]-=p.cost
  s.owned[id]=1
  const spot=place(layout(s),id,undefined,s.visiting)
  if(spot) layout(s)[id]=spot
  return true
}
export const upgradeCost=(s:Game,id:string)=> Math.round((prop[id].rate*110+28)*(s.owned[id]||1)**1.45)
export function improve(s:Game,id:string) {
  if(!s.owned[id]||s.owned[id]>=MAX_PROP)return false
  const cost=upgradeCost(s,id)
  if(s.carrot<cost)return false
  s.carrot-=cost
  s.owned[id]++
  s.counter.upgrade++
  return true
}
export function arrange(s:Game,c:Combo) {
  if(!s.owned[c.from]||!s.owned[c.to])return false
  const next=together(layout(s),c.from,c.to,s.visiting)
  if(!next)return false
  s.rooms[s.visiting]=next
  return true
}
export function care(s:Game,id:string,action:Care,now=Date.now()){
  if(!bunny[id]||bunny[id].stage>s.stage)return
  const b=s.bonds[id]
  let gain=0
  if(action==='feed'){
    if(s.tea<FEED_PRICE)return
    s.tea-=FEED_PRICE
    s.counter.feed++
    b.fed++
    gain=10
  }else if(!careWait(s,id,action,now)){
    b[action]=now
    if(action==='brush')s.counter.brush++
    gain=action==='brush'?5:2
  }
  b.points=Math.min(9999,b.points+gain)
  const item=gift[bunny[id].gift]
  const got=!b.gifted && b.points>=item.points
  if(got){
    b.gifted=true
    s.tea+=item.reward
  }
  return { gain, got, item }
}
export function careWait(s:Game,id:string,action:'pet'|'brush',now=Date.now()){
  const stamp=s.bonds[id][action]
  return stamp&&stamp<=now?clamp(Math.ceil((stamp-now)/1000)+CARE_PAUSE,0,CARE_PAUSE):0
}
export function upgrade(s:Game,key:'boost'|'helper'){
  const cost=(key==='boost'?rules.boostCosts:rules.helperCosts)[s[key]]
  if(cost===undefined||s.tea<cost)return false
  s.tea-=cost
  s[key]++
  if(key==='helper')s.settings.auto=true
  return true
}
export function order(s:Game,stage=s.visiting) {
  const v=visitors.find(v=>v.stage===stage)
  return {...orders[stage-1],count:s.orders[stage-1],name:v?.name??bunny.milk.name,guest:v?.id??'milk-peek'}
}
export function commit(s:Game,t:Turn){
  const request=order(s)
  if(request.count<request.total){
    let before=t.swapped
    let collected=request.count
    const target=rules.tiles.indexOf(request.target)
    for(const wave of t.waves){
      for(const i of wave.removed)if(before[i]===target)collected++
      before=wave.board
    }
    s.orders[s.visiting-1]=Math.min(collected,request.total)
    if(collected>=request.total)s.carrot+=request.reward
  }
  s.tea+=t.tea
  s.counter.totalTea+=t.tea
  s.counter.turns++
  s.counter.best=Math.max(s.counter.best,t.waves.length)
  s.board=t.board
}
export function mission(s:Game) {
  const {mission:k}=chapter(s)
  if(k==='boost'||k==='helper')return s[k]
  if(k==='gift')return giftsCount(s)
  return s.counter[k as keyof Counters]??0
}
export function tasks(s:Game){
  const c=chapter(s)
  const result=c.combos.map(id=>({id,type:'combo',name:'发现「'+combo[id].name+'」',done:s.found.includes(id)}))
  const count=c.props.filter(id=>s.owned[id]).length
  result.push({id:'furniture',type:'shop',name:'集齐本章家具  '+count+' / '+c.props.length,done:count===c.props.length})
  result.push({id:c.mission,type:'mission',name:c.label,done:mission(s)>=c.count})
  return result
}
export function complete(s:Game){return tasks(s).every(t=>t.done)}
/** The next main-story expense. Optional tea orders are only suggested if there's a shortfall. */
export function nextCost(s:Game){
  if(s.visiting!==s.stage||s.finished)return 0
  const item=tasks(s).find(t=>!t.done)
  if(!item)return stages[s.stage]?.cost??0
  if(item.type==='mission')return 0
  const ids=item.type==='combo'?[combo[item.id].from,combo[item.id].to]:chapter(s).props
  const missing=ids.find(id=>!s.owned[id])
  return missing?prop[missing].cost:0
}
export function orderHelps(s:Game){
  const req=order(s)
  return req.count<req.total && nextCost(s)>s.carrot
}
export function advance(s:Game){
  if(s.finished||s.visiting!==s.stage||!complete(s))return false
  const next=stages[s.stage]
  if(!next){s.finished=true;return true}
  if(s.carrot<next.cost)return false
  s.carrot-=next.cost
  s.visiting=++s.stage
  s.view=null
  s.rooms[s.stage]=room(s.stage)
  return true
}

