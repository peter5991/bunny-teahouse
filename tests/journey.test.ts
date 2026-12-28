import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { hints, newBoard, play } from '../src/core/board'
import { bunnies, combo, prop, rules, stages } from '../src/core/catalog'
import { poses, seating } from '../src/reunion'
import { backupText, parseBackup } from '../src/persistence'
import { accrue, advance, arrange, buy, care, careWait, commit, complete, delivered, discover, fresh, giftsCount, guest,
  improve, keepLetter, layout, nextCost, order, orderHelps, rate, restore, reunionReady, upgrade, upgradeCost, visitors } from '../src/core/game'

test('letters reward once, unlock safely and keep all thirteen friends in each pose',()=>{
  const s=fresh()
  assert(!keepLetter(s,'almond'))
  const before=s.tea
  for(const v of visitors){
    assert(!reunionReady(s))
    s.stage=v.stage
    assert(keepLetter(s,v.id))
    assert(!keepLetter(s,v.id))
  }
  assert(reunionReady(s))
  assert(reunionReady(restore(JSON.stringify(s))))
  assert.equal(s.tea,before+12*visitors.length)
  for(let i=0;i<poses.length;i++){
    const seats=seating(i)
    for(const b of [...bunnies,...visitors])assert.equal(seats.filter(([name])=>name===b.id||name.startsWith(b.id+'-')).length,1)
    for(const [name,x,y,w,h] of seats){
      assert(existsSync('public/img/'+name+'.webp'),name)
      assert(x-w/2>=0&&x+w/2<=1122&&y-h>=0&&y<=1402,name)
    }
  }
})
test('order hints reflect actual budget and do not force the player to finish a tea order',()=>{
  const s=fresh()
  assert.equal(nextCost(s),0)
  assert(arrange(s,combo.read))
  discover(s)
  assert.equal(nextCost(s),65)
  assert(!orderHelps(s))
  assert(buy(s,'bean'))
  const time=s.lastSavedAt
  care(s,'mist','brush',time)
  assert.equal(careWait(s,'mist','brush',time+9500),16)
  assert.equal(careWait(s,'mist','pet',time+9500),0)
  assert.equal(careWait(s,'mist','brush',time+25000),0)
  care(s,'mist','feed')
  assert(complete(s))
  assert.equal(nextCost(s),80)
  assert(orderHelps(s))
  accrue(s,45)
  assert(!orderHelps(s))
  assert(advance(s))
  assert.equal(delivered(s),0)
  assert.equal(nextCost(s),prop.lantern.cost)
})
test('20 full runs use real prices, earned tea, one-time tea orders and saved rooms throughout',()=>{
  for(let seed=1;seed<=20;seed++){
    let k=seed
    const rand=()=>((k=Math.imul(k,1664525)+1013904223>>>0)/4294967296)
    let s=fresh()
    s.board=newBoard(rand)
    let elapsed=0
    const wait=(n:number)=>{elapsed+=n;accrue(s,n)}
    const afford=(price:number)=>{if(price>s.carrot)wait(Math.ceil((price-s.carrot)/rate(s)))}
    const pick=()=>{
      const o=order(s)
      const idx=rules.tiles.indexOf(o.target)
      const turn=play(s.board,hints(s.board,idx)[0],rules.multipliers[s.boost],rand)!
      const cash=s.carrot,stock=s.tea
      const state=s.orders.slice()
      let count=o.count,board=turn.swapped
      for(const wave of turn.waves){
        count+=wave.removed.filter(i=>board[i]===idx).length
        board=wave.board
      }
      const paid=count>=o.total&&o.count<o.total
      commit(s,turn)
      assert.equal(s.carrot,cash+(paid?o.reward:0))
      assert.equal(s.tea,stock+turn.tea)
      state[o.stage-1]=Math.min(count,o.total)
      assert.deepEqual(s.orders,state)
      wait(1.25+turn.waves.length*.4)
    }
    const rooms=[]
    for(const c of stages){
      assert.equal(s.visiting,c.id)
      const visitor=guest(s)
      if(visitor)keepLetter(s,visitor.id)
      let tries=0
      while(order(s).count<order(s).total&&++tries<=180)pick()
      assert.equal(delivered(s),c.id)
      pick() // A fulfilled order must not pay twice.
      if([2,9].includes(c.id))while(s.boost<c.count){
        while(s.tea<rules.boostCosts[s.boost])pick()
        assert(upgrade(s,'boost'))
      }
      if(c.id===4){
        while(s.tea<rules.helperCosts[0])pick()
        assert(upgrade(s,'helper'))
      }
      for(const id of c.props)if(!s.owned[id]){
        afford(prop[id].cost)
        assert(buy(s,id))
        wait(1)
      }
      for(const id of c.combos){
        assert(arrange(s,combo[id]))
        discover(s)
        wait(4)
      }
      for(const b of bunnies.filter(b=>b.stage===c.id)){
        care(s,b.id,'brush')
        while(!s.bonds[b.id].gifted){
          if(s.tea<6)pick()
          else care(s,b.id,'feed')
          wait(.75)
        }
      }
      if(c.id===6)for(const id of ['table','cushion']){
        afford(upgradeCost(s,id))
        assert(improve(s,id))
      }
      if(c.id===8)s.counter.photos++
      assert(complete(s))
      rooms.push(structuredClone(layout(s)))
      if(stages[c.id])afford(stages[c.id].cost)
      assert(advance(s))
      s=restore(JSON.stringify(s))
      assert.deepEqual(parseBackup(backupText(s)),s)
    }
    assert(s.finished&&reunionReady(s))
    assert.equal(s.found.length,11)
    assert.equal(giftsCount(s),4)
    assert.equal(delivered(s),10)
    assert.deepEqual(Object.values(s.rooms),rooms)
    assert(elapsed<1000,'demo time '+elapsed)
    assert(s.tea>=0&&s.carrot>=0)
  }
})
