import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Opening} from '../src/opening'
import {Illustrations} from '../src/illustrations'
import {fresh} from '../src/core/game'

// Small DOM stand-ins to control the race between decoded art, CSS and the
// final frame. This runs in Node and does not open a browser.
function fixture(returning:boolean,css?:EventTarget & {dataset:Record<string,string>}) {
  const messages={textContent:''},number={textContent:''}
  const button={hidden:true,textContent:'',onclick:null as null|(()=>void)}
  const values:number[]=[]
  const track={setAttribute:(_key:string,value:string)=>values.push(Number(value))}
  const elements:Record<string,unknown>={'#tea-message':messages,'#tea-percent':number,'#tea-retry':button,'[role=progressbar]':track}
  let removed=false,animations=0
  const data:Record<string,string>={}
  const box={
    dataset:data,style:{setProperty(){}},
    hasAttribute:(name:string)=>name==='data-returning'&&returning,
    toggleAttribute(){},remove(){removed=true},
    animate(){animations++;return {finished:Promise.resolve()}},
    querySelector:(key:string)=>elements[key]
  }
  const previous=new Map<string,PropertyDescriptor|undefined>()
  const env={
    document:{getElementById:(id:string)=>id==='tea-opening'?box:null,querySelector:()=>css},
    window:new EventTarget(),requestAnimationFrame:(f:()=>void)=>setImmediate(f),
    localStorage:{setItem:()=>{throw Error('private browsing')}},
    matchMedia:()=>({matches:false})
  }
  for(const [key,value] of Object.entries(env)){
    previous.set(key,Object.getOwnPropertyDescriptor(globalThis,key))
    Object.defineProperty(globalThis,key,{value,configurable:true})
  }
  const cleanup=()=>{
    for(const [key,value] of previous){
      if(value)Object.defineProperty(globalThis,key,value)
      else Reflect.deleteProperty(globalThis,key)
    }
  }
  const opening=new Opening()
  const hud=(imgs:unknown[]=[])=>({querySelectorAll:()=>imgs}) as unknown as HTMLElement
  const pool=(prepare:(name:string)=>Promise<void>)=>Object.assign(new Illustrations(),{prepare})
  return {opening,cleanup,values,button,messages,number,pool,hud,removed:()=>removed,animations:()=>animations}
}

test('a cached visit skips the fade but never unlocks before the actual control images are ready',async t=>{
  const f=fixture(true)
  t.after(f.cleanup)
  const prepared:string[]=[]
  await f.opening.prepare(fresh(),'map',false,f.pool(async id=>{prepared.push(id)}))
  assert(prepared.includes('world-meadow'))
  assert.equal(f.values.at(-1),99)
  let painted!:()=>void
  const decode=new Promise<void>(resolve=>{painted=resolve})
  const result=f.opening.reveal(f.hud([{decode:()=>decode,naturalWidth:50}]))
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(f.removed(),false)
  assert.equal(f.values.at(-1),99)
  painted()
  await result
  assert.equal(f.removed(),true)
  assert.equal(f.animations(),0)
  assert.equal(f.values.at(-1),100)
})

test('a fresh arrival can finish even when writing the optional return hint is blocked',async t=>{
  const f=fixture(false)
  t.after(f.cleanup)
  await f.opening.prepare(fresh(),'map',false,f.pool(async()=>{}))
  await f.opening.reveal(f.hud())
  assert.equal(f.animations(),1)
  assert.equal(f.removed(),true)
})

test('an incomplete cache shows retry instead of a blank island and only requests the missing scene again',async t=>{
  const f=fixture(true)
  t.after(f.cleanup)
  const count:Record<string,number>={}
  const next=f.opening.prepare(fresh(),'map',false,f.pool(async id=>{
    count[id]=(count[id]||0)+1
    if(id==='world-meadow'&&count[id]===1)throw Error('offline')
  }))
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(f.button.hidden,false)
  assert.equal(f.removed(),false)
  assert.equal(f.button.textContent,'重试加载')
  f.button.onclick!()
  await next
  assert.equal(f.button.hidden,true)
  assert.equal(count['world-meadow'],2)
  assert.equal(count['mist'],1)
  await f.opening.reveal(f.hud())
  assert.equal(f.removed(),true)
})

test('regaining connectivity after both an image and CSS fail keeps the full reload button',async t=>{
  const css=Object.assign(new EventTarget(),{dataset:{} as Record<string,string>})
  const f=fixture(false,css)
  t.after(f.cleanup)
  const setup=f.opening.prepare(fresh(),'map',false,f.pool(async id=>{
    if(id==='world-meadow')throw Error('offline')
  })).catch(()=>f.opening.failed())
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(f.button.textContent,'重试加载')
  css.dispatchEvent(new Event('error'))
  await setup
  window.dispatchEvent(new Event('online'))
  assert.equal(f.button.hidden,false)
  assert.equal(f.button.textContent,'重新加载')
})

test('the error for a missing stylesheet cannot be overwritten by later image progress',async t=>{
  const css=Object.assign(new EventTarget(),{dataset:{} as Record<string,string>})
  const f=fixture(false,css)
  t.after(f.cleanup)
  let finish!:()=>void
  const jobs=new Promise<void>(resolve=>{finish=resolve})
  const setup=f.opening.prepare(fresh(),'map',false,f.pool(()=>jobs)).catch(()=>f.opening.failed())
  css.dispatchEvent(new Event('error'))
  await setup
  finish()
  await new Promise(resolve=>setImmediate(resolve))
  assert.match(f.messages.textContent,/重新加载/)
  assert.equal(f.number.textContent,'')
  assert.equal(f.button.hidden,false)
  assert.equal(f.button.textContent,'重新加载')
  assert.equal(f.removed(),false)
})
