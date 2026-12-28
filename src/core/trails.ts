/**
 * Foot positions on the 1536 × 1024 meadow painting. Coordinates refer to
 * physical ground, independently of camera zoom, room selection and sprite size.
 */
import type { Point } from './layout'
import { plots } from './land'

type XY = [number,number]
type Edge = [number,number]
type Field = { outline:Point[], nodes:number[] }
const position = ([x,y]:XY):Point => ({x,y})
const copy = ({x,y}:Point):Point => ({x,y})
const distance = (a:Point,b:Point) => Math.hypot(b.x-a.x,b.y-a.y)
const epsilon = 1e-6

/** Edges are bidirectional pairs of indices into trailNodes. */
export const trailNodes:Point[] = []
export const trailEdges:Edge[] = []
const links:{node:number, cost:number}[][] = []
const fields:Field[] = []
const roads:Edge[] = []

function node([x,y]:XY) {
  const existing = trailNodes.findIndex(p=>p.x===x && p.y===y)
  if (existing>=0) return existing
  links.push([])
  return trailNodes.push({x,y})-1
}

function connect(a:number,b:number) {
  if (a===b || links[a].some(e=>e.node===b)) return
  const cost = distance(trailNodes[a],trailNodes[b])
  links[a].push({node:b,cost})
  links[b].push({node:a,cost})
  trailEdges.push([a,b])
}

function road(...points:XY[]) {
  const ids = points.map(node)
  for (let i=1;i<ids.length;i++) {
    connect(ids[i-1],ids[i])
    roads.push([ids[i-1],ids[i]])
  }
}

function project(p:Point,a:Point,b:Point):Point {
  const dx=b.x-a.x, dy=b.y-a.y
  const t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy)))
  return {x:a.x+dx*t,y:a.y+dy*t}
}

function inside(p:Point, polygon:Point[]) {
  let hit=false
  for (let i=0,j=polygon.length-1; i<polygon.length; j=i++) {
    const a=polygon[j], b=polygon[i]
    const cross=(p.y-a.y)*(b.x-a.x)-(p.x-a.x)*(b.y-a.y)
    if (Math.abs(cross)<epsilon && (p.x-a.x)*(p.x-b.x)<=epsilon && (p.y-a.y)*(p.y-b.y)<=epsilon) return true
    if ((a.y>p.y)!==(b.y>p.y) && (cross>0)===(b.y>a.y)) hit=!hit
  }
  return hit
}

// Both endpoints are on the same grass or wood surface. A concave edge may
// still obstruct a diagonal (tree roots, a bookshelf, a railing or a rock).
function visible(a:Point,b:Point,polygon:Point[]) {
  const dx=b.x-a.x, dy=b.y-a.y
  const cuts=[0,1]
  // The segment can only enter or leave a field where it meets its outline.
  // Check each interval, including tangencies and travel along an edge.
  for (let i=0,j=polygon.length-1;i<polygon.length;j=i++) {
    const p=polygon[j], q=polygon[i]
    const ex=q.x-p.x, ey=q.y-p.y, det=dx*ey-dy*ex
    if (Math.abs(det)<epsilon) continue
    const t=((p.x-a.x)*ey-(p.y-a.y)*ex)/det
    const u=((p.x-a.x)*dy-(p.y-a.y)*dx)/det
    if (t>0 && t<1 && u>=-epsilon && u<=1+epsilon) cuts.push(t)
  }
  cuts.sort((x,y)=>x-y)
  for (let i=1;i<cuts.length;i++) {
    if (cuts[i]-cuts[i-1]<epsilon) continue
    const t=(cuts[i]+cuts[i-1])/2
    if (!inside({x:a.x+dx*t,y:a.y+dy*t},polygon)) return false
  }
  return true
}

function field(outline:XY[], ...points:XY[]) {
  const polygon=outline.map(position), ids=points.map(node)
  for (const [i,a] of ids.entries()) {
    for (const b of ids.slice(i+1)) {
      if (visible(trailNodes[a],trailNodes[b],polygon)) connect(a,b)
    }
  }
  fields.push({outline:polygon,nodes:ids})
}

// The first ten nodes are the centers of the corresponding ten gathering spots.
const centers=plots.map(({center}):XY=>[center.x,center.y])
centers.forEach(node)
const [tea,pavilion,cherry,stars,spa,oven,books,post,maple,lanterns]=centers

// 1. The tea counter and lawn connect only at their shared staircase.
const teaStep:XY=[796,355], teaFoot:XY=[822,398], teaWest:XY=[536,489]
const teaEast:XY=[932,452], teaNorth:XY=[899,399], teaSouth:XY=[636,598]
field([[679,355],[720,337],[760,327],[823,307],[859,316],[796,356],[788,359],[767,368],[722,377]],
  [736,353],[796,332],teaStep)
road(teaStep,[806,371],[817,386],teaFoot)
field([[522,485],[561,476],[587,452],[644,425],[729,425],[769,418],[789,397],[818,390],
       [853,374],[884,375],[907,393],[932,442],[944,458],[928,475],[913,501],[875,517],
       [824,564],[785,594],[764,600],[730,589],[684,596],[636,607],[579,574],[529,535],[523,505]],
  tea,[783,452],[849,418],[581,496],teaFoot,teaNorth,teaSouth,teaEast,teaWest)

// 2. Enter the riverside garden between the red pavilion and the bamboo fountain.
const pavilionGate:XY=[1009,451], pavilionSouth:XY=[1084,500]
field([[994,448],[1023,438],[1060,428],[1097,408],[1157,398],[1199,411],[1231,421],
       [1231,448],[1190,476],[1179,498],[1121,505],[1084,505],[1010,485],[1010,466]],
  pavilion,pavilionGate,pavilionSouth,[1069,457],[1189,433])
road(teaEast,[946,457],[974,456],pavilionGate)

// 3. The tree line breaks at the western footpath and the greenhouse.
const cherryEast:XY=[394,179], cherryWest:XY=[130,250], cherryNorth:XY=[410,154]
field([[105,135],[157,116],[191,106],[235,88],[256,78],[313,87],[368,109],[414,135],
       [428,153],[401,172],[390,193],[348,193],[311,205],[267,231],[224,226],[176,209],
       [144,226],[130,256],[93,264],[111,231],[133,196]],
  cherry,[226,154],[315,147],cherryEast,cherryWest,cherryNorth,[148,208])

// 4. The observatory has a stair facing the post office and a lane coming
// from the low bridge. The telescope pedestal occupies the northeast corner.
const rear:XY=[1267,596], front:XY=[1210,664]
field([[1167,639],[1186,626],[1222,610],[1280,586],[1348,564],[1375,565],[1367,599],[1422,619],
       [1492,591],[1503,592],[1493,610],[1427,645],[1372,673],[1291,669],[1240,660],[1200,668]],
  stars,rear,front,[1242,642],[1372,638],[1420,625],[1449,621])
road(front,[1196,685],[1178,715],[1170,725],[1196,741],[1215,749],[1199,766])

// 5. Lower lip of the hot springs, away from the rocks and waterfall.
const spaGate:XY=[1171,155]
field([[1169,148],[1220,159],[1272,151],[1330,150],[1365,136],[1429,156],
       [1433,190],[1399,207],[1380,217],[1340,226],[1285,237],[1245,221],[1202,207],[1175,191]],
  spa,spaGate,[1207,182],[1361,175])
road(spaGate,[1152,161],[1129,171],[1122,184],[1132,203],[1119,216],[1094,222],[1073,236],[1053,246],[1051,260])
// Follow the crown of each bridge between the handrails.
road([1051,260],[1037,253],[1016,252],[995,255],[974,272],[950,281])
road([950,281],[932,306],[937,322],[953,344],[948,361],[909,383],teaNorth)
road(teaEast,[934,479],[931,494],[950,519],[960,530],[1014,534],[1050,535],[1087,539])
road(pavilionSouth,[1080,515],[1079,532],[1087,539])
road([1087,539],[1111,528],[1139,524],[1163,530],[1194,547],[1220,554],[1242,563],[1255,570],rear)

// 6. Open lawn in front of the bakery, with no shortcut through the oven.
const ovenEast:XY=[490,416], ovenSouth:XY=[367,518]
field([[160,454],[192,432],[254,407],[264,366],[313,359],[359,362],[407,373],[437,383],
       [439,401],[456,408],[478,408],[500,408],[489,427],[461,431],[458,443],[431,466],[421,480],
       [386,496],[364,529],[296,516],[264,501],[245,495],[198,473],[174,469]],
  oven,[220,452],[397,424],ovenEast,ovenSouth)
road(teaWest,[517,482],[514,462],[497,439],[498,421],ovenEast)
road([498,421],[502,405],[484,383],[434,359],[411,322])
road([517,482],[477,493],[449,505],[430,536],[399,534],[369,536],ovenSouth)

// 7. Preserve the height change between the bamboo deck and its lower lawn.
const bookStep:XY=[921,161], bookFoot:XY=[906,195], southBank:XY=[847,224]
field([[870,138],[906,123],[932,130],[986,117],[1039,134],[1001,148],[933,170],[882,148]],
  books,bookStep,[904,144],[975,139])
road(bookStep,[914,175],[908,187],bookFoot)
field([[776,177],[843,178],[881,180],[919,193],[981,176],[1034,168],[1068,196],[1108,194],
       [1123,204],[1082,221],[1055,200],[1038,188],[1015,186],[991,193],[960,210],[930,230],
       [907,213],[898,202],[869,207],[862,230],[831,226],[817,203]],
  [851,196],[930,201],[945,193],[997,181],[1027,181],[1038,188],[1070,201],bookFoot,southBank,[793,179],[1109,199])
road([1109,199],[1132,203])
road(southBank,[902,244],[925,268],[950,281])

// Arc around the rear of the tea house via the path by the flower nursery.
road(cherryNorth,[435,155],[466,148],[493,141],[512,139],[537,141],[553,149],[570,159],
     [581,164],[591,169],[614,181],[633,197])
road(cherryWest,[111,280],[155,278],[211,275],[252,282],[299,282])
road(cherryEast,[394,192],[406,209],[390,227],[329,250],[299,282])
road([299,282],[327,301],[381,311],[411,322],[449,293],[484,286],[532,274],[571,255])
road([571,255],[591,237],[608,217],[633,197],[666,182],[689,173],[727,161],[736,176],[766,182],[779,178],[793,179])

// 8. The post office path skirts the building, meeting its steps from below.
const postGate:XY=[911,811], postEast:XY=[1199,766]
field([[893,815],[964,796],[1050,802],[1145,782],[1184,748],[1245,765],[1299,805],
       [1305,834],[1247,862],[1217,895],[1199,902],[1161,910],[1112,939],[1034,925],[958,912],[912,887]],
  post,postGate,postEast,[981,832],[1240,820],[1140,795])
road(postGate,[895,808],[940,798],[961,792],[979,777],[992,765])

// 9. The big maple leaves space below its branches. Stay on the clear side of
// the trunk, bunting poles, stones and flower beds.
const mapleNorth:XY=[304,562], mapleEast:XY=[365,728]
field([[133,725],[171,691],[212,653],[245,624],[269,623],[254,568],[314,550],
       [352,557],[416,583],[431,616],[393,659],[387,669],[361,718],[374,740],[357,783],
       [334,772],[290,784],[257,801],[185,770],[125,752]],
  maple,mapleNorth,mapleEast,[345,650],[228,741])
road([369,536],[311,541],mapleNorth)

// 10. Openings in the festival ropes between the posts.
const eastGate:XY=[833,773], westGate:XY=[441,771], northGate:XY=[670,685]
field([[409,766],[462,731],[490,704],[565,673],[625,682],[665,674],[732,683],[764,710],
       [823,725],[846,767],[829,820],[756,853],[713,897],[653,914],[596,902],
       [515,859],[482,827],[437,804]],
  lanterns,eastGate,westGate,northGate,[645,900])
road(mapleEast,[382,742],[375,764],[410,772],westGate)
road([430,536],[475,557],[514,580],[536,625],[483,652],[453,682],[407,714],[382,742])
road([536,625],[592,629],[634,624],teaSouth)
road([634,624],[684,636],northGate)
road([684,636],[756,645],[810,656],[830,622],[879,599],[904,577],[952,546],[960,530])
road([810,656],[842,676],[877,703],[871,727],[888,749],[891,772],[895,808])
road(eastGate,[862,771],[891,772])
road([895,808],[878,838],[890,874],[827,909],[769,922],[701,940],[643,945],[645,900])
road([643,945],[529,940],[466,927],[420,894],[357,889],[311,838],[365,796],[375,764])

// A walk can be interrupted on a curved road or halfway across a bridge. Attach
// to the current segment, so rerouting never snaps the rabbit back to its origin.
type Anchor = { p:Point, field?:Field, road?:Edge }
function anchor(p:Point):Anchor {
  const field=fields.find(f=>inside(p,f.outline))

  let nearest!:Anchor, best=Infinity
  for (const road of roads) {
    const q=project(p,trailNodes[road[0]],trailNodes[road[1]])
    const d=distance(p,q)
    if (d<epsilon) return {p,road,field}
    if (d<best) { best=d; nearest={p:q,road} }
  }
  if (field) return {p,field}
  // A seated or moving sprite may be just outside a drawn floor boundary.
  for (const field of fields) {
    const polygon=field.outline
    for (let i=0,j=polygon.length-1;i<polygon.length;j=i++) {
      const q=project(p,polygon[j],polygon[i]), d=distance(p,q)
      if (d<best) { best=d; nearest={p:q,field} }
    }
  }
  return nearest
}

function exits({p,field,road}:Anchor) {
  const nodes=field ? field.nodes.filter(i=>visible(p,trailNodes[i],field.outline)) : []
  if (road) nodes.push(...road)
  return nodes
}

function route(a:Anchor,b:Anchor):Point[] {
  if (a.field && a.field===b.field && visible(a.p,b.p,a.field.outline)) return []
  if (a.road && a.road===b.road) return []

  // Multi-source Dijkstra. Using every visible gate of each lawn avoids
  // detours through its center and selects the best approach to the far end.
  const size=trailNodes.length
  const costs=new Float64Array(size).fill(Infinity), done=new Uint8Array(size)
  const previous=new Int32Array(size).fill(-1)
  for (const i of exits(a)) costs[i]=distance(a.p,trailNodes[i])
  const goals=exits(b)
  let best=Infinity,last=-1
  for (;;) {
    let current=-1, cost=best
    for (let i=0;i<size;i++) {
      if (!done[i] && costs[i]<cost) {current=i; cost=costs[i]}
    }
    if (current<0) break
    done[current]=1
    if (goals.includes(current)) {
      const total=cost+distance(b.p,trailNodes[current])
      if (total<best) { best=total; last=current }
    }
    for (const edge of links[current]) {
      const next=cost+edge.cost
      if (next<costs[edge.node]) {
        costs[edge.node]=next
        previous[edge.node]=current
      }
    }
  }
  const points:Point[]=[]
  for (let i=last;i>=0;i=previous[i]) points.push(trailNodes[i])
  return points.reverse()
}

/** Ground-to-ground walk, including both endpoints. Safe for callers to consume or mutate. */
export function trail(from:Point,to:Point):Point[] {
  if (distance(from,to)<epsilon) return [copy(from),copy(to)]
  const a=anchor(from), b=anchor(to)
  const out=[copy(from)]
  for (const p of [a.p,...route(a,b),b.p]) {
    if (distance(out[out.length-1],p)>epsilon && distance(p,to)>epsilon) out.push(copy(p))
  }
  out.push(copy(to))
  return out
}

