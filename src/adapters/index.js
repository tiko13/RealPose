import {parts,resolveLayout,validRef} from '../topology/index.js'
import {validatePatch} from '../core/index.js'

/** @typedef {import('../core/index.js').Landmark} Landmark
 * @typedef {import('../core/index.js').Patch} Patch
 * @typedef {import('../topology/index.js').Layout} Layout
 * @typedef {{topology:string|Layout, coordinates:string, width?:number,height?:number,
 * limits?:{maxPeople?:number,maxDimension?:number,maxValues?:number}, ids?:string[]}} ReadOptions
 * @typedef {{[key:string]:any,people:Record<string,any>[]}} Pose
 * @typedef {{id:string,parts:{body:Landmark[],face:Landmark[],leftHand:Landmark[],rightHand:Landmark[]},source:Record<string,any>}} Person
 * @typedef {{width:number,height:number,topology:string,layout:ReturnType<typeof resolveLayout>,coordinates:string,people:Person[],source:Record<string,any>}} Document
 */

export function diagnostic(code,detail='') {
  return Object.assign(new Error(detail?code+' · '+detail:code),{code})
}
export function dimension(n,max=32768) {
  return Number.isFinite(n)&&n>0&&n<=max
}

/** Bounded JSON tree, including opaque fields. Reject cycles, holes and non-JSON values. */
export function checkData(obj,budget=2_000_000) {
  function check(v,depth) {
    if (--budget<0 || depth>48) throw diagnostic('INPUT_LIMIT')
    if (v===null||typeof v==='boolean'||Number.isFinite(v)) return
    if (typeof v==='string') {budget-=v.length;if(budget<0) throw diagnostic('INPUT_LIMIT');return}
    if (Array.isArray(v)) {
      if(v.length>budget) throw diagnostic('INPUT_LIMIT')
      for(let i=0;i<v.length;i++) check(v[i],depth+1)
    } else if (typeof v==='object' && [Object.prototype,null].includes(Object.getPrototypeOf(v))) {
      for (const k in v) if(Object.hasOwn(v,k)){budget-=k.length;check(v[k],depth+1)}
    } else throw diagnostic(typeof v==='number'?'NON_FINITE':'INVALID_JSON')
  }
  check(obj,0)
}

function toPixel(v,size,units) {
  return units==='pixels'?v:units==='signed'?(v+1)*size/2:v*size
}
function fromPixel(v,size,units) {
  return units==='pixels'?v:units==='signed'?2*v/size-1:v/size
}
export function safeId(id) {
  return typeof id==='string' && id.length>0 && id.length<=128 && !Object.hasOwn(Object.prototype,id)
}
export function sourceId(source) {
  const raw=source.id??source.person_id
  return typeof raw==='string'||typeof raw==='number'&&raw>=0?String(raw):''
}
export function blank() {return {x:0,y:0,confidence:0,present:false,visible:true}}

/** @param {Pose} input @param {ReadOptions} options @returns {Document} */
export function readPose(input,options) {
  const {topology,coordinates,width=input?.canvas_width,height=input?.canvas_height,limits={},ids}=options??{}
  const layout=resolveLayout(topology)
  if(!['pixels','normalized','signed'].includes(coordinates)) throw diagnostic('UNKNOWN_COORDINATES')
  const {maxPeople=256,maxDimension=32768,maxValues=2_000_000}=limits
  if (![maxPeople,maxDimension,maxValues].every(n=>Number.isSafeInteger(n)&&n>0)) throw diagnostic('INVALID_LIMIT')
  if(!dimension(width,maxDimension)||!dimension(height,maxDimension)) throw diagnostic('INVALID_DIMENSIONS')
  if (!Array.isArray(input?.people)||input.people.length>maxPeople) throw diagnostic('INVALID_PEOPLE')
  if (ids!==undefined && (!Array.isArray(ids)||ids.length!==input.people.length||!Array.from(ids).every(safeId)||new Set(ids).size!==ids.length))
    throw diagnostic('INVALID_IDS')
  checkData(input,maxValues)
  const {people,...source}=structuredClone(input)
  const used=new Set()
  const decoded=people.map((raw,i)=>{
    if(!raw||Array.isArray(raw)||typeof raw!=='object') throw diagnostic('INVALID_PERSON')
    let id=ids?.[i]??sourceId(raw)
    if(!safeId(id)||used.has(id)) {
      let n=i+1
      while(used.has('person-'+n)) n++
      id='person-'+n
    }
    used.add(id)
    const result={body:[],face:[],leftHand:[],rightHand:[]}
    for(const part of parts) {
      const field=layout.keys[part], data=raw[field]
      if (data===undefined) continue
      if (!Array.isArray(data)|| !({body:[0,54],face:[0,204,210],leftHand:[0,63],rightHand:[0,63]})[part].includes(data.length))
        throw diagnostic('INVALID_LENGTH',field)
      const count=data.length/3
      for(let j=0;j<count;j++){
        const slot=layout.order[part]?.[j]??j
        if(slot>=count) throw diagnostic('INVALID_MAP')
        const x=toPixel(data[slot*3],width,coordinates), y=toPixel(data[slot*3+1],height,coordinates)
        const confidence=data[slot*3+2]
        if (![data[slot*3],data[slot*3+1],confidence,x,y].every(Number.isFinite)||confidence<0||confidence>1)
          throw diagnostic('INVALID_TRIPLET',field+'['+slot+']')
        result[part].push({x,y,confidence,present:confidence>0,visible:true})
      }
    }
    return {id,parts:result,source:raw}
  })
  return {width,height,topology:layout.eyeAliases?'dwpose68plus2':layout.id,layout,coordinates,people:decoded,source}
}

/** Preserve every untouched source scalar, including missing coordinates.
 * @param {Document} doc @param {{flattenVisibility?:boolean,includeDimensions?:boolean}} [options] @returns {Pose} */
export function writePose(doc,options={}) {
  const {width,height,coordinates,layout}=doc
  const out=structuredClone(doc.source)
  if (options.includeDimensions||Object.hasOwn(out,'canvas_width')) out.canvas_width=width
  if (options.includeDimensions||Object.hasOwn(out,'canvas_height')) out.canvas_height=height
  out.people=doc.people.map(person=>{
    const raw=structuredClone(person.source)
    for (const part of parts) {
      const points=person.parts[part],key=layout.keys[part]
      if(!points.length) continue
      const data=raw[key]??=[]
      points.forEach((p,index)=>{
        const k=3*(layout.order[part]?.[index]??index)
        if (p.present && options.flattenVisibility && (!p.visible||p.occluded)) {
          data[k]=data[k+1]=data[k+2]=0
        } else if (p.present) {
          if(toPixel(data[k],width,coordinates)!==p.x) data[k]=fromPixel(p.x,width,coordinates)
          if(toPixel(data[k+1],height,coordinates)!==p.y) data[k+1]=fromPixel(p.y,height,coordinates)
          data[k+2]=p.confidence
        } else if(data[k+2]!==0) data[k]=data[k+1]=data[k+2]=0
      })
    }
    return raw
  })
  return /** @type {Pose} */(out)
}

/** Structural sharing for immutable transactions. */
export function withPerson(doc,id,person) {
  const index=doc.people.findIndex(p=>p.id===id)
  if (index<0) throw diagnostic('UNKNOWN_PERSON')
  const people=doc.people.slice()
  people[index]=person
  return {...doc,people}
}

/** @param {Document} doc @param {string} id @param {Patch[]} patch @returns {Document} */
export function applyPatch(doc,id,patch,allowOutside=false) {
  const person=doc.people.find(p=>p.id===id)
  if (!person) throw diagnostic('UNKNOWN_PERSON')
  const bad=validatePatch(patch,doc,allowOutside)
  if(bad) throw Object.assign(diagnostic(bad.code),{refs:bad.refs})
  const touched=new Set(),next={...person.parts}
  let changed=false
  for(const {ref,x,y,occluded} of patch) {
    if(!validRef(ref)) throw diagnostic('INVALID_REFERENCE')
    const {part,index}=ref, p=person.parts[part][index],key=part+index
    if(!p?.present||touched.has(key)) throw diagnostic(touched.has(key)?'DUPLICATE_REFERENCE':'MISSING_POINT')
    touched.add(key)
    if(p.x===x&&p.y===y&&(occluded===undefined||!!p.occluded===occluded)) continue
    if(next[part]===person.parts[part]) next[part]=next[part].slice()
    const point={...p,x,y}
    if(occluded===true) point.occluded=true
    else if(occluded===false) delete point.occluded
    next[part][index]=point
    changed=true
  }
  return changed?withPerson(doc,id,{...person,parts:next}):doc
}

/** Plain arrays of [x,y] or [x,y,confidence] in canonical order, with null for absence.
 * @param {Record<string, (number[]|null)[]>} arrays @param {Omit<ReadOptions,'topology'>} options */
export function readPoints(arrays,options) {
  const raw={}, layout=resolveLayout('openpose18')
  for(const [part,values] of Object.entries(arrays)) {
    if(!parts.includes(part)||!Array.isArray(values)||values.length>70) throw diagnostic('INVALID_PART')
    raw[layout.keys[part]]=values.flatMap(v=>{
      if(v===null) return [0,0,0]
      if(!Array.isArray(v)||![2,3].includes(v.length)) throw diagnostic('INVALID_POINT')
      return [v[0],v[1],v.length===2?1:v[2]]
    })
  }
  return readPose({people:[raw]},{...options,topology:'openpose18'})
}
export function writePoints(doc,id) {
  const person=doc.people.find(p=>p.id===id)
  if(!person) throw diagnostic('UNKNOWN_PERSON')
  return Object.fromEntries(parts.map(k=>[k,person.parts[k].map(p=>p.present?
    [fromPixel(p.x,doc.width,doc.coordinates),fromPixel(p.y,doc.height,doc.coordinates),p.confidence]:null)]))
}
