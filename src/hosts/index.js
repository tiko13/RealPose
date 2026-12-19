import {Session,loadProject,saveProject} from '../session/index.js'
import {writePose,diagnostic,safeId} from '../adapters/index.js'
import {transform} from '../core/index.js'
import {allPoints,similarity} from '../session/model.js'

/** @typedef {import('../adapters/index.js').Document} Document
 * @typedef {import('../session/project.js').Project} Project
 * @typedef {{revision:number,project:Project,pose:import('../adapters/index.js').Pose,png:Blob}} Reference
 * @typedef {{id:string,project:Project,placement:number[]}} Character
 */

/** Local guide extent including all visible fingertips and contour landmarks.
 * @param {Document} doc @param {string} id @param {number} [padding] */
export function guideBounds(doc,id,padding=0) {
  const person=doc.people.find(p=>p.id===id)
  if(!person) throw diagnostic('UNKNOWN_PERSON')
  const points=allPoints(person).filter(({ref})=>{
    const p=person.parts[ref.part][ref.index]
    return p.visible&&!p.occluded
  })
  if(!points.length) return null
  const xs=points.map(p=>p.x),ys=points.map(p=>p.y)
  const left=Math.max(0,Math.min(...xs)-padding),top=Math.max(0,Math.min(...ys)-padding)
  return {x:left,y:top,width:Math.min(doc.width,Math.max(...xs)+padding)-left,
    height:Math.min(doc.height,Math.max(...ys)+padding)-top}
}

/** Stage an asynchronous write, then atomically install it while both the destination
 * and draft still match. stage must write a temporary destination only. The host
 * supplies a synchronous compare-and-swap for the final commit.
 * @param {Session} session
 * @param {{render:(doc:Document)=>Promise<Blob>,current:()=>boolean,
 * stage:(value:Reference)=>Promise<{commit:()=>boolean,discard:()=>void|Promise<void>}>}} host */
export async function applyReference(session,host) {
  const revision=session.revision
  const check=()=>{
    if(!host.current()||session.active||session.revision!==revision) throw diagnostic('STALE_DESTINATION')
  }
  check()
  const doc=session.document
  const project=saveProject(session)
  const pose=writePose(doc,{flattenVisibility:true,includeDimensions:true})
  const png=await host.render(doc)
  check()
  if(!png?.size||png.type!=='image/png') throw diagnostic('PNG_FAILED')
  const staged=await host.stage({revision,project,pose,png})
  try {
    check()
    if(staged.commit()!==true) throw diagnostic('STALE_DESTINATION')
    return revision
  } catch(error) {
    await staged.discard()
    throw error
  }
}

/** Outer scene draft. Nested changes stay local until the host accepts apply().
 * Each placement is a local-to-scene similarity in pixels.
 * @param {Character[]} original */
export function sceneDraft(original) {
  const ids=new Set()
  for(const item of original) {
    if(!safeId(item.id)||ids.has(item.id)||!similarity(item.placement)) throw diagnostic('INVALID_CHARACTER')
    ids.add(item.id)
  }
  let draft=structuredClone(original), closed=false
  const check=()=>{if(closed) throw diagnostic('CLOSED_DRAFT')}
  return {
    /** @param {string} id */
    edit(id){
      check()
      const index=draft.findIndex(c=>c.id===id),item=draft[index]
      if(!item) throw diagnostic('UNKNOWN_CHARACTER')
      const {session,warnings}=loadProject(item.project)
      if(session.document.people.length!==1) throw diagnostic('EXPECTED_SINGLE_PERSON')
      let done=false
      return {session,warnings,cancel(){done=true},apply(){
        check()
        if(done||draft[index]!==item) throw diagnostic('STALE_DESTINATION')
        draft[index]={...item,project:saveProject(session)}
        done=true
      }}
    },
    cancel(){closed=true},
    apply(){check();closed=true;return structuredClone(draft)},
    /** Canonical pixel OpenPose, no rig or authoring metadata. */
    flatten(width,height){
      check()
      if(![width,height].every(n=>Number.isFinite(n)&&n>0)) throw diagnostic('INVALID_DIMENSIONS')
      const people=draft.map(({project,placement})=>{
        const {document:doc}=loadProject(project).session
        if(doc.people.length!==1) throw diagnostic('EXPECTED_SINGLE_PERSON')
        const {body,face,leftHand,rightHand}=doc.people[0].parts
        function encode(points) {
          return points.flatMap(p=>{
            if(!p.present||!p.visible||p.occluded) return [0,0,0]
            const {x,y}=transform(placement,p)
            if(x<0||x>width||y<0||y>height) throw diagnostic('OUT_OF_BOUNDS')
            return [x,y,p.confidence]
          })
        }
        return {pose_keypoints_2d:encode(body),face_keypoints_2d:encode(face),
          hand_left_keypoints_2d:encode(leftHand),hand_right_keypoints_2d:encode(rightHand)}
      })
      return {canvas_width:width,canvas_height:height,people}
    }
  }
}
