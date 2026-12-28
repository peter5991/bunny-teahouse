// Verify both distributables and simulate an offline service worker with no browser or desktop.
import { readFile, readdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import { standalone, mime } from './package.mjs'
import { serve } from './serve.mjs'

const root=fileURLToPath(new URL('../',import.meta.url))
const dist=join(root,'dist')
const bytes=async name=>readFile(join(dist,name))
const pages=new Map()
async function collect(prefix=''){
  for (const e of await readdir(join(dist,prefix),{withFileTypes:true})){
    const path=prefix+e.name
    if(e.isDirectory())await collect(path+'/')
    else if(e.isFile()&&path!=='sw.js')pages.set(path,await bytes(path))
  }
}
await collect()
const files=new Map([...pages].sort(([a],[b])=>a<b?-1:1))
const html=await readFile(join(root,'release','兔兔茶屋.html'),'utf8')
assert.equal(standalone(files)===html,true,'single-file version must contain exactly the packaged game')
// The welcome scene must be printable from the HTML response alone. A
// render-blocking link or a missing glyph would leave a slow phone blank.
const online=files.get('index.html').toString('utf8')
const entry=online.match(/<style id="tea-opening-css">([\s\S]*?)<\/style>/)?.[1]
assert(entry&&entry.includes('@keyframes tea-drink')&&entry.includes('prefers-reduced-motion'))
assert(online.includes('id="tea-opening"')&&online.indexOf('id="tea-opening"')<online.indexOf('id="app"'))
assert(online.includes('role="progressbar"')&&online.includes('aria-busy="true"'))
assert(online.match(/<link rel="stylesheet"[^>]*media="print"[^>]*>/))
const art=new Map([...entry.matchAll(/--([\w-]+):url\("([^"]+)"\)/g)].map(m=>[m[1],m[2]]))
for(const id of ['sky','mist-ready','mist-action','mist-done','table','leaf','blossom','tea-title']){
  const data=art.get(id)
  assert(data,id)
  assert(data.startsWith('data:image/'))
  const pic=await sharp(Buffer.from(data.split(',')[1],'base64')).metadata()
  assert(pic.width>0&&pic.height>0)
}
assert(online===files.get('island.html').toString('utf8'))
assert(html.includes('id="tea-opening-css"')&&!html.includes('id="tea-game-css"'))
const embedded=JSON.parse(html.match(/window\.__TEA_ASSETS__=(\{.*?\})<\/script>/s)[1])
assert(html.includes('zcool-kuaile-ofl'))
assert(!/<script[^>]+\bsrc=/i.test(html))
assert(!/<link\b[^>]+rel="(?:stylesheet|manifest)"/i.test(html))
let images=0
for (const [name,content] of files){
  assert(content.length>0,name)
  if(/^img\//.test(name)){
    const info=await sharp(content).metadata()
    assert(info.width>0&&info.height>0,name)
    if(name.endsWith('.webp'))assert.equal(info.format,'webp',name)
    images++
  }
  if(/^(?:img|audio)\//.test(name)&&!name.endsWith('.png')){
    assert.equal(embedded[name].startsWith('data:'+mime(name)+';base64,'),true,name)
    assert(Buffer.from(embedded[name].split(',')[1],'base64').equals(content),name)
  }
}
const events={}
const cache=new Map()
const {server,url}=await serve({dist,port:0})
const worker=await bytes('sw.js')
let bundleKey
let isUpdate=false
const caches={
  async open(key){
    bundleKey=key
    return {async addAll(requests){
      for(const req of requests){
        const reusable=!isUpdate&&/\.(?:webp|woff2)$/.test(req.url)
        assert.equal(req.cache,reusable?'default':'reload',req.url)
      }
      if(isUpdate)return
      for (let i=0;i<requests.length;i+=6)await Promise.all(requests.slice(i,i+6).map(async req=>{
        const response=await fetch(req)
        assert.equal(response.status,200,req.url)
        const data=Buffer.from(await response.arrayBuffer())
        const path=decodeURIComponent(req.url.slice(url.length))
        assert(data.equals(files.get(path)),path)
        assert.equal(response.headers.get('content-type'),mime(path))
        cache.set(req.url,new Response(data,{headers:response.headers}))
      }))
    }}
  },
  async keys(){return [bundleKey]},
  async match(name,opts){
    assert.equal(opts.cacheName,bundleKey)
    return cache.get(name)?.clone()
  }
}
let controlled=false
const self={registration:{scope:url},clients:{async claim(){controlled=true}},
  addEventListener(type,fn){events[type]=fn}}
function handle(type,req){
  let response
  const receive=value=>{response=value}
  events[type]({request:req,waitUntil:receive,respondWith:receive})
  return response
}
try {
  runInNewContext(worker.toString(),{caches,self,URL,Request,Response,fetch(){throw Error('cache miss')}})
  assert.equal((await fetch(url)).status,200)
  await handle('install')
  await handle('activate')
  assert(controlled)
  assert.equal(cache.size,files.size)
  isUpdate=true
  self.registration.active={}
  await handle('install')
}finally{
  server.closeAllConnections()
  await new Promise(resolve=>server.close(resolve))
}
const offline=async(path,headers)=>handle('fetch',new Request(url+path,{headers}))
for(const [path,data] of files){
  const res=await offline(path==='index.html'?'?start=1':path)
  assert.equal(res.status,200,path)
  assert(Buffer.from(await res.arrayBuffer()).equals(data),path)
}
for (const path of ['audio/bgm.mp3','audio/spring.mp3','audio/fx.wav']){
  const response=await offline(path,{Range:'bytes=5-80'})
  assert.equal(response.status,206)
  assert(Buffer.from(await response.arrayBuffer()).equals(files.get(path).subarray(5,81)))
  assert.equal((await offline(path,{Range:'bytes=99999999-'})).status,416)
}
assert.equal(await offline('missing.img'),undefined)
console.log('OK · '+images+' images · '+art.size+' inline welcome assets · '+Object.keys(embedded).length+' embedded images/audio · '+cache.size+' HTTP and offline cache matches · 3 range checks')
console.log('PWA '+bundleKey.split('|').pop()+' · single file '+(Buffer.byteLength(html)/1048576).toFixed(2)+' MiB')
