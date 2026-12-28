import { WORLD_WIDTH as W, WORLD_HEIGHT as H, type Camera, type CameraPoint } from './camera'
import { clamp } from './catalog'
import { closestPlot } from './land'

// A tall screen at either edge contains several clearings. The nearest lawn
// in the open area between the corner controls is usually the intended one.
export function exploredPlot(c:Camera) {
  const point={x:c.x,y:c.y}, pad=c.height/(2*c.zoom)
  const travel=H-2*pad
  if(c.height>c.width&&pad>230&&travel>30){
    const fraction=(c.y-pad)/travel
    if(fraction<.32)point.y-=(1-fraction/.32)*(pad-171)
    if(fraction>.68)point.y+=(fraction-.68)/.32*(pad-209)
  }
  return closestPlot(point).id
}

// The animated lens is display-only. A first drag starts in the garden,
// and exiting during the arrival never writes a halfway pose to a save.
export const arrivalSeconds=2.25
export function arrivalPose(c:Camera,elapsed:number){
  const u=clamp((elapsed-.55)/(arrivalSeconds-.55),0,1)
  const f=u*u*(3-2*u)
  const zoom=c.fitZoom*Math.pow(c.zoom/c.fitZoom,f)
  const halfX=Math.min(W/2,c.width/zoom/2)
  const halfY=Math.min(H/2,c.height/zoom/2)
  return {
    x:clamp(W/2+(c.x-W/2)*f,halfX,W-halfX),
    y:clamp(H/2+(c.y-H/2)*f,halfY,H-halfY),
    zoom
  }
}

// Crop a 4:5 portrait from the visible area. Keep the featured performance
// inside the central part, while a free shot retains the player's framing.
export function portraitPose(c:Camera,subject?:CameraPoint){
  const zoom=Math.max(c.zoom,c.minZoom)
  const w=c.width/zoom,h=c.height/zoom
  const width=Math.min(w,h*.8),height=width*1.25
  const follow=(center:number,actor:number,size:number,visible:number,total:number)=>{
    const target=clamp(center,actor-size*.24,actor+size*.24)
    const offset=(visible-size)/2
    return clamp(clamp(target,center-offset,center+offset),size/2,total-size/2)
  }
  return {
    x:follow(c.x,subject?.x??c.x,width,w,W),
    y:follow(c.y,subject?subject.y-36:c.y,height,h,H),
    zoom:1080/width
  }
}
