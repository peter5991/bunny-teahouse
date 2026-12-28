import { Camera, WORLD_HEIGHT, WORLD_WIDTH } from './core/camera'
import { clamp, prop, stages } from './core/catalog'
import type { Game } from './core/game'
import { distance, nearest, pairs, spots, type Point } from './core/layout'

export type Hit={kind:'bunny'|'prop'|'visitor'|'mark', id:string, zone:number, center:Point, w:number, h:number, prop?:string}
export type Controls={
  tap:(hit?:Hit,p?:Point)=>void
  drop:(id:string,p:Point,from:number,to:number)=>void
  preview:(text:string)=>void
}
type Hooks=Controls & {
  pick:(p:Point)=>Hit|undefined, full:()=>boolean, inspect:(p:Point)=>void, free:()=>void, quiet:()=>boolean,
  active:()=>boolean, begin?:()=>boolean
}
type Press={id:number,start:Point,prev:Point,at:number,vel:Point,hit?:Hit,dragging:boolean,skipTap:boolean}
export type Drag={
  id:string,from:number,zone:number,sites:Map<number,Point[]>,
  offset:Point,at:Point,target:Point,dest?:Point
}
const midpoint=(a:Point,b:Point)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2})

/** Keep the gesture state in CSS pixels. The only conversion into world units
 * happens at hit testing and when computing a furniture's footprint. */
export class WorldInput {
  private touches=new Map<number,Point>()
  private press?:Press
  private pinching=false
  drag?:Drag
  get moving(){return this.pinching||!!this.press?.dragging}
  constructor(private canvas:HTMLCanvasElement,private s:Game,private camera:Camera,private api:Hooks){
    canvas.addEventListener('pointerdown',this.down)
    canvas.addEventListener('pointermove',this.move)
    canvas.addEventListener('pointerup',this.up)
    canvas.addEventListener('pointercancel',this.lost)
    canvas.addEventListener('lostpointercapture',this.lost)
    canvas.addEventListener('wheel',this.wheel,{passive:false})
  }
  private point(e:MouseEvent) {
    const r=this.canvas.getBoundingClientRect()
    return {x:e.clientX-r.left,y:e.clientY-r.top}
  }
  private inspect(screen:Point){
    const p=this.camera.toWorld(screen)
    if(p.x>=0&&p.y>=0&&p.x<=WORLD_WIDTH&&p.y<=WORLD_HEIGHT)this.api.inspect(p)
  }
  private wheel=(e:WheelEvent)=>{
    if(!this.api.active())return
    this.api.begin?.()
    e.preventDefault()
    if(!this.api.full()&&this.camera.zoom<this.camera.minZoom)return
    if(this.touches.size)return
    const p=this.point(e)
    const magnitude=clamp(e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?240:1),-300,300)
    if(!magnitude)return
    if(this.api.full()){
      if(magnitude<0)this.inspect(p)
      return
    }
    this.api.free()
    this.camera.scaleAt(Math.exp(-magnitude*.00165),p)
  }
  private down=(e:PointerEvent)=>{
    if(!this.api.active()||e.button!==0&&e.button!==1||this.touches.size>=2)return
    const arrived=this.api.begin?.()??false
    if(!this.api.full()&&this.camera.zoom<this.camera.minZoom)return
    const p=this.point(e)
    this.canvas.setPointerCapture(e.pointerId)
    this.touches.set(e.pointerId,p)
    if(!this.api.full())this.camera.stop()
    if(this.touches.size===2){
      this.endDrag()
      this.press=undefined
      this.pinching=true
      return
    }
    const hit=!arrived&&e.button===0&&!this.api.full()&&!this.api.quiet()?this.api.pick(this.camera.toWorld(p)):undefined
    this.press={id:e.pointerId,start:p,prev:p,at:e.timeStamp,hit,vel:{x:0,y:0},dragging:false,skipTap:arrived||e.button===1}
  }
  private move=(e:PointerEvent)=>{
    if(!this.touches.has(e.pointerId))return
    if(!this.api.active()){this.cancel();return}
    const p=this.point(e)
    if(this.pinching){
      const [a,b]=this.touches.values()
      this.touches.set(e.pointerId,p)
      const [c,d]=this.touches.values()
      const center=midpoint(a,b),after=midpoint(c,d),factor=distance(c,d)/Math.max(1,distance(a,b))
      if(this.api.full()){
        if(factor>1.008)this.inspect(center)
        return
      }
      this.api.free()
      const anchor=this.camera.toWorld(center)
      this.camera.scaleAt(factor,center)
      const projected=this.camera.toScreen(anchor)
      this.camera.pan(after.x-projected.x,after.y-projected.y)
      return
    }
    this.touches.set(e.pointerId,p)
    const gesture=this.press
    if(!gesture||gesture.id!==e.pointerId)return
    if(distance(p,gesture.prev)<.01)return
    if(!gesture.dragging&&distance(p,gesture.start)<(e.pointerType==='touch'?8:5))return
    if(!gesture.dragging){
      gesture.dragging=true
      const hit=gesture.hit, id=hit?.kind==='prop'?hit.id:hit?.prop
      if(hit&&id&&this.s.rooms[hit.zone]?.[id]){
        const foot=this.s.rooms[hit.zone][id]
        const origin=this.camera.toWorld(gesture.start)
        const sites=new Map<number,Point[]>()
        for(let n=1;n<=this.s.stage;n++){
          const l=this.s.rooms[n]
          if(n===hit.zone||!l[id])sites.set(n,spots(l,id,n))
        }
        this.drag={id,from:hit.zone,zone:hit.zone,sites,at:p,target:foot,
          offset:{x:foot.x-origin.x,y:foot.y-origin.y}}
      }else if(!this.api.full())this.api.free()
    }
    if(this.drag){
      this.drag.at=p
      this.aim(this.drag)
    }else if(!this.api.full()){
      const dx=p.x-gesture.prev.x,dy=p.y-gesture.prev.y
      const seconds=Math.max(.008,(e.timeStamp-gesture.at)/1000)
      if(seconds>.085)gesture.vel={x:0,y:0}
      gesture.vel.x=gesture.vel.x*.46+dx/seconds*.54
      gesture.vel.y=gesture.vel.y*.46+dy/seconds*.54
      this.camera.pan(dx,dy)
    }
    gesture.prev=p
    gesture.at=e.timeStamp
  }
  private aim(d:Drag){
    const p=this.camera.toWorld(d.at)
    const target=d.target={x:p.x+d.offset.x,y:p.y+d.offset.y}
    let radius=clamp(57/this.camera.zoom,24,54)
    d.dest=undefined
    if(d.at.x<0||d.at.y<0||d.at.x>this.camera.width||d.at.y>this.camera.height){
      this.api.preview('松手取消 · 拖回地图继续摆放')
      return
    }
    for(const [n,choices] of d.sites){
      const point=nearest(choices,target)
      if(!point)continue
      const delta=distance(point,target)
      if(delta<radius){radius=delta;d.dest=point;d.zone=n}
    }
    const matches=d.dest?pairs({...this.s.rooms[d.zone],[d.id]:d.dest}).filter(c=>c.from===d.id||c.to===d.id):[]
    const label=d.zone===d.from?'松手放下 · '+prop[d.id].name:'搬到'+stages[d.zone-1].name
    this.api.preview(!d.dest?'移到亮起的草地或木台上':matches.length?'松手布置 · '+matches.map(c=>c.name).join('、'):label)
  }
  tick(dt:number){
    if(!this.api.active()){this.cancel();return}
    const d=this.drag
    if(!d||this.s.settings.reduced)return
    const edge=(p:number,size:number)=>clamp((32-p)/32,0,1)-clamp((32+p-size)/32,0,1)
    const dx=edge(d.at.x,this.camera.width),dy=edge(d.at.y,this.camera.height)
    if(dx||dy){
      this.camera.pan(dx*dt*320,dy*dt*320)
      this.aim(d)
    }
  }
  private up=(e:PointerEvent)=>{
    if(!this.touches.has(e.pointerId))return
    const p=this.point(e)
    if(!this.api.active()||p.x<0||p.y<0||p.x>this.camera.width||p.y>this.camera.height){this.cancel();return}
    if(!this.pinching)this.move(e)
    this.touches.delete(e.pointerId)
    if(this.pinching){
      this.pinching=false
      const single=[...this.touches.entries()][0]
      if(single){
        const [id,p]=single
        this.press={id,start:p,prev:p,at:e.timeStamp,vel:{x:0,y:0},dragging:false,skipTap:true}
      }
      return
    }
    const gesture=this.press,d=this.drag
    if(gesture?.id!==e.pointerId)return
    this.endDrag()
    this.press=undefined
    if(d){
      if(d.dest)this.api.drop(d.id,d.dest,d.from,d.zone)
    }else if(this.api.full()){
      if(!gesture.skipTap&&!gesture.dragging)this.inspect(this.point(e))
    }else if(gesture.dragging){
      if(!this.s.settings.reduced&&e.timeStamp-gesture.at<85)this.camera.fling(gesture.vel.x,gesture.vel.y)
    }else if(!gesture.skipTap)this.api.tap(gesture.hit,this.camera.toWorld(this.point(e)))
  }
  private endDrag(){
    if(this.drag)this.api.preview('')
    this.drag=undefined
  }
  private lost=(e:PointerEvent)=>{if(this.touches.has(e.pointerId))this.cancel()}
  cancel(){
    this.touches.clear()
    this.press=undefined
    this.pinching=false
    this.endDrag()
  }
}
