import {test} from 'node:test'
import assert from 'node:assert/strict'
import {existsSync} from 'node:fs'
import {fresh,available,visitors} from '../src/core/game'
import {props,rules,stages} from '../src/core/catalog'
import {goal,goalHUD,mainHUD} from '../src/ui'
import {openingArt,Illustrations,ImageBatch,decodeImage} from '../src/illustrations'

test('a new tea shop needs only the current island, every visible control and the first playable board',()=>{
  const s=fresh()
  const ids=openingArt(s,goal(s).icon,false)
  assert.equal(ids[0],'world-meadow')
  assert.equal(ids.length,new Set(ids).size)
  for(const id of ['table','cushion','milk','mist','compass','sky','mini-world-meadow','stamp1','stamp10',...rules.tiles,rules.special])
    assert(ids.includes(id),id)
  for(const id of ['milk-cup','world-moon','world-dusk','party','malt','plum','invitation'])
    assert(!ids.includes(id),id)
  for(const img of (mainHUD(s)+goalHUD(s)).matchAll(/src="\.\/img\/(.+?)\.webp"/g))assert(ids.includes(img[1]),img[1])
})

test('the saved season, guests, placed furniture and welcome-back dialog select the right images',()=>{
  const s=fresh()
  s.stage=s.visiting=stages.length
  for(const p of props) (s.rooms[p.stage]??={})[p.id]={x:1,y:1}
  for(const light of ['day','moon','sunset'] as const){
    s.settings.light=light
    const scene=({day:'meadow',moon:'moon',sunset:'dusk'})[light]
    const ids=openingArt(s,'gift',true)
    assert.equal(ids[0],'world-'+scene)
    assert.equal(ids.filter(id=>id.startsWith('world-')).length,1)
    for(const id of ['mini-world-'+scene,'milk-cup','gift',light==='moon'?'night':'sun',...props.map(p=>p.id),
      ...available(s).map(b=>b.id),...visitors.map(v=>v.id)])assert(ids.includes(id),id)
    for(const name of ids)assert(existsSync(new URL('../public/img/'+name+'.webp',import.meta.url)),name)
  }
})

test('the overlay cannot finish until the last required image is decoded, even with warm storage',async()=>{
  const events:number[]=[]
  let release!:()=>void
  const delayed=new Promise<void>(resolve=>{release=resolve})
  const batch=new ImageBatch(['world','hud','rabbit','world'])
  const ready=batch.load(id=>id==='world'?delayed:Promise.resolve(),n=>events.push(n))
  await new Promise(resolve=>setImmediate(resolve))
  assert.deepEqual(events,[0,33,66])
  release()
  assert.equal(await ready,true)
  assert.deepEqual(events,[0,33,66,100])
})
test('after an interrupted load, retry reuses completed images and only replaces failures',async()=>{
  const requests:string[]=[],events:number[]=[]
  const batch=new ImageBatch(['world','tea','table'])
  let fail=true
  const task=async(id:string)=>{requests.push(id);if(fail&&id==='table')throw Error('offline')}
  assert.equal(await batch.load(task,n=>events.push(n)),false)
  assert.deepEqual(events,[0,33,66])
  fail=false
  assert.equal(await batch.load(task,n=>events.push(n)),true)
  assert.deepEqual(requests,['world','tea','table','table'])
  assert.equal(events.at(-1),100)
  assert(events.every((n,i)=>!i||events[i-1]<=n))
})
test('Image decoding falls back to load events and stops waiting on corrupt or stalled artwork',async()=>{
  const ok={complete:true,naturalWidth:128} as HTMLImageElement
  await decodeImage(ok,25)
  await assert.rejects(decodeImage({complete:true,naturalWidth:0} as HTMLImageElement,25))
  const stuck={decode:()=>new Promise(()=>{})} as unknown as HTMLImageElement
  await assert.rejects(decodeImage(stuck,15))
  const receiving=new EventTarget() as HTMLImageElement
  const done=decodeImage(receiving,150)
  Object.assign(receiving,{complete:true,naturalWidth:100})
  receiving.dispatchEvent(new Event('load'))
  await done
})
test('a phone that rejects decode early can still complete its in-flight image without downloading it twice',async()=>{
  const img=new EventTarget() as HTMLImageElement
  Object.assign(img,{
    decode:async()=>{throw Error('decoder busy')},complete:false,naturalWidth:0
  })
  const ready=decodeImage(img,200)
  await new Promise(resolve=>setImmediate(resolve))
  Object.assign(img,{complete:true,naturalWidth:40})
  img.dispatchEvent(new Event('load'))
  await ready
})
test('the canvas uses the same decoded images and can discard a failed request without reloading the page',async()=>{
  const created:string[]=[]
  class Picture{
    complete=false
    naturalWidth=0
    set src(value:string){created.push(value)}
    async decode(){
      this.complete=true
      if(created.length===1)throw Error('failed first attempt')
      this.naturalWidth=200
    }
  }
  const pool=new Illustrations(()=>new Picture() as unknown as HTMLImageElement)
  await assert.rejects(pool.prepare('mist'))
  await pool.prepare('mist')
  const decoded=pool.get('mist')
  assert(decoded)
  await pool.prepare('mist')
  assert.equal(decoded,pool.get('mist'))
  assert.deepEqual(created,['./img/mist.webp','./img/mist.webp'])
})
