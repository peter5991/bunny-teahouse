import type { Point } from './layout'

type Coords = [number, number]
export type Plot = {
  id:number, center:Point, view:Point, scale:number, mark:Point, seat:Point, label:string,
  story:string, ground: Point[][], slots:Record<string,Point>, homes:Point[]
}
const xy=([x,y]:Coords):Point=>({x,y})
function place(id:number,center:Coords,view:Coords,scale:number,mark:Coords,seat:Coords,
    label:string,story:string,ground:Coords[][],slots:Record<string,Coords>,homes:Coords[]):Plot{
  return { id,center:xy(center),view:xy(view),scale,mark:xy(mark),seat:xy(seat),label,story,
    ground:ground.map(ring=>ring.map(xy)),homes:homes.map(xy),
    slots:Object.fromEntries(Object.entries(slots).map(([key,p])=>[key,xy(p)])) }
}
// The painted island is one 1536 × 1024 space. Footprints follow the banks and the
// INSIDE of the railings. There can be two separate floors connected by stairs.
export const plots=[
  place(1,[712,508],[732,423],1,[697,251],[600,524],
    '第一炉茶','清晨开门时，檐下的灯还亮着。两串小脚印从茶桌一直走到了草地上。',[
    [[534,506],[585,463],[682,432],[773,422],[809,407],[918,457],[876,510],[786,577],[688,593],[583,570],[536,534]],
    [[685,355],[762,330],[823,308],[857,316],[796,345],[722,372]]],
    {table:[802,471],cushion:[638,536],bean:[712,570]},[[802,545],[744,350],[593,486],[701,463]]),
  place(2,[1133,463],[1136,402],1.13,[1034,372],[1187,431],
    '溪上的红亭','竹筒满了，啪嗒一声。两片睡莲叶跟着颤了颤，桥下游过一尾小鱼。',[
    [[1012,469],[1085,425],[1135,408],[1200,416],[1229,447],[1190,475],[1179,497],[1089,503],[1011,484]]],
    {table:[1204,454],chair:[1143,481],lantern:[1046,473],bath:[1101,446]},[[1079,492],[1126,417],[1162,450],[1020,471]]),
  place(3,[249,165],[265,166],1.08,[253,97],[189,132],
    '落樱小径','抬头数到第三棵花树，有片花瓣落在鼻尖上。沿着花香就能找到甜点。',[
    [[115,136],[235,90],[313,88],[382,119],[401,159],[364,186],[262,220],[190,209],[159,190]]],
    {table:[325,125],flowers:[219,180],cake:[289,193]},[[256,113],[370,153],[181,175],[240,213]]),
  place(4,[1324,631],[1329,591],1.14,[1421,529],[1440,619],
    '望远镜里的月亮','望远镜架在云海的边缘。傍晚来得早，能看见第一颗星星亮起来。',[
    [[1187,628],[1257,600],[1365,565],[1367,600],[1422,620],[1490,594],[1406,650],[1348,666],[1261,663]]],
    {bean:[1247,627],atlas:[1373,639],scope:[1309,610]},[[1353,592],[1407,624],[1298,652],[1215,630]]),
  place(5,[1294,193],[1302,173],1.15,[1300,112],[1380,192],
    '山里的暖泉','风把竹叶吹进了温泉，叶子打了个旋，又慢悠悠地漂到石头旁。',[
    [[1175,190],[1223,166],[1327,153],[1411,160],[1421,191],[1381,215],[1296,231],[1209,209]]],
    {table:[1226,190],plum:[1284,175],pool:[1352,208]},[[1398,182],[1248,211],[1328,163],[1193,189]]),
  place(6,[326,442],[305,404],1.05,[139,368],[201,466],
    '面包的香气','木柴在窑肚里噼啪响。刚出炉的面包要先掰一半，留给循着香味来的小客人。',[
    [[180,461],[255,408],[278,376],[373,368],[439,401],[458,442],[406,484],[313,507],[246,495]]],
    {bean:[353,480],oven:[269,447],bread:[340,425]},[[310,397],[409,428],[252,478],[378,459]]),
  place(7,[957,143],[944,166],1.19,[950,91],[854,202],
    '竹影里的书签','书架最里头有一本空白的日记。阳光穿过竹叶，替你在第一页写下了今天的天气。',[
    [[883,147],[935,131],[986,118],[1038,134],[948,164]],
    [[796,185],[875,181],[912,198],[951,194],[930,220],[900,200],[875,202],[854,215]]],
    {table:[820,191],bamboo:[995,137],shelf:[931,147]},[[929,207],[1020,137],[879,194],[955,151]]),
  place(8,[1104,858],[1082,804],1.04,[1039,721],[1205,816],
    '等风的邮筒','红色邮筒正等一阵东风。写下想念的名字，爪印就是最好的邮票。',[
    [[914,825],[1008,805],[1103,799],[1186,773],[1241,777],[1284,822],[1210,895],[1105,926],[999,916],[910,879]]],
    {bean:[1167,875],desk:[993,863],post:[1066,845]},[[1103,896],[1158,824],[965,823],[1199,890]]),
  place(9,[285,702],[265,676],1.04,[113,602],[214,747],
    '枫树下的鼓点','第一声鼓响，枫叶就落了下来。兔兔们把最红的那片夹进了祭典的邀请函。',[
    [[172,693],[245,625],[310,649],[378,623],[387,668],[348,737],[290,776],[212,769]]],
    {table:[246,666],stall:[340,679],drum:[278,728]},[[307,756],[199,706],[369,653],[288,651]]),
  place(10,[642,788],[641,745],1,[625,642],[756,807],
    '最后一盏灯','灯从小路那头一盏盏亮起来，刚好围成一个圆。还有一张椅子，留给绕岛回来的你。',[
    [[449,753],[532,706],[620,685],[719,707],[823,743],[818,801],[686,882],[559,857],[463,799]]],
    {bean:[689,835],gate:[548,777],feast:[632,759]},[[620,830],[701,746],[495,795],[597,715]]),
]
export const plot=(zone:number)=>plots[zone-1]
function inside({x,y}:Point,ring:Point[]) {
  let result=false
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const a=ring[i],b=ring[j]
    if((a.y>y)!==(b.y>y)&&x<(b.x-a.x)*(y-a.y)/(b.y-a.y)+a.x)result=!result
  }
  return result
}
export function onFloor(p:Point,zone:number) {
  return !!plot(zone)?.ground.some(poly=>inside(p,poly))
}
export const groundAt=(p:Point)=>plots.find(area=>onFloor(p,area.id))?.id
export function closestPlot(p:Point) {
  let best=plots[0],distance=Infinity
  for(const a of plots){
    // Both ends of a scenic stop (landmark and lawn) belong to the same chapter.
    const d=Math.min(...[a.view,a.center,a.mark].map(q=>Math.hypot(p.x-q.x,p.y-q.y)))
    if(d<distance){distance=d;best=a}
  }
  return best
}

