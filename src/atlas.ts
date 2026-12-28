import { asset } from './assets'
import { WORLD_HEIGHT, WORLD_WIDTH } from './core/camera'
import { clamp, stages, prop } from './core/catalog'
import type { Game } from './core/game'
import { plots, type Plot } from './core/land'
import { button, img, svg, two } from './ui'

function souvenir() {
  return button('souvenir', img('crane') +
    '<span><b>云游纪念照</b><small>印章集齐啦，看看纸鹤带来的礼物。</small></span>' +
    svg('go'), 'atlas-gift')
}

function book(s: Game, count: number) {
  const remaining = plots.length - count
  const seals = plots.map(({ id }) => {
    const name = stages[id - 1].name
    const found = s.stamps.includes(id)
    const action = found ? 'spot:' : 'roam:'
    const hint = found ? '已集章，查看明信片' : '未集章，去找发光标记'
    return button(action + id,
      `<span class="atlas-seal">${img('stamp' + id)}<i>${svg(found ? 'ok' : 'go')}</i></span>
       <b>${name}</b>`,
      'atlas-stop' + (found ? ' collected' : ''), `aria-label="${name}，${hint}"`)
  }).join('')
  const hint = remaining
    ? '点淡色印章找路，再点岛上的发光标记。<br>每处首次盖章，茶叶 +2。'
    : '点一枚印章，重读那里的明信片。'
  const gift = remaining
    ? `<div class="atlas-gift">${img('crane')}<span><b>纸鹤的约定</b>
         <small>再集 ${remaining} 枚印章，就有一份惊喜。</small></span></div>`
    : souvenir()
  return `<section class="atlas">
    <div class="atlas-head">
      <span>已集 <b>${count}</b> / ${plots.length} 枚</span>
      ${button('overview', img('compass') + '看全岛', 'mini soft')}
    </div>
    <p class="atlas-hint">${hint}</p>
    <div class="atlas-page">${seals}</div>
    ${gift}
  </section>`
}

// Pull back to include the tea house roof, red bridge and full circle of lanterns.
const framing: Partial<Record<number, [width: number, towardGarden: number]>> = {
  1: [552, .18], 2: [504, .67], 10: [654, 1]
}
function landscape(p: Plot, name: string) {
  const [w, t] = framing[p.id] ?? [480, .3]
  const h = w / 2
  const left = Math.round(clamp(p.mark.x * (1 - t) + p.center.x * t - w / 2, 0, WORLD_WIDTH - w))
  const top = Math.round(clamp(p.mark.y * (1 - t) + p.center.y * t - h / 2, 0, WORLD_HEIGHT - h))
  const light = [4, 10].includes(p.id) ? 'moon' : [5, 8, 9].includes(p.id) ? 'dusk' : 'meadow'
  return `<svg class="atlas-photo" role="img" aria-label="${name}风景" viewBox="${left} ${top} ${w} ${h}">
    <image width="${WORLD_WIDTH}" height="${WORLD_HEIGHT}" href="${asset('world-' + light)}"/>
  </svg>`
}

function postcard(s: Game, p: Plot, count: number) {
  const name = stages[p.id - 1].name
  const open = p.id <= s.stage
  const actions = button('roam:' + p.id, img('compass') + '看风景', open ? 'secondary' : 'primary') +
    (open ? button('visit:' + p.id, '前往布置', 'primary') : `<small>第 ${two(p.id)} 章开放布置</small>`)
  return `<section class="atlas"><div class="atlas-detail">
    <article class="atlas-card">
      ${landscape(p, name)}
      <header>
        ${img('stamp' + p.id, 'atlas-imprint')}
        <small>第 ${two(p.id)} 站 · ${name}</small>
        <h3>${p.label}</h3>
      </header>
      <p>${p.story}</p>
    </article>
    <div class="atlas-actions">
      <div class="atlas-receipt">
        ${button('atlas', '集章册 ' + count + ' / ' + plots.length + svg('go'), 'row-link')}
        <small>首次盖章 · 茶叶 +2</small>
      </div>
      ${count === plots.length ? souvenir() : ''}
      <div class="buttons">${actions}</div>
    </div>
  </div></section>`
}

export function atlas(s: Game, path: string): [string, string] {
  const view = plots.find(p => p.id > s.stage && path === 'excursion:' + p.id)
  if (view) {
    const place = stages[view.id - 1]
    const got = s.stamps.includes(view.id)
    const furniture = place.props.map(id => prop[id].name).join('、')
    return ['游览 · ' + place.name, `<section class="atlas"><div class="atlas-detail">
      <article class="atlas-card">
        ${landscape(view, place.name)}
        <header>
          ${img(got ? 'stamp' + view.id : 'compass','atlas-imprint')}
          <small>第 ${two(view.id)} 章开放布置</small>
          <h3>${place.name}</h3>
        </header>
        <p>现在可以叫兔兔来散步、拍照。等这里开院，就能摆上${furniture}了。</p>
      </article>
      <div class="atlas-actions"><div class="buttons">
        ${button((got?'spot:':'roam:')+view.id,got?'读明信片':'找印章','secondary')}
        ${button('resumeShop','回'+stages[s.visiting-1].name+'布置','primary')}
      </div></div>
    </div></section>`]
  }
  const collected = plots.filter(p => s.stamps.includes(p.id))
  const p = collected.find(p => path === 'spot:' + p.id)
  return p ? ['游记明信片', postcard(s, p, collected.length)] : ['云游集章册', book(s, collected.length)]
}
