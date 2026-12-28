import { asset, downloadFile, invitationURL, jpegFile } from './assets'
import { button, img, svg } from './ui'

// Always share the clean play address. Current path, query string, player
// state and local file names never enter an invitation.
export const PLAY_URL = 'https://peter5991.github.io/bunny-teahouse/'

export function invitation() {
  return `<section class="invite">
    <div class="invite-top">${img('mist-cup')}<span>来岛上喝杯茶吧<small>扫码试玩 · 无需登录</small></span></div>
    <img class="invite-code" src="${asset('invite-qr')}" alt="兔兔茶屋试玩二维码">
    <input aria-label="试玩网址" readonly spellcheck="false" value="${PLAY_URL}">
    <p class="tip">朋友会在自己的浏览器里经营茶屋。<br>链接里没有你的进度或照片。</p>
    <div class="buttons">${button('inviteCard',svg('down')+'保存邀请卡','secondary')}${button('copyInvite','复制链接','primary')}</div>
  </section>`
}

export async function copyInvitation(field:Pick<HTMLInputElement,'isConnected'|'focus'|'select'>,clipboard?:Pick<Clipboard,'writeText'>){
  try {
    if(!clipboard)throw Error('Manual copy required')
    await clipboard.writeText(PLAY_URL)
    return '试玩链接已复制'
  }catch{
    if(field.isConnected){field.focus();field.select()}
    return '请长按已选中的网址复制，或按 Ctrl+C'
  }
}

export async function downloadInvitation(){
  const source=invitationURL()
  let file:Blob
  if(source.startsWith('data:'))file=jpegFile(source)
  else{
    const response=await fetch(source)
    if(!response.ok)throw Error('Invitation unavailable')
    file=await response.blob()
  }
  downloadFile(file,'兔兔茶屋-试玩邀请.jpg')
}

export function saveMessage(time:number,unavailable:boolean) {
  if(unavailable)return '本机保存失败，请到「迁移进度」导出备份'
  const d=new Date(time)
  const clock=[d.getHours(),d.getMinutes(),d.getSeconds()].map(n=>String(n).padStart(2,'0')).join(':')
  return '已保存到此浏览器 · '+clock
}
