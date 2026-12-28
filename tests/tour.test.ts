import test from 'node:test'
import assert from 'node:assert/strict'
import { Tour, circuit, tourPose, tourSeconds } from '../src/core/tour'
import { Camera } from '../src/core/camera'
import { plot } from '../src/core/land'

test('the island trip is continuous, crosses every chapter and returns home with no visible gap',()=>{
  for(const [w,h] of [[375,812],[320,568],[844,390],[1366,768],[1920,1080],[768,1024]]){
    const visited=new Set<number>()
    const camera=new Camera()
    camera.resize(w,h)
    const tour=new Tour()
    let prev=tourPose(0,w<h)
    for(let i=0;i<=(tourSeconds+1)*60;i++){
      const pos=tour.advance(1/60,w<h)
      visited.add(pos.zone)
      assert(Math.hypot(pos.x-prev.x,pos.y-prev.y)<7)
      assert(Math.abs(pos.scale-prev.scale)<.015)
      camera.focus(pos,true,pos.scale)
      assert(camera.toScreen({x:0,y:0}).x<.001&&camera.toScreen({x:0,y:0}).y<.001)
      const right=camera.toScreen({x:1536,y:1024})
      assert(right.x>=w-.001&&right.y>=h-.001)
      prev=pos
    }
    assert.deepEqual([...visited],[...circuit])
    assert(tour.done)
    assert.equal(prev.zone,1)
    assert.equal(prev.x,plot(1).view.x)
    assert.equal(prev.y,plot(1).view.y)
  }
})
test('manual motion waits, skips both ways and loops from end to beginning',()=>{
  const tour=new Tour()
  tour.manual=true
  assert.equal(tour.advance(80,true).zone,1)
  tour.skip(-1)
  assert.equal(tour.advance(999,false).zone,9)
  for(const id of circuit){
    tour.skip(1)
    assert.equal(tour.advance(120,true).zone,id)
  }
  tour.skip(1)
  assert.equal(tour.advance(0,true).zone,1)
})
