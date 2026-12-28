import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Camera, WORLD_HEIGHT as H, WORLD_WIDTH as W } from '../src/core/camera'
import { arrivalPose, arrivalSeconds, exploredPlot, portraitPose } from '../src/core/framing'
import { closestPlot, plots } from '../src/core/land'
import { fresh } from '../src/core/game'
import { backupText, parseBackup } from '../src/persistence'

const dimensions=[[320,568],[390,844],[768,1024],[820,820],[1280,720],[1920,1080],[844,390]]
const close=(a:number,b:number)=>assert(Math.abs(a-b)<1e-7,`${a} ≠ ${b}`)
test('arriving shows the full island, smoothly approaches each garden and never moves the actual camera',()=>{
  const c=new Camera()
  for(const [w,h] of dimensions)for(const area of plots){
    c.resize(w,h)
    c.focus(area.view,true,area.scale)
    const initial=[c.x,c.y,c.zoom]
    const start=arrivalPose(c,0)
    assert.deepEqual(start,{x:W/2,y:H/2,zoom:c.fitZoom})
    let prev=start.zoom
    for(let i=1;i<=60;i++){
      const frame=arrivalPose(c,i/60*arrivalSeconds)
      assert(frame.zoom>=prev-1e-8&&frame.zoom<=c.zoom+1e-8)
      prev=frame.zoom
      const halfX=Math.min(W/2,w/2/frame.zoom),halfY=Math.min(H/2,h/2/frame.zoom)
      assert(frame.x>=halfX-1e-8&&frame.x<=W-halfX+1e-8)
      assert(frame.y>=halfY-1e-8&&frame.y<=H-halfY+1e-8)
    }
    const end=arrivalPose(c,arrivalSeconds)
    close(end.x,c.x);close(end.y,c.y);close(end.zoom,c.zoom)
    assert.deepEqual(initial,[c.x,c.y,c.zoom])
  }
})
test('a bird’s-eye camera with no vertical travel never mistakes the middle lawn for an upper terrace',()=>{
  const c=new Camera()
  c.resize(390,844)
  c.focus({x:732,y:45},true,.01)
  close(c.y,H/2)
  assert.equal(exploredPlot(c),1)
  c.resize(1280,720)
  c.focus({x:732,y:410},true,.65)
  assert.equal(exploredPlot(c),closestPlot(c).id)
  c.resize(390,844)
  c.focus({x:249,y:132},true)
  assert.equal(exploredPlot(c),3)
  c.focus({x:1104,y:855},true)
  assert.equal(exploredPlot(c),8)
})
test('a photo stays inside the map with a centered free crop or an off-axis performance',()=>{
  const c=new Camera()
  for(const [w,h] of dimensions){
    c.resize(w,h)
    for(const area of plots){
      c.focus(area.view,true)
      const f=portraitPose(c)
      close(f.x,c.x);close(f.y,c.y)
      const subject=c.toWorld({x:w*.89,y:h*.78})
      const shot=portraitPose(c,subject)
      const rx=540/shot.zoom,ry=675/shot.zoom
      assert(shot.x-rx>=-1e-7&&shot.x+rx<=W+1e-7)
      assert(shot.y-ry>=-1e-7&&shot.y+ry<=H+1e-7)
      assert(Math.abs(shot.x-subject.x)<=rx&&Math.abs(shot.y-subject.y)<=ry)
      assert(Math.abs(shot.x-c.x)+rx<=w/c.zoom/2+1e-7)
      assert(Math.abs(shot.y-c.y)+ry<=h/c.zoom/2+1e-7)
    }
  }
})
test('portable progress retains a free lens and stamps, rejecting non-finite or out-of-world lens positions',()=>{
  const game=fresh()
  game.view={x:911.827,y:688.32,scale:1.13476,spot:0}
  game.stamps=[1,8,3]
  assert.deepEqual(parseBackup(backupText(game)),game)
  for(const v of [{x:W+1},{y:-3},{scale:0},{scale:NaN},{x:'131'}]){
    const raw=JSON.parse(backupText(game))
    Object.assign(raw.game.view,v)
    const restored=parseBackup(JSON.stringify(raw))
    assert.equal(restored.view,null)
    assert.deepEqual(restored.stamps,game.stamps)
  }
})
