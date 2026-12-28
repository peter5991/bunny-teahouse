import './style.css'
import './world.css'
import './atlas.css'
import './invitation.css'
import { copyInvitation, downloadInvitation, saveMessage } from './invitation'
import { syncWorld, connectMiniMap } from './navigation'
import { souvenir } from './souvenir'
import { registerOffline, asset, jpegFile, downloadFile } from './assets'
import { TeaAudio } from './audio'
import { Island, currentLight } from './island'
import { Illustrations } from './illustrations'
import { Opening } from './opening'
import { Harvest } from './harvest'
import { type Care, type Settings, accrue, advance, arrange, available, buy, care, careWait, commit, discover,
  improve, keepLetter, layout, settle, upgrade, upgradeCost, rate, order, orderHelps, reunionReady, collectStamp, relocate } from './core/game'
import { place, type Point } from './core/layout'
import { bunny, combo, prop, stages, type Combo } from './core/catalog'
import { KEY, load, save, stale, Album, snapshot, backupText, dateText, importSave, MAX_BACKUP, parseBackup, preImport } from './persistence'
import { img, mainHUD, goalHUD, goal, num, svg, button, cost } from './ui'
import { panel } from './panels'
import { poses, showGroup } from './reunion'

const el=(id:string)=>document.getElementById(id)!
const app=el('app'),yard=el('yard'),hud=el('hud'),veil=el('veil'),sheet=el('sheet'),game=el('harvest')
const loaded=load(), s=loaded.s
const opening=new Opening()
const images=new Illustrations()
let island:Island,harvest:Harvest
let ready=false
let incoming:typeof s|undefined
let offline=loaded.offline
let last=performance.now(), lastGoal='',lastStory='', lastLight='',lastSave=0, toastTimer=0
let playing=false, quiet=false, blocked=false, capturing=false, messageUntil=0
const stack:string[]=[]
const audio=new TeaAudio()
const album=new Album()
const albumReady=album.init().catch(()=>notify('相册暂时打不开，其他进度不受影响'))
const active=()=>stack.at(-1)||''
function invalidMoney(kind='carrot',price=0){
  if(kind==='tea'){notify('茶叶不够了，去采一篮吧');return}
  const need=Math.max(0,price-s.carrot)
  notify(need?'还差 '+Math.ceil(need)+' 根胡萝卜，约 '+Math.ceil(need/rate(s))+' 秒就够啦':'胡萝卜还在长，再等一会儿吧')
}
const sound=(id:string,level?:number)=>audio.play(id,level)
let elsewhere=false
const updateSound=()=>audio.set(s.settings.muted||elsewhere,!document.hidden&&!elsewhere,playing)
for(const k of ['pointerdown','pointerup','keydown'])window.addEventListener(k,()=>{
  if(ready)audio.unlock()
},{passive:true,capture:true})
function notify(text:string,duration=2300) {
  clearTimeout(toastTimer)
  const toast=el('toast')
  toast.textContent=text
  toast.hidden=false
  toastTimer=window.setTimeout(()=>toast.hidden=true,duration)
}
function pauseOldTab() {
  if(elsewhere)return
  elsewhere=true
  if(playing)harvest.close()
  island.run(false)
  updateSound()
  app.inert=true
  const mask=el('elsewhere')
  mask.hidden=false
  const reload=mask.querySelector('button')!
  reload.onclick=()=>location.reload()
  reload.focus()
}
window.addEventListener('storage',e=>{if(ready&&e.key===KEY&&stale())pauseOldTab()})
function updateSaveStatus(){
  const status=sheet.querySelector<HTMLElement>('#save-status')
  if(!status)return
  status.classList.toggle('failed',blocked)
  status.textContent=saveMessage(s.lastSavedAt,blocked)
}
function persist(explicit=false) {
  if(elsewhere)return
  island.rememberView()
  s.lastSavedAt=Math.max(s.lastSavedAt,Date.now())
  lastSave=performance.now()
  if(!save(s)) {
    if(stale()){pauseOldTab();return}
    if(!blocked||explicit)notify('无法在本机保存，请从设置里的「迁移进度」导出备份',4700)
    blocked=true
  }else{
    blocked=false
    if(explicit)notify('茶屋进度已保存')
  }
  updateSaveStatus()
}
const createIsland=()=>new Island(el('island') as HTMLCanvasElement,s,{
  tap(hit,p) {
    if(island.tour){island.endTour();sync();return}
    if(quiet){setQuiet(false);return}
    if(!hit){
      if(island.invite(p)){sound('tap');sync()}
      return
    }
    if(hit.kind==='mark'){
      if(collectStamp(s,hit.zone)){
        persist()
        renderHUD()
        sound('gift')
      }
      show('spot:'+hit.id)
    }else if(hit.kind==='visitor')show('letter:'+hit.id)
    else if(hit.kind==='bunny') {
      // Choosing a friend must not cancel the scene before a care action is picked.
      sound('tap')
      show('friend:'+hit.id)
    } else {
      chooseGarden(hit.zone)
      show('item:'+hit.id)
    }
  },
  drop:(id:string,p:Point,from:number,to:number)=>{
    if(!relocate(s,id,from,to,p))return
    chooseGarden(to)
    placed(id)
  },
  preview(text){
    const tip=el('drag-tip')
    tip.hidden=!text
    if(tip.textContent!==text)tip.textContent=text
    hud.classList.toggle('moving',!!text)
  }
},images)
function chooseGarden(id:number){
  if(id===s.visiting||!s.rooms[id])return
  s.visiting=id
  island.visit(false)
  renderHUD()
  persist()
}
const createHarvest=()=>new Harvest(game,{
  read:()=>({board:s.board,tea:s.tea,moon:currentLight(s)==="moon",boost:s.boost,helper:s.helper,auto:s.settings.auto,
    reduced:s.settings.reduced,companions:available(s).map(b=>b.id),order:order(s)}),
  commit(turn) { commit(s,turn);persist() },
  upgrade(kind) {const result=upgrade(s,kind);persist();return result},
  toggle(){s.settings.auto=!s.settings.auto;persist()},
  back:()=>screen(false), sound, notify,
},images)
function screen(next:boolean){
  if(playing===next)return
  el('toast').hidden=true
  messageUntil=0
  close()
  playing=next
  updateSound()
  if(!next)harvest.close()
  game.hidden=!next
  yard.inert=next
  hud.hidden=next
  // Let the same painted world show through the tea tray. Stop the canvas
  // loop while the match board animates and preserve the camera on return.
  island.quiet(next||quiet)
  island.run(!next)
  if(next)harvest.open()
  else {renderHUD();persist()}
  sound('page')
}
function renderHUD() {
  hud.innerHTML=mainHUD(s)
  connectMiniMap(hud,island)
  syncWorld(hud,island,s,true)
  hud.querySelector<HTMLElement>('.hud-all')!.inert=quiet
  yard.classList.toggle('with-guest',s.visiting>1)
  lastGoal=''
  app.classList.toggle('reduced',s.settings.reduced)
  lastLight=currentLight(s)
  document.body.dataset.light=lastLight
  sync()
}
function sync(){
  if(playing)return
  syncWorld(hud,island,s)
  const camera=island.camera
  audio.river(island.full?.4:1-Math.min(1,Math.hypot(camera.x-1280,camera.y-374)/875))
  for(const id of ['carrot','tea'] as const){
    const value=num(s[id])
    if(el(id+'-now')?.textContent!==value)el(id+'-now').textContent=value
    if(active())sheet.querySelectorAll('.live-'+id).forEach(node=>{
      if(node.textContent!==value)node.innerHTML=cost(id,s[id])
    })
  }
  if(active()) {
    if(active().startsWith('friend:')){
      const id=active().split(':')[1]
      for(const act of ['pet','brush'] as const){
        const node=sheet.querySelector('[data-wait="'+act+'"]')
        const seconds=careWait(s,id,act)
        const text=seconds?seconds+' 秒后加好感':act==='pet'?'好感 +2':'好感 +5'
        if(node&&node.textContent!==text)node.textContent=text
      }
    }
    for(const button of sheet.querySelectorAll<HTMLElement>('button.money')){
      const p=button.querySelector<HTMLElement>('.price')
      if(p)button.classList.toggle('poor',Number(p.dataset.value)>s[p.dataset.kind as 'carrot'|'tea'])
    }
  }
  const story=island.prompt
  const key=[s.stage,s.visiting,s.settings.hints,story?.id,s.finished,s.found.length,s.counter.feed,s.counter.brush,s.counter.upgrade,
    s.counter.photos,s.boost,s.helper,Object.keys(s.owned).length,Object.keys(layout(s)).length,orderHelps(s)].join('/')
  if(key!==lastGoal) {
    el('goal').innerHTML=goalHUD(s,story)
    lastGoal=key
  }
  if(story?.id!==lastStory&&story&&performance.now()<messageUntil){
    notify(story.story,3250)
    messageUntil=0
  }
  lastStory=story?.id??''
  if(lastLight!==currentLight(s))renderHUD()
}
function setQuiet(on:boolean){
  quiet=on
  if(on)el('toast').hidden=true
  island.quiet(on)
  hud.classList.toggle('clear',on)
  hud.querySelector<HTMLElement>('.hud-all')!.inert=on
}
function drawPanel(stay=false) {
  const path=active()
  const [title,body]=panel(s,path,album,offline,incoming)
  const y=stay?sheet.querySelector('.scroll')?.scrollTop||0:0
  const type=path.split(':')[0]
  const image=({shop:'shop',friends:'milk-peek',journal:'book',chapter:'map',map:'map',photo:'camera',letter:'letter',weather:'sun',settings:'leaf',gift:'gift',atlas:'book',spot:'letter'} as Record<string,string>)[type]
  const left=stack.length>1?button('prev',svg('back'),'disc inner','aria-label="返回"'):'<i></i>'
  sheet.dataset.type=type
  sheet.innerHTML=`<div class="sheet-top">${left}<h2 id="panel-title">${image?img(image):''}${title}</h2>
   ${button('close',svg('close'),'disc inner','aria-label="关闭"')}</div><div class="scroll">${body}</div>`
  sheet.querySelector('.scroll')!.scrollTop=y
  if(type==='settings')updateSaveStatus()
  if(type==='portrait'&&reunionReady(s))void showGroup(sheet,Number(path.split(':')[1])||0)
  if(!stay)sheet.querySelector<HTMLElement>('[data-do="close"]')?.focus({preventScroll:true})
  sync()
}
function show(path:string,replace=false) {
  if(path===active())return
  el('toast').hidden=true
  if(!active()){
    island.cancel()
    island.pause(true)
    veil.hidden=false
    yard.inert=true
  }
  if(replace) stack.pop()
  const old=stack.indexOf(path)
  if(old>=0) stack.length=old
  stack.push(path)
  drawPanel()
}
function close(){
  incoming=undefined
  stack.length=0
  veil.hidden=true
  el('toast').hidden=true
  sheet.replaceChildren()
  yard.inert=false
  island.pause(false)
}
function prev(){
  if(stack.length<=1){close();return}
  stack.pop()
  drawPanel()
}
function showStory(c:Combo,isNew=false){
  close()
  island.play(c)
  messageUntil=performance.now()+6500
  notify(isNew?'发现「'+c.name+'」 · 茶叶 +6':'小剧场 · '+c.name)
  sound(isNew?'gift':'open')
}
function placed(id:string,preferred?:string) {
  close()
  island.drop(id)
  const first=discover(s)
  const story=preferred?combo[preferred]:first[0]
  if(story) showStory(story,first.includes(story))
  else {
    sound('place')
    island.hint(id)
    notify(prop[id].name+'已摆好',1450)
  }
  renderHUD()
  persist()
}
async function snap(mode:'frame'|'panorama'|'souvenir'='frame'){
  if(capturing)return
  capturing=true
  try{
    close()
    island.pause(true)
    yard.inert=true
    const [ready]=await Promise.all([island.readyForCamera(),albumReady])
    if(elsewhere||playing||active())return
    if(!ready){notify('风景还在路上，等一会儿再拍吧');return}
    const moment=island.prompt
    const full=island.full||mode!=='frame'
    const record=snapshot(island.photo(full),full?s.visiting:island.location,full?'云上全景':island.title)
    if(mode==='souvenir'){
      record.title='云游纪念照'
      record.data=await souvenir(island.photo(true),dateText(record.time))
    }
    if(elsewhere||playing||active())return
    sound('snap')
    if(!s.settings.reduced)el('flash').animate([{opacity:0.65},{opacity:0}],{duration:320})
    await album.add(record)
    if(moment)island.actors.photographed(moment)
    s.counter.photos++
    persist()
    show('photo:'+record.id)
  }catch(e){
    notify(e instanceof Error&&e.message.includes('相册满了')?e.message:'相册写入失败，请确认浏览器存储可用')
  }finally {
    capturing=false
    if(!active()){yard.inert=false;island.pause(false)}
  }
}
function chooseProgress(){
  const input=document.createElement('input')
  input.type='file'
  input.accept='.json,application/json'
  input.onchange=async()=>{
    const file=input.files?.[0]
    if(!file)return
    if(file.size>MAX_BACKUP){notify('文件太大，请选择茶屋导出的进度文件');return}
    try{
      const parsed=parseBackup(await file.text())
      if(elsewhere||active()!=='transfer')return
      incoming=parsed
      show('review')
    }catch{notify('无法读取，请选择茶屋导出的完整进度文件',3200)}
  }
  input.click()
}
function replaceProgress(){
  if(!incoming||active()!=='review'||elsewhere)return
  const next=structuredClone(incoming)
  const now=Date.now()
  const earnings=settle(next,now)
  s.lastSavedAt=Math.max(s.lastSavedAt,now)
  if(!importSave(s,next)){
    if(stale())pauseOldTab()
    else notify('无法备份和替换进度，请检查本机存储空间')
    return
  }
  close()
  lastSave=last=performance.now()
  messageUntil=0
  lastStory=''
  island.reset()
  renderHUD()
  updateSound()
  offline=earnings
  if(offline.sec>=45)show('offline')
  else notify('进度已读入，欢迎回到茶屋')
}
function perform(action:string){
  const [type,id,value]=action.split(':')
  switch(type){
    case 'close':close();return
    case 'prev':prev();return
    case 'clean':setQuiet(!quiet);return
    case 'home':{
      close()
      chooseGarden(1)
      island.roam(1,false,false)
      sync()
      return
    }
    case 'zoom':island.zoom(id==='in'?1.24:1/1.24);sync();return
    case 'callBunny':{
      close()
      const a=island.invite(undefined,id)
      if(a){sound('tap');sync()}
      return
    }
    case 'follow':close();island.track(id);sync();return
    case 'release':island.stopTracking();sync();return
    case 'overview':close();island.overview();sync();return
    case 'tour':close();island.beginTour();sync();return
    case 'skipTour':island.skipTour(id==='prev'?-1:1);sync();return
    case 'endTour':island.endTour();sync();return
    case 'returnView':island.returnView();sync();return
    case 'roam':close();island.roam(+id);sync();return
    case 'panorama':void snap('panorama');return
    case 'souvenir':if(s.stamps.length===stages.length)void snap('souvenir');return
    case 'shop':
      if(!active()){
        const n=island.location
        if(n>s.stage){show('excursion:'+n);return}
        chooseGarden(n)
      }
      show(action,active().startsWith('shop:'))
      return
    case 'resumeShop':
      close()
      island.roam(s.visiting,false,false)
      show('shop:new')
      return
    case 'save':persist(true);return
    case 'copyInvite':{
      const field=sheet.querySelector<HTMLInputElement>('.invite input')
      if(field)void copyInvitation(field,navigator.clipboard).then(message=>{
        if(active()==='invite')notify(message,2800)
      })
      return
    }
    case 'inviteCard':
      void downloadInvitation().catch(()=>notify('邀请卡暂时无法保存，请复制试玩链接'))
      return
    case 'export':{
      persist()
      if(elsewhere)return
      downloadFile(new Blob([backupText(s)],{type:'application/json'}),
        '兔兔茶屋-进度-'+dateText(s.lastSavedAt)+'-第'+s.stage+'章.json')
      return
    }
    case 'import':chooseProgress();return
    case 'undoImport':
      incoming=preImport()
      if(incoming)show('review')
      else notify('没有可用的备份')
      return
    case 'confirmImport':replaceProgress();return
    case 'harvest':screen(true);return
    case 'snap':void snap();return
    case 'buy':{
      if(!buy(s,id)){invalidMoney(prop[id].currency,prop[id].cost);return}
      sound('buy')
      if(layout(s)[id])placed(id)
      else {show('shop:owned',true);drawPanel();notify('已收进仓库，先收起一件家具再摆放吧')}
      break
    }
    case 'stow':{
      delete layout(s)[id]
      island.drop(id)
      close()
      notify('已收起，胡萝卜产量不变')
      break
    }
    case 'place':{
      const p=place(layout(s),id,undefined,s.visiting)
      if(!p){notify('这里放不下了，先收起一件家具吧');return}
      layout(s)[id]=p
      placed(id)
      return
    }
    case 'improve':{
      if(!improve(s,id)){invalidMoney('carrot',upgradeCost(s,id));return}
      drawPanel(true)
      sound('buy')
      notify(prop[id].name+'升到 '+s.owned[id]+' 级啦')
      break
    }
    case 'guide':close();island.hint(combo[id].to);notify('按住'+prop[combo[id].to].name+'，拖到'+prop[combo[id].from].name+'旁');return
    case 'arrange':{
      if(!arrange(s,combo[id])){notify('位置有点挤，先收起一件家具吧');return}
      island.drop(combo[id].from)
      placed(combo[id].to,id)
      return
    }
    case 'play':showStory(combo[id]);return
    case 'care':{
      const kind=id as Care, result=care(s,value,kind)
      if(!result){invalidMoney('tea');return}
      close()
      island.react(value,kind,result.gain)
      sound(kind)
      if(result.got){
        const from=s.visiting
        window.setTimeout(()=>{
          if(!playing&&!active()&&s.visiting===from){
            show('return:'+result.item.id)
            sound('gift')
          }else notify(bunny[value].name+'送来了'+result.item.name+'，已收进手账')
        },1150)
      }else notify(result.gain?bunny[value].name+' · 好感 +'+result.gain:'舒服得眯起了眼睛…',1600)
      break
    }
    case 'keep':
      if(keepLetter(s,id)){
        sound('gift')
        close()
        if(reunionReady(s))show('portrait')
        else notify('已收进手账 · 茶叶 +12')
      }
      break
    case 'poseGroup':{
      if(reunionReady(s)){
        const pose=(Number(active().split(':')[1])||0)+1
        show('portrait:'+(pose%poses.length),true)
      }
      return
    }
    case 'saveGroup':{
      if(!reunionReady(s))return
      const shot=sheet.querySelector<HTMLImageElement>('.reunion img')
      if(!shot?.src.startsWith('data:image/jpeg;base64,'))return
      downloadFile(jpegFile(shot.src),'兔兔茶屋-云海合影-'+poses[Number(active().split(':')[1])||0]+'.jpg')
      return
    }
    case 'advance':
      if(!advance(s)){invalidMoney('carrot',stages[s.stage]?.cost);return}
      close()
      island.visit()
      sound('gift')
      show(s.finished?'final':'arrival')
      break
    case 'visit':
      if(!stages[+id-1]||+id>s.stage)return
      s.visiting=+id
      close()
      island.visit()
      notify('回到'+stages[+id-1].name)
      break
    case 'toggle':{
      const key=id as 'reduced'|'muted'|'hints'
      s.settings[key]=!s.settings[key]
      updateSound()
      drawPanel(true)
      break
    }
    case 'weatherMode':
    case 'light':{
      if(type==='light')s.settings.light=id as Settings['light']
      else s.settings.weather=id as Settings['weather']
      drawPanel(true)
      break
    }
    case 'delete':
      void album.remove(id).then(()=>{
        close();show('journal:photos');notify('已移出相册')
      }).catch(()=>notify('暂时无法删除照片'))
      return
    case 'download':{
      const pic=album.list.find(p=>p.id===id)
      if(!pic)return
      downloadFile(jpegFile(pic.data),'兔兔茶屋-'+pic.title+'-'+pic.time+'.jpg')
      return
    }
    default:{
      show(action,['shop','journal'].includes(type)&&active().startsWith(type+':'))
      return
    }
  }
  persist()
  renderHUD()
}
app.addEventListener('click',e=>{
  if(!ready)return
  const entry=(e.target as Element).closest<HTMLElement>('[data-do]')
  if(entry&&!playing){
    if(!['snap','harvest','advance','care','play','arrange'].includes(entry.dataset.do!.split(':')[0]))sound('tap')
    perform(entry.dataset.do!)
  }else if(e.target===veil)close()
})
window.addEventListener('keydown',e=>{
  if(!ready||elsewhere)return
  if(island.finishArrival())sync()
  if(!playing&&!active()&&!capturing&&!e.altKey&&!e.ctrlKey&&!e.metaKey){
    const step=e.repeat?25:58
    const moves:Record<string,[number,number]>={ArrowUp:[0,step],ArrowDown:[0,-step],ArrowLeft:[step,0],ArrowRight:[-step,0]}
    if(moves[e.key]){e.preventDefault();island.pan(...moves[e.key]);return}
    if(e.key==='+'||e.key==='='||e.key==='-'){perform('zoom:'+(e.key==='-'?'out':'in'));return}
    if(!quiet&&e.key.toLowerCase()==='m'&&!e.repeat){perform(island.full?'returnView':'overview');return}
    if(e.key==='Home'&&!e.repeat){e.preventDefault();perform('home');return}
  }
  if(e.key==='Escape'){
    if(playing){if(!harvest.dismiss())screen(false)}
    else if(active())prev()
    else if(island.tour)perform('endTour')
    else if(island.full)perform('returnView')
    else setQuiet(false)
  }
  if(e.key==='Tab'&&active()){
    const all=sheet.querySelectorAll<HTMLElement>('button:not(:disabled)')
    if(!e.shiftKey&&document.activeElement===all[all.length-1]){all[0].focus();e.preventDefault()}
    if(e.shiftKey&&document.activeElement===all[0]){all[all.length-1].focus();e.preventDefault()}
  }
})
function tick() {
  if(document.hidden||elsewhere)return
  const now=performance.now(), delta=(now-last)/1000
  if(delta<0.12)return
  last=now
  accrue(s,delta)
  if(playing){
    if(Math.floor(s.tea)!==Math.floor(s.tea-delta/60))harvest.refresh()
  }else sync()
  if(now-lastSave>6000)persist()
}
let suspended=document.hidden
function suspend(){
  if(suspended)return
  suspended=true
  accrue(s,(performance.now()-last)/1000)
  persist()
  island.run(false)
  audio.set(s.settings.muted,false,playing)
}
function resume(){
  if(!suspended||document.hidden||elsewhere)return
  if(stale()){pauseOldTab();return}
  suspended=false
  last=performance.now()
  offline=settle(s,Date.now())
  persist()
  updateSound()
  if(!playing)island.run(true)
  if(offline.sec>=45){
    if(playing)screen(false)
    close()
    show('offline')
  }
  if(playing)harvest.refresh()
  else renderHUD()
}
async function start(){
  await opening.prepare(s,goal(s).icon,offline.sec>=45,images)
  el('sky').style.backgroundImage='url("'+asset('sky')+'")'
  island=createIsland()
  island.pause(true)
  harvest=createHarvest()
  if(!s.view&&!loaded.warning&&offline.sec<45)island.arrive()
  renderHUD()
  await opening.reveal(hud)
  if(stale()){pauseOldTab();return}
  island.pause(false)
  ready=true
  app.inert=false
  app.removeAttribute('aria-busy')
  suspended=false
  last=performance.now()
  persist()
  updateSound()
  if(loaded.warning)notify(loaded.warning,5000)
  if(offline.sec>=45)show('offline')
  document.addEventListener('visibilitychange',()=>document.hidden?suspend():resume())
  window.addEventListener('pagehide',suspend)
  window.addEventListener('pageshow',resume)
  if(document.hidden)suspend()
  setInterval(tick,200)
  images.preload(s)
  registerOffline()
}
void start().catch(()=>opening.failed())
