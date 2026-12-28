import { test } from 'node:test'
import assert from 'node:assert/strict'
import { atlas } from '../src/atlas'
import { WORLD_HEIGHT, WORLD_WIDTH } from '../src/core/camera'
import { stages } from '../src/core/catalog'
import { collectStamp, fresh } from '../src/core/game'
import { plots } from '../src/core/land'

const actions = (html: string) => [...html.matchAll(/data-do="([^"]+)"/g)].map(match => match[1])

test('the blank album points to all ten landmarks without collecting or switching chapters', () => {
  const s = fresh()
  const before = structuredClone(s)
  const [, html] = atlas(s, 'atlas')
  assert.equal(plots.length, 10)
  assert.deepEqual(actions(html), ['overview', ...plots.map(p => 'roam:' + p.id)])
  assert(html.includes('发光标记') && html.includes('茶叶 +2'))
  assert(html.includes('compass.webp') && html.includes('crane.webp'))
  for (const p of plots) {
    assert(html.includes('stamp' + p.id + '.webp'))
    assert(html.includes('aria-label="' + stages[p.id - 1].name + '，未集章'))
    assert(!html.includes(p.story))
  }
  assert.deepEqual(s, before)
})

test('only the scene grants tea, and an early visit reveals a postcard without unlocking furniture', () => {
  const s = fresh()
  const tea = s.tea
  assert(collectStamp(s, 8))
  const [, album] = atlas(s, 'atlas')
  assert(actions(album).includes('spot:8'))
  assert(!actions(album).includes('roam:8'))
  assert(actions(album).includes('roam:7'))
  const [, card] = atlas(s, 'spot:8')
  assert(card.includes(plots[7].story) && card.includes('茶叶 +2'))
  assert.deepEqual(actions(card), ['atlas', 'roam:8'])
  assert(!collectStamp(s, 8))
  assert.equal(s.tea, tea + 2)
  assert.equal(s.stage, 1)
  s.stage = 8
  assert.deepEqual(actions(atlas(s, 'spot:8')[1]), ['atlas', 'roam:8', 'visit:8'])
  assert.equal(s.visiting, 1)
  assert.equal(s.tea, tea + 2)
})

test('all postcards frame different painted landmarks and use their own stamp, name and story', () => {
  const s = fresh()
  const views = new Set<string>()
  for (const p of plots) {
    assert(collectStamp(s, p.id))
    const [, card] = atlas(s, 'spot:' + p.id)
    assert(card.includes(stages[p.id - 1].name) && card.includes(p.label) && card.includes(p.story))
    assert(card.includes('stamp' + p.id + '.webp'))
    assert.match(card, /world-(meadow|dusk|moon)\.webp/)
    const view = card.match(/class="atlas-photo"[^>]*viewBox="([^"]+)"/)
    assert(view)
    views.add(view[1])
    const [x, y, w, h] = view[1].split(' ').map(Number)
    assert(x >= 0 && y >= 0 && x + w <= WORLD_WIDTH && y + h <= WORLD_HEIGHT)
    assert(p.mark.x > x && p.mark.x < x + w && p.mark.y > y && p.mark.y < y + h)
  }
  assert.equal(views.size, plots.length)
})

test('only ten distinct valid stamps reveal the souvenir in both the album and the final card', () => {
  const s = fresh()
  s.stamps = [10, 4, 4, 1, 0, 8, 2, 3, 7, 6, 5, 99]
  const incomplete = atlas(s, 'atlas')
  assert(!incomplete[1].includes('云游纪念照'))
  assert(!actions(incomplete[1]).includes('souvenir'))
  assert(!actions(atlas(s, 'spot:10')[1]).includes('souvenir'))
  assert(actions(incomplete[1]).includes('roam:9'))
  assert(collectStamp(s, 9))
  const [, album] = atlas(s, 'atlas')
  assert.deepEqual(actions(album), ['overview', ...plots.map(p => 'spot:' + p.id), 'souvenir'])
  assert(album.includes('云游纪念照'))
  assert(actions(atlas(s, 'spot:9')[1]).includes('souvenir'))
  assert.equal(s.stage, 1)
})

test('uncollected, malformed and out-of-range postcard paths fall back to the album', () => {
  const s = fresh()
  collectStamp(s, 3)
  const album = atlas(s, 'atlas')
  for (const path of ['spot:1', 'spot:03', 'spot:3:1', 'spot:0', 'spot:11', 'spot:<script>', '']) {
    assert.deepEqual(atlas(s, path), album)
  }
})

test('a new player can visit every landmark and sees when furnishing opens without a silent chapter switch',()=>{
  const s=fresh()
  for(const p of plots.slice(1)){
    const [title,html]=atlas(s,'excursion:'+p.id)
    assert(title.includes(stages[p.id-1].name))
    assert(!html.includes(p.story))
    assert(html.includes('开放布置'))
    assert.deepEqual(actions(html),['roam:'+p.id,'resumeShop'])
    collectStamp(s,p.id)
    assert.deepEqual(actions(atlas(s,'excursion:'+p.id)[1]),['spot:'+p.id,'resumeShop'])
  }
  assert.equal(s.stage,1)
  assert.equal(s.visiting,1)
  assert.deepEqual(atlas(s,'excursion:1'),atlas(s,'atlas'))
})
