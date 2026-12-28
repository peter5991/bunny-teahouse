import {defineConfig} from 'vite'
import {readFile} from 'node:fs/promises'
import sharp from 'sharp'

// Ship the welcome scene in the first HTML response. No CSS, font, script
// or sprite request must finish before a player can see the tea being made.
const pictures:Record<string,number>={
  sky:920, 'mist-ready':154, 'mist-action':154, 'mist-done':154, table:148, leaf:58, blossom:52
}
async function welcomeStyle(){
  const assets=await Promise.all(Object.entries(pictures).map(async ([id,width])=>{
    const data=await sharp('public/img/'+id+'.webp').resize({width}).webp({quality:id==='sky'?68:82}).toBuffer()
    return '--'+id+':url("data:image/webp;base64,'+data.toString('base64')+'")'
  }))
  const lettering=await readFile('src/tea-logo.svg')
  assets.push('--tea-title:url("data:image/svg+xml;base64,'+lettering.toString('base64')+'")')
  const css=await readFile('src/opening.css','utf8')
  return '<style id="tea-opening-css">#tea-opening{'+assets.join(';')+'}'+css+'</style>'
}

export default defineConfig({
  base:'./',build:{target:'es2020',cssCodeSplit:false},
  server:{host:'127.0.0.1',port:5173,strictPort:true},
  plugins:[{
    name:'inline-tea-opening',
    transformIndexHtml:{order:'post',async handler(html){
      if(!html.includes('id="tea-opening"'))return html
      // The game waits for its stylesheet, but the welcome scene does not.
      const style=await welcomeStyle()
      return html.replace('<script type="module" crossorigin ', '<script type="module" onerror="this.dataset.failed=1" crossorigin ')
        .replace(/<link rel="stylesheet" /g,
        '<link rel="stylesheet" id="tea-game-css" fetchpriority="high" media="print" onload="this.media=\'all\'" onerror="this.dataset.failed=1" ')
        .replace('</head>',()=>style+'\n</head>')
    }}
  }]
})
