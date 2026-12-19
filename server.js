import {createServer} from 'node:http'
import {readFile,realpath} from 'node:fs/promises'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {resolve,extname} from 'node:path'
import pkg from './package.json' with {type:'json'}
import {presetRequest} from './preset-files.js'

const root=fileURLToPath(new URL('.',import.meta.url))
const publicFiles=new Set(pkg.files.filter(f=>/^(examples|src|schema)\//.test(f)))
const types={'.js':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png',
  '.wasm':'application/wasm','.task':'application/octet-stream'}

/** Loopback-only studio. Only the preset endpoint can write files. */
export function serve(port=4173,dataRoot=root) {
  const server=createServer(async (req,res)=>{
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Cache-Control','no-store')
    res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; frame-ancestors 'none'; base-uri 'none'")
    try {
      if(!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host)) throw Error()
      if(req.url==='/api/presets') return await presetRequest(req,res,dataRoot)
      if(!['GET','HEAD'].includes(req.method)) throw Error()
      let path=decodeURIComponent(new URL(req.url,'http://localhost').pathname)
      if(path==='/') path='/examples/editor/'
      if(path.endsWith('/')) path+='index.html'
      if(!publicFiles.has(path.slice(1))||path.includes('..')||path.includes('\\')) throw Error()
      const target=resolve(await realpath(root),'.'+path)
      const mime=types[extname(target)]
      if(!mime||await realpath(target)!==target) throw Error()
      const data=await readFile(target)
      res.writeHead(200,{'Content-Type':mime,'Content-Length':data.length})
      res.end(req.method==='HEAD'?undefined:data)
    } catch {res.writeHead(404);res.end('Not found')}
  })
  return server.listen(port,'127.0.0.1')
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const server=serve(Number(process.env.PORT??process.argv[2]??4173))
  server.on('listening',()=>console.log('RealPose is ready at http://127.0.0.1:'+server.address().port+'/'))
  server.on('error',error=>{console.error(error.message+'  Try npm start -- 4174');process.exitCode=1})
}
