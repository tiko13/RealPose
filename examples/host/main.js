import {createSession,readPose,loadProject,saveProject} from '../../src/index.js'
import {mountEditor} from '../../src/controls/index.js'
import {drawPose} from '../../src/canvas/index.js'
import {sceneDraft,applyReference} from '../../src/hosts/index.js'
import {samplePose} from '../sample.js'

const q=s=>document.querySelector(s)
const session=createSession(readPose(samplePose(),{topology:'openpose18',coordinates:'pixels'}))
const render=async doc=>{
  const canvas=document.createElement('canvas')
  canvas.width=doc.width; canvas.height=doc.height
  drawPose(canvas.getContext('2d'),doc)
  return new Promise(resolve=>canvas.toBlob(resolve))
}
let saved={project:saveProject(session)}, scene, nested
const current=()=>session.replace(loadProject(saved.project).session)
mountEditor(q('main'),session,{files:false})
const note=text=>q('output').textContent=text
function toggle(active){
  q('#outer').hidden=!active
  q('#scene').disabled=active
  q('#apply').textContent=active?'Apply character':'Apply reference'
}
q('#cancel').onclick=()=>{
  nested?.cancel();scene?.cancel();nested=scene=null
  current();toggle(false);note('Restored the saved reference.')
}
q('#apply').onclick=async()=>{
  try {
    if(nested){
      nested.session.replace(session)
      nested.apply()
      nested=null;q('#apply').disabled=true
      note('Character staged. Apply the scene or cancel.')
      return
    }
    const previous=saved
    await applyReference(session,{render,current:()=>saved===previous&&!scene,
      stage:async payload=>({commit(){saved=payload;return true},discard(){}})})
    note('Saved revision '+saved.revision+' in this tab, including a '+saved.png.size+' byte PNG.')
  } catch(e){note(e.message)}
}
q('#scene').onclick=()=>{
  scene=sceneDraft([{id:'hero',placement:[.8,0,0,.8,90,100],project:saved.project}])
  nested=scene.edit('hero');session.replace(nested.session)
  toggle(true);note('Editing the character in local coordinates.')
}
q('#outer').onclick=()=>{
  try {
    if(nested) return note('Apply the character first.')
    const flat=scene.flatten(900,1000),link=q('a')
    saved={project:scene.apply()[0].project}
    scene=null
    if(!link.hidden) URL.revokeObjectURL(link.href)
    link.href=URL.createObjectURL(new Blob([JSON.stringify(flat)],{type:'application/json'}))
    link.hidden=false
    current();toggle(false);note('Scene applied. The download uses scene coordinates.')
  } catch(e){note(e.message)}
}
q('#cancel').addEventListener('click',()=>q('#apply').disabled=false)
q('#outer').addEventListener('click',()=>{if(!scene) q('#apply').disabled=false})
