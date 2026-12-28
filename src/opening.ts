import type {Game} from './core/game'
import {art,decodeImage,Illustrations,ImageBatch,openingArt} from './illustrations'

const frame=()=>new Promise<void>(done=>requestAnimationFrame(()=>done()))

// The HTML already contains a self-contained welcome scene. Load the rest of
// the styles without holding up that first paint. A file:// copy has inline CSS.
async function gameStyle(){
  const link=document.querySelector<HTMLLinkElement>('#tea-game-css')
  if(!link)return
  if(link.dataset.failed)throw Error('Stylesheet unavailable')
  if(!link.sheet){
    await new Promise<void>((resolve,reject)=>{
      const finish=(ok:boolean)=>{
        clearTimeout(timeout)
        link.removeEventListener('load',ready)
        link.removeEventListener('error',failed)
        if(ok)resolve()
        else reject(Error('Stylesheet unavailable'))
      }
      const ready=()=>finish(true),failed=()=>finish(false)
      const timeout=setTimeout(failed,20_000)
      link.addEventListener('load',ready)
      link.addEventListener('error',failed)
    })
  }
  link.media='all'
}

export class Opening {
  private box=document.getElementById('tea-opening')!
  private track=this.box.querySelector<HTMLElement>('[role=progressbar]')!
  private text=this.box.querySelector<HTMLElement>('#tea-message')!
  private number=this.box.querySelector<HTMLElement>('#tea-percent')!
  private button=this.box.querySelector<HTMLButtonElement>('#tea-retry')!
  private stopped=false
  private cancelRetry?:()=>void
  private setProgress(n:number){
    this.box.style.setProperty('--progress',n+'%')
    this.track.setAttribute('aria-valuenow',String(n))
    this.number.textContent=n+'%'
  }
  private message(text:string){
    if(!this.stopped&&this.text.textContent!==text)this.text.textContent=text
  }
  private retry(){
    this.message('图片加载中断，请检查网络')
    this.button.textContent='重试加载'
    this.button.hidden=false
    return new Promise<void>(resolve=>{
      const resume=()=>{
        this.button.hidden=true
        this.button.onclick=null
        window.removeEventListener('online',resume)
        this.cancelRetry=undefined
        resolve()
      }
      this.cancelRetry=resume
      this.button.onclick=resume
      window.addEventListener('online',resume)
    })
  }
  private async load(batch:ImageBatch,images:Illustrations){
    let ready=false
    while(!ready&&!this.stopped){
      this.message('正在加载茶岛')
      let slow=false
      const timer=setTimeout(()=>{slow=true;this.message('还在加载，请稍候')},7500)
      ready=await batch.load(id=>images.prepare(id),percent=>{
        if(this.stopped)return
        this.setProgress(Math.min(99,percent))
        if(!slow)this.message(percent<65?'正在加载茶岛':percent<100?'正在布置庭院':'正在打开茶屋')
      })
      clearTimeout(timer)
      if(!ready&&!this.stopped)await this.retry()
    }
  }
  async prepare(s:Game,icon:string,offline:boolean,images:Illustrations){
    this.box.dataset.stage='loading'
    this.box.toggleAttribute('data-still',s.settings.reduced)
    this.button.hidden=true
    const ids=openingArt(s,icon,offline)
    await Promise.all([gameStyle(),this.load(new ImageBatch(ids),images)])
    // Auto lighting may have changed if the phone slept during a slow load.
    await frame()
    const current=art(s)
    if(current!==ids[0]){
      await this.load(new ImageBatch([current,'mini-'+current,current==='world-moon'?'night':'sun']),images)
    }
  }
  failed(){
    this.stopped=true
    this.cancelRetry?.()
    this.box.dataset.stage='failed'
    this.text.textContent='茶屋暂时没能打开，请重新加载'
    this.number.textContent=''
    this.button.hidden=false
    this.button.textContent='重新加载'
    this.button.onclick=()=>location.reload()
  }
  async reveal(hud:HTMLElement){
    // A decoded sprite in the pool doesn't guarantee that a newly inserted
    // <img> using it has been painted. Wait for the actual menu and a frame.
    await Promise.all(Array.from(hud.querySelectorAll('img'),image=>decodeImage(image)))
    await frame()
    this.setProgress(100)
    this.message('茶屋准备好啦')
    const instant=this.box.hasAttribute('data-returning')||this.box.hasAttribute('data-still')||
      matchMedia('(prefers-reduced-motion: reduce)').matches
    try{localStorage.setItem('bunny-teahouse.opened','1')}catch{/* Hint only. Never bypass decoding. */}
    if(!instant&&typeof this.box.animate==='function'){
      const transition=this.box.animate([{opacity:1},{opacity:0}],{duration:240,easing:'ease-in',fill:'forwards'})
      try{await transition.finished}catch{/* Finish entering if the animation was cancelled. */}
    }
    this.box.remove()
    document.getElementById('tea-opening-css')?.remove()
    performance.mark('tea-island-ready')
  }
}
