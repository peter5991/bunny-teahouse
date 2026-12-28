import { fresh, restore, settle, VERSION, type Game } from './core/game'
import { isPlayable } from './core/board'
import { stages } from './core/catalog'
import { validOldRoom } from './core/layout'

export const KEY='bunny-teahouse.save'
let expected:string|null=null
let rotate=true
export function stale() {
  try {return localStorage.getItem(KEY)!==expected}
  catch {return false}
}
export const PHOTO_LIMIT=36
export type Photo = { id:string, title:string, stage:number, time:number, data:string }
export function load() {
  let s=fresh()
  let warning=''
  rotate=true
  try {
    const raw=expected=localStorage.getItem(KEY)
    if(raw) {
      try {s=restore(raw)}
      catch {
        rotate=false
        const copy=localStorage.getItem(KEY+'.previous')
        let recovered=false
        if(copy)try{s=restore(copy);recovered=true}catch{/* Preserve both records for diagnosis. */}
        localStorage.setItem(KEY+'.unreadable',raw)
        warning=recovered?'已从上次备份恢复进度':'旧存档读取失败，原件已备份'
      }
    }else{
      s.settings.reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
    }
  } catch {warning='浏览器存储不可用，请保留当前页面'}
  return {s, offline:settle(s,Date.now()),warning}
}
export function save(s:Game) {
  try {
    const old=localStorage.getItem(KEY)
    if(old!==expected)return false
    // A full browser may have room to update the save but no room for a
    // second copy. Always try the primary write, even if rotation failed.
    if(rotate&&old&&old.length<200000) {
      try { localStorage.setItem(KEY+'.previous',old) } catch { /* best effort */ }
    }
    const next=JSON.stringify(s)
    localStorage.setItem(KEY,next)
    expected=next
    rotate=true
    return true
  }catch {return false}
}

const BEFORE=KEY+'.beforeImport'
export const MAX_BACKUP=200_000
export function backupText(s:Game){
  return JSON.stringify({type:'bunny-teahouse',format:1,game:s})
}
/** Only accept an exported game. Rebuild from the known catalogue so no file-supplied
 * HTML, arbitrary keys or pictures can reach the UI. Local repair is more permissive. */
export function parseBackup(raw:string):Game {
  const fail=():never=>{throw Error('请选用从兔兔茶屋导出的完整进度文件')}
  if(raw.length>MAX_BACKUP)fail()
  let file
  try{file=JSON.parse(raw)}catch{return fail()}
  const v=file?.game
  if(file?.type!=='bunny-teahouse'||file?.format!==1||![2,VERSION].includes(v?.saveVersion)||
    !Number.isInteger(v.stage)||v.stage<1||v.stage>stages.length||
    !Number.isInteger(v.visiting)||v.visiting<1||v.visiting>v.stage||
    !Number.isSafeInteger(v.lastSavedAt)||v.lastSavedAt<1||v.lastSavedAt>8.64e15||
    !Number.isFinite(v.carrot)||!Number.isFinite(v.tea)||v.carrot<0||v.tea<0||
    !isPlayable(v.board)||!v.bonds||!v.counter||!v.settings||
    !Array.isArray(v.found)||!Array.isArray(v.orders)||!Array.isArray(v.letters))fail()
  const s=restore(JSON.stringify(v))
  for(const c of stages.slice(0,s.stage)){
    const l=v.rooms?.[c.id]
    if(!l||typeof l!=='object'||Array.isArray(l)||
      (v.saveVersion===2?!validOldRoom(l,s.owned):Object.keys(l).length!==Object.keys(s.rooms[c.id]).length))fail()
    if((c.id<s.stage||s.finished)&&
       (!c.props.every(id=>s.owned[id])||!c.combos.every(id=>s.found.includes(id))))fail()
  }
  for(const id of ['table','cushion'])if(!Number.isInteger(v.owned?.[id])||v.owned[id]!==s.owned[id])fail()
  return s
}
export function preImport():Game|undefined {
  try {
    const raw=localStorage.getItem(BEFORE)
    if(raw)return parseBackup(raw)
  }catch{/* No valid rollback point on this device. */}
}
export function importSave(current:Game,incoming:Game){
  if(stale())return false
  const replacement=structuredClone(incoming)
  replacement.settings.muted=current.settings.muted
  replacement.settings.reduced=current.settings.reduced
  try{localStorage.setItem(BEFORE,backupText(current))}catch{return false}
  if(!save(replacement))return false
  Object.assign(current,replacement)
  return true
}

// Keep JPEGs out of the localStorage save so a large album never blocks an ordinary save.
const DB='bunny-teahouse.album'
const FALLBACK='bunny-teahouse.photos'
function openDB() {
  return new Promise<IDBDatabase>((resolve,reject)=>{
    const req=indexedDB.open(DB,1)
    req.onupgradeneeded=()=>req.result.createObjectStore('shots',{keyPath:'id'})
    req.onsuccess=()=>resolve(req.result)
    req.onblocked=req.onerror=()=>reject(Error('相册暂时打不开'))
  })
}
export class Album {
  list: Photo[]=[]
  readonly transient=new Set<string>()
  private db?:IDBDatabase
  private fallback=false
  async init(){
    try{
      this.db=await openDB()
      const shots=this.db.transaction('shots','readonly').objectStore('shots').getAll()
      this.list=await new Promise<Photo[]>((resolve,reject)=>{
        shots.onsuccess=()=>resolve(shots.result)
        shots.onerror=()=>reject(shots.error)
      })
    }catch {
      const local=JSON.parse(localStorage.getItem(FALLBACK)||'[]')
      if(!Array.isArray(local))throw Error('相册记录损坏')
      this.fallback=true
      this.list=local
    }
    this.list=this.list.filter(p=>p&&typeof p.id==='string'&&typeof p.title==='string'&&
      typeof p.data==='string'&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(p.data))
      .sort((a,b)=>b.time-a.time)
  }
  private async write(next:Photo[], record:Photo|string){
    if(this.fallback) localStorage.setItem(FALLBACK,JSON.stringify(next.filter(p=>!this.transient.has(p.id))))
    else if(this.db){
      const tx=this.db.transaction('shots','readwrite')
      const table=tx.objectStore('shots')
      if(typeof record==='string')table.delete(record)
      else table.put(record)
      await new Promise<void>((resolve,reject)=>{
        tx.oncomplete=()=>resolve()
        tx.onabort=tx.onerror=()=>reject(tx.error)
      })
    }else throw Error('相册未就绪')
    this.list=next
  }
  async add(p:Photo) {
    if(this.list.length>=PHOTO_LIMIT)throw Error('相册满了，先整理一下照片吧')
    const next=[p,...this.list]
    try{await this.write(next,p)}
    catch{
      // The photo is still downloadable, and the camera goal can be completed in private mode.
      this.transient.add(p.id)
      this.list=next
    }
  }
  async remove(id:string) {
    const next=this.list.filter(p=>p.id!==id)
    if(this.transient.delete(id))this.list=next
    else await this.write(next,id)
  }
}
export function dateText(time:number){
  const d=new Date(time)
  return [d.getFullYear(),d.getMonth()+1,d.getDate()].map(n=>String(n).padStart(2,'0')).join('.')
}
export function snapshot(original:HTMLCanvasElement,stage:number,title:string):Photo {
  const canvas=document.createElement('canvas'), ctx=canvas.getContext('2d')!
  const time=Date.now()
  if(original.width>original.height){
    return {time,id:time+'-'+Math.random().toString(36).slice(2,8),stage,title,data:original.toDataURL('image/jpeg',.95)}
  }
  const cropWidth=Math.min(original.width,original.height*0.8), cropHeight=cropWidth*1.25
  canvas.width=780
  canvas.height=1040
  ctx.fillStyle='#fffdf3'
  ctx.fillRect(0,0,780,1040)
  ctx.drawImage(original,(original.width-cropWidth)/2,(original.height-cropHeight)*0.45,cropWidth,cropHeight,30,30,720,900)
  ctx.fillStyle='#573824'
  ctx.font='42px TeaTitle, "Microsoft YaHei", sans-serif'
  ctx.fillText(title,45,1002,437)
  ctx.font='bold 25px system-ui'
  ctx.textAlign='right'
  ctx.fillStyle='#a67752'
  ctx.fillText(dateText(time),730,999)
  return {time,id:time+'-'+Math.random().toString(36).slice(2,8),stage,title,data:canvas.toDataURL('image/jpeg',0.91)}
}

