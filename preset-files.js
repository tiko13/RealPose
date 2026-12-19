import {createHash} from 'node:crypto'
import {lstatSync,mkdirSync,readFileSync,readdirSync,realpathSync,unlinkSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {presetFileLimit,presetFilename,readPresetFile} from './src/session/presets.js'

// Only the application chooses paths. Never follow a redirected local/ or presets/.
function directory(root) {
  let dir=realpathSync(root)
  for(const name of ['local','presets']) {
    dir=join(dir,name)
    try {mkdirSync(dir,{mode:0o700})} catch(e) {if(e.code!=='EEXIST') throw e}
    if(!lstatSync(dir).isDirectory()||realpathSync(dir)!==dir) throw Error('Invalid preset folder')
  }
  return dir
}

function identify(file,text) {
  return createHash('sha256').update(file).update('\0').update(text).digest('hex')
}

function list(dir) {
  const entries=[]
  let skipped=0
  for(const file of readdirSync(dir).sort()) {
    if(!file.endsWith('.preset.json')) continue
    try {
      const path=join(dir,file),stat=lstatSync(path)
      if(!stat.isFile()||stat.nlink!==1||stat.size>presetFileLimit) throw Error()
      const text=readFileSync(path,'utf8')
      entries.push({...readPresetFile(JSON.parse(text)),file,id:identify(file,text)})
    } catch {skipped++}
  }
  return {entries,skipped}
}

export async function presetRequest(req,res,root) {
  function send(status,data) {
    res.writeHead(status,{'Content-Type':'application/json','Cross-Origin-Resource-Policy':'same-origin'})
    res.end(JSON.stringify(data))
  }
  const origin='http://'+req.headers.host
  if(req.headers['x-realpose']!=='presets'||
     (req.headers.origin!==origin&&(req.method!=='GET'||req.headers.origin!==undefined))||
     (req.headers['sec-fetch-site']&&req.headers['sec-fetch-site']!=='same-origin'))
    return send(403,{error:'Open the editor from the local server.'})
  if(!['GET','POST','DELETE'].includes(req.method)) return send(405,{error:'Unsupported method.'})
  let data
  if(req.method!=='GET') {
    if(req.headers['content-type']!=='application/json') return send(415,{error:'Expected JSON.'})
    const chunks=[]
    let size=0
    for await(const chunk of req) {
      size+=chunk.length
      if(size>presetFileLimit) return send(413,{error:'Preset too large.'})
      chunks.push(chunk)
    }
    try {
      data=JSON.parse(Buffer.concat(chunks).toString('utf8'))
      if(req.method==='POST') data=readPresetFile(data)
    } catch {return send(400,{error:'Invalid preset file.'})}
  }
  try {
    const dir=directory(root),library=list(dir)
    if(req.method==='GET') return send(200,library)
    if(req.method==='DELETE') {
      // Re-read before deletion so a stale tab cannot delete a revised file.
      const entry=library.entries.find(s=>s.id===data?.id)
      if(!entry) return send(409,{error:'Preset changed or removed. Reopen Presets.'})
      unlinkSync(join(dir,entry.file))
      return send(200,{removed:true})
    }
    if(library.entries.some(s=>s.name===data.name)) return send(409,{error:'That name is already in use.'})
    const text=JSON.stringify(data,null,2)+'\n'
    if(Buffer.byteLength(text)>presetFileLimit) return send(413,{error:'Preset too large.'})
    const base=presetFilename(data.name)
    let file=base
    for(let i=2;;i++) {
      try {
        writeFileSync(join(dir,file),text,{flag:'wx',mode:0o600})
        return send(201,{...data,file,id:identify(file,text)})
      } catch(e) {
        if(e.code!=='EEXIST'||i>1000) throw e
        file=base.replace('.preset.json','-'+i+'.preset.json')
      }
    }
  } catch {return send(500,{error:'Cannot access local/presets/. Check the folder and permissions.'})}
}
