import { existsSync, readFileSync, readdirSync, mkdirSync, copyFileSync, writeFileSync, unlinkSync, statSync } from 'node:fs'
import { resolve, dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

// This copy runs inside the public repository after "npm run verify".
// Docs is the GitHub Pages source. Do not include development tools or saves.
const root=fileURLToPath(new URL('../',import.meta.url))
const dist=join(root,'dist'), docs=join(root,'docs')
const collect=(dir)=>readdirSync(dir,{recursive:true}).filter(path=>statSync(join(dir,path)).isFile())
if(!existsSync(join(dist,'sw.js'))||!existsSync(join(dist,'index.html')))throw Error('Run npm run verify first.')
if(existsSync(docs)&&!existsSync(join(docs,'.nojekyll'))&&readdirSync(docs).length)throw Error('The target docs directory is not a managed Pages build.')
const next=new Set(collect(dist))
for(const file of next){
  const target=join(docs,file)
  mkdirSync(dirname(target),{recursive:true})
  copyFileSync(join(dist,file),target)
}
writeFileSync(join(docs,'.nojekyll'),'')
for(const file of collect(docs)){
  if(next.has(file)||file==='.nojekyll')continue
  const dest=resolve(docs,file)
  // Only remove old Vite bundles inside the managed assets folder.
  const leaf=relative(join(docs,'assets'),dest)
  if(/^[a-z0-9_-]+\.(css|js|woff2)$/i.test(leaf))unlinkSync(dest)
  else throw Error('Review unexpected public file: '+file)
}
for(const file of next){
  if(!readFileSync(join(docs,file)).equals(readFileSync(join(dist,file))))throw Error('Copy mismatch: '+file)
}
console.log('Pages · '+next.size+' files verified in docs/ and a .nojekyll marker')

