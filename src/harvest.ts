import './harvest.css'
import { asset } from './assets'
import type { Illustrations } from './illustrations'
import { adjacent, CELLS, hints, play, POT, SIZE } from './core/board'
import type { Board, Move, Turn, Wave } from './core/board'
import { bunny, clamp, rules } from './core/catalog'

type TeaOrder = {
  guest: string, name: string, dish: string, target: string,
  count: number, total: number, reward: number
}

export type HarvestAPI = {
  read: () => {
    board: Board, tea: number, boost: number, helper: number, auto: boolean,
    reduced: boolean, companions: string[], moon?: boolean, order?: TeaOrder
  }
  commit: (turn: Turn, automatic: boolean) => void
  upgrade: (kind: 'boost'|'helper') => boolean
  toggle: () => void
  back: () => void
  sound: (key: string, level?: number) => void
  notify: (text: string) => void
}

type Action = {
  move: Move, before: Board, turn: Turn | null, age: number, wave: number, automatic: boolean
}
type Press = { pointer: number, x: number, y: number, cell: number }
type Upgrade = 'helper'|'boost'
const SWAP_MS = 145, POP_MS = 140, FALL_MS = 220, SHUFFLE_MS = 225
const WAVE_MS = POP_MS + FALL_MS
const intro = '滑动交换，连起三个相同的图案'
const col = (i: number) => ((i % SIZE) + SIZE) % SIZE
const row = (i: number) => Math.floor(i / SIZE)
const num = (x: number) => {
  const n = Math.floor(x)
  if (n >= 1e12) return (n / 1e12).toFixed(1) + '万亿'
  if (n >= 1e8) return (n / 1e8).toFixed(1) + '亿'
  if (n >= 1e5) return (n / 1e4).toFixed(1) + '万'
  return n.toLocaleString('zh-CN')
}
const easing = (t: number) => t * t * (3 - t * 2)
const img = (id: string) => `<img draggable="false" alt="" src="${asset(id)}">`

const upgradeHTML = (key: Upgrade, icon: string, name: string) => `
  <button type="button" class="hv-up hv-${key}" data-hv="${key}">
    <span class="hv-up-art">${img(icon)}</span>
    <span class="hv-caption">${name}</span>
    <span class="hv-value"></span>
    <span class="hv-price">${img('leaf')}<b></b><i></i></span>
  </button>`

function template() {
  return `<div class="hv" role="region" aria-label="采茶">
    <div class="hv-surface">
      <header class="hv-header">
        <button type="button" class="hv-back hv-pill" data-hv="back" aria-label="返回茶屋">
          <i class="hv-back-arrow"></i>茶屋
        </button>
        <div class="hv-stock hv-pill">${img('leaf')}<strong></strong></div>
        <button type="button" class="hv-stop hv-pill" data-hv="help" aria-label="暂停与玩法" title="暂停与玩法"><i></i></button>
      </header>
      <div class="hv-play">
        <div class="hv-cheer">
          <button type="button" data-peer="0"></button>
          <button type="button" data-peer="2" hidden></button>
          <div class="hv-title">
            <div>采茶</div>
            <strong></strong>
          </div>
          <button type="button" data-peer="3" hidden></button>
          <button type="button" data-peer="1"></button>
        </div>
        <div class="hv-frame">
          <div class="hv-wood"><i></i><i></i><i></i><i></i></div>
          <div class="hv-grid" role="group" aria-label="采茶棋盘，方向键选择，空格或回车交换">
            <canvas aria-hidden="true"></canvas>
            ${Array.from({length:CELLS}, (_,i) => `<button type="button" tabindex="${i ? -1 : 0}" data-cell="${i}" class="${(row(i)+col(i))%2 ? 'hv-tan' : ''}"></button>`).join('')}
          </div>
        </div>
        <div class="hv-band">
          <div class="hv-tip" role="status" aria-live="polite"></div>
          <div class="hv-order" role="status" aria-live="polite" hidden>
            <span class="hv-guest"></span>
            <span class="hv-dish"></span>
            <span class="hv-progress"><span></span><b></b></span>
            <i></i>
            <span class="hv-reward">${img('carrot')}<b></b></span>
          </div>
          <button type="button" class="hv-hint" data-hv="hint" aria-label="提示可交换的棋子">提示</button>
        </div>
      </div>
      <div class="hv-station">
        <div class="hv-bar">
          <div class="hv-total">本次采得 ${img('leaf')}<b></b></div>
          <button type="button" data-hv="auto" class="hv-switch" role="switch">
            <span></span><i></i>
          </button>
        </div>
        <div class="hv-ups">
          ${upgradeHTML('boost','basket','采茶倍率')}
          ${upgradeHTML('helper','milk-happy','兔兔帮消')}
        </div>
      </div>
    </div>
    <div class="hv-fx" aria-hidden="true"></div>
    <div class="hv-curtain" hidden>
      <section class="hv-paper" role="dialog" aria-modal="true" aria-label="采茶小贴士">
        <h2>歇一歇</h2>
        <p>没有步数限制，随时可以回茶屋。</p>
        <ul>
          <li><span>${img('leaf')}</span>滑动或依次点两枚相邻的棋子。三个相同的连成一排，就能采到茶叶。</li>
          <li><span>${img('pot')}</span>四个以上连成一排，变出金茶壶。点击或滑动它，可以消除周围一圈。</li>
          <li><span>${img('mist-peek')}</span>花茶叶提升倍率，或请兔兔帮消。开启后，只在采茶时帮忙。</li>
          <li><span>${img('carrot')}</span><div class="hv-order-note"></div></li>
        </ul>
        <button type="button" data-hv="resume">继续采茶</button>
      </section>
    </div>
  </div>`
}

/** Persistent state is settled on input. The animator owns only the transient frames. */
export class Harvest {
  private root: HTMLElement
  private canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private grid: HTMLElement
  private cells: HTMLButtonElement[]
  private peers: HTMLButtonElement[]
  private tiles: HTMLImageElement[]
  private active = false
  private paused = false
  private reduced = false
  private moon?: boolean
  private dirty = true
  private selected = -1
  private hint: Move | null = null
  private press: Press | null = null
  private action: Action | null = null
  private board: Board = []
  private last = 0
  private raf = 0
  private elapsed = 0
  private idle = 0
  private earned = 0
  private countdown = 0
  private autoInterval = 0
  private timerText = ''
  private speech = ''
  private lastPaint = 0
  private tipsUntil = 0
  private order?: TeaOrder
  private thankUntil = 0
  private buddies: string[] = []
  private lastPrice = ''
  private lastStats = ''

  constructor(host: HTMLElement, private readonly api: HarvestAPI, images?: Illustrations) {
    host.innerHTML = template()
    this.root = host.querySelector('.hv')!
    this.grid = this.query('.hv-grid')
    this.grid.style.setProperty('--squares',String(SIZE))
    this.canvas = this.query('canvas')
    this.ctx = this.canvas.getContext('2d')!
    this.cells = Array.from(this.grid.querySelectorAll('button'))
    this.peers = Array.from(this.root.querySelectorAll<HTMLButtonElement>('[data-peer]'))
      .sort((a,b) => Number(a.dataset.peer) - Number(b.dataset.peer))
    this.tiles = [...rules.tiles, rules.special].map(id => {
      const ready=images?.get(id)
      if (ready) return ready
      const sprite = new Image()
      sprite.onload = () => { this.dirty = true }
      sprite.src = asset(id)
      return sprite
    })
    this.root.addEventListener('click', this.clicked)
    this.root.addEventListener('keydown', this.keydown)
    this.grid.addEventListener('pointerdown', this.down)
    this.grid.addEventListener('pointermove', this.drag)
    this.grid.addEventListener('pointerup', this.release)
    this.grid.addEventListener('pointercancel', this.cancel)
    this.grid.addEventListener('lostpointercapture', this.cancel)
    this.grid.addEventListener('contextmenu', e => e.preventDefault())
    new ResizeObserver(this.resize).observe(this.grid)
  }

  private query<T extends HTMLElement = HTMLElement>(selector: string): T {
    return this.root.querySelector<T>(selector)!
  }

  open(): void {
    if (this.active) return
    this.active = true
    this.selected = -1
    this.hint = null
    this.earned = this.elapsed = this.idle = this.lastPaint = this.tipsUntil = 0
    this.speech = this.lastPrice = this.lastStats = this.timerText = ''
    this.autoInterval = this.countdown = 0
    this.order = undefined
    this.thankUntil = 0
    this.action = this.press = null
    this.refresh()
    this.tip(intro, this.order ? 3000 : 0)
    this.resize()
    this.last = performance.now()
    this.raf = requestAnimationFrame(this.tick)
    document.addEventListener('visibilitychange', this.visibility)
  }

  close(): void {
    if (!this.active) return
    this.active = false
    this.pause(false)
    this.select(-1)
    this.resetIdle()
    this.action = this.press = null
    this.removeEffects()
    this.root.classList.remove('hv-working')
    cancelAnimationFrame(this.raf)
    document.removeEventListener('visibilitychange', this.visibility)
  }

  dismiss(): boolean {
    if (!this.paused) return false
    this.pause(false)
    return true
  }

  refresh(): void {
    if (!this.active) return
    const s = this.api.read()
    if (this.moon !== Boolean(s.moon)) {
      this.moon = Boolean(s.moon)
      this.root.classList.toggle('hv-moon',this.moon)
    }
    const helper = s.helper
    const interval = s.auto ? rules.intervals[helper] * 1000 : 0
    if (this.autoInterval !== interval) {
      this.countdown = this.autoInterval = interval
      this.timerText = ''
    }
    if (s.reduced !== this.reduced) {
      this.reduced = s.reduced
      this.root.classList.toggle('hv-still', s.reduced)
      this.dirty = true
    }
    this.updateOrder(s.order)
    if (this.board !== s.board) {
      this.board = s.board
      this.dirty = true
      this.markCells()
    }
    const ids = s.companions.length >= 2 ? s.companions.slice(0,4) : ['milk','mist']
    if (ids.join('/') !== this.buddies.join('/')) {
      this.buddies = ids
      this.root.classList.toggle('hv-many',ids.length > 2)
      this.peers.forEach((peer,i) => {
        const id = this.buddies[i]
        peer.hidden = !id
        if (!id) return
        peer.setAttribute('aria-label', '摸摸' + (bunny[id]?.name || '兔兔'))
        peer.innerHTML = img(id + '-peek') + img(id + '-happy')
      })
    }
    const stats = [Math.floor(s.tea), this.earned].join('/')
    if (this.lastStats !== stats) {
      this.lastStats = stats
      this.query('.hv-stock strong').textContent = num(s.tea)
      this.query('.hv-stock').setAttribute('aria-label', '茶叶 ' + Math.floor(s.tea))
      this.query('.hv-total b').textContent = num(this.earned)
    }
    const prices = [s.boost, helper, s.auto, s.tea >= rules.boostCosts[s.boost], s.tea >= rules.helperCosts[helper]].join(':')
    if (prices !== this.lastPrice) {
      this.lastPrice = prices
      const auto = this.query('.hv-switch')
      auto.setAttribute('aria-checked', String(Boolean(helper && s.auto)))
      auto.setAttribute('aria-label', helper ? '自动帮消' : '了解兔兔帮消')
      this.query('.hv-title strong').textContent = '×' + rules.multipliers[s.boost]
      this.updatePrice('boost',s.boost,s.tea)
      this.updatePrice('helper',helper,s.tea)
      this.timerText = ''
      this.setTimer()
    }
  }

  private updateOrder(next?: TeaOrder) {
    const before = this.order
    const note = this.query('.hv-order-note')
    if (!next) {
      this.order = undefined
      note.textContent = '收齐茶单上的棋子就会收到胡萝卜。茶单没有时限，随时可以回来。'
      if (before) this.tip(intro,0)
      return
    }
    const same = before?.guest === next.guest && before.dish === next.dish
    const order = this.query('.hv-order')
    if (!same) {
      this.query('.hv-guest').innerHTML = img(next.guest)
      this.query('.hv-progress span').innerHTML = img(next.target)
      this.query('.hv-dish').textContent = next.dish
      this.query('.hv-reward b').textContent = '+' + num(next.reward)
    } else if (before.count === next.count) return
    // Remember a snapshot even when an embedding mutates the same order in place.
    this.order = {...next}
    const done = next.count >= next.total
    const target = rules.tileNames[[...rules.tiles, rules.special].indexOf(next.target)] || '指定棋子'
    const progress = `${next.count}/${next.total}`
    order.classList.toggle('hv-delivered',done)
    order.style.setProperty('--done', Math.min(100, next.count / next.total * 100) + '%')
    this.query('.hv-progress b').textContent = done ? '已送达' : progress
    note.textContent = done
      ? `${next.name}收到茶点啦，${num(next.reward)} 根胡萝卜已放进篮子。`
      : `茶单「${next.dish}」没有时限。消除${target}（${progress}），攒齐就送 ${num(next.reward)} 根胡萝卜。`
    order.setAttribute('aria-label', next.name + '的茶单。' + note.textContent)
    if (same && before.count < next.total && done) {
      this.thankUntil = this.elapsed + 2400
      this.api.sound('gift')
      this.tip(`${next.name}的谢礼 · 胡萝卜 +${num(next.reward)}`,2400)
    } else if (same && next.count > before.count) {
      this.emphasize(this.query('.hv-progress'))
    }
  }

  private updatePrice(kind:Upgrade, level:number, tea:number) {
    const helper = kind === 'helper', el = this.query<HTMLButtonElement>('.hv-' + kind)
    const cost = (helper ? rules.helperCosts : rules.boostCosts)[level]
    const max = cost === undefined
    const value = (i: number) => helper ? rules.intervals[i] + '秒' : '×' + rules.multipliers[i]
    const info = el.querySelector<HTMLElement>('.hv-value')!
    info.textContent = helper && !level ? '每 ' + value(1) + ' 一次' : value(level) + (max ? '' : ' → ' + value(level+1))
    el.classList.toggle('hv-afford', !max && tea >= cost)
    el.classList.toggle('hv-max', max)
    el.disabled = max
    el.querySelector('.hv-price b')!.textContent = max ? '已满级' : num(cost)
    const title = helper ? (level ? '加快帮消' : '兔兔帮消') : '采茶倍率'
    el.querySelector('.hv-caption')!.textContent = title
    el.setAttribute('aria-label', title + ' ' + info.textContent + (max ? ' 已满级' : '，需要 ' + cost + ' 茶叶'))
  }

  private setTimer() {
    const msg = this.autoInterval ? `帮消 ${Math.ceil(this.countdown / 1000)} 秒`
      : this.api.read().helper ? '帮消已关' : '帮消未开启'
    if (this.timerText !== msg) {
      this.timerText = msg
      this.query('.hv-switch span').textContent = msg
    }
  }

  private pause(value: boolean) {
    if (this.paused === value) return
    this.paused = value
    this.press = null
    this.last = performance.now()
    this.query('.hv-curtain').hidden = !value
    this.query('.hv-surface').inert = value
    this.root.classList.toggle('hv-paused',value)
    for (const fx of this.query('.hv-fx').getAnimations({subtree:true})) {
      if (value) fx.pause()
      else fx.play()
    }
    if (this.active) this.query(value ? '[data-hv="resume"]' : '[data-hv="help"]').focus({preventScroll:true})
  }

  private visibility = () => {
    this.last = performance.now()
    this.press = null
  }

  private clicked = (e: MouseEvent) => {
    const target = e.target as Element
    if (!this.active) return
    const button = target.closest('button')
    if (!button) {
      if (target.classList.contains('hv-curtain')) this.pause(false)
      return
    }
    const key = button.dataset.hv
    if (this.paused && key !== 'resume') return
    if (button.hasAttribute('data-cell')) {
      // Real pointer clicks are consumed by down/release to allow dragging as well as tapping.
      if (e.detail === 0 && !this.action) this.pick(Number(button.dataset.cell))
      return
    }
    if (button.hasAttribute('data-peer')) {
      const index = Number(button.dataset.peer)
      this.api.sound('pet')
      this.bounce(index, true)
      this.heart(index)
      this.tip(['陪你慢慢采。','闻起来好香呀！','再采一篮吧！','我找到一片啦！'][index])
      return
    }
    switch (key) {
      case 'back':
        this.api.sound('tap')
        this.api.back()
        return
      case 'help': case 'resume':
        this.api.sound('tap')
        this.pause(key === 'help')
        return
      case 'hint':
        if (!this.action) {
          this.api.sound('tap')
          this.showHint()
          this.tip(this.hint?.[0] === this.hint?.[1] ? '点一下金茶壶' : '试着交换亮起的两枚棋子')
        }
        return
      case 'auto':
        if (!this.api.read().helper) {
          this.api.sound('tap')
          this.tip('在右下角请兔兔来帮忙吧')
          this.emphasize(this.query('.hv-helper'))
          return
        }
        this.api.sound('tap')
        this.api.toggle()
        this.refresh()
        this.tip(this.autoInterval ? '兔兔来帮忙啦' : '兔兔去歇一会儿')
        return
      case 'boost': case 'helper': {
        const s = this.api.read()
        const cost = key === 'boost' ? rules.boostCosts[s.boost] : rules.helperCosts[s.helper]
        if (cost === undefined) return
        if (Math.floor(s.tea) < cost) {
          this.api.sound('tap')
          this.tip(`再采 ${cost - Math.floor(s.tea)} 片茶叶就够啦`)
          this.emphasize(this.query('.hv-stock'))
          return
        }
        if (this.api.upgrade(key)) {
          this.refresh()
          this.emphasize(button)
          this.api.sound('buy')
          this.bounce(key === 'helper' ? 1 : 0, true)
          this.tip(key === 'boost' ? '每次都能采到更多茶叶啦！' : '兔兔准备好了！')
        }
      }
    }
  }

  private keydown = (e: KeyboardEvent) => {
    if (!this.active) return
    if (this.paused) {
      if (e.key === 'Tab') {
        e.preventDefault()
        this.query('[data-hv="resume"]').focus()
      }
      return
    }
    if (e.key === '?') {
      this.pause(true)
      e.preventDefault()
      return
    }
    const button = (e.target as Element).closest('button')
    if (!button || !button.hasAttribute('data-cell')) return
    const offset = ({ ArrowUp:-SIZE, ArrowDown:SIZE, ArrowLeft:-1, ArrowRight:1 } as Record<string,number>)[e.key]
    if (!offset) return
    e.preventDefault()
    const i = Number(button.dataset.cell), j = i + offset
    if (!adjacent(i,j)) return
    this.resetIdle()
    this.focusCell(j)
    this.cells[j].focus({ preventScroll:true })
    if (e.shiftKey && !this.action) this.perform([i,j], false)
  }

  private focusCell(i:number) {
    const current = this.grid.querySelector<HTMLElement>('[tabindex="0"]')
    if (current) current.tabIndex = -1
    this.cells[i].tabIndex = 0
  }

  private down = (e: PointerEvent) => {
    if (this.paused || !this.active || this.action || this.press || e.button !== 0) return
    const cell = Number((e.target as HTMLElement).dataset.cell)
    if (!Number.isInteger(cell)) return
    e.preventDefault()
    this.resetIdle()
    this.focusCell(cell)
    this.press = {pointer:e.pointerId, x:e.clientX, y:e.clientY, cell}
    this.grid.setPointerCapture(e.pointerId)
  }

  private drag = (e:PointerEvent) => {
    const p = this.press
    if (!p || p.pointer !== e.pointerId) return
    const dx = e.clientX - p.x, dy = e.clientY - p.y
    if (Math.max(Math.abs(dx),Math.abs(dy)) < this.grid.clientWidth / SIZE * .29) return
    const target = p.cell + (Math.abs(dx) > Math.abs(dy) ? Math.sign(dx) : Math.sign(dy) * SIZE)
    this.press = null
    if (adjacent(p.cell,target)) this.perform([p.cell,target],false)
    else this.select(-1)
  }

  private release = (e:PointerEvent) => {
    this.drag(e)
    if (this.press?.pointer === e.pointerId) {
      const cell = this.press.cell
      this.press = null
      this.pick(cell)
    }
  }

  private cancel = (e:PointerEvent) => {
    if (this.press?.pointer === e.pointerId) {
      this.press = null
      this.dirty = true
    }
  }

  private pick(i:number) {
    this.resetIdle()
    if (this.selected >= 0 && adjacent(this.selected, i)) this.perform([this.selected,i], false)
    else if (this.board[i] === POT) this.perform([i,i], false)
    else {
      this.select(i === this.selected ? -1 : i)
      this.api.sound('tap')
    }
  }

  private markCells() {
    for (const [i, cell] of this.cells.entries()) {
      const tile = this.board[i]
      if (cell.dataset.piece !== String(tile)) {
        cell.dataset.piece = String(tile)
        cell.setAttribute('aria-label', `第${row(i)+1}行第${col(i)+1}列，${rules.tileNames[tile]}`)
      }
      cell.setAttribute('aria-pressed', String(i === this.selected))
    }
  }

  private select(i:number) {
    if (this.selected !== -1) this.cells[this.selected].setAttribute('aria-pressed','false')
    this.selected = i
    if (i !== -1) this.cells[i].setAttribute('aria-pressed','true')
    this.dirty = true
  }

  private resetIdle() {
    this.idle = 0
    if (this.hint) {
      for (const i of this.hint) this.cells[i].removeAttribute('aria-description')
    }
    this.hint = null
    this.dirty = true
  }

  private suggestion(): Move {
    const target = this.order && this.order.count < this.order.total ? rules.tiles.indexOf(this.order.target) : -1
    const list = hints(this.board,target)
    return list[Math.floor(Math.random() * list.length)]
  }

  private showHint() {
    this.resetIdle()
    this.select(-1)
    this.hint = this.suggestion()
    for (const i of this.hint) this.cells[i].setAttribute('aria-description','建议选择')
  }

  private perform(move: Move, automatic: boolean) {
    const s = this.api.read()
    const before = s.board.slice()
    const turn = play(before, move, rules.multipliers[s.boost])
    this.select(-1)
    this.resetIdle()
    this.action = {before, turn, move, automatic, age:0, wave:-1}
    this.root.classList.add('hv-working')
    if (turn) {
      this.earned += turn.tea
      this.api.commit(turn, automatic)
      this.refresh()
      if (this.order && this.speech === intro) this.tip('',0)
    }
    if (automatic) {
      this.bounce(1, false)
      if (!this.order) this.tip('兔兔来帮忙啦')
    }
    this.api.sound(turn ? 'swap' : 'tap')
  }

  private react(action: Action, index: number) {
    const wave = action.turn!.waves[index]
    this.api.sound(wave.burst || wave.created.length ? 'pot' : index ? 'combo' : 'pop', index + 1)
    const caption = wave.burst ? '金茶壶' : wave.created.length ? '收获金茶壶'
      : index ? '连消' : action.automatic ? '兔兔帮消' : '采到茶叶'
    const chain = index && caption !== '连消' ? ' · ' + (index + 1) + ' 连消' : ''
    if (!this.order || (this.elapsed >= this.thankUntil && (wave.burst || wave.created.length || index))) {
      this.tip((caption === '连消' ? (index + 1) + ' ' : '') + caption + chain + '  +' + wave.tea, this.order ? 850 : 2600)
    }
    const lead = (index + Number(action.automatic)) % this.buddies.length
    this.buddies.forEach((_, i) => {
      if (i === lead || index || wave.burst) this.bounce(i, Boolean(index || wave.burst))
    })
    this.emphasize(this.query('.hv-stock'))
    this.harvestLeaf(wave)
  }

  private tip(message: string, time = 2600) {
    this.tipsUntil = time ? this.elapsed + time : 0
    const text = this.query('.hv-tip')
    const showOrder = Boolean(this.order && !time)
    text.hidden = showOrder
    this.query('.hv-order').hidden = !showOrder
    if (showOrder) {
      this.speech = ''
      return
    }
    if (this.speech === message) return
    this.speech = message
    text.textContent = message
    if (!this.reduced) text.animate([{opacity:.65,transform:'translateY(2px)'}, {opacity:1,transform:'translateY(0)'}], {duration:170})
  }

  private emphasize(el: HTMLElement) {
    if (this.reduced) return
    el.animate([{scale:'1'},{scale:'1.065',offset:.42},{scale:'1'}],{duration:280})
  }

  private bounce(i: number, happy: boolean) {
    const peer = this.peers[i]
    if (this.reduced) return
    peer.classList.toggle('hv-smile',happy)
    const animation = peer.animate([
      {translate:'0 0'}, {translate:'0 -13%',offset:.3}, {translate:'0 0',offset:.61},
      {translate:'0 -4%',offset:.77}, {translate:'0 0'},
    ], {duration:510,easing:'ease-out'})
    animation.onfinish = () => {
      if (!peer.getAnimations().length) peer.classList.remove('hv-smile')
    }
  }

  private removeEffects() {
    this.query('.hv-fx').replaceChildren()
    for (const peer of this.peers) {
      for (const a of peer.getAnimations()) a.cancel()
      peer.classList.remove('hv-smile')
    }
  }

  /** Short decorative effects run independently from turn resolution. */
  private fly(id: string, x: number, y: number, dx: number, dy: number) {
    const layer = this.query('.hv-fx')
    const icon = new Image()
    icon.src = asset(id)
    icon.style.left = x + 'px'
    icon.style.top = y + 'px'
    layer.append(icon)
    const motion = icon.animate([
      { transform:'translate(-50%,-50%) scale(.3)', opacity:0 },
      { transform:`translate(calc(-50% + ${dx*.1}px),calc(-50% + ${dy*.24}px)) scale(1.18) rotate(-20deg)`, opacity:1, offset:.34 },
      { opacity:1,offset:.76 },
      { transform:`translate(calc(-50% + ${dx}px),calc(-50% + ${dy}px)) scale(.72) rotate(18deg)`,opacity:0 },
    ],{duration:590, easing:'ease-in-out'})
    motion.onfinish = () => icon.remove()
  }

  private heart(index:number) {
    if (this.reduced) return
    const outer = this.root.getBoundingClientRect(), peer = this.peers[index].getBoundingClientRect()
    this.fly('heart',peer.x-outer.x+peer.width*.5,peer.y-outer.y+peer.height*.42,0,-peer.height*.72)
  }

  private harvestLeaf(wave:Wave) {
    if (this.reduced) return
    const outer = this.root.getBoundingClientRect(), grid = this.grid.getBoundingClientRect()
    const dest = this.query('.hv-stock img').getBoundingClientRect()
    const cell = wave.removed[Math.floor(wave.removed.length/2)]
    const x = grid.x + grid.width*(col(cell)+.5)/SIZE
    const y = grid.y + grid.height*(row(cell)+.5)/SIZE
    this.fly('leaf',x - outer.x,y - outer.y,dest.x + dest.width*.5 - x,dest.y + dest.height*.5 - y)
  }

  private resize = () => {
    if (!this.active) return
    const width = this.grid.getBoundingClientRect().width
    if (!width) return
    const size = Math.round(width * clamp(devicePixelRatio, 2, 3))
    if (this.canvas.width !== size) this.canvas.width = this.canvas.height = size
    this.paint()
  }

  private advance(action: Action, dt: number) {
    action.age += dt
    const {turn,age} = action
    const swap = action.move[0] === action.move[1] ? 0 : SWAP_MS
    const count = turn?.waves.length ?? 0
    if (turn) {
      // Actions have already been committed; only advance rendered effects here.
      const index = this.reduced ? count - 1 : Math.floor((age - swap) / WAVE_MS)
      if (index >= 0 && index !== action.wave) {
        action.wave = index
        if (index < count) this.react(action,index)
        else if (turn.shuffle) this.tip('换个排列，接着采茶')
      }
    }
    const duration = this.reduced ? 75 : turn ? swap + count * WAVE_MS + (turn.shuffle ? SHUFFLE_MS : 0) : 235
    if (age >= duration) {
      this.action = null
      this.root.classList.remove('hv-working')
      if (!turn) this.tip('换一对相邻的试试看')
      if (this.reduced && turn?.shuffle) this.tip('换个排列，接着采茶')
    }
    this.dirty = true
  }

  private tick = (now: number) => {
    if (!this.active) return
    this.raf = requestAnimationFrame(this.tick)
    const dt = clamp(now - this.last,0,100)
    this.last = now
    if (this.paused || document.hidden) return
    this.elapsed += dt
    if (this.tipsUntil && this.elapsed >= this.tipsUntil) {
      this.tip(this.board.includes(POT) ? '轻点金茶壶，消除周围一圈' : intro,0)
    }
    if (this.action) this.advance(this.action,dt)
    else if (!this.press) {
      this.idle += dt
      if (this.selected !== -1 && this.idle >= 8000) this.select(-1)
      if (this.selected === -1 && !this.hint && this.idle > 5200) this.showHint()
      if (this.hint && this.idle > 3600) this.resetIdle()
    }
    if (this.autoInterval) {
      this.countdown = Math.max(0,this.countdown - dt)
      if (!this.countdown && !this.action && !this.press && this.selected < 0 && this.idle >= 350) {
        this.countdown = this.autoInterval
        this.perform(this.suggestion(),true)
      }
      this.setTimer()
    }
    if (this.dirty || (!this.reduced && this.hint && this.elapsed - this.lastPaint >= 42)) this.paint()
  }

  // Drawing units are fractions of one square, independent of viewport and pixel density.
  private tile(tile: number, x: number, y: number, scale = 1) {
    const image = this.tiles[tile]
    if (!image?.naturalWidth) return
    const w = image.naturalWidth, h = image.naturalHeight
    const fit = .87 * scale / Math.max(w,h)
    this.ctx.drawImage(image, x+.5-w*fit/2, y+.5-h*fit/2, w*fit, h*fit)
  }

  private paint() {
    this.dirty = false
    this.lastPaint = this.elapsed
    const ctx = this.ctx
    const dim = this.canvas.width / SIZE
    if (!dim || !this.board.length) return
    ctx.setTransform(dim,0,0,dim,0,0)
    ctx.imageSmoothingQuality = 'high'
    ctx.clearRect(0,0,SIZE,SIZE)
    const a = this.action
    if (a && !this.reduced) {
      const [from,to] = a.move
      const swap = from === to ? 0 : SWAP_MS
      if (!a.turn || a.age < swap) {
        const t = a.turn ? easing(a.age/swap) : Math.sin(Math.PI * a.age / 235) * .65
        for (const [i,tile] of a.before.entries()) {
          if (i !== from && i !== to) this.tile(tile,col(i),row(i))
        }
        const dx = (col(to) - col(from)) * t, dy = (row(to) - row(from)) * t
        this.tile(a.before[to],col(to)-dx,row(to)-dy)
        this.tile(a.before[from],col(from)+dx,row(from)+dy,1 + Math.sin(Math.PI * t) * .12)
        return
      }
      const age = a.age - swap
      const index = Math.floor(age/WAVE_MS)
      const prev = index ? a.turn.waves[index-1].board : a.turn.swapped
      const wave = a.turn.waves[index]
      if (wave) this.waveFrame(wave,prev,age % WAVE_MS)
      else {
        const t = clamp((age - index*WAVE_MS)/SHUFFLE_MS,0,1)
        for (const [i,tile] of (t < .5 ? prev : this.board).entries()) this.tile(tile,col(i),row(i),Math.abs(t*2-1))
      }
      return
    }

    const hovered = this.press?.cell ?? -1
    const pulse = this.reduced ? 0 : .5 - .5 * Math.cos(this.elapsed*.007)
    for (const [i,tile] of this.board.entries()) {
      const x = col(i), y = row(i)
      const on = i === this.selected || i === hovered
      const suggest = this.hint?.includes(i)
      if (on || suggest || tile === POT) {
        ctx.fillStyle = on ? '#c5dd88' : suggest ? '#fff7b8' : '#ffcf6b69'
        ctx.strokeStyle = on ? '#6c8e3f' : suggest ? '#ce812f' : '#eca240'
        ctx.lineWidth = on ? .065 : .042
        ctx.beginPath()
        ctx.roundRect(x+.032,y+.032,.936,.936,.19)
        ctx.fill()
        ctx.stroke()
      }
      this.tile(tile,x,y,on ? 1.08 : suggest ? .9 + .1*pulse : 1)
    }
    if (this.hint && this.hint[0] !== this.hint[1]) {
      const [i,j] = this.hint
      ctx.save()
      ctx.translate((col(i)+col(j)+1)/2,(row(i)+row(j)+1)/2)
      if (col(i) === col(j)) ctx.rotate(Math.PI/2)
      const unit = .96 + .1*pulse
      ctx.scale(unit,unit)
      ctx.beginPath()
      ctx.moveTo(-.32,0)
      ctx.lineTo(.32,0)
      for (const dir of [-1,1]) {
        ctx.moveTo(dir*.17,-.135)
        ctx.lineTo(dir*.32,0)
        ctx.lineTo(dir*.17,.135)
      }
      ctx.lineCap = ctx.lineJoin = 'round'
      ctx.lineWidth = .17
      ctx.strokeStyle = '#78452b'
      ctx.stroke()
      ctx.lineWidth = .085
      ctx.strokeStyle = '#fffbe4'
      ctx.stroke()
      ctx.restore()
    }
  }

  private waveFrame(w: Wave, before: Board, age: number) {
    const ctx = this.ctx
    const pop = Math.min(1,age/POP_MS)
    const fall = Math.max(0,(age-POP_MS)/FALL_MS)
    let px = 0, py = 0
    for (const i of w.removed) {
      px += col(i) + .5
      py += row(i) + .5
    }
    px /= w.removed.length
    py /= w.removed.length
    if (age < POP_MS) {
      const z = 1 + Math.sin(pop*Math.PI)*.24 - pop ** 2
      for (const [i,tile] of before.entries()) {
        if (w.removed.includes(i)) {
          ctx.fillStyle = 'rgba(255,242,159,.8)'
          ctx.fillRect(col(i),row(i),1,1)
          this.tile(tile,col(i),row(i),z)
        } else this.tile(tile,col(i),row(i))
      }
    } else {
      for (const [i,tile] of w.board.entries()) {
        const f = w.falls.find(item => item.to === i)
        const start = f ? row(f.from) : row(i)
        const progress = fall < .81 ? (fall / .81)**2 : 1
        const rise = f && fall > .81 ? Math.sin(Math.PI*(fall-.81)/.19)*.065 : 0
        this.tile(tile,col(i),start + (row(i)-start)*progress - rise)
      }
    }
    const t = age / WAVE_MS
    ctx.save()
    if (w.burst) {
      ctx.globalAlpha = 1-t
      ctx.beginPath()
      ctx.arc(px,py,.5+t*1.9,0,2*Math.PI)
      ctx.strokeStyle = '#f7a830'
      ctx.lineWidth = .11
      ctx.stroke()
    }
    ctx.globalAlpha = 1-t
    for (const i of w.removed) {
      for (let k = 0; k < 5; k++) {
        const angle = (k + i*.319) * 2*Math.PI / 5
        const radius = .18 + Math.sqrt(t)*(.6+(k%2)*.22)
        const x = col(i)+.5 + Math.cos(angle)*radius, y = row(i)+.5 + Math.sin(angle)*radius + t*t*.28
        const size = .095 - .068*t
        ctx.fillStyle = ['#fffde7','#ef9760','#ffce39'][k%3]
        ctx.beginPath()
        ctx.ellipse(x,y,size,size*.62,angle+t*3,0,Math.PI*2)
        ctx.fill()
      }
    }
    ctx.translate(clamp(px,.9,SIZE-.9),clamp(py-.15,.96,SIZE-.15)-.62*t)
    ctx.globalAlpha = Math.min(1, (1-t)*4)
    ctx.font = '900 48px system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.scale(.01,.01)
    ctx.lineWidth = 9
    ctx.lineJoin = 'round'
    ctx.strokeStyle = '#714126'
    ctx.fillStyle = '#fffbd9'
    ctx.strokeText('+'+w.tea,0,0)
    ctx.fillText('+'+w.tea,0,0)
    ctx.restore()
  }
}
