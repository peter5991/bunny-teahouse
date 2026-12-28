import { type CameraPoint } from './camera'
import { clamp } from './catalog'
import { plot } from './land'

// Start at the tea house, then visit the blossom grove and ascend through
// bamboo. Cross back below the falls and pass the post office at the end.
export const circuit=[1,6,3,7,5,2,4,8,10,9] as const
export const tourSeconds=42
export type Stop=CameraPoint & {zone:number,scale:number}
const stop=(zone:number,portrait:boolean):Stop=>{
  const a=plot(zone)
  const top=a.view.y<240
  return {zone,x:a.view.x,y:a.view.y,scale:portrait?(top?1.3:zone===8?1.2:1.02):zone===1?1.11:1.2}
}
const timing=[0,4.15,7.9,12.8,16.5,20.1,24.2,28.15,32.05,35.8,40.4]
export function tourPose(time:number,portrait=false){
  const s=clamp(time,0,tourSeconds)
  let i=0
  while(i+1<circuit.length&&s>=timing[i+1])i++
  const a=stop(circuit[i],portrait),b=stop(circuit[(i+1)%circuit.length],portrait)
  const hold=portrait?.95:1.2
  const phase=clamp((s-timing[i]-hold)/(timing[i+1]-timing[i]-hold),0,1)
  const f=phase*phase*(3-2*phase)
  const pull=Math.sin(phase*Math.PI)**2
  // A wider lens reveals the connecting footpaths between stops.
  const scale=a.scale+(b.scale-a.scale)*f-pull*(portrait?.16:.27)
  const seq=(i+Number(f>.5))%circuit.length
  return {x:a.x+(b.x-a.x)*f,y:a.y+(b.y-a.y)*f,scale,zone:circuit[seq],seq}
}
export class Tour{
  time=0
  manual=false
  get done(){return this.time>=tourSeconds}
  advance(dt:number,portrait:boolean){
    if(!this.manual)this.time=clamp(this.time+dt,0,tourSeconds)
    return tourPose(this.time,portrait)
  }
  skip(direction:-1|1){
    const idx=tourPose(this.time).seq
    this.time=timing[(idx+direction+circuit.length)%circuit.length]
  }
}

