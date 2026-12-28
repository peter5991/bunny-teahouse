import { asset } from './assets'
import { type Game, tasks, viewed, rate, layout, mission, chapter, guest, giftsCount, orderHelps, order } from './core/game'
import { stages, prop, combo, bunny, rules, type Combo } from './core/catalog'
import { currentLight } from './island'
import { worldHUD } from './navigation'

export const icons:Record<string,string>={
  cog:'<path d="M9 2l-.5 2.7-2.1 1.2L4 5 1.6 9l2 1.8v2.4l-2 1.8L4 19l2.4-.9 2.1 1.2L9 22h6l.5-2.7 2.1-1.2 2.4.9 2.4-4-2-1.8v-2.4l2-1.8L20 5l-2.4.9-2.1-1.2L15 2Z"/><circle cx="12" cy="12" r="3.6"/>',
  close:'<path d="m6 6 12 12M6 18 18 6"/>',
  go:'<path d="m9 5 7 7-7 7"/>',
  pin:'<path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.4"/>',
  back:'<path d="m15 5-7 7 7 7"/>',
  add:'<path d="M5 12h14M12 5v14"/>',
  minus:'<path d="M5 12h14"/>',
  hand:'<path d="M8 13V4a1.7 1.7 0 013.4 0v6-3a1.7 1.7 0 013.4 0v3-2a1.7 1.7 0 013.4 0v3a1.7 1.7 0 013.3 0v4c0 5-3 7-7 7h-2c-3 0-4-2-6-4l-3-5c-1-2 1-3 2.4-2Z"/>',
  ok:'<path d="m4 12 5 5 11-11"/>',
  up:'<path d="M12 20V4M5 11l7-7 7 7"/>',
  hide:'<path d="M4 9V5q0-1 1-1h4m6 0h4q1 0 1 1v4M4 15v4q0 1 1 1h4m6 0h4q1 0 1-1v-4"/><circle cx="12" cy="12" r="3"/>',
  lock:'<rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 1 1 8 0v3m-4 5v2"/>',
  question:'<path d="M7 8a5 5 0 1 1 8 4c-2 1-3 2-3 4m0 4v.1"/>',
  down:'<path d="M12 3v11m-5-4 5 5 5-5M4 17v3h16v-3"/>',
}
export const svg=(key:string)=>`<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">${icons[key]}</svg>`
export const img=(id:string,cls='')=>`<img class="${cls}" src="${asset(id)}" draggable="false" alt="">`
export const button=(action:string,label:string,cls='',attrs='')=>`<button type="button" data-do="${action}" class="${cls}" ${attrs}>${label}</button>`
export const num=(n:number)=>n>=1e8?(n/1e8).toFixed(1)+'亿':n>=1e5?(n/1e4).toFixed(1)+'万':Math.floor(n).toLocaleString('zh-CN')
export const decimal=(n:number)=>Number(n.toFixed(2)).toString()
export const cost=(kind:string,n:number)=>`<span class="price" data-value="${n}" data-kind="${kind}">${img(kind==='tea'?'leaf':'carrot')}${num(n)}</span>`
export const two=(n:number)=>String(n).padStart(2,'0')
export const counter=(resource:string,n:number)=>`<strong id="${resource}-now">${num(n)}</strong>`
export const tag=(text:string,yes=false)=>`<span class="tag${yes?' yes':''}">${text}</span>`
export const chip=(act:string,name:string,sel:boolean)=>button(act,name,'chip'+(sel?' sel':''),'aria-pressed="'+sel+'"')
export const storyTag=(c:Combo)=>`${img(c.from)}<b>＋</b>${img(c.to)}`
export function goal(s:Game) {
  if(s.visiting!==s.stage&&s.finished){
    const o=order(s)
    return o.count<o.total?{icon:o.target,text:'补送茶单 · '+o.dish,action:'harvest'}:
      {icon:'map',text:'云上旅程 · 回访庭院',action:'map'}
  }
  if(s.visiting!==s.stage)return {icon:'map',text:'回到进度 · '+chapter(s).name,action:'visit:'+s.stage}
  if(s.finished)return {icon:'night',text:'再赴满月茶会',action:'final'}
  if(orderHelps(s)){
    const o=order(s)
    return {icon:o.target,text:'去做茶单 · 胡萝卜 +'+o.reward,action:'harvest'}
  }
  const next=tasks(s).find(t=>!t.done)
  if(!next){
    const target=stages[s.stage]
    return {icon:'gift',text:target?'前往'+target.name:'赴约 · 满月大茶会',action:'chapter'}
  }
  const c=chapter(s)
  if(next.type==='combo'){
    const pair=combo[next.id]
    const missing=[pair.from,pair.to].find(id=>!s.owned[id])
    if(missing)return {icon:'shop',text:'添置'+prop[missing].name,action:'shop:new'}
    const item=[pair.from,pair.to].find(id=>!layout(s)[id])
    if(item)return {icon: item,text:'摆出'+prop[item].name,action:'item:'+item}
    const text=pair.id==='read'?'把黄软垫拖到小茶桌旁':'把两件家具靠近 · '+pair.name
    return {icon:'map',text,action:'pair:'+pair.id}
  }
  if(next.type==='shop') {
    const id=c.props.find(id=>!s.owned[id])!
    return {icon:id,text:'添置'+prop[id].name,action:'shop:new'}
  }
  const options:Record<string,[string,string]>={
    feed:['slice','friends'],brush:['brush','friends'],gift:['gift','friends'],
    upgrade:['shop','shop:owned'],photos:['camera','snap'],boost:['basket','harvest'],helper:['mist-peek','harvest'],
  }
  const [icon,action]=options[next.id]
  return {icon,text:c.label+(c.count>1?' · '+mission(s)+'/'+c.count:''),action}
}
export function mainHUD(s:Game) {
  const stage=viewed(s), v=guest(s)
  const cash=(id:string,icon:string,name:string,n:number)=>button('resource:'+id,
    img(icon)+counter(id,n)+'<i>'+svg('add')+'</i>','wallet','aria-label="'+name+'"')
  const dock=(id:string,icon:string,name:string,dot=false)=>button(id,img(icon)+'<span>'+name+'</span>'+(dot?'<i class="dot"></i>':''),'dock-action')
  return `<div class="hud-all">
   <header class="hud-top">
    ${cash('carrot','carrot','胡萝卜',s.carrot)}
    ${cash('tea','leaf','茶叶',s.tea)}
    ${button('settings',svg('cog'),'disc gear','aria-label="设置"')}
   </header>
   ${button('chapter','<b>'+two(s.visiting)+'</b><span>'+stage.name+'</span>'+svg('go'),'plaque','aria-label="章节 · '+stage.name+'"')}
   <div class="weather-line">
    ${button('weather',img(currentLight(s)==='moon'?'night':'sun'),'disc light','aria-label="昼夜与天气"')}
    ${button('clean',svg('hide'),'disc quiet','aria-label="隐藏界面"')}
   </div>
   <div id="drag-tip" hidden></div>
   ${worldHUD(s)}
   <section id="goal"></section>
   <div class="hud-bottom">
    <nav id="dock" aria-label="茶屋菜单">
      ${dock('shop:new','shop','布置')}
      ${dock('friends','milk-peek','兔兔')}
      ${button('harvest','<i>'+img('basket')+'</i><span>采茶</span>','harvest-button')}
      ${dock('journal:plays','book','手账',!!v&&!s.letters.includes(v.id))}
      ${dock('snap','camera','拍照')}
    </nav>
   </div>
  </div>
  <div class="arrival-name" aria-hidden="true">${img('compass')}云上茶岛</div>
  ${button('clean',svg('back')+' 显示界面','restore-ui')}`
}
export function goalHUD(s:Game,story?:Combo) {
  const g=goal(s)
  const list=tasks(s)
  const done=list.filter(t=>t.done).length
  const ready=s.visiting===s.stage&&done===list.length&&!orderHelps(s)
  const subtitle=s.visiting===s.stage&&!s.finished&&!orderHelps(s)?done+' / '+list.length:''
  if(story&&s.settings.hints)return button('snap',img('camera')+'<span>'+story.title+' · 拍一张</span>'+svg('go'),'quest scene-quest')
  if(!s.settings.hints&&!ready)return ''
  return button(g.action,img(g.icon)+'<span>'+g.text+'</span>'+(subtitle?'<small>'+subtitle+'</small>':'')+svg('go'),'quest'+(ready?' ready':''))
}
export function details(s:Game,id:string) {
  if(id==='carrot')return `<div class="hero-info">${img('carrot')}
    <h3>${num(s.carrot)} 根胡萝卜</h3><p>每秒长出 ${decimal(rate(s))} 根。买家具、精修家具或发现新组合，都能让胡萝卜长得更快。</p>
    <p>离开茶屋也会生长，每次最多收取 8 小时。</p></div>
    ${button('shop:owned','去精修家具','primary')}`
  return `<div class="hero-info">${img('leaf')}<h3>${num(s.tea)} 片茶叶</h3>
    <p>采茶时每消掉一枚棋子至少获得 1 片，连消还有额外奖励。现在的倍率为 ×${rules.multipliers[s.boost]}。</p>
    <p>每分钟也会自然收获 1 片。茶叶可以换点心、升级采茶能力和购买限定小物。</p>
    </div>${button('harvest','去采茶','primary')}`
}
export function summary(s:Game) {
  return `<div class="facts">
    <span>${img('carrot')}${decimal(rate(s))}/秒</span>
    <span>${img('gift')}${giftsCount(s)}/${Object.keys(bunny).length}</span>
    <span>${img('leaf')}累计采茶 ${num(s.counter.totalTea)}</span>
  </div>`
}


