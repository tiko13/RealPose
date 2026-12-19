import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {readFileSync,realpathSync} from 'node:fs'
import {resolve} from 'node:path'

// Inspect the index itself in the hook, even when the working tree differs.
function stagedFiles() {
  const git=(args,input)=>execFileSync('git',args,{input,maxBuffer:96*1024*1024})
  const entries=git(['ls-files','--stage','-z']).toString().split('\0').filter(Boolean).map(line=>{
    const match=/^100(?:644|755) ([0-9a-f]+) 0\t([^\n]+)$/.exec(line)
    if(!match) throw Error('Only regular, resolved project files can be committed.')
    return match.slice(1)
  })
  const data=git(['cat-file','--batch'],entries.map(([id])=>id+'\n').join(''))
  let offset=0
  const files=new Map()
  for(const [id,path] of entries) {
    const end=data.indexOf(10,offset)
    const [oid,type,size]=data.toString('ascii',offset,end).split(' ')
    if(oid!==id||type!=='blob') throw Error('Could not inspect staged file.')
    files.set(path,data.subarray(end+1,end+1+Number(size)))
    offset=end+2+Number(size)
  }
  return files
}

const staged=process.argv.includes('--staged')?stagedFiles():null
const root=realpathSync('.')
function read(path) {
  if(staged) {
    if(!staged.has(path)) throw Error('Missing staged file: '+path)
    return staged.get(path)
  }
  const file=resolve(root,path)
  if(realpathSync(file)!==file) throw Error('Unexpected link: '+path)
  return readFileSync(file)
}
const allowed=new Set()
for(const line of read('.gitignore').toString().split(/\r?\n/)) {
  if(!line.startsWith('!/')||line.endsWith('/')) continue
  const path=line.slice(2)
  if(!/^[\w.-]+(?:\/[\w.-]+)*$/.test(path)||path.includes('..')||path.startsWith('local/'))
    throw Error('Expected an explicit project file: '+path)
  allowed.add(path)
}
for(const path of staged?.keys()??[]) {
  if(!allowed.has(path)) throw Error('Unapproved staged file: '+path)
}
const pins=JSON.parse(read('scripts/protected.json'))
const privatePatterns=[
  /(?:[a-z]:[\\/]+users[\\/]+|\/(?:home|Users)\/)[^\\/\s]+/i,
  /[\w.+-]+@[\w.-]+\.[a-z]{2,}\b/i,
  /-----BEGIN (?:[\w ]+ )?PRIVATE KEY-----/,
  /(?:github_pat_|gh[pousr]_|sk-(?:proj-)?)[\w-]{20,}/,
  /https?:\/\/[^\s/]+:[^\s/]+@/,
  /data:image\/[\w+.-]+;base64,[a-z0-9+/]{128}/i
]
for(const path of allowed) {
  const data=read(path)
  if(Object.hasOwn(pins,path)) {
    const canonical=path.includes('/vision/')||/\.(?:png|gif)$/.test(path)?data:data.toString().replaceAll('\r\n','\n')
    if(createHash('sha256').update(canonical).digest('hex')!==pins[path])
      throw Error('Protected default or dependency changed: '+path)
  } else if(data.includes(0)||privatePatterns.some(pattern=>pattern.test(data.toString()))) {
    throw Error('Review possible private or binary content in '+path)
  }
}
const pkg=JSON.parse(read('package.json'))
const expected=[...allowed].filter(f=>/^(src|examples|schema|docs)\//.test(f)||['server.js','preset-files.js','CHANGELOG.md'].includes(f))
expected.push(...expected.filter(f=>f.startsWith('src/')).map(f=>f.replace('src/','types/').replace(/\.js$/,'.d.ts')))
if(!pkg.private||JSON.stringify(pkg.files.slice().sort())!==JSON.stringify(expected.sort()))
  throw Error('Check package privacy and the exact list of distributable files.')
console.log('Privacy check passed for',allowed.size,staged?'staged files.':'project files.')
