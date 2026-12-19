import {build} from 'esbuild'
import {copyFile,mkdir,readFile,writeFile} from 'node:fs/promises'
import {basename} from 'node:path'
const vision='examples/editor/vision/'
const runtime=['vision_bundle.js','wasm/vision_wasm_internal.js','wasm/vision_wasm_internal.wasm']
for(const file of [...runtime,'LICENSE','NOTICE'])
  await copyFile('node_modules/@mediapipe/tasks-vision/'+file,vision+basename(file))
// Keep binary assets inert until the first drop, including under file://.
const assets=await Promise.all([...runtime,'worker.js','holistic_landmarker.task','face_landmarker.task','hand_landmarker.task'].map(async file=>{
  const name=basename(file)
  return '<script type="application/octet-stream" id="'+name+'">'+(await readFile(vision+name)).toString('base64')+'</script>'
}))
const notices=(await Promise.all(['LICENSE','NOTICE'].map(file=>readFile(vision+file,'utf8')))).join('\n')
assets.push('<pre hidden>MediaPipe Tasks Vision\n'+notices.replaceAll('&','&amp;').replaceAll('<','&lt;')+'</pre>')
const result=await build({entryPoints:['examples/editor/main.js'],bundle:true,format:'iife',
  target:'es2022',minify:true,write:false,charset:'utf8',platform:'browser'})
const source=result.outputFiles[0].text
if(/<\/script/i.test(source)) throw Error('Unsafe inline script terminator')
const [template,license]=await Promise.all(['examples/editor/index.html','LICENSE'].map(f=>readFile(f,'utf8')))
const html=template.replace('<title>',`<meta http-equiv="Content-Security-Policy" content="connect-src blob: data:; worker-src blob:; script-src 'unsafe-inline' 'wasm-unsafe-eval' blob:"><title>`)
  .replace(/<script type="module"[\s\S]*?<\/script>/,()=>assets.join('\n')+'<script>\n/*!\n'+license+'*/\n'+source+'\n</script>')
await mkdir('artifacts',{recursive:true})
await writeFile('artifacts/RealPose.html',html)
console.log('Built standalone offline editor • artifacts/RealPose.html')
