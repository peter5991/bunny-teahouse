import { type Combo, type Bunny, clamp, prop } from './catalog'
import { available, guest, layout, type Care, type Game } from './game'
import { distance, pairs, near, grid, type Point, type Layout } from './layout'
import { plot, onFloor } from './land'
import { trail } from './trails'

export type Actor = Point & {
  id:string, sprite:string, goal:Point, start:Point, startTime:number, next:number,
  duration:number, play?:Combo, phase:'walk'|'carry'|'arrive'|'idle'|'care',
  mirror:boolean, hop:number, stride:number, length:number, rest?:string, reacts?: Care, path:Point[], requested?:boolean,
  outing?:number
}
const carried:Record<string,string>={read:'mist-cup',rest:'dot-cup',bake:'bake',postcard:'postcard',moon:'moon',picnic:'picnic',library:'library'}
const replaces=new Set(['read','rest','spa','stars','plums','festival','bake'])
const point=(p:Point)=>({x:p.x,y:p.y})
const plus=(p:Point,x:number,y=0)=>({x:p.x+x,y:p.y+y})
// Slight vertical overlap at the feet looks natural in a three-quarter view.
const space=(a:Point,b:Point)=>Math.hypot(a.x-b.x,1.09*(a.y-b.y))

export class Actors {
  list:Actor[]=[]
  visitor?:Point
  private last:Record<string,number>={}
  private cursor=0
  private priority?:Combo
  private zone=1
  private called=0
  private seats:Record<number,Point>={}
  getSeat(n:number){return n===this.zone?this.visitor:this.seats[n]}
  reset(s:Game,t:number){
    this.last={}
    this.cursor=0
    this.called=0
    this.list=[]
    this.priority=undefined
    this.visitor=undefined
    this.seats={}
    this.moveIn(s,t)
    for(const [key,l] of Object.entries(s.rooms)){
      const n=Number(key)
      if(n===this.zone||n===1)continue
      const {seat}=plot(n)
      const score=(p:Point)=>Math.min(55,...Object.entries(l).map(([k,q])=>space(p,q)-(prop[k].width*.22)))
      this.seats[n]=score(seat)>23?seat:grid[n-1].reduce((a,b)=>score(a)>=score(b)?a:b,seat)
    }
  }
  // Keep the resident bunnies and the visitors in the world when changing the active chapter.
  moveIn(s:Game,t:number){
    if(this.zone===s.visiting&&this.list.length===available(s).length)return
    if(this.visitor)this.seats[this.zone]=this.visitor
    this.zone=s.visiting
    this.cursor=0
    this.priority=undefined
    const l=layout(s),area=plot(this.zone)
    this.visitor=guest(s)?this.vacant(l,'visitor',this.seats[this.zone]??area.seat):undefined
    for(const [i,b] of available(s).entries()){
      const p=this.vacant(l,b.id,area.homes[i])
      const a=this.list.find(old=>old.id===b.id)
      if(a){
        a.outing=undefined
        a.play=undefined
        a.requested=false
        a.rest=undefined
        a.reacts=undefined
        if(s.settings.reduced){
          Object.assign(a,p)
          this.wait(a,t,a.id,7+i*3)
        }else this.move(a,p,t,'walk',b.id+'-idle')
      }else this.list.push({...p,id:b.id,sprite:b.id,phase:'idle',goal:p,start:p,next:t+7+i*4,
        startTime:t,duration:0,hop:0,stride:0,length:0,mirror:false,path:[]})
    }
  }
  private clearance(l:Layout,id:string,p:Point,zone=this.zone) {
    let value=500
    for(const [key,f] of Object.entries(l)){
      const radius=(prop[key].width+(id==='milk'?126:102))*.236
      // Tall silhouettes (especially the moon gate and bamboo) can hide a rabbit
      // standing just behind them, even when the two floor points are far apart.
      const tall=['gate','lantern','shelf','bamboo','post','stall','plum','scope'].includes(key)
      const headroom=tall&&p.y<f.y?1.55:1
      value=Math.min(value,Math.hypot(p.x-f.x,(p.y-f.y)*1.09/headroom)/radius)
    }
    const seat=this.getSeat(zone)
    if(seat&&id!=='visitor')value=Math.min(value,space(seat,p)/(id==='milk'?58:52))
    for(const a of this.list)if(id!==a.id){
      const d=(a.rest||a.id==='milk'||id==='milk'?60:53)
      value=Math.min(value,space(p,a.goal)/d,space(p,a)/d)
    }
    return value
  }
  private vacant(l:Layout,id:string,desired:Point,zone=this.zone):Point {
    const candidates=grid[zone-1]
    let best=candidates[0],score=-Infinity
    const list=onFloor(desired,zone)?[desired,...candidates]:candidates
    for(const p of list) {
      const quality=this.clearance(l,id,p,zone)
      if(quality>=1&&p===desired)return p
      const weight=Math.min(quality,1.03)-distance(p,desired)*.0017
      if(weight>score){score=weight;best=p}
    }
    return point(best)
  }
  /** The player can call a resident to any open patch of land, even before
   * opening that chapter. Their shop, quests and rooms stay where they were. */
  invite(s:Game,t:number,zone:number,p:Point,id?:string){
    if(!onFloor(p,zone))return
    const cast=this.list.slice(this.called).concat(this.list.slice(0,this.called))
    const free=cast.filter(a=>!a.requested||!a.play)
    const a=id?cast.find(a=>a.id===id):free.find(a=>!a.play&&!a.outing)??free[0]
    if(!a)return
    const dest=this.vacant(s.rooms[zone]??{},a.id,p,zone)
    this.called=(this.list.indexOf(a)+1)%this.list.length
    a.play=undefined
    a.rest=undefined
    a.requested=false
    a.outing=zone
    a.reacts=undefined
    if(s.settings.reduced||distance(a,dest)<6){
      Object.assign(a,dest)
      this.wait(a,t,a.id+'-happy',2,'care')
    }else this.move(a,dest,t,'walk',a.id+'-idle')
    return a
  }
  /** If a player moves furniture onto a bunny, give the bunny a clear rest spot. */
  reconcile(s:Game,t:number,changed?:string) {
    const l=layout(s)
    const seat=guest(s)&&plot(this.zone).seat
    if(seat&&this.visitor&&(this.clearance(l,'visitor',seat)>=1||Object.values(l).some(p=>space(p,this.visitor!)<45)))
      this.visitor=this.vacant(l,'visitor',seat)
    for(const a of this.list){
      const moved=changed&&(a.rest===changed||a.play?.from===changed||a.play?.to===changed)
      const collides=!a.rest&&Object.entries(l).some(([id,p])=>space(p,a.goal)<(prop[id].width+77)*.215)
      if(!moved&&!collides)continue
      if(!moved&&a.play&&a.phase!=='arrive')continue
      a.play=undefined
      a.rest=undefined
      this.stroll(s,a,t)
    }
  }
  private move(a:Actor,dest:Point,t:number,phase:Actor['phase'],pose:string) {
    a.start=point(a)
    a.goal=point(dest)
    a.phase=phase
    a.sprite=pose
    a.startTime=t
    a.mirror=a.goal.x-a.x>0
    a.path=trail(a.start,a.goal)
    a.stride=a.hop=0
    a.length=a.path.slice(1).reduce((sum,p,i)=>sum+distance(p,a.path[i]),0)
    const speed=a.length>360?202+this.list.indexOf(a)*23:133
    a.duration=clamp(a.length/speed,.36,8.6)
    a.next=t+a.duration
    a.rest=undefined
    a.reacts=undefined
  }
  private wait(a:Actor,t:number,pose:string,seconds:number,phase:Actor['phase']='idle'){
    a.sprite=pose
    a.start=point(a)
    a.goal=point(a)
    a.startTime=t
    a.phase=phase
    a.next=t+seconds
    a.duration=0
    a.hop=0
    a.stride=0
    a.mirror=false
  }
  private destination(c:Combo,l:Layout) {
    const end=l[c.to]
    if(replaces.has(c.id))return end
    const dir=end.x>plot(this.zone).center.x?-1:1
    const options=[plus(end,dir*53,14),plus(end,0,42),plus(end,-dir*51,6),
      plus(end,0,-49),plus(end,dir*48,23),plus(end,-dir*47,25),plus(end,dir*45,-26)]
    const valid=options.filter(p=>onFloor(p,this.zone))
    if(!valid.length)return this.vacant(l,c.bunny,end)
    return valid.sort((p,q)=>this.clearance(l,c.bunny,q)-this.clearance(l,c.bunny,p))[0]
  }
  play(s:Game,c:Combo,t:number,requested=true) {
    const a=this.list.find(a=>a.id===c.bunny),l=layout(s)
    if(!a||!l[c.from]||!l[c.to])return
    if(requested)this.priority=c
    a.outing=undefined
    this.last[c.id]=t
    a.requested=requested
    a.play=c
    const anchor=l[c.from]
    const beside=plus(anchor,anchor.x>plot(this.zone).center.x?-28:28,9)
    this.move(a,onFloor(beside,this.zone)?beside:anchor,t,'walk',a.id+'-idle')
    if(s.settings.reduced)this.arrive(s,a,c,l,t)
  }
  private arrive(s:Game,a:Actor,c:Combo,l:Layout,t:number) {
    Object.assign(a,this.destination(c,l))
    a.rest=replaces.has(c.id)?c.to:undefined
    this.wait(a,t,c.pose,12,'arrive')
    for(const other of this.list){
      if(other===a||other.phase!=='idle'||other.rest)continue
      if(space(other,a)<49)this.stroll(s,other,t)
    }
    if(this.visitor&&space(this.visitor,a)<44)this.visitor=this.vacant(l,'visitor',plot(this.zone).seat)
  }
  react(s:Game,id:string,action:Care,t:number) {
    const a=this.list.find(a=>a.id===id)
    if(!a)return
    const zone=a.outing??this.zone
    const floor=s.rooms[zone]??{}
    if(a.rest||a.play||!onFloor(a,zone)||this.clearance(floor,id,a,zone)<0.75)
      Object.assign(a,this.vacant(floor,id,a.outing?a.goal:plus(a,a.x<plot(zone).center.x?53:-53,0),zone))
    a.rest=undefined
    a.play=undefined
    a.reacts=action
    this.wait(a,t,a.id+(action==='feed'?'-feed':'-happy'),3.6,'care')
    return a
  }
  private stroll(s:Game,a:Actor,t:number){
    a.outing=undefined
    const l=layout(s)
    const options=grid[this.zone-1]
    const dest=this.vacant(l,a.id,options[(++this.cursor*163)%options.length])
    if(s.settings.reduced || distance(dest,a)<24) {
      Object.assign(a,dest)
      a.rest=undefined
      this.wait(a,t,a.id,14)
    }else this.move(a,dest,t,'walk',a.id+'-idle')
  }
  private choose(a:Actor,b:Bunny,s:Game,t:number) {
    const l=layout(s)
    if(a.outing){
      if(a.phase==='walk')this.wait(a,t,a.id+'-happy',2,'care')
      else if(a.phase==='care'){
        a.reacts=undefined
        this.wait(a,t,a.id,18)
      }else this.stroll(s,a,t)
      return
    }
    if(a.phase==='walk' && a.play) {
      const c=a.play
      this.move(a,this.destination(c,l),t,'carry',carried[c.id] || a.id+'-idle')
      return
    }
    if(a.phase==='carry' && a.play){
      this.arrive(s,a,a.play,l,t)
      return
    }
    if(a.phase==='walk'&&a.rest){
      this.wait(a,t,'sleep',12)
      return
    }
    const leaving=a.phase==='arrive'||!!a.rest
    a.play=undefined
    a.reacts=undefined
    if(a.phase==='walk' && !leaving) {
      this.wait(a,t,a.id,8+this.list.indexOf(a)*1.7)
      return
    }
    const play=pairs(l).filter(c=>c.bunny===a.id && s.found.includes(c.id) &&
      t-(this.last[c.id]??-40)>28).sort((c,d)=>(this.last[c.id]??-40)-(this.last[d.id]??-40))[0]
    if(!leaving && play){this.play(s,play,t,false);return}
    if(!leaving && a.id==='milk' && l[b.likes] && !this.list.some(other=>other.rest===b.likes)){
      if(!s.settings.reduced&&distance(a,l[b.likes])>4){
        this.move(a,l[b.likes],t,'walk',a.id+'-idle')
        a.rest=b.likes
      }else{
        Object.assign(a,l[b.likes])
        a.rest=b.likes
        this.wait(a,t,'sleep',12)
      }
      return
    }
    this.stroll(s,a,t)
  }
  private travel(a:Actor,t:number) {
    const u=clamp((t-a.startTime)/a.duration,0,1)
    const hops=Math.max(1,Math.round(a.duration*2.75))
    const step=Math.min(hops-1,Math.floor(u*hops))
    const v=a.stride=u*hops-step
    // The feet hold at ground contact. Most horizontal travel happens in flight.
    const air=clamp((v-0.12)/0.76,0,1)
    const through=(step+air*0.82+v*0.18)/hops
    let left=a.length*through
    // Progress by length, not segment count, so the stairs don't slow down the hops.
    for(let i=1;i<a.path.length;i++){
      const p=a.path[i-1],q=a.path[i],d=distance(p,q)
      if(left>d && i<a.path.length-1){left-=d;continue}
      const f=d?Math.min(1,left/d):1
      a.x=p.x+(q.x-p.x)*f
      a.y=p.y+(q.y-p.y)*f
      if(Math.abs(q.x-p.x)>7)a.mirror=q.x>p.x
      break
    }
    const rail=a.x>=1250&&a.x<=1273&&a.y>=568&&a.y<598
    a.hop=4*air*(1-air)*(a.phase==='carry'?10:rail?25:17)
  }
  tick(s:Game,t:number) {
    if(this.zone!==s.visiting)this.moveIn(s,t)
    const active=layout(s)
    const cast=available(s)
    for(const [i,a] of this.list.entries()){
      const c=a.play
      if((c && (!active[c.from] || !active[c.to] || !near(active[c.from],active[c.to]))) ||
        a.rest && !active[a.rest]) {
        a.play=undefined
        a.rest=undefined
        a.next=t
        a.phase='idle'
      }
      if(a.duration)this.travel(a,s.settings.reduced?a.next:t)
      if(a.duration&&s.settings.reduced)a.next=t
      if(t>=a.next)this.choose(a,cast[i],s,t)
    }
  }
  current(promptAt?:number) {
    const arrived=this.list.filter(a=>a.play&&a.phase==='arrive'&&
      (promptAt===undefined||(a.requested && promptAt-a.startTime<5.6)))
    return arrived.find(a=>a.play===this.priority)?.play||arrived.sort((a,b)=>b.startTime-a.startTime)[0]?.play
  }
  photographed(moment:Combo) {
    const actor=this.list.find(a=>a.play===moment&&a.phase==='arrive')
    if(actor)actor.requested=false
  }
}
