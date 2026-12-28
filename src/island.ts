import { asset } from './assets'
import { Actors, type Actor } from './core/actors'
import { drawing } from './core/poses'
import { type Care, type Game, layout, visitors, available } from './core/game'
import { clamp, prop, stages, type Combo } from './core/catalog'
import { pairs, distance, type Point, type Layout } from './core/layout'
import { Camera, WORLD_HEIGHT as H, WORLD_WIDTH as W } from './core/camera'
import { closestPlot, groundAt, plots, plot } from './core/land'
import { WorldInput, type Hit, type Controls } from './world-input'
import { drawScenery } from './scenery'
import { Tour } from './core/tour'
import { arrivalPose, arrivalSeconds, exploredPlot, portraitPose } from './core/framing'

const UNIT=.49
const local=(p:Point)=>({x:p.x/UNIT,y:p.y/UNIT})
const art=(s:Game)=>'world-'+({day:'meadow',moon:'moon',sunset:'dusk'}[currentLight(s)])
type Float = Point & {icon:string,text:string,start:number}
const tau = Math.PI*2
const sizes:Record<string,number>={
  milk:136, mist:88, dot:105, malt:117, sleep:148, read:130, rest:143, spa:153,
  bake:114, picnic:87, stars:136, plums:155, library:90, postcard:91, festival:117, moon:88,
}
const seed=(i:number)=>Math.abs(Math.sin(541.176*i+0.3)*10000)%1
export const currentLight=(s:Game)=>{
  if(s.settings.light!=='auto')return s.settings.light
  const h=new Date().getHours()
  return h<6||h>=19?'moon':h>=16?'sunset':'day'
}
class Illustrations {
  map=new Map<string,HTMLImageElement>()
  get(id:string) {
    let img=this.map.get(id)
    if(!img) {
      img=new Image()
      img.src=asset(id)
      this.map.set(id,img)
    }
    return img.complete && img.naturalWidth?img:undefined
  }
  preload(s:Game) {
    this.get(art(s))
    for(const l of Object.values(s.rooms))Object.keys(l).forEach(k=>this.get(k))
    for(const v of visitors)if(v.stage<=s.stage)this.get(v.id)
    for(const b of available(s))this.get(b.id)
    for(const key of ['heart','letter','leaf','sleep','blossom','sky','compass'])this.get(key)
    for(const b of available(s))for(const suffix of ['-idle','-happy','-feed','-crouch','-leap','-land','-ready','-action','-done'])this.get(b.id+suffix)
    for(const p of plots)this.get('stamp'+p.id)
    for(const name of ['meadow','moon','dusk'])this.get('world-'+name)
  }
}
export class Island {
  actors=new Actors()
  camera=new Camera()
  full=false
  private imgs=new Illustrations()
  private ctx: CanvasRenderingContext2D
  private clock=0
  private controls:WorldInput
  private floats:Float[]=[]
  private rects:Hit[]=[]
  private eye=false
  private placed?:{id:string,start:number}
  private focus?:{id:string,start:number}
  private clean=false
  private request=0
  private lastFrame=0
  private live=true
  private paused=false
  private lastLight=-1
  private night=0
  private sunset=0
  private target?:number
  onCameraChange?:()=>void
  private previousFrame=''
  private previous?:{at:Point,scale:number,target?:number}
  private marked?:{id:number,t:number}
  private invited?:Actor
  private tracking=false
  private arrival?:number
  get arriving(){return this.arrival!==undefined}
  get distant(){return this.arrival!==undefined&&this.arrival<.85}
  arrive(){
    if(!this.s.settings.reduced)this.arrival=0
  }
  finishArrival(){
    if(!this.arriving)return false
    this.arrival=undefined
    this.draw()
    return true
  }
  tour?:Tour
  private touringFrom=0
  beginTour(){
    this.cancel()
    this.stopFollowing()
    this.marked=undefined
    this.full=false
    this.tour=new Tour()
    this.tour.manual=this.s.settings.reduced
    this.touringFrom=this.clock+(this.s.settings.reduced?0:.85)
    this.tourStep(0,true)
  }
  endTour(){this.tour=undefined}
  skipTour(direction:1|-1){
    if(!this.tour)return
    this.tour.skip(direction)
    this.touringFrom=this.clock+(this.s.settings.reduced?0:.77)
    this.tourStep(0,true)
  }
  private tourStep(dt:number,skip=false){
    if(!this.tour||(!skip&&this.clock<this.touringFrom))return
    const c=this.camera
    const pos=this.tour.advance(dt,c.width<c.height)
    this.target=pos.zone
    c.focus(pos,!skip||this.s.settings.reduced,pos.scale)
    if(this.tour.done)this.endTour()
  }
  private arrivingAt?:number
  get following(){return this.tracking}
  get traveler(){
    return this.invited?.outing&&this.invited?.duration?this.invited.id:undefined
  }
  invite(p?:Point,id?:string){
    const n=p?groundAt(p):this.location
    if(!n)return
    const a=this.actors.invite(this.s,this.clock,n,p??plot(n).center,id)
    if(!a)return
    this.stopFollowing()
    this.invited=a
    this.floats.push({x:a.goal.x,y:a.goal.y,start:this.clock,text:'',icon:'heart'})
    if(!p)this.showAt(a.goal)
    return a
  }
  private stopFollowing(){
    this.tracking=false
    this.arrivingAt=undefined
  }
  track(id?:string){
    const a=id?this.actors.list.find(a=>a.id===id):this.invited
    if(!a)return
    this.stopFollowing()
    this.full=false
    this.target=undefined
    this.invited=a
    if(!this.s.settings.reduced&&a.duration&&a.outing){
      this.tracking=true
      this.camera.stop()
    }else this.camera.focus({x:a.x,y:a.y-38},this.s.settings.reduced,1.32)
  }
  stopTracking(){this.stopFollowing()}
  private followStep(dt:number){
    const a=this.invited,c=this.camera
    if(!this.tracking||!a)return
    if(this.s.settings.reduced||!a.outing)return this.stopFollowing()
    const ease=1-Math.exp(-dt*5.5)
    const center={x:c.x+(a.x-c.x)*ease,y:c.y+(a.y-c.y-32)*ease}
    const zoom=c.zoom/c.defaultZoom
    c.focus(center,true,zoom+(1.17-zoom)*ease)
    if(!a.duration){
      this.arrivingAt??=this.clock
      if(this.clock-this.arrivingAt>.65){
        this.stopFollowing()
        this.target=a.outing
      }
    }
  }
  get location(){
    return this.target??exploredPlot(this.camera)
  }
  constructor(private canvas:HTMLCanvasElement, private s:Game, api:Controls){
    this.ctx=canvas.getContext('2d',{alpha:false})!
    this.controls=new WorldInput(canvas,s,this.camera,{
      ...api,active:()=>this.live&&!this.paused,quiet:()=>this.eye||!!this.tour,full:()=>this.full,
      begin:()=>this.finishArrival(),
      free:()=>{this.target=undefined;this.marked=undefined;this.stopFollowing();this.endTour()},
      pick:p=>this.pick(p),inspect:p=>this.roam(closestPlot(p).id)
    })
    this.resize()
    this.reset()
    new ResizeObserver(()=>this.resize()).observe(canvas)
    this.request=requestAnimationFrame(this.frame)
  }
  get title(){return this.full?'云上全景':this.story?.title||stages[this.location-1].name}
  get story(){
    const story=this.actors.current()
    return story&&this.canSee(layout(this.s)[story.to])?story:undefined
  }
  get prompt(){
    const story=this.actors.current(this.clock)
    return !this.full&&story&&this.canSee(layout(this.s)[story.to])?story:undefined
  }
  private canSee(p?:Point,border=40){
    if(!p||this.full)return false
    const c=this.camera,u=c.toScreen(p)
    return u.x>border&&u.x<c.width-border&&u.y>border&&u.y<c.height-border
  }
  private pick(p:Point){
    const radius=19/this.camera.zoom
    for(let i=this.rects.length-1;i>=0;i--){
      const {center,w,h}=this.rects[i]
      if(Math.abs(p.x-center.x)<Math.max(radius,w*.505)&&Math.abs(p.y-center.y)<Math.max(radius,h*.515))return this.rects[i]
    }
  }
  reset(){
    this.cancel()
    this.arrival=undefined
    this.endTour()
    this.invited=undefined
    this.imgs.preload(this.s)
    this.actors.reset(this.s,this.clock)
    this.floats=[]
    this.focus=undefined
    this.placed=undefined
    this.roam(this.s.visiting,true,false)
    if(this.s.view){
      this.target=this.s.view.spot||undefined
      this.camera.focus(this.s.view,true,this.s.view.scale)
    }
  }
  rememberView(){
    const c=this.camera
    if(this.tour||this.tracking||c.moving||this.controls.moving||this.full||c.zoom<c.minZoom)return
    this.s.view={x:c.x,y:c.y,scale:c.zoom/c.defaultZoom,spot:this.target??0}
  }
  visit(focus=true){
    this.cancel()
    this.stopFollowing()
    this.imgs.preload(this.s)
    this.s.view=null
    this.actors.moveIn(this.s,this.clock)
    this.focus=this.placed=undefined
    if(focus)this.roam(this.s.visiting,false,false)
    else this.target=this.s.visiting
  }
  roam(id:number,instant=false,highlight=true){
    const area=plot(id)
    if(!area)return
    this.cancel()
    this.endTour()
    this.stopFollowing()
    this.full=false
    this.target=id
    this.marked=highlight?{id,t:this.clock}:undefined
    const portrait=this.camera.height>this.camera.width*1.4
    const boost=portrait&&area.view.y<210?1.45:portrait&&area.view.y>780?1.35:1
    const focus=highlight&&!this.s.stamps.includes(id)
      ?{x:area.mark.x*.72+area.view.x*.28,y:area.mark.y*.5+area.view.y*.5}
      :area.view
    this.camera.focus(focus,instant||this.s.settings.reduced,Math.max(area.scale,boost))
  }
  overview(){
    this.cancel()
    this.endTour()
    this.stopFollowing()
    const c=this.camera
    if(!this.full)this.previous={at:{x:c.x,y:c.y},scale:c.zoom/c.defaultZoom,target:this.target}
    this.full=true
    this.marked=undefined
    this.camera.fit(this.s.settings.reduced)
  }
  returnView(){
    const old=this.previous
    if(!old)return this.roam(this.s.visiting,false,false)
    this.full=false
    this.target=old.target
    this.camera.focus(old.at,this.s.settings.reduced,old.scale)
    this.previous=undefined
  }
  zoom(factor:number){
    this.endTour()
    if(this.full){
      if(factor>1)this.roam(this.s.visiting)
      return
    }
    if(this.camera.zoom<this.camera.minZoom)return
    this.cancel()
    this.stopFollowing()
    const c=this.camera
    c.scaleAt(factor,{x:c.width/2,y:c.height/2})
  }
  pan(dx:number,dy:number){
    if(this.full)return
    this.endTour()
    this.stopFollowing()
    this.target=undefined
    this.camera.pan(dx,dy)
  }
  panTo(p:Point){
    if(this.full)return
    this.endTour()
    this.stopFollowing()
    this.target=undefined
    this.marked=undefined
    this.camera.focus(p,true,this.camera.zoom/this.camera.defaultZoom)
  }
  cancel=()=>this.controls.cancel()
  run(active:boolean){
    if(this.live===active)return
    this.live=active
    cancelAnimationFrame(this.request)
    if(active){
      this.lastFrame=0
      this.resize()
      this.request=requestAnimationFrame(this.frame)
    }else{
      this.cancel()
      if(this.eye)this.draw()
    }
  }
  pause(on:boolean){if(on)this.cancel();this.paused=on}
  quiet(on:boolean){this.eye=on}
  async readyForCamera(){
    const s=this.s
    const ids=[art(s),...Object.values(s.rooms).flatMap(l=>Object.keys(l))]
    for(const v of visitors)if(v.stage<=s.stage)ids.push(v.id)
    for(const a of this.actors.list)ids.push(drawing(a,this.clock-a.startTime,s.settings.reduced))
    const pending=ids.filter(id=>!this.imgs.get(id))
    if(!pending.length)return true
    let timer=0
    try{
      return await Promise.race([
        Promise.all(pending.map(id=>this.imgs.map.get(id)!.decode())).then(()=>true),
        new Promise<boolean>(resolve=>{timer=window.setTimeout(()=>resolve(false),3200)}),
      ])
    }catch{return false}
    finally{window.clearTimeout(timer)}
  }
  photo(full=this.full){
    // Render into a separate viewport. Do not disturb the user's camera or its inertia.
    const canvas=document.createElement('canvas'),c=this.camera
    const story=this.story
    const frame=full?{x:W/2,y:H/2,zoom:1}:portraitPose(c,story?layout(this.s)[story.to]:undefined)
    canvas.width=full?W:1080
    canvas.height=full?H:1350
    const display={ctx:this.ctx,canvas:this.canvas,rects:this.rects}
    try{
      this.clean=true
      this.canvas=canvas
      this.ctx=canvas.getContext('2d',{alpha:false})!
      this.ctx.imageSmoothingQuality='high'
      this.draw(frame.x,frame.y,frame.zoom)
      return canvas
    }finally{
      this.clean=false
      Object.assign(this,display)
    }
  }
  private resize(){
    const w=this.canvas.clientWidth,h=this.canvas.clientHeight
    if(!w||!h)return
    const dpr=clamp(Math.min(devicePixelRatio||1,Math.sqrt(3700000/(w*h))),1,2.5)
    this.canvas.width=Math.round(w*dpr)
    this.canvas.height=Math.round(h*dpr)
    this.camera.resize(w,h)
    this.ctx.imageSmoothingQuality='high'
    if(this.actors.list.length)this.draw()
  }
  private frame=(now:number)=>{
    if(!this.live)return
    const dt=this.lastFrame?(now-this.lastFrame)/1000:0
    const fps=this.arriving||this.controls.moving||this.camera.moving||this.tour&&!this.tour.manual?60:this.paused?8:this.s.settings.reduced?12:40
    if(!dt||dt>=1/fps-.002){
      this.lastFrame=now
      const delta=Math.min(.08,dt)
      this.camera.tick(delta)
      if(!this.paused){
        this.controls.tick(delta)
        if(!this.controls.drag){
          this.clock+=delta
          if(this.arrival!==undefined&&(this.imgs.get(art(this.s))||this.clock>1.5)){
            this.arrival+=delta
            if(this.arrival>=arrivalSeconds)this.arrival=undefined
          }
          this.actors.tick(this.s,this.clock)
          this.followStep(delta)
          this.tourStep(delta)
        }
      }
      this.draw()
    }
    this.request=requestAnimationFrame(this.frame)
  }
  private showAt(p:Point,scale=1.25) {
    this.stopFollowing()
    this.full=false
    this.target=groundAt(p)??this.s.visiting
    this.marked=undefined
    const c=this.camera,u=c.toScreen(p)
    if(!this.canSee(p,90)||u.y>c.height-Math.min(184,c.height*.25)||c.zoom<c.defaultZoom*.91){
      c.focus({x:p.x,y:p.y-40},this.s.settings.reduced,Math.max(plot(this.s.visiting).scale,scale))
    }
  }
  play(c:Combo){
    this.actors.play(this.s,c,this.clock)
    const l=layout(this.s)
    if(l[c.from]&&l[c.to])this.showAt({x:(l[c.from].x+l[c.to].x)/2,y:(l[c.from].y+l[c.to].y)/2},1.4)
  }
  react(id:string,action:Care,amount:number) {
    const a=this.actors.react(this.s,id,action,this.clock)
    if(!a)return
    this.showAt(a)
    this.floats.push({x:a.x,y:a.y-55,start:this.clock,text:amount?'+'+amount:'',icon:'heart'})
  }
  hint(id:string){
    this.focus={id,start:this.clock}
    const p=layout(this.s)[id]
    if(p)this.showAt(p)
  }
  drop(id:string){
    this.placed={id,start:this.clock}
    this.actors.reconcile(this.s,this.clock,id)
  }
  private sprite(id:string,x:number,y:number,width:number, sy=1,rot=0,flip=false) {
    const img=this.imgs.get(id)
    if(!img)return 0
    const c=this.ctx
    const height=width*img.naturalHeight/img.naturalWidth*sy
    c.save()
    c.translate(x,y)
    if(rot)c.rotate(rot)
    if(flip)c.scale(-1,1)
    c.drawImage(img,-width/2,-height,width,height)
    c.restore()
    return height
  }
  private glow(x:number,y:number,r:number,opacity:number,color='255,211,99') {
    const c=this.ctx
    const g=c.createRadialGradient(x,y,0,x,y,r)
    g.addColorStop(0,'rgba('+color+','+opacity+')')
    g.addColorStop(1,'rgba('+color+',0)')
    c.fillStyle=g
    c.fillRect(x-r,y-r,2*r,2*r)
  }
  private oval(x:number,y:number,rx:number,ry:number,color:string) {
    const c=this.ctx
    c.fillStyle=color
    c.beginPath()
    c.ellipse(x,y,rx,ry,0,0,tau)
    c.fill()
  }
  private shadow(x:number,y:number,w:number) {
    this.oval(x+4,y-3,w*0.43,w*0.116,'#44200629')
    this.oval(x+1,y-5,w*0.36,w*0.093,'#4a210d39')
  }
  private sparkle(x:number,y:number,r:number) {
    const c=this.ctx
    c.fillStyle='#fffaaf'
    c.beginPath()
    c.moveTo(x,y-r)
    c.quadraticCurveTo(x+r*0.1,y-r*0.1,x+r*0.8,y)
    c.quadraticCurveTo(x+r*0.1,y+r*0.1,x,y+r)
    c.quadraticCurveTo(x-r*0.1,y+r*0.1,x-r*0.8,y)
    c.quadraticCurveTo(x-r*0.1,y-r*0.1,x,y-r)
    c.fill()
  }
  private steam(x:number,y:number,t:number,n=3) {
    const c=this.ctx
    for(let i=0;i<n;i++){
      const u=(t*0.46+i/n)%1
      const k=Math.sin(u*Math.PI)
      c.strokeStyle='rgba(255,252,228,'+k*0.62+')'
      c.lineWidth=3+4*u
      c.lineCap='round'
      const a=x+Math.sin(i*5+t)*5+u*10, b=y-u*48
      c.beginPath()
      c.moveTo(a,b)
      c.bezierCurveTo(a-13,b-10,a+15,b-12,a+4,b-27)
      c.stroke()
    }
  }

  private backdrop(t:number,x:number,y:number,z:number){
    const c=this.ctx, w=this.canvas.width,h=this.canvas.height
    const light=currentLight(this.s)
    const now=performance.now()
    const f=this.lastLight<0||this.s.settings.reduced||this.clean?1:Math.min(1,(now-this.lastLight)/186)
    this.lastLight=now
    this.night+=(Number(light==='moon')-this.night)*f
    this.sunset+=(Number(light==='sunset')-this.sunset)*f
    const ox=w/2-x*z,oy=h/2-y*z
    c.resetTransform()
    const bg=this.imgs.get(art(this.s))
    if(!bg||ox>.1||oy>.1||ox+z*W<w-.1||oy+z*H<h-.1){
      const sky=this.imgs.get('sky')
      if(sky){
        const iw=sky.naturalWidth,ih=sky.naturalHeight,r=Math.max(w/iw,h/ih)
        c.drawImage(sky,(w-iw*r)/2,(h-ih*r)/2,iw*r,ih*r)
      }else{
        c.fillStyle='#ffedc6'
        c.fillRect(0,0,w,h)
      }
      c.fillStyle='rgba(51,27,22,'+(.22+this.night*.42)+')'
      c.fillRect(0,0,w,h)
      c.save()
      c.fillStyle='#fff6d7'
      c.shadowBlur=22
      c.shadowColor='#46270f96'
      c.fillRect(ox-3,oy-3,W*z+6,H*z+6)
      c.restore()
    }
    c.setTransform(z,0,0,z,ox,oy)
    const l=Math.max(0,x-w/2/z),r=Math.min(W,x+w/2/z)
    const a=Math.max(0,y-h/2/z),b=Math.min(H,y+h/2/z)
    const paint=(name:string,alpha:number)=>{
      if(alpha<.002)return
      const img=this.imgs.get('world-'+name)??bg
      if(!img)return
      c.globalAlpha=alpha>=.998?1:alpha
      c.drawImage(img,l,a,r-l,b-a,l,a,r-l,b-a)
      c.globalAlpha=1
    }
    if(this.night+this.sunset<.998)paint('meadow',1)
    paint('dusk',this.sunset/Math.max(.0001,1-this.night))
    paint('moon',this.night)
    if(this.s.settings.weather==='rain'){
      c.fillStyle='#39679330'
      c.fillRect(l,a,r-l,b-a)
    }
    if(!bg&&!this.imgs.get('world-meadow')){
      c.fillStyle='#ffe5af'
      c.fillRect(l,a,r-l,b-a)
    }
    c.beginPath()
    c.rect(0,0,W,H)
    c.clip()
    drawScenery(c,t,this.night,this.sunset,this.s.settings.reduced)
  }
  private zone(recipe:Combo, l:Layout, t:number, preview:boolean) {
    const c=this.ctx,a=l[recipe.from],b=l[recipe.to],width=distance(a,b)
    const x=(a.x+b.x)/2,y=(a.y+b.y)/2
    if(preview){
      c.save()
      c.strokeStyle='#80582d'
      c.lineWidth=9
      c.beginPath()
      c.moveTo(a.x,a.y-13)
      c.quadraticCurveTo(x,y+89,b.x,b.y-13)
      c.stroke()
      c.lineWidth=5
      c.setLineDash([9,9])
      c.lineDashOffset=-t*15
      c.strokeStyle='#fff7a3'
      c.stroke()
      c.restore()
      return
    }
    c.save()
    c.translate(x,y)
    c.rotate(Math.atan2(b.y-a.y,b.x-a.x))
    const rx=width/2+62
    if(recipe.ground==='rug') {
      const h=y<390?50:77
      c.fillStyle='#f6d99e'
      c.strokeStyle='#a87037'
      c.lineWidth=3
      c.beginPath()
      c.roundRect(-rx,-h/2,rx*2,h,21)
      c.fill(); c.stroke()
      c.strokeStyle='#fff6ce'
      c.setLineDash([6,5])
      c.beginPath()
      c.roundRect(-rx+8,-h/2+8,rx*2-16,h-16,17)
      c.stroke()
      c.setLineDash([])
      for(let i=-30;i<=30;i+=10)for(const side of [-1,1]){
        c.beginPath()
        c.moveTo((rx-1)*side,i)
        c.lineTo((rx+6)*side,i)
        c.stroke()
      }
    }else {
      this.oval(0,-2,rx,48,recipe.ground==='pebbles'?'#77d6bd4f':'#fff59b4a')
      for(let i=0;i<18;i++) {
        const ang=tau*i/18
        const px=Math.cos(ang)*rx,py=Math.sin(ang)*40
        if(recipe.ground==='pebbles') {
          this.oval(px,py,10,7,'#71533392')
          this.oval(px,py-2,9,6,i%2?'#d0ba9a':'#b4ae98')
        } else if(['flowers','leaves'].includes(recipe.ground))this.sprite(i%2?'blossom':'leaf',px,py,17)
        else this.sparkle(px,py,4+Math.sin(t+i)*3)
      }
    }
    c.restore()
    if(recipe.id==='spa'||recipe.id==='plums'){
      const dusk=Math.min(1,this.night+this.sunset*.82)
      this.glow(x,y,145,dusk*0.42+0.18)
      for(let i=0;i<12;i++) {
        const u=(i/12+t*0.25)%1
        this.sparkle(x+Math.sin(i*67+u)*97,y-150*u,Math.sin(u*Math.PI)*(dusk+1)*4)
      }
      this.steam(b.x+40,b.y-57,t,dusk>0.5?6:3)
    }
  }
  private furniture(id:string,p:Point,t:number,zone:number,drag=false) {
    const {x,y}=p,w=prop[id].width
    const elapsed=zone===this.s.visiting&&this.placed?.id===id?this.clock-this.placed.start:1
    const spring=!this.s.settings.reduced&&elapsed<0.5?Math.sin(elapsed*22)*0.19*Math.exp(-elapsed*6):0
    this.shadow(x,y,w)
    const h=this.sprite(id,x,y-(drag?17:0),w*(drag?1.07:1),1+spring)
    if(id==='table'||id==='feast')this.steam(x-3,y-h*0.83,t,2)
    if(id==='bath'||id==='pool')this.steam(x-23,y-h*0.65,t)
    if(id==='lantern'||id==='oven'||id==='gate')this.glow(x-8,y-h*0.59,98,0.29+this.night*0.32+Math.cos(t*2)*0.06)
    if(!this.eye&&!this.clean&&zone===this.s.visiting&&this.focus?.id===id&&this.clock-this.focus.start<6){
      this.sprite('leaf',x,y-h-9+4*Math.sin(4*t),31)
      this.glow(x,y-h/2,95,0.23)
    }
    this.rects.push({kind:'prop',id,zone,center:{x:x*UNIT,y:(y-h/2)*UNIT},w:w*UNIT,h:h*UNIT})
  }
  private rabbit(a:Actor,t:number,idx:number){
    const {x,y}=local(a)
    const c=this.ctx
    const age=this.clock-a.startTime
    const isCare=a.phase==='care',reduced=this.s.settings.reduced
    const bob=isCare&&age<0.48?Math.sin(Math.PI*age/0.48)*21:0
    const breath=reduced?0:Math.sin(t*2.5+idx)
    const hopping=!reduced&&a.duration>0&&a.sprite.endsWith('-idle')
    const frame=drawing(a,age,reduced)
    const id=this.imgs.get(frame)?frame:a.sprite==='spa'?'soak':a.sprite
    const width=hopping?(id.endsWith('-leap')?134:116):sizes[a.sprite]|| (a.sprite.endsWith('happy')?103:84)
    const w=width*(1-breath*(a.rest?0.003:0.012))
    const h0=y-(reduced?0:a.hop+bob)
    this.shadow(x,y,w*(1-a.hop/53))
    const rot=a.rest?0:breath*0.01
    const h=this.sprite(id,x,h0,w,1+breath*(a.rest?0.006:0.017),rot,a.mirror)
    this.rects.push({kind:'bunny',id:a.id,zone:this.s.visiting,prop:a.duration?undefined:a.rest,center:{x:x*UNIT,y:(h0-h/2)*UNIT},h:h*UNIT,w:w*UNIT})
    if(a.sprite==='mist'||a.sprite.endsWith('-cup')||a.sprite==='read'||a.sprite==='rest'){
      const hot=id.endsWith('-sip')||id==='mist-action'
      const offset=hot?-6:a.sprite==='read'?w*.22:a.sprite==='rest'?-w*.12:-w*.1
      this.steam(x+offset,h0-h*(hot?.57:.47),t,2)
    }
    if((a.sprite==='milk'||a.sprite==='sleep')&&!['milk-ready','milk-action','sleep-watch','sleep-sip'].includes(id)) {
      c.save()
      c.font='bold 21px TeaTitle, sans-serif'
      c.lineWidth=4
      c.strokeStyle='#644630eb'
      c.fillStyle='#fff6df'
      for(let i=0;i<2;i++){
        const u=(i/2+t/4)%1
        c.globalAlpha=0.33+Math.sin(u*Math.PI)*0.62
        const px=x+w*0.28+u*16,py=h0-h*0.77-u*34
        c.strokeText(i?'Z':'z',px,py)
        c.fillText(i?'Z':'z',px,py)
      }
      c.restore()
    }
    if(a.sprite==='spa') {
      this.glow(x-w*0.36,h0-h*0.64,69,0.42+0.08*breath)
      this.steam(x+51,h0-h/2,t)
    }
    if(isCare&&a.reacts==='brush'&&age<2.8){
      this.sprite('brush',x+16+8*Math.cos(t*8),h0-h+30+12*Math.sin(t*8),47,1,-0.33)
    }
    if(a.phase==='arrive'&&a.play&&age<4) {
      for(let i=0;i<5;i++){
        this.sparkle(x+(i%2?-1:1)*w*0.54,h0-h*0.32-i*18,Math.max(0,Math.sin(t*5+i)*7))
      }
    }
  }

  private ambient(t:number,s:Game) {
    const c=this.ctx, weather=s.settings.weather
    const rain=weather==='rain',snow=weather==='snow'
    const fall=weather==='petals'
    c.save()
    // World anchored motes, petals, insects and letters drift between adjacent fields.
    for(let i=1;i<=132;i++){
      const r=seed(i+91),x=seed(i)*W+Math.sin(i+t*.38)*9,y=H-((r*H+t*5)%H)
      const shine=.49+.47*Math.sin(t*1.6+i*19.1)
      c.globalAlpha=shine
      if(this.night>.2||i%6===0)this.sparkle(x,y,r*2.4+1.2)
      else this.oval(x,y,r+0.65,r+0.65,'#fff8b3')
    }
    for(let i=1;i<=(rain?480:snow?262:fall?133:41);i++){
      const r=seed(138+i)
      const y=(r*H*4+t*(rain?346:14+12*r))%(H+32)-12
      const x=(seed(i+220)*(W+68)+Math.sin(t+r*27)*26-y*.2+W+68)%(W+68)-34
      c.globalAlpha=rain?.36:.4+r*.48
      if(rain) {
        c.strokeStyle='#e3f9ff'
        c.lineWidth=.6+r*.5
        c.beginPath()
        c.moveTo(x,y)
        c.lineTo(x-2,y+11)
        c.stroke()
      }else if(snow)this.oval(x,y,r*1.55+1,r*1.55+1,'white')
      else {
        c.save()
        c.translate(x,y)
        c.rotate(t*.64+r*33)
        this.oval(0,0,r*3+2,1+r,fall||x<460&&y<258?'#ffbebd':i%2?'#fbe6a6':'#e4e987')
        c.restore()
      }
    }
    if(!rain&&!snow)for(let i=0;i<12;i++){
      const u=(i/12+t*.065)%1
      c.globalAlpha=Math.sin(u*Math.PI)*.8
      this.oval(312+156*Math.sin(i*27+u),65+170*u,3.2,1.6,'#ffdbdd')
      if(i%4===0)this.sprite('letter',1048+u*90+Math.sin(i)*50,744-91*u,10,1,Math.sin(t+i)*.22)
    }
    c.restore()
  }
  private stampSigns(t:number) {
    if(this.clean||this.eye||this.full||this.tour||this.arriving||this.controls.drag)return
    const c=this.ctx,s=this.s
    for(const a of plots){
      const highlight=this.marked?.id===a.id&&this.clock-this.marked.t<8
      const earned=s.stamps.includes(a.id)
      const p=a.mark, k=this.camera.zoom
      const center=this.camera.toScreen(p)
      if(center.x< -59||center.x>this.camera.width+59||center.y< -59||center.y>this.camera.height+59)continue
      if(earned)continue
      const px=clamp(k*32,25,42)*(highlight?1.2:1)
      const size=px/k
      const x=p.x,y=p.y+Math.sin(t*2.3+a.id)*2.8
      c.save()
      c.translate(x,y)
      this.glow(0,0,size*1.28,.48+.2*Math.sin(t*2),'255,231,139')
      c.shadowColor='#49260aaf'
      c.shadowOffsetY=2
      c.shadowBlur=5
      this.oval(0,0,size*.51,size*.51,'#ffe69c')
      c.shadowColor='transparent'
      this.sprite('stamp'+a.id,0,size/2,size)
      this.sparkle(size*.44,-size*.34,size*(.17+Math.sin(t*2)*.04))
      this.sparkle(-size*.41,size*.14,size*.112)
      if(highlight&&!earned){
        c.font='bold '+(13/k)+'px "Microsoft YaHei",sans-serif'
        c.textAlign='center'
        c.fillStyle='#603822ec'
        c.beginPath()
        c.roundRect(-36/k,size*.59,72/k,24/k,11/k)
        c.fill()
        c.fillStyle='#fff6ce'
        c.fillText('点我集章',0,size*.59+16.7/k)
      }
      c.restore()
      const radius=Math.max(42,px*1.12)/k
      this.rects.push({kind:'mark',zone:a.id,id:String(a.id),center:{x,y},w:radius,h:radius})
    }
  }
  private draw(x=this.camera.x,y=this.camera.y,z=this.canvas.width/this.camera.width*this.camera.zoom){
    const c=this.ctx,s=this.s,now=this.clock
    if(!this.clean&&this.arrival!==undefined){
      const pose=arrivalPose(this.camera,this.arrival)
      x=pose.x
      y=pose.y
      z=pose.zoom*this.canvas.width/this.camera.width
    }
    const t=s.settings.reduced?1.5:now
    this.rects=[]
    c.save()
    this.backdrop(t,x,y,z)
    const d=this.clean?undefined:this.controls.drag
    const actions:{y:number,paint:()=>void}[]=[]
    const hidden=new Set(this.actors.list.filter(a=>!a.duration).map(a=>a.rest))
    const hw=this.canvas.width/2/z,hh=this.canvas.height/2/z
    const visible=(p:Point)=>Math.abs(x-p.x)<hw+99&&Math.abs(y-p.y)<hh+132
    c.save()
    c.scale(UNIT,UNIT)
    if(this.traveler&&this.invited&&!this.clean&&!this.eye){
      const {x,y}=local(this.invited.goal)
      this.oval(x,y,37,11,'#f8ffbe99')
      c.strokeStyle='#fff5da'
      c.lineWidth=3
      c.stroke()
      this.sprite(this.invited.id+'-peek',x,y-5+Math.sin(4*t)*3,46)
    }
    for(let n=1;n<=s.stage;n++){
      const l={...s.rooms[n]}
      if(d){
        if(n===d.from)delete l[d.id]
        if(n===d.zone&&d.dest)l[d.id]=d.dest
      }
      const matches=pairs(l)
      for(const recipe of matches){
        if(!visible(l[recipe.to])&&!visible(l[recipe.from]))continue
        this.zone(recipe,{[recipe.from]:local(l[recipe.from]),[recipe.to]:local(l[recipe.to])},t,
          !!d&&n===d.zone&&(recipe.from===d.id||recipe.to===d.id))
      }
      for(const [id,p] of Object.entries(l)){
        if(!visible(p)||(n===s.visiting&&hidden.has(id))||(d&&d.zone===n&&id===d.id))continue
        actions.push({y:p.y,paint:()=>this.furniture(id,local(p),t,n)})
      }
    }
    this.actors.list.forEach((a,i)=>{
      if(visible(a)&&(!d||d.from!==s.visiting||a.rest!==d.id))
        actions.push({y:a.y,paint:()=>this.rabbit(a,t,i)})
    })
    for(const v of visitors)if(v.stage<=s.stage){
      const seat=this.actors.getSeat(v.stage)
      if(!seat||!visible(seat))continue
      const {x,y}=local(seat)
      actions.push({y:seat.y,paint:()=>{
        this.shadow(x,y,87)
        const h=this.sprite(v.id,x,y,87,1+Math.sin(2*t+v.stage)*.015)
        this.rects.push({kind:'visitor',id:v.id,zone:v.stage,center:{x:seat.x,y:seat.y-h*UNIT/2},w:87*UNIT,h:h*UNIT})
        if(!this.clean&&!this.eye&&!this.tour&&!this.arriving&&!s.letters.includes(v.id))this.sprite('letter',x+31,y-h+13+Math.sin(t*3)*3,36)
      }})
    }
    actions.sort((a,b)=>a.y-b.y).forEach(a=>a.paint())
    if(d){
      c.fillStyle='#331c123f'
      c.fillRect(0,0,W/UNIT,H/UNIT)
      for(const choices of d.sites.values())for(let i=0;i<choices.length;i+=4){
        if(!visible(choices[i]))continue
        const {x,y}=local(choices[i])
        this.oval(x,y,4.6,3.1,'#603a295e')
        this.oval(x,y,3.3,2.2,'#fff6cae5')
      }
      const p=local(d.dest??d.target)
      if(!d.dest)c.globalAlpha=.56
      this.furniture(d.id,p,t,d.zone,true)
      c.globalAlpha=1
      if(d.dest){
        const l={...s.rooms[d.zone],[d.id]:d.dest}
        for(const pair of pairs(l))if(pair.from===d.id||pair.to===d.id){
          const a=local(l[pair.from]),b=local(l[pair.to])
          this.sprite('heart',(a.x+b.x)/2,(a.y+b.y)/2+55,39)
        }
      }
    }
    this.floats=this.floats.filter(f=>now-f.start<1.8)
    for(const f of this.floats)if(!this.clean){
      const p=local(f)
      const u=(now-f.start)/1.8,fy=p.y-(s.settings.reduced?6:57*u)
      c.globalAlpha=Math.min(1,3*(1-u))
      this.sprite(f.icon,p.x-9,fy,31)
      c.font='bold 24px system-ui'
      c.lineWidth=5
      c.strokeStyle='#9d493c'
      c.fillStyle='#fffbe0'
      c.strokeText(f.text,p.x+8,fy-4)
      c.fillText(f.text,p.x+8,fy-4)
      c.globalAlpha=1
    }
    c.restore()
    this.ambient(t,s)
    this.stampSigns(t)
    c.restore()
    if(!this.clean&&this.onCameraChange){
      const pose=[x,y,z,this.canvas.width,this.canvas.height].join()
      if(this.previousFrame!==pose){
        this.previousFrame=pose
        this.onCameraChange()
      }
    }
  }
}
