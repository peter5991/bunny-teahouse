import { test } from 'node:test'
import assert from 'node:assert/strict'
import { stages, props, bunnies, combos, rules } from '../src/core/catalog'
import { advance, arrange, buy, care, complete, discover, fresh, giftsCount, improve, layout, OFFLINE_CAP, rate, restore, settle, tasks, upgrade, visitors } from '../src/core/game'
import { near, overlaps, pairs, place, room, validLayout } from '../src/core/layout'
import { existsSync } from 'node:fs'

test('layout boundaries and non-overlapping snap',()=>{
 const s=fresh(), l=layout(s)
 assert.deepEqual(pairs(l),[])
 const dest=place(l,'cushion','table')!
 assert(near(l.table,dest))
 assert(!overlaps('table',l.table,'cushion',dest))
 l.cushion=dest
 assert.deepEqual(validLayout(l,s.owned),l)
 assert.equal(discover(s)[0].id,'read')
 assert.equal(discover(s).length,0)
 assert.deepEqual(validLayout({...l, cushion:l.table},s.owned),{table:l.table})
 assert.deepEqual(validLayout(room(2),{table:1,bean:1},2),room(2))
})
test('two hours, eight hour cap, rewind high water mark',()=>{
 const now=1_700_000_000_000
 const s=fresh(now), per=rate(s)
 assert.deepEqual(settle(s,now+7200000),{carrot:7200*per,tea:120,sec:7200,capped:false})
 const c=s.carrot
 settle(s,now-10000000)
 settle(s,now)
 assert.equal(s.carrot,c)
 assert.equal(s.lastSavedAt,now+7200000)
 assert.equal(settle(s,now+172800000).sec,OFFLINE_CAP)
 assert.equal(s.carrot,c+OFFLINE_CAP*per)
 assert.equal(settle(s,now+172800000).sec,0)
})
test('interactions, cooldown independent of animations, unique return gift',()=>{
 const s=fresh()
 s.tea=50
 assert.equal(care(s,'dot','feed'),undefined)
 assert.equal(care(s,'milk','brush')!.gain,5)
 assert.equal(care(s,'milk','brush')!.gain,0)
 assert(!care(s,'milk','feed')!.got)
 assert(!care(s,'milk','feed')!.got)
 assert(care(s,'milk','feed')!.got)
 assert(!care(s,'milk','feed')!.got)
 assert.equal(giftsCount(s),1)
 assert.equal(s.tea,51)
 s.tea=0
 assert.equal(care(s,'mist','feed'),undefined)
 assert.equal(s.bonds.mist.points,0)
})
test('saves, v1 migration, invalid board repair, settings and layout',()=>{
 const s=fresh()
 assert.deepEqual(restore(JSON.stringify(s)),s)
 const v1={...s,saveVersion:1,rooms:undefined,layout:layout(s),board:[-1],carrot:-80,stage:1,owned:{table:1,cushion:1,oven:2}}
 const restored=restore(JSON.stringify(v1))
 assert.equal(restored.carrot,0)
 assert.equal(restored.owned.oven,undefined)
 assert.equal(restored.board.length,rules.size**2)
 assert.deepEqual(layout(s),layout(restored))
 assert.throws(()=>restore('{"saveVersion":4}'))
})
test('all ten chapters can be completed and revisited, every story has a stage and actor',()=>{
 let s=fresh()
 assert(!advance(s))
 assert(!buy(s,'gate'))
 assert(!buy(s,'table'))
 assert(!upgrade(s,'boost'))
 s.tea=999
 s.carrot=100000
 for(const c of stages){
  assert.equal(s.stage,c.id)
  for(const id of c.props)if(!s.owned[id])assert(buy(s,id))
  for(const id of c.combos) {
    const pair=combos.find(x=>x.id===id)!
    assert(bunnies.some(b=>b.id===pair.bunny&&b.stage<=c.id))
    assert(arrange(s,pair),pair.id)
    discover(s)
    assert(s.found.includes(id))
  }
  for(const b of bunnies.filter(b=>b.stage===c.id)) {
    care(s,b.id,'brush')
    for(let i=0;i<3;i++)care(s,b.id,'feed')
  }
  if(c.id===2)assert(upgrade(s,'boost'))
  if(c.id===4)assert(upgrade(s,'helper'))
  if(c.id===6){assert(improve(s,'table'));assert(improve(s,'table'))}
  if(c.id===8)s.counter.photos++
  if(c.id===9){assert(upgrade(s,'boost'));assert(upgrade(s,'boost'))}
  assert(complete(s),JSON.stringify(tasks(s)))
  const reloaded=restore(JSON.stringify(s))
  assert.deepEqual(reloaded,s)
  s=reloaded
  assert(advance(s))
 }
 assert.equal(s.found.length,11)
 assert(s.finished && !advance(s))
 assert.equal(s.stage,10)
 assert.equal(Object.keys(s.rooms).length,10)
 assert.equal(giftsCount(s),4)
})
test('all data-backed sprites exist',()=>{
 const ids = [...props,...bunnies,...visitors].map(x=>x.id)
 ids.push(...rules.tiles,rules.special,...combos.map(c=>c.pose),...bunnies.map(b=>b.gift))
 for(const b of bunnies)for(const suffix of ['idle','happy','feed','peek','cup'])ids.push(b.id+'-'+suffix)
 for(const id of ids)assert(existsSync('public/img/'+id+'.webp'),id)
})

