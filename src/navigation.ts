import { button, img, svg, two } from './ui'
import { plots } from './core/land'
import { circuit } from './core/tour'
import { WORLD_HEIGHT, WORLD_WIDTH } from './core/camera'
import { bunny, stages } from './core/catalog'
import type { Game } from './core/game'
import { currentLight, type Island } from './island'

const shortcuts=['茶屋','竹泉','樱林','观星台','温泉','小灶','书阁','邮局','祭典','茶会']

let introduced=false
export function worldHUD(s:Game){
  const hint=s.settings.hints&&!introduced&&!s.settings.reduced
  const miniature='mini-world-'+({day:'meadow',moon:'moon',sunset:'dusk'}[currentLight(s)])
  introduced=true
  const pins=plots.map(a=>{
    const x=a.center.x/WORLD_WIDTH*100,y=a.center.y/WORLD_HEIGHT*100
    const fullName=stages[a.id-1].name,stamped=s.stamps.includes(a.id)
    const active=s.visiting===a.id,open=a.id<=s.stage
    const icon=stamped?svg('ok'):open?two(a.id):svg('pin')
    const mode=active?' here':open?' open':''
    return button('roam:'+a.id,`<i>${icon}</i><span>${shortcuts[a.id-1]}</span><b>${fullName}</b>`,
      'map-pin'+mode+(stamped?' stamped':''),
      `style="left:${x}%;top:${y}%" aria-label="${fullName}，${open?'已开放':'可游览'}，${stamped?'已集章':'未集章'}"`)
  }).join('')
  return `<div class="explore">
    <div class="travel-tools">
      ${button('overview',img('compass')+'<span>全岛</span>','travel-button','aria-label="查看全岛"')}
      ${button('atlas',img('crane')+'<span>集章</span>','travel-button','aria-label="云游集章册"')}
    </div>
    <div class="zoom-tools">
      ${button('home',img('home'),'disc go-home','aria-label="回到茶屋" title="回到茶屋"')}
      <div class="zoom-switch">
        ${button('zoom:in',svg('add'),'zoom-in','aria-label="放大"')}
        ${button('zoom:out',svg('minus'),'zoom-out','aria-label="缩小"')}
      </div>
    </div>
    <div class="mini-holder">
      ${button('overview',`<span class="mini-zone">${img(miniature,'mini-bg')}<i id="frame-box"></i></span>`,'mini-map','aria-label="打开全景地图" title="拖动小地图移镜头，轻点看全岛"')}
      <span class="mini-caption">${svg('hand')}拖动逛岛 · 滚轮缩放</span>
    </div>
    <div id="where" hidden></div>
    <div id="tour-strip" hidden>
      ${button('skipTour:prev',svg('back'),'tour-step','aria-label="上一站"')}
      <span id="tour-station"></span>
      ${button('skipTour:next',svg('go'),'tour-step','aria-label="下一站"')}
      ${button('endTour',svg('close')+'停在这里','tour-end')}
    </div>
    <div id="route-tip" hidden></div>
    ${hint?`<div class="journey-hint">${svg('hand')}拖空地逛岛 · 双指缩放 · 轻点草地唤兔兔</div>`:''}
    <div class="vista" hidden>
      <div class="vista-title">${img('compass')}<span>云上茶岛<small>十处都可游览 · 绿牌可布置</small></span></div>
      <div class="pin-field">${pins}</div>
      <div class="vista-bottom">
        ${button('tour',img('compass')+'环岛游','quest')}
        ${button('atlas',img('crane')+'集章册 '+s.stamps.length+'/10','quest')}
        ${button('panorama',img('camera')+'拍全岛','quest')}
        ${button('returnView',svg('back')+'返回','quest')}
      </div>
    </div>
  </div>`
}
let state=''
export function syncWorld(hud:HTMLElement,island:Island,s:Game,force=false) {
  const c=island.camera
  hud.classList.toggle('arriving',island.arriving)
  hud.classList.toggle('distant',island.distant)
  const full=island.full
  const n=island.location
  const sight=stages[n-1]
  const ready=full&&!c.moving
  const touring=!!island.tour
  const tag=[full,ready,n,s.visiting,s.stage,s.stamps.length,island.traveler,island.following,touring].join('/')
  if(force||tag!==state){
    state=tag
    hud.classList.toggle('overview',full)
    hud.classList.toggle('touring',touring)
    hud.querySelector<HTMLElement>('#tour-strip')!.hidden=!touring
    if(touring){
      const num=circuit.findIndex(id=>id===n)+1
      hud.querySelector<HTMLElement>('#tour-station')!.innerHTML=`<small>环岛游　${two(num)} / 10</small>${sight.name}`
    }
    hud.querySelector<HTMLElement>('.vista')!.hidden=!ready
    const where=hud.querySelector<HTMLElement>('#where')!
    const away=n!==s.visiting
    const walk=hud.querySelector<HTMLElement>('#route-tip')!
    const id=island.traveler
    walk.hidden=full||!id||s.settings.reduced
    if(id){
      walk.innerHTML=button(island.following?'release':'follow',img(id+'-peek')+(island.following?'停止跟随':'跟着'+bunny[id].name+'走')+svg('go'),'quest')
    }
    where.hidden=full||!away
    hud.classList.toggle('away',away&&!full)
    if(away&&!full){
      const open=n<=s.stage,got=s.stamps.includes(n)
      const description=open?'前往布置':got?'读明信片':'寻找印章'
      const action=open?'visit:':got?'spot:':'roam:'
      where.innerHTML=button(action+n,img('stamp'+n)+'<span>'+sight.name+'</span><small>'+description+'</small>'+svg('go'),'quest sight')
    }
  }
  if(full)return
  hud.querySelector<HTMLButtonElement>('.zoom-in')!.disabled=c.zoom>=c.maxZoom-.001
  hud.querySelector<HTMLButtonElement>('.zoom-out')!.disabled=c.zoom<=c.minZoom+.001
}
export function connectMiniMap(hud:HTMLElement,island:Island) {
  const c=island.camera
  const button=hud.querySelector<HTMLButtonElement>('.mini-map')!
  const rect=hud.querySelector<HTMLElement>('#frame-box')!
  const miniature=hud.querySelector<HTMLElement>('.mini-zone')!
  island.onCameraChange=()=>{
    if(island.full||island.tour)return
    const w=Math.min(1,c.width/c.zoom/WORLD_WIDTH),h=Math.min(1,c.height/c.zoom/WORLD_HEIGHT)
    rect.style.cssText=`left:${(c.x/WORLD_WIDTH-w/2)*100}%;top:${(c.y/WORLD_HEIGHT-h/2)*100}%;width:${w*100}%;height:${h*100}%;`
  }
  island.onCameraChange()
  let pressed:{id:number,x:number,y:number,dx:number,dy:number,w:number,h:number}|undefined
  let dragged=false
  button.addEventListener('pointerdown',e=>{
    if(pressed||e.button!==0)return
    const {width,height,left,top}=miniature.getBoundingClientRect()
    const frame=rect.getBoundingClientRect()
    const within=e.clientX>frame.left&&e.clientX<frame.right&&e.clientY>frame.top&&e.clientY<frame.bottom
    const dx=within?c.x-e.clientX*WORLD_WIDTH/width:-left*WORLD_WIDTH/width
    const dy=within?c.y-e.clientY*WORLD_HEIGHT/height:-top*WORLD_HEIGHT/height
    pressed={id:e.pointerId,x:e.clientX,y:e.clientY,dx,dy,w:width,h:height}
    dragged=false
    button.setPointerCapture(e.pointerId)
  })
  button.addEventListener('pointermove',e=>{
    if(pressed?.id!==e.pointerId)return
    if(!dragged&&Math.hypot(e.clientX-pressed.x,e.clientY-pressed.y)<4)return
    dragged=true
    island.panTo({x:e.clientX*WORLD_WIDTH/pressed.w+pressed.dx,y:e.clientY*WORLD_HEIGHT/pressed.h+pressed.dy})
  })
  const release=(e:PointerEvent)=>{if(pressed?.id===e.pointerId)pressed=undefined}
  button.addEventListener('pointerup',release)
  button.addEventListener('pointercancel',release)
  button.addEventListener('lostpointercapture',release)
  button.addEventListener('click',e=>{
    if(dragged&&e.detail)e.stopPropagation()
    dragged=false
  })
}

