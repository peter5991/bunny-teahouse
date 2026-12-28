import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { invitationURL } from '../src/assets'
import { copyInvitation, invitation, PLAY_URL, saveMessage } from '../src/invitation'
import { panel } from '../src/panels'
import { fresh, settle } from '../src/core/game'
import { Album } from '../src/persistence'

test('invites share only the public Pages directory including the trailing slash',async()=>{
  const link=new URL(PLAY_URL)
  assert.equal(link.protocol,'https:')
  assert.equal(link.hostname,'peter5991.github.io')
  assert.equal(link.pathname,'/bunny-teahouse/')
  assert.equal(link.search+link.hash,'')
  const meta=readFileSync(new URL('../index.html',import.meta.url),'utf8')
  assert(meta.includes('property="og:url" content="'+PLAY_URL+'"'))
  assert(meta.includes('property="og:image" content="'+PLAY_URL+'social.jpg"'))
  const sent:string[]=[]
  await copyInvitation({isConnected:false,focus(){},select(){}},{writeText:async text=>{sent.push(text)}})
  assert.deepEqual(sent,[PLAY_URL])
  assert.equal(invitationURL(),'./img/invitation.jpg')
})

test('manual copy selects the URL when clipboard access is denied and leaves closed panels alone',async()=>{
  const events:string[]=[]
  const field={isConnected:true,focus:()=>events.push('focused'),select:()=>events.push('selected')}
  const msg=await copyInvitation(field,{writeText:async()=>{throw Error('not allowed')}})
  assert.deepEqual(events,['focused','selected'])
  assert(msg.includes('复制'))
  field.isConnected=false
  await copyInvitation(field)
  assert.equal(events.length,2)
})

test('save confirmation uses local time and never reports success for blocked storage',()=>{
  const time=new Date(2026,5,12,8,4,1).getTime()
  assert.equal(saveMessage(time,false),'已保存到此浏览器 · 08:04:01')
  assert(!saveMessage(time,true).includes('已保存'))
  assert(saveMessage(time,true).includes('导出备份'))
})

test('the invitation panel and the action that calls a rabbit have separate routes',()=>{
  const s=fresh(),album=new Album()
  const render=(view:string)=>panel(s,view,album,settle(s,s.lastSavedAt))[1]
  const invitationAction=render('settings').match(/data-do="([^"]+)"[^>]*class="row invite-row"/)?.[1]
  const bunnyAction=render('friends').match(/data-do="(friend:[^"]+)"/)?.[1]
  assert(invitationAction && bunnyAction)
  const summon=render(bunnyAction).match(/data-do="([^"]+)"[^>]*>叫来这里/)?.[1]
  assert(summon)
  assert.notEqual(invitationAction.split(':')[0],summon.split(':')[0])
  assert.equal(render(invitationAction),invitation())
})

test('guests receive the same invitation regardless of progress or album contents',()=>{
  const s=fresh(),album=new Album()
  const render=(view:string)=>panel(s,view,album,settle(s,s.lastSavedAt))[1]
  const page=render('settings')
  assert(page.includes('data-do="invite"')&&page.includes('save-status'))
  s.stamps=[3,7,8,9]
  s.carrot=87654321
  album.list.push({id:'1',title:'private-photo',stage:1,data:'not-for-sharing',time:23})
  const html=render('invite')
  assert.equal(html,invitation())
  assert(html.includes(PLAY_URL)&&html.includes('invite-qr.webp')&&html.includes('data-do="inviteCard"'))
  assert.doesNotMatch(html,/private-photo|not-for-sharing|87654321|localhost|127\.0\.0\.1/)
})

