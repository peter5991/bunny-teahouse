import test from 'node:test'
import assert from 'node:assert/strict'
import { combos, props, stages } from '../src/core/catalog'
import { type Game, VERSION, collectStamp, discover, fresh, rate, relocate, restore, visitors } from '../src/core/game'
import { groundAt, onFloor, plot, plots } from '../src/core/land'
import { type Layout, grid, migrateRoom, pairs, place, room, validLayout } from '../src/core/layout'
import { backupText, parseBackup } from '../src/persistence'

const p=(x:number,y:number)=>({x,y})
const epoch=1_780_000_000_000
const active=(l:Layout)=>pairs(l).map(c=>c.id).sort()

// Keep an independent 540 × 960 fixture even after the bundled playthrough
// is re-exported as a world save. All transfers happen in memory.
function oldGame() {
  const s=fresh(epoch)
  s.saveVersion=2
  s.stage=10
  s.visiting=7
  s.finished=true
  s.carrot=37145.197205
  s.tea=424.8125
  s.boost=3
  s.helper=1
  s.settings={...s.settings,muted:true,reduced:true,light:'sunset',weather:'rain'}
  s.counter={feed:12,brush:7,upgrade:2,photos:8,turns:29,totalTea:337,best:6}
  s.letters=visitors.map(v=>v.id)
  s.orders=[0,9,0,0,0,0,3,0,24,0]
  s.owned=Object.fromEntries(props.map(({id})=>[id,id==='table'?3:1]))
  s.found=combos.map(c=>c.id)
  for (const bond of Object.values(s.bonds)) Object.assign(bond,{gifted:true,points:37,fed:3,brush:epoch-1000})
  s.rooms={
    1:{table:p(352,502),cushion:p(238,560),bean:p(266,700)},
    2:{lantern:p(98,588),bath:p(238,644),table:p(406,497),chair:p(266,518)},
    3:{table:p(161,351),flowers:p(154,602),cake:p(294,658)},
    4:{bean:p(224,672),atlas:p(364,490),scope:p(224,504)},
    5:{table:p(161,351),plum:p(154,602),pool:p(294,658)},
    6:{bean:p(224,672),oven:p(140,588),bread:p(308,588)},
    7:{table:p(161,351),bamboo:p(364,490),shelf:p(224,504)},
    8:{bean:p(224,672),desk:p(140,588),post:p(294,588)},
    9:{table:p(161,351),stall:p(364,490),drum:p(224,504)},
    10:{bean:p(224,672),gate:p(126,588),feast:p(280,574)},
  }
  return s
}
const local=(s:Game)=>JSON.stringify({...s,stamps:undefined})
const portable=(s:Game)=>JSON.stringify({type:'bunny-teahouse',format:1,game:{...s,stamps:undefined}})
function progress(before:Game,after:Game) {
  assert.deepEqual(after,{...before,rooms:after.rooms,saveVersion:VERSION,stamps:[]})
  assert.equal(rate(after),rate(before))
}
function stable(s:Game) {
  assert.deepEqual(restore(JSON.stringify(s),epoch),s)
  assert.deepEqual(parseBackup(backupText(s)),s)
  for (const [zone,l] of Object.entries(s.rooms)) {
    assert.deepEqual(validLayout(l,s.owned,+zone),l)
    for (const point of Object.values(l)) assert.equal(groundAt(point),+zone)
  }
}

test('local and portable v2 playthroughs keep ten layouts, eleven scenes, income, board and chapter progress',()=>{
  const old=oldGame(), world=restore(local(old),epoch)
  progress(old,world)
  assert.deepEqual(parseBackup(portable(old)),world)
  for (const c of stages) {
    const l=world.rooms[c.id]
    assert.deepEqual(Object.keys(l).sort(),Object.keys(old.rooms[c.id]).sort())
    assert.deepEqual(active(l),[...c.combos].sort())
    world.visiting=c.id
    assert.deepEqual(discover(world),[])
  }
  assert.equal(world.tea,old.tea)
  stable(world)
})

test('v1 keeps its active chapter and a v2 room deliberately emptied stays empty',()=>{
  const old=oldGame()
  const v1=restore(JSON.stringify({...old,saveVersion:1,rooms:undefined,layout:old.rooms[7]}),epoch)
  progress(old,v1)
  assert.deepEqual(active(v1.rooms[7]),['library'])
  assert.deepEqual(v1.rooms[1],room(1))
  assert.deepEqual(v1.rooms[10],room(10))
  stable(v1)
  old.rooms[7]={}
  const empty=parseBackup(portable(old))
  assert.deepEqual(empty.rooms[7],{})
  progress(old,empty)
  stable(empty)
})

// Each piece fits the legacy floor and its original collision ellipse. The
// two narrow floors at the bamboo deck have less spare space after migration.
function packedLibrary():Layout {
  return {
    table:p(161,351),cushion:p(294,294),bamboo:p(308,434),shelf:p(448,434),
    flowers:p(112,560),cake:p(252,546),scope:p(392,546),atlas:p(154,672),
    oven:p(294,658),bread:p(434,658),
  }
}
test('a crowded v2 library keeps its chapter scene and all designs, even if extras return to storage',()=>{
  const old=oldGame()
  old.rooms[7]=packedLibrary()
  for (const world of [restore(local(old),epoch),parseBackup(portable(old))]) {
    progress(old,world)
    assert.ok(active(world.rooms[7]).includes('library'))
    for (const id of Object.keys(old.rooms[7])) assert.equal(world.owned[id],old.owned[id])
    for (const id of Object.keys(world.rooms[7])) assert.ok(old.rooms[7][id])
    stable(world)
  }
})

test('a crowded pavilion prioritizes both its chapter combinations and a shared table',()=>{
  const old=oldGame()
  old.rooms[2]={
    lantern:p(161,351),bath:p(308,434),chair:p(252,546),table:p(392,546),cushion:p(448,434),
    plum:p(294,658),bamboo:p(154,672),shelf:p(294,294),flowers:p(112,560),cake:p(434,658),
  }
  const world=parseBackup(portable(old))
  assert.deepEqual(active(world.rooms[2]),['read','rest','spa'])
  progress(old,world)
  stable(world)
})

test('legacy pairing uses the old inclusive radius and checks both partners of the tea table',()=>{
  const {owned}=oldGame()
  for (const zone of [1,7]) {
    assert.deepEqual(active(migrateRoom({table:p(160,560),cushion:p(338,560)},owned,zone)),['read'])
    assert.deepEqual(active(migrateRoom({table:p(160,560),cushion:p(339,560)},owned,zone)),[])
  }
  const chair=p(448,434), table=p(161,351)
  for (const source of [{chair,table},{table,chair}]) {
    const result=migrateRoom(source,owned,2)
    assert.ok(result.table && result.chair)
    assert.deepEqual(active(result),[])
  }
  const shared={table:p(308,434),chair:p(294,294),cushion:p(448,434)}
  assert.deepEqual(active(migrateRoom(shared,owned,2)),['read','rest'])
})

test('portable imports validate the source floor before remapping while local repair keeps player progress',()=>{
  const old=oldGame()
  old.rooms[7]=packedLibrary()
  for (const invalid of [p(0,0),p(270,42),p(-1,510),p(541,540),p(957,143),old.rooms[7].cushion]) {
    old.rooms[7].table=invalid
    assert.throws(()=>parseBackup(portable(old)),JSON.stringify(invalid))
    const repaired=restore(local(old),epoch)
    progress(old,repaired)
    stable(repaired)
  }
  old.rooms[7]=packedLibrary()
  old.rooms[7].unknown=p(161,351)
  assert.throws(()=>parseBackup(portable(old)))
  old.rooms[7]=packedLibrary()
  delete old.owned.scope
  assert.throws(()=>parseBackup(portable(old)))
})

test('old and world collision checks allow edge contact and reject one pixel of overlap',()=>{
  const old=oldGame()
  for (const [first,other,dy] of [['table','cushion',104],['lantern','bath',122]] as const) {
    old.rooms[2]={[first]:p(220,548),[other]:p(220,548+dy)}
    const world=parseBackup(portable(old))
    assert.ok(world.rooms[2][first] && world.rooms[2][other])
    old.rooms[2][other].y--
    assert.throws(()=>parseBackup(portable(old)))
  }
  const world=fresh(epoch)
  world.rooms[1]={table:p(712,508),cushion:p(712,548)}
  stable(world)
  assert.equal(relocate(world,'table',1,1,p(712,509)),false)
  assert.ok(relocate(world,'table',1,1,p(722,508)))
  stable(world)
})

test('v3 import rejects a wrong plot, a river, an overlap or an unavailable design',()=>{
  const world=restore(local(oldGame()),epoch)
  for (const invalid of [plot(1).center,p(1133,574),world.rooms[7].shelf]) {
    const bad=structuredClone(world)
    bad.rooms[7].table=invalid
    assert.throws(()=>parseBackup(backupText(bad)))
  }
  const bad=structuredClone(world)
  bad.rooms[7].unknown=plot(7).center
  assert.throws(()=>parseBackup(backupText(bad)))
})

test('rejected moves are atomic, including both insertion orders in the source room',()=>{
  const initial=fresh(epoch)
  for (const [id,blocker] of [['table','cushion'],['cushion','table']]) {
    const before=structuredClone(initial)
    assert.equal(relocate(initial,id,1,1,initial.rooms[1][blocker]),false)
    assert.deepEqual(initial,before)
  }
  assert.equal(relocate(initial,'table',1,2,plot(2).center),false)
  const world=restore(local(oldGame()),epoch), before=structuredClone(world)
  const dest=place(world.rooms[2],'table',undefined,2)!
  assert.equal(relocate(world,'table',1,2,dest),false)
  assert.equal(relocate(world,'shelf',1,8,plot(8).center),false)
  assert.equal(relocate(world,'table',1,8,world.rooms[8].desk),false)
  for (const q of [p(0,0),p(1110,570),p(1536,1024),p(NaN,840),p(952,Infinity),plot(7).center]) {
    assert.equal(relocate(world,'table',1,8,q),false)
  }
  assert.deepEqual(world,before)
  stable(world)
})

test('moving a piece across plots and back keeps other copies, inventory, income and discoveries',()=>{
  const world=restore(local(oldGame()),epoch), before=structuredClone(world)
  const dest=place(world.rooms[8],'table',undefined,8)!
  assert.ok(relocate(world,'table',1,8,dest))
  assert.ok(!world.rooms[1].table)
  assert.deepEqual(world.rooms[8].table,dest)
  assert.deepEqual(world.rooms[2],before.rooms[2])
  progress(before,world)
  stable(world)
  assert.ok(relocate(world,'table',8,1,before.rooms[1].table))
  assert.deepEqual(world,before)
  stable(world)
})

test('every snap point stays on its own plot and all 90 cross-plot moves work on vacant ground',()=>{
  const world=restore(local(oldGame()),epoch)
  for (const area of plots) {
    const i=area.id
    for (const q of [area.center,area.seat,...area.homes,...grid[i-1]]) {
      assert.ok(onFloor(q,i))
      assert.equal(groundAt(q),i)
    }
    world.rooms[i]={}
  }
  for (const a of plots) for (const b of plots) {
    if (a===b) continue
    world.rooms[a.id]={table:{...a.center}}
    assert.ok(relocate(world,'table',a.id,b.id,b.center))
    assert.deepEqual(world.rooms[a.id],{})
    assert.deepEqual(world.rooms[b.id],{table:b.center})
    world.rooms[b.id]={}
  }
  stable(world)
})

test('stamps survive import once and cannot mint tea again on revisit',()=>{
  const world=restore(local(oldGame()),epoch), tea=world.tea
  for (const n of [0,-1,1.5,11,NaN]) assert.equal(collectStamp(world,n),false)
  for (const {id} of plots) assert.ok(collectStamp(world,id))
  const reloaded=parseBackup(backupText(world))
  for (const {id} of plots) assert.equal(collectStamp(reloaded,id),false)
  assert.equal(reloaded.tea,tea+plots.length*2)
  stable(reloaded)
})

