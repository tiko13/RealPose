import {owner,rigParts,validRef,wristIndices} from '../topology/index.js'
import {applyPatch,withPerson,dimension,diagnostic,readPoints} from '../adapters/index.js'
import {validatePatch} from '../core/index.js'
import {createFace,currentHeadFrame} from '../head/index.js'
import {createHand,repairHand} from '../hand/index.js'
import {rotateJoint} from './joints.js'
import {poseBody} from './body.js'
import {composePreset,presetFromPerson} from './presets.js'
import {model,importPerson,initial,setState,evaluate,parameters,reachPoint,movePoint,carry,sizePerson,lookup,insertPoints,allPoints,
  success,fail,freeze,same} from './model.js'

/** @typedef {import('./model.js').Frame} Frame
 * @typedef {import('./model.js').Result} Result
 * @typedef {import('./model.js').State} State
 * @typedef {import('./model.js').Changes} Changes
 * @typedef {import('./model.js').Calibration} Calibration
 * @typedef {import('../adapters/index.js').Document} Document
 * @typedef {import('../core/index.js').Ref} Ref
 * @typedef {{historyLimit?:number,frontal?:boolean,mirror?:boolean,inferFaces?:boolean,
 * onCommit?:(event:{before:Frame,after:Frame,revision:number})=>void}} SessionOptions
 */
function failure(e) {
  if(!e?.code) throw e
  return fail(e.code,e.refs)
}
function rebase(frame,id,part,options={}) {
  if(!part) return frame
  const config={}
  if(part==='head') {
    const {rig,angles,axes,options:previous}=frame.models[id].head
    if(rig&&axes.length===3&&(rig.detected||angles.yaw||angles.pitch||rig.inherited)) {
      const {parts}=lookup(frame.doc,id)
      const inferred=(previous.inferred??[]).filter(({part,index})=>parts[part][index]?.present)
      Object.assign(config,currentHeadFrame(rig,angles),{confirmed:true,inferred})
    }
  } else {
    const previous=frame.models[id][part].options
    for (const key of ['facing','bendDirection','curlCurve','jointLimits'])
      if(previous[key]!==undefined) config[key]=previous[key]
  }
  const fitted=model(frame.doc,id,part,{...config,...options})
  fitted.warnings=['Manual edit set a new starting pose.',...fitted.warnings]
  return setState(frame,id,part,fitted)
}
function checkPart(frame,id,part) {
  lookup(frame.doc,id)
  if(!rigParts.includes(part)) throw diagnostic('UNKNOWN_PART')
}

/** Bounded, immutable history. A transaction owns one preview at a time.
 * Call cancel() before handing pointer ownership to a different tool. */
export class Session {
  /** @type {Frame} */ #current
  /** @type {Frame} */ #original
  /** @type {Frame[]} */ #past=[]
  /** @type {Frame[]} */ #future=[]
  /** @type {{id:string,part:string,draft:Frame,rebase?:string,mode?:string}|null} */ #tx=null
  #listeners=new Set()
  // Keep the exact preimage of a reflection for its inverse. A floating-point
  // subtraction such as width - (width - x) can otherwise lose low bits of x.
  #reflections=new WeakMap()
  #revision=0
  #usedIds=new Set()
  #limit
  #onCommit
  /** @param {Document} doc @param {SessionOptions} [options] */
  constructor(doc,options={},originalHeads=[]) {
    const {historyLimit=100,onCommit,frontal,mirror}=options
    if(!Number.isSafeInteger(historyLimit)||historyLimit<0) throw diagnostic('INVALID_HISTORY_LIMIT')
    this.#limit=onCommit?0:historyLimit
    this.#onCommit=onCommit
    const config={...(frontal===undefined?{}:{frontal}),...(mirror===undefined?{}:{mirror})}
    this.#original=this.#current=initial(structuredClone(doc),config,options.inferFaces===true,originalHeads)
    for (const {id} of doc.people) this.#usedIds.add(id)
  }
  get document(){return (this.#tx?.draft??this.#current).doc}
  get revision(){return this.#revision}
  get active(){return !!this.#tx}
  get canUndo(){return this.#past.length>0}
  get canRedo(){return this.#future.length>0}
  get ownsHistory(){return this.#limit>0}
  /** @param {string} id @param {string} part @returns {State} */
  state(id,part) {
    const frame=this.#tx?.draft??this.#current
    checkPart(frame,id,part)
    return frame.models[id][part]
  }
  /** @param {()=>void} callback */
  subscribe(callback) {
    this.#listeners.add(callback)
    return ()=>{this.#listeners.delete(callback)}
  }
  #emit() { for(const listener of [...this.#listeners]) listener() }
  /** Opaque immutable snapshot for host-managed undo. Excludes an active draft. */
  snapshot(){return this.#current}
  original(){return this.#original}
  /** @param {Frame} snapshot */
  restore(snapshot) {
    this.#tx=null
    for (const {id} of snapshot.doc.people) this.#usedIds.add(id)
    this.#current=freeze(snapshot)
    this.#past=[];this.#future=[]
    this.#revision++
    this.#emit()
    return success
  }
  /** @param {Session} other */
  replace(other) {
    this.#original=other.original()
    this.#usedIds=new Set(other.#usedIds)
    return this.restore(other.snapshot())
  }
  /** Extract only this person's current state. Exclude input metadata,
   * other people, and the original drawing from reusable presets.
   * @param {string} id */
  isolate(id) {
    const {doc,models}=this.#current
    const person={...lookup(doc,id),source:{}}
    const isolated={...doc,source:{},people:[person]}
    const session=new Session(isolated)
    session.restore({doc:isolated,models:{[id]:models[id]}})
    return session
  }
  /** Replace one person, preserving rig controls, target identity and history.
   * @param {string} id @param {Session} source */
  applyPerson(id,source) {
    return this.#change(frame=>{
      const {doc,models}=source.snapshot()
      if(doc.people.length!==1||source.active) throw diagnostic('EXPECTED_SINGLE_PERSON')
      const target=lookup(frame.doc,id),person=doc.people[0]
      const w=frame.doc.width,h=frame.doc.height,k=Math.min(w/doc.width,h/doc.height)
      const next={doc:withPerson(frame.doc,id,{...target,parts:person.parts}),
        models:{...frame.models,[id]:models[person.id]}}
      // A complete preset can already contain off-canvas joints. Preserve them
      // when fitting to a different resolution, just as a same-size restore does.
      return carry(next,id,[k,0,0,k,(w-doc.width*k)/2,(h-doc.height*k)/2],'person',true)
    })
  }
  #accept(frame) {
    if(frame===this.#current) return
    const before=this.#current
    if(this.#limit) {
      this.#past.push(before)
      if(this.#past.length>this.#limit) this.#past.shift()
    }
    this.#future=[]
    this.#current=freeze(frame)
    this.#revision++
    this.#onCommit?.({before,after:this.#current,revision:this.#revision})
  }
  /** @param {(frame:Frame)=>Frame} action @returns {Result} */
  #change(action) {
    const active=this.active
    this.#tx=null
    let next
    try {next=action(this.#current)}
    catch(e){if(active) this.#emit();return failure(e)}
    const changed=next!==this.#current
    this.#accept(next)
    if(active||changed) this.#emit()
    return success
  }
  /** @param {string} id @param {string} part @returns {Result} */
  begin(id,part) {
    if(this.active) this.cancel()
    if(!this.document.people.some(p=>p.id===id)) return fail('UNKNOWN_PERSON')
    if(part!=='person'&&!rigParts.includes(part)) return fail('UNKNOWN_PART')
    this.#tx={id,part,draft:this.#current}
    return success
  }
  /** @param {Changes} changes @returns {Result} */
  preview(changes) {
    const tx=this.#tx
    if(!tx) return fail('NO_TRANSACTION')
    const {id,part}=tx
    const base=this.#current
    let warnings=[]
    try {
      if(changes?.size) {
        if(part!=='body'||(tx.mode&&tx.mode!=='size')||Object.keys(changes).some(k=>k!=='size'&&k!=='allowOutside')) return fail('INVALID_CONTROL')
        tx.draft=freeze(sizePerson(base,id,changes.size.percent,changes.allowOutside))
        tx.mode='size'
      } else if(tx.mode==='size') return fail('INVALID_CONTROL')
      else if(changes?.rotate) {
        if(part!=='person'||(tx.mode&&tx.mode!=='rotate')||Object.keys(changes).length!==1) return fail('INVALID_CONTROL')
        const {draft,rebase}=rotateJoint(base,id,changes.rotate)
        tx.draft=freeze(draft)
        tx.rebase=rebase
        tx.mode='rotate'
      } else if(changes?.translate) {
        if(part!=='person'||(tx.mode&&tx.mode!=='translate')||Object.keys(changes).length!==1) return fail('INVALID_CONTROL')
        const {dx,dy,layer,allowOutside}=changes.translate
        tx.draft=freeze(carry(base,id,[1,0,0,1,dx,dy],layer,allowOutside))
        tx.mode='translate'
      } else if(changes?.reach) {
        if(part!=='person'||(tx.mode&&tx.mode!=='reach')||Object.keys(changes).length!==1) return fail('INVALID_CONTROL')
        const draft=reachPoint(base,id,changes.reach)
        tx.draft=freeze(draft)
        tx.rebase=draft===base?null:'body'
        tx.mode='reach'
      } else if(changes?.move) {
        if((tx.mode&&tx.mode!=='move')||Object.keys(changes).length!==1) return fail('INVALID_CONTROL')
        const draft=movePoint(base,id,changes.move)
        tx.draft=freeze(draft)
        tx.rebase=draft!==base?owner(changes.move.ref):null
        tx.mode='move'
      } else {
        if(!changes||tx.mode==='move'||part==='person') return fail('INVALID_CONTROL')
        const state=tx.draft.models[id][part]
        if(!state.rig) return fail('UNAVAILABLE')
        const value=parameters(state,changes)
        if(state===value) return success
        const original=base.models[id][part]
        if(['angles','segments','expression','gesture','contour'].every(k=>same(original[k],value[k]))) tx.draft=base
        else if(part==='body') tx.draft=freeze(poseBody(base,id,value,changes.allowOutside))
        else {
          const allowOutside=part==='head'&&!!value.rig.detected
          const result=evaluate(value,base.doc,allowOutside)
          if(!result.ok) return result
          const doc=applyPatch(base.doc,id,result.patch,allowOutside)
          tx.draft=freeze(setState({...base,doc},id,part,value))
          warnings=result.warnings
        }
        tx.mode='rig'
      }
    } catch(e) {return failure(e)}
    this.#emit()
    return {ok:true,warnings}
  }
  /** @returns {Result} */
  commit() {
    const tx=this.#tx
    if(!tx) return fail('NO_TRANSACTION')
    this.#tx=null
    const {draft,id,rebase:part}=tx
    this.#accept(part?rebase(draft,id,part):draft)
    this.#emit()
    return part?{ok:true,warnings:['Manual edit set a new starting pose.']}:success
  }
  cancel() {
    if(this.#tx){this.#tx=null;this.#emit()}
    return success
  }
  /** @param {string} id @param {string} part @param {Changes} changes @returns {Result} */
  edit(id,part,changes) {
    const start=this.begin(id,part)
    if(!start.ok) return start
    const result=this.preview(changes)
    if(!result.ok){this.cancel();return result}
    const end=this.commit()
    return end.warnings?end:result
  }
  #travel(from,to) {
    this.#tx=null
    if(from.length){
      to.push(this.#current)
      this.#current=from.pop()
      this.#revision++
    }
    this.#emit()
    return success
  }
  undo(){return this.#travel(this.#past,this.#future)}
  redo(){return this.#travel(this.#future,this.#past)}
  reset(){return this.#change(()=>this.#original)}

  /** @param {string} id */
  capturePreset(id) {
    const frame=this.#tx?.draft??this.#current
    return presetFromPerson(lookup(frame.doc,id),frame.models[id])
  }
  /** @param {string} id @param {import('./presets.js').PosePreset} preset
   * @returns {Result & {document?:Document}} */
  previewPreset(id,preset) {
    try {
      const {frame,warnings}=composePreset(this.#current,id,preset)
      return {ok:true,document:freeze(frame.doc),warnings}
    } catch(e) {return failure(e)}
  }
  /** @param {string} id @param {import('./presets.js').PosePreset} preset */
  applyPreset(id,preset) {
    let warnings=[]
    const result=this.#change(frame=>{
      const candidate=composePreset(frame,id,preset)
      warnings=candidate.warnings
      return candidate.frame
    })
    return result.ok?{...result,warnings}:result
  }

  /** @param {string} id @param {string} part @param {Calibration} [options] */
  calibrate(id,part,options={}) {
    return this.#change(frame=>{
      checkPart(frame,id,part)
      const next=model(frame.doc,id,part,options)
      if(!next.rig) throw diagnostic('INVALID_CALIBRATION')
      return same(next,frame.models[id][part])?frame:setState(frame,id,part,next)
    })
  }
  /** @param {string} id @param {readonly number[]} matrix @param {string} [part] */
  transform(id,matrix,part='person',allowOutside=false) {
    return this.#change(frame=>{
      const reflection=Array.isArray(matrix)&&matrix.length===6&&matrix[0]===-1&&matrix[1]===0&&
        matrix[2]===0&&matrix[3]===1&&matrix[5]===0
      if(!reflection) return carry(frame,id,matrix,part,allowOutside)
      const prev=this.#reflections.get(frame)
      if(prev && prev.id===id && prev.part===part && prev.offset===matrix[4])
        return {doc:withPerson(frame.doc,id,prev.person),models:{...frame.models,[id]:prev.models}}
      const next=carry(frame,id,matrix,part,allowOutside)
      if(next!==frame) this.#reflections.set(next,{id,part,offset:matrix[4],
        person:lookup(frame.doc,id),models:frame.models[id]})
      return next
    })
  }
  /** @param {string} id @param {number} [axisX] */
  mirror(id,axisX=this.document.width/2) {return this.transform(id,[-1,0,0,1,2*axisX,0])}
  /** @param {string} id @param {Ref} ref @param {number} degrees */
  rotateJoint(id,ref,degrees,allowOutside=false) {
    return this.edit(id,'person',{rotate:{ref,degrees,allowOutside}})
  }
  /** @param {string} id @param {number} degrees @returns {Result} */
  swing(id,degrees,allowOutside=false) {
    const neck=this.document.people.find(p=>p.id===id)?.parts.body[1]
    return neck?.present?this.rotateJoint(id,{part:'body',index:1},degrees,allowOutside):fail('MISSING_NECK')
  }
  /** Apply a forearm similarity around the elbow, carrying the wrist and hand together.
   * @param {string} id @param {string} part @param {number} degrees */
  rotateForearm(id,part,degrees,allowOutside=false) {
    return this.#change(frame=>{
      const body=lookup(frame.doc,id).parts.body,index=wristIndices[part]
      if(!body[index]?.present||!body[index-1]?.present) throw diagnostic('MISSING_ARM')
      const result=rotateJoint(frame,id,{ref:{part:'body',index:index-1},degrees,allowOutside})
      return rebase(result.draft,id,result.rebase)
    })
  }
  /** @param {number} x @param {number} y @param {number} width @param {number} height
   * @param {number} [scale] @param {boolean} [allowOutside] @returns {Result} */
  crop(x,y,width,height,scale=1,allowOutside=false) {
    if(![x,y,scale].every(Number.isFinite)||scale<=0||!dimension(width)||!dimension(height)) return fail('INVALID_DIMENSIONS')
    return this.#change(frame=>{
      let next={...frame,doc:{...frame.doc,width,height}}
      if(!x&&!y&&scale===1&&width===frame.doc.width&&height===frame.doc.height) return frame
      for(const {id} of frame.doc.people) {
        if(!x&&!y&&scale===1) {
          const bad=validatePatch(allPoints(lookup(frame.doc,id)),next.doc,allowOutside)
          if(bad) throw bad
        }
        next=carry(next,id,[scale,0,0,scale,-x*scale,-y*scale],'person',allowOutside)
      }
      return next
    })
  }
  /** @param {string} id @param {Ref} ref @param {number} x @param {number} y */
  move(id,ref,x,y,allowOutside=false){return this.edit(id,'person',{move:{ref,x,y,allowOutside}})}
  /** @param {string} id @param {Ref} ref @param {boolean} visible */
  visibility(id,ref,visible) {
    return this.#change(frame=>{
      const person=lookup(frame.doc,id)
      if(!validRef(ref)||typeof visible!=='boolean') throw diagnostic('INVALID_REFERENCE')
      const points=person.parts[ref.part].slice(), p=points[ref.index]
      if(!p?.present) throw diagnostic('MISSING_POINT')
      if(p.visible===visible) return frame
      points[ref.index]={...p,visible}
      const doc=withPerson(frame.doc,id,{...person,parts:{...person.parts,[ref.part]:points}})
      return {...frame,doc}
    })
  }
  #point(id,ref,x,y,erase,allowOutside=false) {
    return this.#change(frame=>{
      const person=lookup(frame.doc,id)
      if(!validRef(ref)) throw diagnostic('INVALID_REFERENCE')
      if(!!person.parts[ref.part][ref.index]?.present!==erase) throw diagnostic(erase?'MISSING_POINT':'POINT_EXISTS')
      const doc=insertPoints(frame.doc,id,[{ref,x,y}],erase,allowOutside)
      const wrist=ref.part==='body'&&Object.keys(wristIndices).find(k=>wristIndices[k]===ref.index)
      const next=rebase({...frame,doc},id,owner(ref))
      return wrist&&!person.parts[wrist][0]?.present?rebase(next,id,wrist):next
    })
  }
  /** @param {string} id @param {Ref} ref @param {number} x @param {number} y */
  place(id,ref,x,y,allowOutside=false){return this.#point(id,ref,x,y,false,allowOutside)}
  /** @param {string} id @param {Ref} ref */
  erase(id,ref){return this.#point(id,ref,0,0,true)}

  /** @param {string} id @param {boolean} [replace] @returns {Result} */
  previewFace(id,replace=false) {
    try {
      const {rig,angles}=this.state(id,'head')
      if(!rig || rig.part!=='head') return fail('UNAVAILABLE')
      const face=lookup(this.document,id).parts.face
      const patch=createFace(/** @type {import('../head/fit.js').HeadRig} */(rig),angles)
        .filter(p=>replace||!face[p.ref.index]?.present)
      return validatePatch(patch,this.document)??{ok:true,patch}
    } catch(e){return failure(e)}
  }
  /** @param {string} id @param {boolean} [replace] */
  addFace(id,replace=false) {
    this.cancel()
    const result=this.previewFace(id,replace)
    if(!result.ok||!result.patch.length) return result
    return this.#change(frame=>rebase({...frame,doc:insertPoints(frame.doc,id,result.patch)},id,'head'))
  }
  /** @param {string} id @param {string} part @param {Calibration & {replace?:boolean}} [options] @returns {Result} */
  previewHand(id,part,options={}) {
    try {
      if(!Object.hasOwn(wristIndices,part)) return fail('INVALID_HAND')
      const {rig,angles}=this.state(id,part)
      const {body,...hands}=lookup(this.document,id).parts
      const wrist=body[wristIndices[part]], pivot=options.pivot??(wrist?.present?wrist:null)
      if(!rig&&!pivot) return fail('MISSING_WRIST')
      const scale=options.scale??Math.min(this.document.width,this.document.height)*.065
      const patch=rig?repairHand(/** @type {import('../hand/index.js').HandRig} */(rig),!!options.replace,angles):
        createHand(part,pivot,scale,options.mirror,options.facing).filter(p=>options.replace||!hands[part][p.ref.index]?.present)
      return validatePatch(patch,this.document)??{ok:true,patch}
    } catch(e){return e instanceof RangeError?fail('INVALID_PLACEMENT'):failure(e)}
  }
  /** @param {string} id @param {string} part @param {Calibration & {replace?:boolean}} [options] */
  addHand(id,part,options={}) {
    this.cancel()
    const result=this.previewHand(id,part,options)
    if(!result.ok||!result.patch.length) return result
    const {replace,...config}=options
    return this.#change(frame=>rebase({...frame,doc:insertPoints(frame.doc,id,result.patch)},id,part,config))
  }
  #append(sourceId,points={},infer=false) {
    let n=1
    while(this.#usedIds.has('person-'+n)) n++
    const id='person-'+n
    const result=this.#change(frame=>{
      if(frame.doc.people.length>=256) throw diagnostic('INPUT_LIMIT')
      const {width,height}=frame.doc
      const person=sourceId===null
        ?{id,source:{},parts:readPoints(points,{width,height,coordinates:'pixels'}).people[0].parts}
        :{...structuredClone(lookup(frame.doc,sourceId)),id}
      if('id' in person.source) person.source.id=id
      if(['string','number'].includes(typeof person.source.person_id)) person.source.person_id=id
      const doc={...frame.doc,people:[...frame.doc.people,person]}
      const added=sourceId===null?importPerson(doc,id,{},infer):{doc,models:structuredClone(frame.models[sourceId])}
      const models={...frame.models,[id]:added.models}
      this.#usedIds.add(id)
      return {doc:added.doc,models}
    })
    return result.ok?{...result,id}:result
  }
  /** Append one independently fitted person from canonical pixel coordinates.
   * @param {Record<string,(number[]|null)[]>} [points] */
  add(points={},inferFaces=false){return this.#append(null,points,inferFaces)}
  /** @param {string} id */
  duplicate(id){return this.#append(id)}
  /** @param {string} id */
  remove(id) {
    return this.#change(frame=>{
      lookup(frame.doc,id)
      const models={...frame.models}
      delete models[id]
      return {doc:{...frame.doc,people:frame.doc.people.filter(p=>p.id!==id)},models}
    })
  }
  /** @param {string} id @param {number} index */
  reorder(id,index) {
    return this.#change(frame=>{
      const person=lookup(frame.doc,id),people=frame.doc.people.slice()
      if(!Number.isInteger(index)||index<0||index>=people.length) throw diagnostic('INVALID_INDEX')
      if(people[index]===person) return frame
      people.splice(people.indexOf(person),1)
      people.splice(index,0,person)
      return {...frame,doc:{...frame.doc,people}}
    })
  }
}

/** @param {Document} doc @param {SessionOptions} [options] */
export function createSession(doc,options={}) {return new Session(doc,options)}
