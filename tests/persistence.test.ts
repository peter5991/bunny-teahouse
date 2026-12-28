import { test } from 'node:test'
import assert from 'node:assert/strict'
import { arrange, care, discover, fresh, restore, type Game } from '../src/core/game'
import { combo } from '../src/core/catalog'
import { jpegFile } from '../src/assets'
import { Album, KEY, PHOTO_LIMIT, backupText, importSave, load, parseBackup, preImport, save, stale } from '../src/persistence'

function storage(){
  const db=new Map<string,string>()
  const localStorage={
    getItem:(key:string)=>db.get(key)??null,
    setItem:(key:string,raw:string)=>{db.set(key,raw)},
    removeItem:(key:string)=>db.delete(key),
  }
  Object.defineProperty(globalThis,'localStorage',{value:localStorage,configurable:true})
  Object.assign(globalThis,{matchMedia:()=>({matches:false})})
  load()
  return db
}
test('a full-size image download uses a JPEG blob with the exact original bytes',async()=>{
  const data=Buffer.alloc(650000)
  for(let i=0;i<data.length;i++)data[i]=i%256
  const file=jpegFile('data:image/jpeg;base64,'+data.toString('base64'))
  assert.equal(file.type,'image/jpeg')
  assert(Buffer.from(await file.arrayBuffer()).equals(data))
  assert.throws(()=>jpegFile('data:text/html;base64,PA=='))
})

test('a portable save keeps room, board, friendship and tea, with no photo data or unknown properties',()=>{
  const t=Date.now()
  const s=fresh(t)
  assert(arrange(s,combo.read))
  discover(s)
  care(s,'mist','feed')
  s.counter.photos=18
  const raw=backupText(s)
  assert.deepEqual(parseBackup(raw),s)
  assert(!raw.includes('data:image'))
  const input=JSON.parse(raw)
  input.game.custom='extra'
  input.game.letters=['<svg>']
  input.game.settings.light='unknown'
  assert.deepEqual(parseBackup(JSON.stringify(input)),s)
})

test('corrupt, oversized, unrecognised and incomplete transfers are rejected before touching the current save',()=>{
  const db=storage(),s=fresh()
  assert(save(s))
  const raw=db.get(KEY)
  for(const bad of ['','0','{}','{"game":{}}','X'.repeat(200001),JSON.stringify(s)])assert.throws(()=>parseBackup(bad))
  for(const edits of [{stage:-1},{stage:5},{stage:1000},{board:[1]},{saveVersion:100},{rooms:{}},{owned:{}},{carrot:'12'},{tea:null}]){
    const input=JSON.parse(backupText(s))
    Object.assign(input.game,edits)
    assert.throws(()=>parseBackup(JSON.stringify(input)),JSON.stringify(edits))
  }
  assert.equal(raw,db.get(KEY))
})

test('transfer retains local audio/motion settings, supports undo after autosaves, and rejects stale writes',()=>{
  const db=storage(),source=fresh(),target=fresh()
  source.tea=135
  source.settings.light='sunset'
  target.settings.muted=true
  target.settings.reduced=true
  assert(save(target))
  const before=structuredClone(target)
  assert.equal(preImport(),undefined)
  assert(importSave(target,parseBackup(backupText(source))))
  assert.equal(target.tea,135)
  assert.equal(target.settings.light,'sunset')
  assert(target.settings.muted&&target.settings.reduced)
  for(let i=0;i<3;i++){target.tea++;assert(save(target))}
  assert.deepEqual(preImport(),before)
  assert(importSave(target,preImport()!))
  assert.deepEqual(target,before)
  assert.deepEqual(restore(db.get(KEY)!),before)
  const other=JSON.stringify({...target,tea:560})
  db.set(KEY,other)
  assert(stale())
  assert(!save(target))
  assert(!importSave(target,source))
  assert.deepEqual(target,before)
  assert.equal(db.get(KEY),other)
})

test('a bad primary record is isolated and the first autosave after recovery retains the usable backup',()=>{
  const db=storage()
  const s:Game=fresh()
  s.tea=88
  const copy=JSON.stringify(s)
  db.set(KEY+'.previous',copy)
  db.set(KEY,'broken')
  const result=load()
  assert.match(result.warning,/备份恢复/)
  assert.equal(Math.floor(result.s.tea),88)
  assert(save(result.s))
  assert.equal(db.get(KEY+'.previous'),copy)
  assert.equal(db.get(KEY+'.unreadable'),'broken')
  assert.equal(Math.floor(restore(db.get(KEY)!).tea),88)
})
test('photo fallback supports reload, full album, deletion, and a downloadable shot when storage is denied',async()=>{
  const db=storage()
  Object.defineProperty(globalThis,'indexedDB',{value:undefined,configurable:true})
  const p={time:1,stage:1,title:'初遇茶屋',data:'data:image/jpeg;base64,/9j/2Q=='}
  const a=new Album()
  await a.init()
  for(let i=0;i<PHOTO_LIMIT;i++)await a.add({...p,id:String(i),time:i+1})
  await assert.rejects(a.add({...p,id:'over'}),/相册满了/)
  assert(!a.transient.size)
  const b=new Album()
  await b.init()
  assert.deepEqual(b.list,a.list)
  await b.remove('3')
  const previous=db.get('bunny-teahouse.photos')
  const original=localStorage.setItem
  localStorage.setItem=()=>{throw Error('storage full')}
  await b.add({...p,id:'private'})
  assert.equal(b.list[0].id,'private')
  assert(b.transient.has('private'))
  assert.equal(previous,db.get('bunny-teahouse.photos'))
  localStorage.setItem=original
  await b.remove('4')
  await b.remove('private')
  assert(!b.transient.size)
  const c=new Album()
  await c.init()
  assert.deepEqual(b.list,c.list)
  assert.equal(c.list.length,PHOTO_LIMIT-2)
})

test('a denied secondary backup does not prevent a successful primary write or a later retry',()=>{
  const db=storage()
  const s=fresh()
  assert(save(s))
  const set=localStorage.setItem
  try{
    localStorage.setItem=(name,raw)=>{
      if(name===KEY+'.previous')throw Error('quota exceeded')
      set(name,raw)
    }
    s.tea=98
    assert(save(s))
    assert.equal(restore(db.get(KEY)!).tea,98)
    localStorage.setItem=()=>{throw Error('browser storage blocked')}
    s.tea=712
    assert(!save(s))
    assert.equal(restore(db.get(KEY)!).tea,98)
    assert.equal(parseBackup(backupText(s)).tea,712)
  }finally{localStorage.setItem=set}
  assert(save(s))
  assert.equal(restore(db.get(KEY)!).tea,712)
  assert.equal(restore(db.get(KEY+'.previous')!).tea,98)
})
