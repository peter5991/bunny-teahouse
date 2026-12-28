import { chapter, complete, delivered, FEED_PRICE, guest, layout, MAX_PROP, order, rate, reunionReady, tasks, upgradeCost, viewed, visitors, type Game, type settle } from './core/game'
import { currentLight } from './island'
import { atlas } from './atlas'
import { invitation, saveMessage } from './invitation'
import { bunnies, bunny, combo, combos, gifts, gift, prop, props, stages, type Combo, type Prop } from './core/catalog'
import { button as btn, chip, cost, decimal, details, img, storyTag, summary, svg, tag, two } from './ui'
import { dateText, PHOTO_LIMIT, preImport, type Album } from './persistence'
import { pairs } from './core/layout'
import { poses } from './reunion'
const badges=['初识','熟悉','亲近','常客','知己','挚友']
const level=(p:number)=>Math.min(badges.length-1,p>=30?3+Math.floor((p-30)/30):Math.floor(p/10))
const esc=(s:string)=>s.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const note=(s:string)=>`<p class="tip">${s}</p>`
const label=(s:string)=>`<h3 class="label">${s}</h3>`
const art=(id:string)=>`<div class="art">${img(id)}</div>`
const tabs=(prefix:string,items:string[][],active:string)=>`<nav class="chips">${items.map(([k,n])=>chip(prefix+':'+k,n,k===active)).join('')}</nav>`
const thumb=(id:string,name:string,sub:string)=>`${art(id)}<span class="info"><b>${name}</b><small>${sub}</small></span>`
const energy=(points:number)=>`<span class="friend-level">${img('heart')}${badges[level(points)]} · ${points}</span>`
const list=(html:string)=>`<div class="rows">${html}</div>`
const hint=(txt:string)=>`<div class="empty">${img('milk')}<p>${txt}</p></div>`
const action=(id:string,txt:string)=>btn(id,txt,'primary')
function orderCard(s:Game,stage=s.visiting){
  const o=order(s,stage),done=o.count>=o.total
  return btn(stage!==s.visiting?'visit:'+stage:'harvest',
    thumb(o.target,o.dish,'茶单 · '+o.name+'　'+o.count+' / '+o.total)+
    (done?tag('已送达',true):cost('carrot',o.reward))+svg('go'),'tea-order row')
}
function funds(s:Game){
  return `<div class="funds"><span class="live-carrot">${cost('carrot',s.carrot)}</span> <span class="live-tea">${cost('tea',s.tea)}</span></div>`
}
function shopRow(s:Game,p:Prop) {
  const n=s.owned[p.id], placed=!!layout(s)[p.id]
  const open='item:'+p.id
  const kind=p.currency
  const text=n? 'Lv.'+n+' · 每秒 +'+decimal(n*p.rate):'每秒 +'+decimal(p.rate)
  const info=thumb(p.id,p.name,text+ ' '+ img('carrot','icon-tiny'))
  const cta=!n?btn('buy:'+p.id,cost(kind,p.cost),'mini money','aria-label="购买'+p.name+'"'):
    placed?btn(open,'已摆放','mini soft'):btn('place:'+p.id,'摆出','mini')
  return `<div class="shop-row">${btn(open,info,'row flex')}${cta}</div>`
}
function shop(s:Game,mode:string){
  const items=props.filter(p=>mode==='owned'?s.owned[p.id]:mode==='tea'?p.currency==='tea'&&p.stage<=s.stage:
    p.stage===s.visiting&&p.currency!=='tea')
  return `${tabs('shop',[['new','本章家具'],['owned','已拥有'],['tea','茶叶小铺']],mode)}
  <div class="split">${funds(s)}<span>每秒 +${decimal(rate(s))}</span></div>
  ${items.length?list(items.map(p=>shopRow(s,p)).join('')):hint('到达竹泉庭院后，来挑选茶叶限定小物吧。')}
  ${mode==='new'?orderCard(s):''}
  ${note('点家具查看组合和精修选项。买下就会持续产出，收进仓库也一样。')}
  ${btn('journal:plays','查看小剧场组合 '+svg('go'),'row-link')}`
}
function itemPanel(s:Game,id:string) {
  const p=prop[id],n=s.owned[id]
  const related=combos.filter(c=>(c.to===id||c.from===id)&&c.stage<=s.stage)
  const att=!!layout(s)[id]
  return `${funds(s)}
    <div class="hero-info">${img(id)}
    <h3>${p.name} ${n?tag('Lv.'+n):''}</h3>
    <p>每秒产出 ${decimal(p.rate*(n||1))} 根胡萝卜</p></div>
    ${n?`<div class="buttons">
    ${btn(att?'stow:'+id:'place:'+id,att?'收起':'摆出','secondary')}
    ${n<MAX_PROP?btn('improve:'+id,'精修 '+cost('carrot',upgradeCost(s,id)),'primary money') : tag('已满级',true)}
    </div>${n<MAX_PROP?note('精修后每秒多收 '+decimal(p.rate)+' 根胡萝卜'):''}`:
      btn('buy:'+id,'添置 '+cost(p.currency,p.cost),'primary money')}
    ${related.length?label('相性组合')+list(related.map(c=>pairRow(s,c)).join('')):note(att?'在院子里拖动它，就可以换个位置。':'摆在喜欢的位置，看看谁会过来。')}`
}
function pairRow(s:Game,c:Combo) {
  const found=s.found.includes(c.id)
  const active=pairs(layout(s)).some(p=>p.id===c.id)
  return btn('pair:'+c.id,thumb(found?c.pose:c.to,c.name,prop[c.from].name+' ＋ '+prop[c.to].name)+
    tag(active?'已布置':found?'已发现':'未发现',found)+svg('go'),'row')
}
function pairPanel(s:Game,c:Combo) {
  const known=s.found.includes(c.id)
  const active=pairs(layout(s)).some(p=>p.id===c.id)
  const missing=[c.from,c.to].find(k=>!s.owned[k])
  const canDrag=layout(s)[c.to]&&layout(s)[c.from]
  return `<div class="hero-info">
   ${known?img(c.pose,'wide'):'<div class="recipe">'+storyTag(c)+'</div>'}
   <h3>${known?c.title:bunny[c.bunny].name+'的小剧场'}</h3>
   <p>${known?c.story:'把这两件家具拖近，看到爱心后松手，'+bunny[c.bunny].name+'就会过来。'}</p></div>
   ${list([c.from,c.to].map(k=>shopRow(s,prop[k])).join(''))}
   ${note(known?'发现奖励已领取 · 胡萝卜每秒 +0.24':'首次发现奖励 6 片茶叶和每秒 0.24 根胡萝卜。')}
   ${missing?btn('item:'+missing,'去添置'+prop[missing].name,'primary'):active?action('play:'+c.id,'再看一次') :
    `<div class="buttons">${canDrag?btn('guide:'+c.id,'自己拖一拖','secondary'):''}${btn('arrange:'+c.id,'一起摆好','primary')}</div>`}`
}
function friends(s:Game){
  const v=guest(s)
  return `${list(bunnies.map(b=>{
    const a=s.bonds[b.id]
    if(s.stage<b.stage)return `<div class="row ghost">${thumb(b.id,b.title,stages[b.stage-1].name+' 来访')}${svg('lock')}</div>`
    return btn('friend:'+b.id,thumb(b.id,b.name+' '+tag(b.title),energy(a.points))+(a.gifted?img(b.gift,'gift-small'):'')+svg('go'),'row')
  }).join(''))}
  ${v?label('今日来客')+list(btn('letter:'+v.id,thumb(v.id,v.name,s.letters.includes(v.id)?'重读小信':'带来了一封信')+img('letter','gift-small')+svg('go'),'row')):''}
  ${note('点院子里的兔兔，或从这里选择，和它们玩一会儿。')}`
}
function friend(s:Game,id:string) {
  const b=bunny[id],a=s.bonds[id],g=gift[b.gift]
  const percent=Math.min(a.points/g.points*100,100)
  return `<div class="friend-intro">${img(b.id)}<div><small>${b.title} · ${b.mood}</small>
    <h3>${b.name}</h3>${energy(a.points)}</div></div>
    <p>${b.bio}</p>
    <div class="progress"><i style="width:${percent}%"></i></div>
    <div class="split"><span>${a.gifted?'已收到 '+g.name:'常客回礼 · '+a.points+' / '+g.points}</span>${a.gifted?img(g.id,'gift-small'):img('gift','gift-small')}</div>
    <div class="care-actions">
    ${btn('care:pet:'+id,img(id+'-happy')+'摸头<small data-wait="pet">好感 +2</small>','care')}
    ${btn('care:brush:'+id,img('brush')+'刷毛<small data-wait="brush">好感 +5</small>','care')}
    ${btn('care:feed:'+id,img('carrot')+'喂点心<small>'+cost('tea',FEED_PRICE)+' · +10</small>','care feed')}
    </div>
    ${note('摸头和刷毛每隔 25 秒各能增加一次好感。')}
    <div class="buttons">${btn('follow:'+id,'找找'+b.name,'secondary')}${btn('callBunny:'+id,'叫来这里','secondary')}</div>
    <div class="split">${funds(s)}${btn('harvest','去采茶 '+svg('go'),'row-link')}</div>`
}
function journal(s:Game,mode:string,album:Album){
  let html=''
  if(mode==='plays'){
    html=label('已发现 '+s.found.length+' / '+combos.length)+list(combos.filter(c=>c.stage<=s.stage).map(c=>pairRow(s,c)).join(''))
    if(s.stage<stages.length)html+=note('新庭院里还会有更多小剧场。')
  }else if(mode==='gifts'){
    html=label('常客回礼')+list(gifts.map(g=>{
      const a=s.bonds[g.bunny],b=bunny[g.bunny]
      return btn(a.gifted?'gift:'+g.id:s.stage>=b.stage?'friend:'+b.id:'map',
        thumb(g.id,g.name,b.name+' · '+(a.gifted?'已收到':a.points+' / '+g.points+' 好感'))+svg(a.gifted?'go':'lock'),'row'+(a.gifted?'':' ghost'))
    }).join(''))
  }else if(mode==='letters'){
    html=btn(reunionReady(s)?'portrait':'map',thumb(reunionReady(s)?'camera':'letter',reunionReady(s)?'云海合影':'收齐来信，解锁云海合影',
      '来信 '+s.letters.length+' / '+visitors.length+'　茶单 '+delivered(s)+' / '+stages.length)+svg('go'),'tea-order row')+list(visitors.map(v=>
      btn(v.stage>s.stage?'map':'letter:'+v.id,thumb(v.id,v.name,stages[v.stage-1].name)+
        (v.stage>s.stage?svg('lock'):s.letters.includes(v.id)?svg('go'):tag('新信',true)),'row'+(v.stage>s.stage?' ghost':''))
    ).join(''))
  }else if(mode==='photos'){
    html=`<div class="split"><b>拍立得 · ${album.list.length} / ${PHOTO_LIMIT}</b>${btn('snap',img('camera')+'拍照','mini')}</div>`+
     (album.list.length?`<div class="photos">${album.list.map(p=>btn('photo:'+esc(p.id),'<img alt="'+esc(p.title)+'" src="'+p.data+'">','polaroid')).join('')}</div>`:hint('轻点相机，把喜欢的瞬间夹进手账。'))
  }
  return tabs('journal',[['plays','小剧场'],['gifts','回礼'],['letters','来信'],['photos','相册']],mode)+html
}
function chapters(s:Game) {
  const c=viewed(s),next=stages[c.id]
  const back=s.visiting!==s.stage
  const heading=`<div class="chapter-info">
   ${img(c.id===1?'home':c.props[0])}<span><small>第 ${two(c.id)} 章${back?' · 回访':''}</small><h3>${c.name}</h3></span>
   ${btn('map',img('map')+'旅程','mini soft')}</div>`
  if(back)return heading+'<p>'+c.end+'</p>'+
    list(c.combos.map(id=>pairRow(s,combo[id])).join(''))+orderCard(s)+
    action('visit:'+s.stage,'返回'+chapter(s).name)+summary(s)
  const listItems=tasks(s).map(t=>{
    const target=t.type==='combo'?'pair:'+t.id:t.type==='shop'?'shop:new':
      ['helper','boost'].includes(t.id)?'harvest':t.id==='photos'?'snap':t.id==='upgrade'?'shop:owned':'friends'
    return btn(target,'<i>'+(t.done?svg('ok'):'')+'</i><span>'+t.name+'</span>'+svg('go'),'task'+(t.done?' done':''))
  }).join('')
  let bottom=''
  if(s.finished)bottom=action('final','重温满月茶会')
  else if(complete(s))bottom=`<p class="tip">${c.end}</p>${next?btn('advance','开启'+next.name+' '+cost('carrot',next.cost),'primary money'):action('advance','参加满月茶会')}`
  else bottom=note(next?'完成心愿，再用 '+next.cost+' 根胡萝卜开启'+next.name+'。':'完成最后的心愿，参加满月茶会。')
  return `${heading}<p>${c.intro}</p>${list(listItems)}${bottom}${orderCard(s)}${summary(s)}`
}
function journey(s:Game) {
  return `<div class="buttons">${btn('overview',img('compass','icon-tiny')+'全岛','secondary')}${btn('atlas','集章册 '+s.stamps.length+'/10','secondary')}</div>
    ${note('十处庭院都可以先去游览。每章开放一块新场地，摆好的家具会一直留在那里。')}
    ${list(stages.map(c=>{
      const locked=c.id>s.stage
      const icon=locked?'pin':c.id<s.stage||s.finished?'ok':'go'
      const o=order(s,c.id)
      const status=c.id===s.visiting?'正在经营':locked?'先去看风景':c.id===s.stage&&!s.finished?'进行中':'回访'
      const tea=locked?'':o.count===o.total?' · 茶单已送达':' · 茶单 '+o.count+'/'+o.total
      return btn((locked?'roam:':'visit:')+c.id,'<b class="order">'+two(c.id)+'</b>'+thumb('stamp'+c.id,c.name,
        status+tea)+svg(icon),'row')
    }).join(''))}`
}
function settings(s:Game){
  const pref=s.settings
  const toggle=(key:'muted'|'reduced'|'hints',name:string)=>btn('toggle:'+key,name+'<i class="switch"></i>','row switcher','role="switch" aria-checked="'+pref[key]+'"')
  return `${list(toggle('muted','静音')+toggle('reduced','低动效')+toggle('hints','庭院心愿提示')+
    btn('weather','昼夜与天气'+svg('go'),'row switcher')+btn('help','玩法小笺'+svg('go'),'row switcher')+
    btn('invite',img('letter')+'邀请朋友试玩'+svg('go'),'row invite-row'))}
    ${summary(s)}
    <div class="local-state"><strong id="save-status">${saveMessage(s.lastSavedAt,false)}</strong>
      <small>自动存档 · 换设备前请先导出进度</small></div>
    <div class="buttons">${btn('save','保存进度','secondary')}${btn('transfer','迁移进度','secondary')}</div>`
}
function transfer(s:Game) {
  const previous=typeof window!=='undefined'&&preImport()
  return `<div class="hero-info">${img('book')}
    <h3>把茶屋带去新地方</h3>
    <p>第 ${two(s.stage)} 章 · ${chapter(s).name}<br>小剧场 ${s.found.length} 个　来信 ${s.letters.length} 封</p>
  </div>
  <p>在这里导出进度文件，换个浏览器或设备后，打开「设置 → 迁移进度」读入文件，就能接着经营。</p>
    ${note('日常进度会自动保存在这个浏览器。清理网站数据或关闭无痕窗口可能丢失进度。<br>进度文件不含照片。喜欢的照片请在手账中另存。')}
  <div class="buttons">${btn('import','选择文件','secondary')}${btn('export',svg('down')+'导出进度','primary')}</div>
  ${previous?btn('undoImport','查看上次导入前的进度 '+svg('go'),'row-link'):''}`
}
function confirmTransfer(s:Game,t:Game) {
  const line=(g:Game)=>'第 '+two(g.stage)+' 章 · '+chapter(g).name+(g.finished?' · 已通关':'')+
    (g.visiting!==g.stage?'<br>正在回访 · '+viewed(g).name:'')
  return `${label('当前进度')}<p>${line(s)}</p>
    ${label('即将读入')}<p>${line(t)}<br>${dateText(t.lastSavedAt)} · 小剧场 ${t.found.length} 个 · 来信 ${t.letters.length} 封</p>
    <div class="prizes">${cost('carrot',t.carrot)} ${cost('tea',t.tea)}</div>
    ${note('确认后会替换当前进度。系统只保留最近一次导入前的备份。本机相册、静音和低动效设置会保留。')}
    <div class="buttons">${btn('prev','取消','secondary')}${btn('confirmImport','替换进度','primary')}</div>`
}
function weather(s:Game) {
  const p=s.settings, light=currentLight(s)
  return `<div class="sky-card ${light}">${img('mini-world-'+({day:'meadow',moon:'moon',sunset:'dusk'}[light]))}</div>
  ${label('光线')}${tabs('light',[['day','暖阳'],['sunset','暮色'],['moon','月夜'],['auto','随时间']],p.light)}
  ${label('天气')}${tabs('weatherMode',[['breeze','微风'],['petals','落花'],['rain','小雨'],['snow','初雪']],p.weather)}
  ${note('光线与天气不影响收入。选择随时间，会跟着设备的本地时间变化。')}
  ${action('close','回到院子')}`
}
function photo(album:Album,id:string) {
  const p=album.list.find(p=>p.id===id)
  if(!p)return hint('找不到这张照片。')
  return `<figure class="${p.title==='云游纪念照'||p.title==='云上全景'?'wide-pic':''}"><img src="${p.data}" alt="${esc(p.title)}"></figure>
    ${album.transient.has(p.id)?note('本机相册写入失败。这张照片只保留到关闭页面，请点「保存图片」另存。'):''}
    <div class="split"><small>${esc(p.title)} · ${dateText(p.time)}</small>${btn('remove:'+id,'移出相册','row-link')}</div>
    <div class="buttons">${btn('journal:photos','查看相册','secondary')}${btn('download:'+id,svg('down')+'保存图片','primary')}</div>`
}
function letter(s:Game,id:string) {
  const v=visitors.find(v=>v.id===id)!
  return `<div class="postcard">${img(id)}<small>${stages[v.stage-1].name} · 第 ${two(v.stage-1)} 封</small>
    <h3>给茶屋的你</h3><p>${v.letter}</p><strong>—— ${v.name}</strong></div>
    ${orderCard(s,v.stage)}
    ${s.letters.includes(id)?btn('visit:'+v.stage,'去'+stages[v.stage-1].name,'primary'):btn('keep:'+id,'收好来信 '+cost('tea',12),'primary')}`
}
export function panel(s:Game,path:string,album:Album,offline:ReturnType<typeof settle>,incoming?:Game) {
  const [type,id]=path.split(':')
  switch(type) {
    case 'excursion':
    case 'atlas':
    case 'spot':return atlas(s,path)
    case 'resource':return [id==='tea'?'茶叶':'胡萝卜',details(s,id)]
    case 'shop':return ['布置 · '+viewed(s).name,shop(s,id)]
    case 'item':return ['家具详情',itemPanel(s,id)]
    case 'friends':return ['兔兔们',friends(s)]
    case 'friend':return ['陪陪兔兔',friend(s,id)]
    case 'pair':return [combo[id].name,pairPanel(s,combo[id])]
    case 'journal':return ['茶屋手账',journal(s,id,album)]
    case 'letter':return ['云海来信',letter(s,id)]
    case 'chapter':return ['茶屋心愿',chapters(s)]
    case 'map':return ['云上旅程',journey(s)]
    case 'settings':return ['设置',settings(s)]
    case 'invite':return ['邀请朋友试玩',invitation()]
    case 'transfer':return ['迁移进度',transfer(s)]
    case 'review':return ['确认进度',incoming?confirmTransfer(s,incoming):hint('请再选一次文件。')]
    case 'weather':return ['窗外的风景',weather(s)]
    case 'photo':return ['拍立得',photo(album,id)]
    case 'portrait':return ['云海合影',reunionReady(s)?
      `<figure class="reunion"><img alt="云海合影 · ${poses[+id||0]}"></figure>
      <p class="tip">九封小信，十三双耳朵。<br>谢谢你让大家在月亮下面又见了一面。</p>
      <div class="buttons">${btn('poseGroup','换个姿势','secondary')}${btn('saveGroup',svg('down')+'保存合影','primary','disabled')}</div>`:hint('集齐九封来信，和所有的朋友拍张照吧。')]
    case 'remove':return ['移出相册',`<p>移出后就无法恢复了。要删除这张照片吗？</p>
      <div class="buttons">${btn('prev','留下','secondary')}${btn('delete:'+id,'删除照片','primary danger')}</div>`]
    case 'return':
    case 'gift':{
      const g=gift[id]
      return [type==='return'?'收到一份回礼':'常客回礼',`<div class="hero-info">${img(g.id)}<h3>${g.name}</h3>
      <p>${g.story}</p><small>来自${bunny[g.bunny].name} · 茶叶 +${g.reward}</small></div>${action('close','好好珍藏')}`]
    }
    case 'final':return ['满月大茶会',`<div class="final-pic">${img('party')}</div>
      <div class="ending"><h3>十章圆满，欢迎常来</h3><p>${stages.at(-1)!.end}</p>
      ${summary(s)}<p>发现 ${s.found.length} 个小剧场 · 送达 ${delivered(s)} 份茶单 · 拍过 ${s.counter.photos} 张照片</p>
      ${reunionReady(s)?btn('portrait',img('camera','icon-tiny')+' 看看云海合影 '+svg('go'),'row-link'):btn('journal:letters','再收 '+(visitors.length-s.letters.length)+' 封信，解锁云海合影 '+svg('go'),'row-link')}</div>
      <div class="buttons">${btn('map','回访各章','secondary')}${btn('close','继续经营','primary')}</div>`]
    case 'arrival':return ['新庭院开放',`<div class="hero-info">${img(chapter(s).props[0])}
      <small>第 ${two(s.stage)} 章</small><h3>${chapter(s).name}</h3><p>${chapter(s).intro}</p>
      ${guest(s)?tag('新来客 · '+guest(s)!.name,true):''}${s.stage===2?'<p>焦糖和斑斑成为了常驻兔兔。</p>':''}</div>
      ${note('原来的家具都在原地。拖动空地，随时回去看看。')}${action('close','去看看')}`]
    case 'offline':{
      const minutes=Math.floor(offline.sec/60)
      const elapsed=minutes<1?Math.floor(offline.sec)+' 秒':(minutes>=60?Math.floor(minutes/60)+' 小时 ':'')+(minutes%60?minutes%60+' 分钟':'')
      return ['欢迎回来',`<div class="hero-info">${img('milk-cup')}<h3>兔兔帮你照看了 ${elapsed}</h3>
        <div class="prizes">${cost('carrot',offline.carrot)} ${cost('tea',offline.tea)}</div>
        <p>${offline.capped?'已收满 8 小时的离线收益。':'离开时收获的胡萝卜和茶叶已放进篮子。'}</p></div>${action('close','回到茶屋')}`]
    }
    case 'help':return ['玩法小笺',`
       ${label('环游茶岛')}<p>在空地上拖动画面，双指或滚轮缩放。点「全岛」选一处风景，或选「环岛游」跟着镜头逛一圈。低动效下可以点箭头逐站走。</p>
       <p>第一章就能游览全岛。绿色地牌代表可以布置的庭院。点发光的圆章收明信片，集齐十枚就能拍云游纪念照。</p>
       <p>点一下草地或木台，就能招呼兔兔过来玩。它赶路时，点「跟着走」就能一起绕过山坡、走过木桥。拖动镜头可以随时停下。</p>
       ${btn('atlas',img('crane','icon-tiny')+'翻翻集章册 '+svg('go'),'row-link')}
       ${label('在茶屋')}<p>拖动家具，爱心连线表示它们搭配起来会有小剧场。轻点家具能看组合或精修。点兔兔可以陪它们玩。</p>
       <p>把家具拖到已经开放的另一处草地，就能搬家。每处可各放一件同款家具。用方向键移动，按 M 看全景，按 Home 回茶屋。</p>
       ${label('去采茶')}<p>交换相邻棋子，连成三个就能收获茶叶。连成四个可做出金茶壶，轻点就能消掉周围一圈。随时都能回家。</p>
       ${label('客人的茶单')}<p>采茶时消除指定的图案，就能帮客人备齐茶点，收获一篮胡萝卜。每章一份，随时可以回来慢慢做。</p>
       ${label('留下回忆')}<p>点相机保存当下的画面。手账里能回看组合、回礼、照片和来信。点左上的章节牌查看心愿，完成后就可以开启下一章。</p>
       ${action('close','知道了')}`]
    default:throw Error('Unknown panel '+type)
  }
}

