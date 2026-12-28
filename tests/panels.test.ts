import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fresh, order, settle, advance, type Game } from '../src/core/game'
import { props, combo, stages } from '../src/core/catalog'
import { room } from '../src/core/layout'
import { Album } from '../src/persistence'
import { goal, goalHUD } from '../src/ui'
import { panel } from '../src/panels'
import { currentLight } from '../src/island'

function journey(final:boolean){
  const s=fresh()
  s.stage=10
  s.finished=final
  s.owned=Object.fromEntries(props.map(p=>[p.id,1]))
  for(const c of stages)s.rooms[c.id]=room(c.id)
  return s
}
const render=(s:Game,path:string)=>panel(s,path,new Album(),settle(s,s.lastSavedAt))[1]

test('revisiting earlier gardens uses local furniture, scenes and order before and after the finale',()=>{
  for(const final of [false,true]){
    const s=journey(final)
    for(const c of stages.slice(0,-1)){
      s.visiting=c.id
      const shop=render(s,'shop:new'), card=render(s,'chapter')
      assert(card.includes(c.name))
      assert(card.includes(order(s).dish)&&shop.includes(order(s).dish))
      for(const p of props)assert.equal(shop.includes('data-do="item:'+p.id+'"'),c.props.includes(p.id),p.name)
      for(const id of c.combos)assert(card.includes(combo[id].name))
      assert(!card.includes('data-do="advance"'))
      assert(card.includes('data-do="visit:10"'))
      assert.equal(goal(s).action,final?'harvest':'visit:10')
      s.orders[c.id-1]=order(s).total
      assert.equal(goal(s).action,final?'map':'visit:10')
      assert(!goalHUD(s).includes('<small>'))
    }
    s.visiting=10
    assert.equal(render(s,'chapter').includes('重温满月茶会'),final)
  }
})
test('an old courtyard cannot finish the current chapter, even if all other goals are done',()=>{
  const s=journey(false)
  s.found=['moon']
  for(const a of Object.values(s.bonds))a.gifted=true
  assert(!advance(s))
  s.visiting=s.stage
  assert(advance(s)&&s.finished)
})
test('weather and time previews select the matching panorama',()=>{
  const s=journey(true)
  s.visiting=4
  for(const light of ['moon','auto','day','sunset'] as const){
    s.settings.light=light
    const card=render(s,'weather')
    assert(card.includes('./img/mini-world-'+({moon:'moon',day:'meadow',sunset:'dusk'}[currentLight(s)])+'.webp'))
    assert(card.includes('sky-card '+currentLight(s)))
  }
})
test('transfers preview the incoming chapter and amounts without live wallet updates or accidental replacement',()=>{
  const s=fresh(), next=journey(true)
  next.tea=8100
  const offline=settle(s,s.lastSavedAt)
  const page=render(s,'transfer')
  assert(page.includes('导出进度')&&page.includes('选择文件'))
  assert(!page.includes('data-do="confirmImport"'))
  const [,preview]=panel(s,'review',new Album(),offline,next)
  assert(preview.includes('初遇茶屋')&&preview.includes('满月大茶会'))
  assert(preview.includes('data-value="8100"')&&!preview.includes('live-tea'))
  assert(preview.includes('data-do="prev"')&&preview.includes('data-do="confirmImport"'))
  assert.equal(s.stage,1)
})
