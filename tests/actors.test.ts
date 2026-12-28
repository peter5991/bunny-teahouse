import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { Actors } from '../src/core/actors'
import { alternateFrames, drawing } from '../src/core/poses'
import { bunnies, combos, props, stages, type Combo } from '../src/core/catalog'
import { arrange, discover, fresh, guest, layout } from '../src/core/game'
import { distance, room, validLayout } from '../src/core/layout'

function visit(c:Combo,reduced=false) {
  const s=fresh()
  s.stage=s.visiting=c.stage
  s.owned=Object.fromEntries(props.filter(p=>p.stage<=s.stage).map(p=>[p.id,1]))
  s.rooms[c.stage]=room(c.stage)
  s.settings.reduced=reduced
  assert(arrange(s,c),c.id)
  discover(s)
  assert.deepEqual(validLayout(layout(s),s.owned,c.stage),layout(s))
  const actors=new Actors()
  actors.reset(s,0)
  actors.play(s,c,0)
  return {s,actors}
}
test('the whole world has three lighting paintings, ten local stamps and hand-drawn animation frames',()=>{
  for(const c of stages)assert(existsSync('public/img/stamp'+c.id+'.webp'),c.name)
  for(const light of ['meadow','dusk','moon'])for(const prefix of ['world-','mini-world-'])
    assert(existsSync('public/img/'+prefix+light+'.webp'),light)
  for(const name of [...alternateFrames(),'soak','party','sky','terrace','compass','crane'])
    assert(existsSync('public/img/'+name+'.webp'),name)
})
test('all 11 scenes complete a walk, hold the moment, release the prompt and return to play',()=>{
  for(const c of combos){
    const {s,actors}=visit(c)
    const lead=actors.list.find(a=>a.id===c.bunny)!
    const frames=new Set<string>()
    const paths=new Set<string>()
    let first=-1
    let repeated=false
    for(let k=0;k<=62*30;k++){
      const now=k/30
      actors.tick(s,now)
      if(now<6)paths.add(lead.phase)
      for(const a of actors.list){
        assert(Number.isFinite(a.x+a.y+a.hop))
        assert(a.x>50&&a.x<1500&&a.y>=75&&a.y<=950,c.id+' '+JSON.stringify([a.x,a.y]))
        assert(a.hop>=0&&a.hop<=17.01)
      }
      if(lead.phase==='arrive'&&actors.current()?.id===c.id){
        if(first===-1)first=now
        if(now-first>15)repeated=true
        assert.equal(lead.play?.id,c.id)
        if(lead.rest)assert(distance(lead,layout(s)[lead.rest])<0.001)
        frames.add(drawing(lead,now-lead.startTime,false))
        if(now-first<5.4)assert.equal(actors.current(now)?.id,c.id)
        if(now-first>5.7)assert.equal(actors.current(now),undefined)
        if(guest(s))assert(actors.visitor)
      }
    }
    assert(first>0&&first<5,c.id+' reached after '+first)
    assert(repeated,c.id+' never repeated')
    assert.deepEqual([...paths],['walk','carry','arrive'])
    assert(frames.size>=2,c.id+' needs alternate artwork')
  }
})
test('reduced motion goes straight to every pose and care clears the prop lock',()=>{
  for(const c of combos){
    const {s,actors}=visit(c,true)
    const rabbit=actors.list.find(a=>a.id===c.bunny)!
    assert.equal(actors.current()?.id,c.id)
    const frames=new Set<string>()
    for(let k=0;k<11;k++){
      actors.tick(s,k)
      frames.add(drawing(rabbit,k,true))
      assert.equal(rabbit.hop,0)
    }
    assert.equal(frames.size,1)
    actors.react(s,c.bunny,'brush',11)
    assert.equal(actors.current(),undefined)
    assert.equal(rabbit.rest,undefined)
    assert.equal(rabbit.phase,'care')
    for(const b of bunnies)if(b.stage<=s.stage){
      assert.equal(actors.react(s,b.id,'feed',13)?.sprite,b.id+'-feed')
    }
  }
})
test('successful photo hides the prompt, keeps the pose, and allows a fresh prompt on replay',()=>{
  for(const c of combos){
    const {s,actors}=visit(c,true)
    assert.equal(actors.current(0),c)
    actors.photographed(c)
    assert.equal(actors.current(1),undefined)
    assert.equal(actors.current(),c)
    actors.play(s,c,2)
    assert.equal(actors.current(2),c)
  }
})
test('stowing either end while walking, carrying or resting cancels a play without losing an actor',()=>{
  for(const c of combos)for(const id of [c.from,c.to])for(const phase of ['walk','carry','arrive']){
    const {s,actors}=visit(c)
    const lead=actors.list.find(a=>a.id===c.bunny)!
    let step=0
    while(lead.phase!==phase&&step<200)actors.tick(s,++step/30)
    assert.equal(lead.phase,phase)
    delete layout(s)[id]
    actors.reconcile(s,step/30,id)
    for(let k=step;k<=step+900;k++)actors.tick(s,k/30)
    assert(!lead.play)
    assert(!lead.rest||layout(s)[lead.rest])
    assert(Number.isFinite(lead.x+lead.y))
  }
})
