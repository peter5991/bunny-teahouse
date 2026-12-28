import test from 'node:test'
import assert from 'node:assert/strict'
import { plots, plot } from '../src/core/land'
import { grid, type Point } from '../src/core/layout'
import { trail, trailEdges, trailNodes } from '../src/core/trails'

const pos = (x:number,y:number):Point => ({x,y})
const key = (p:Point) => [p.x,p.y].join(',')
const distance = (a:Point,b:Point) => Math.hypot(a.x-b.x,a.y-b.y)
const length = (path:Point[]) => path.slice(1).reduce((sum,q,i)=>sum+distance(q,path[i]),0)
const lerp = (a:Point,b:Point,t:number) => pos(a.x+t*(b.x-a.x),a.y+t*(b.y-a.y))
const between = (a:number,b:number) => trail(plot(a).center,plot(b).center)

test('all ten plot centers and all paths form one undirected world in image pixels',()=>{
  assert.equal(plots.length,10)
  assert.deepEqual(trailNodes.slice(0,10),plots.map(p=>p.center))
  assert.equal(new Set(trailNodes.map(key)).size,trailNodes.length)
  for (const {x,y} of trailNodes) assert.ok(x>=0 && x<1536 && y>=0 && y<1024)

  const links=trailNodes.map(()=>new Set<number>())
  for (const [a,b] of trailEdges) {
    assert.ok(links[a] && links[b] && a!==b && !links[a].has(b))
    links[a].add(b)
    links[b].add(a)
  }
  const seen=new Set([0])
  for (const i of seen) for (const j of links[i]) seen.add(j)
  assert.equal(seen.size,trailNodes.length)

  const index=new Map(trailNodes.map((p,i)=>[key(p),i]))
  for (const a of plots) for (const b of plots) {
    if (a===b) continue
    const path=between(a.id,b.id)
    assert.deepEqual(path[0],a.center)
    assert.deepEqual(path.at(-1),b.center)
    assert.equal(new Set(path.map(key)).size,path.length)
    assert.ok(Math.abs(length(path)-length(between(b.id,a.id)))<1e-6)
    for (let i=1;i<path.length;i++) {
      const p=index.get(key(path[i-1]))!, q=index.get(key(path[i]))!
      assert.ok(links[p].has(q),'off-network jump between plots '+a.id+' and '+b.id)
    }
  }
})

test('clear ground is direct and each plot can be entered from every resident and furniture position',()=>{
  for (const area of plots) {
    const from=area.center, to=lerp(from,area.homes[0],.04)
    assert.deepEqual(trail(from,to),[from,to])
    const dest=plot(area.id===1?8:1).center
    for (const p of [area.seat,...area.homes,...Object.values(area.slots)]) {
      const path=trail(p,dest)
      assert.deepEqual(path[0],p)
      assert.deepEqual(path.at(-1),dest)
      assert.ok(path.length>2 && new Set(path.map(key)).size===path.length)
    }
  }
  for (const [start,end] of [
    [pos(612,539),pos(852,463)], [pos(701,355),pos(811,322)],
    [pos(889,144),pos(994,138)], [pos(500,787),pos(741,757)],
    [pos(190,140),pos(347,171)], [pos(953,837),pos(1198,821)],
  ]) assert.deepEqual(trail(start,end),[start,end])
})

test('all placeable feet can reach a different chapter from their own floor',()=>{
  const nodes=new Set(trailNodes.map(key))
  for (const [i,points] of grid.entries()) {
    const goal=plots[(i+4)%plots.length].center
    for (const p of points) {
      const path=trail(p,goal)
      assert.ok(path.length>2 && nodes.has(key(path[1])),'no visible exit at '+key(p))
    }
  }
})

function through(path:Point[], ...waypoints:Point[]) {
  let cursor=0
  for (const p of path) {
    if (cursor<waypoints.length && key(p)===key(waypoints[cursor])) cursor++
  }
  assert.equal(cursor,waypoints.length,'missing passage in '+path.map(key).join(' → '))
}

test('decks have distinct stairs and the telescope has a solid pedestal',()=>{
  const tea=pos(744,350), lawn=pos(719,551), books=pos(1020,137), bamboo=pos(929,207)
  through(trail(tea,lawn),pos(796,355),pos(817,386),pos(822,398))
  through(trail(bamboo,books),pos(906,195),pos(914,175),pos(921,161))
  through(trail(books,tea),pos(914,175),pos(847,224),pos(899,399),pos(822,398),pos(796,355))
  through(between(8,4),pos(1178,715),pos(1196,685),pos(1210,664))
  const around=trail(pos(1352,579),pos(1482,603))
  assert.ok(around.some(p=>p.y>618))
})

test('the two river crossings follow the bridge arches in both directions',()=>{
  const upper=[pos(974,272),pos(1016,252),pos(1051,260)]
  const lower=[pos(1087,539),pos(1139,524),pos(1194,547)]
  through(between(1,5),...upper)
  through(between(5,2),...upper.slice().reverse())
  through(between(2,4),...lower,pos(1255,570),pos(1267,596))
  through(between(4,1),...lower.slice().reverse())
  // The pavilion lawn has access to the near end of the low bridge.
  assert.ok(length(between(2,4))<400)
  assert.ok(length(between(3,7))<825)
})

test('painted hazards remain clear along whole segments, including bends out of sight of a gate',()=>{
  // Inset rectangles within water, buildings, tree trunks, large stones and bushes.
  const blocked=[
    [1001,285,1049,300],[1100,321,1198,334],[1263,365,1400,419],[1292,422,1371,466],
    [1116,557,1161,590],[1045,615,1113,638],[1245,116,1311,134],
    [609,255,815,305],[665,236,806,278],[731,208,795,250],[975,716,1101,757],
    [911,88,984,115],[1005,372,1056,425],[1380,548,1467,598],[111,361,224,409],
    [92,612,139,688],[55,206,94,244],[415,184,528,224],[541,418,586,446],
    [464,444,490,461],[478,512,517,544],[960,475,997,494],[860,273,909,303],
  ]
  function clear(a:Point,b:Point) {
    const n=Math.ceil(distance(a,b)/2)
    for (let i=0;i<=n;i++) {
      const {x,y}=lerp(a,b,i/n)
      if (blocked.some(([l,t,r,u])=>l<=x && x<=r && t<=y && y<=u)) {
        assert.fail('obstructed at '+key({x,y})+' on '+key(a)+' → '+key(b))
      }
    }
  }
  for (const [i,j] of trailEdges) clear(trailNodes[i],trailNodes[j])
  for (const area of plots) for (const p of [...area.homes,...Object.values(area.slots),area.seat]) {
    const path=trail(p,area.center)
    for (let i=1;i<path.length;i++) clear(path[i-1],path[i])
  }
})

test('redirecting mid-hop never backtracks to an entrance on the same segment',()=>{
  for (const [i,j] of trailEdges) {
    const a=trailNodes[i],b=trailNodes[j],middle=lerp(a,b,.25)
    for (const goal of [a,b]) {
      const path=trail(middle,goal)
      assert.deepEqual(path[0],middle)
      assert.deepEqual(path.at(-1),goal)
      assert.ok(Math.abs(length(path)-distance(middle,goal))<1e-6,'detour on '+key(a)+' → '+key(b))
    }
  }
  const crossing=pos(1125,526)
  assert.deepEqual(trail(crossing,plot(4).center)[1],pos(1139,524))
  assert.deepEqual(trail(crossing,plot(2).center)[1],pos(1111,528))
})

test('paths contain fresh points only, even for a stationary actor',()=>{
  const actor={...plot(1).center,id:'milk'}
  assert.deepEqual(trail(actor,actor),[plot(1).center,plot(1).center])
  const path=trail(actor,plot(5).center)
  const before=structuredClone(path)
  for (const p of path) p.x=-100
  assert.deepEqual(trail(actor,plot(5).center),before)
  assert.deepEqual(actor,{x:712,y:508,id:'milk'})
})

