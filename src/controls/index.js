import {expressionControls,expressionPresets} from '../expression/index.js'
import {gesturePresets,resetGesture} from '../gesture/index.js'
import {personSize} from '../session/model.js'
import {capacities} from '../topology/index.js'
import {theme} from './theme.js'
import {stage as createStage} from './stage.js'
import {bindInput} from './input.js'
import {dialogs} from './dialogs.js'
import {personTabs} from './people.js'
import {bindDrop} from './drop.js'
import {btn,channels,change,check,inspector,round,shell,tip,valueOf,selectionChange,select as dropdown} from './ui.js'

const joints=['Nose','Neck','Right shoulder','Right elbow','Right wrist','Left shoulder','Left elbow','Left wrist','Right hip','Right knee','Right ankle','Left hip','Left knee','Left ankle','Right eye','Left eye','Right ear','Left ear']
const modes=['body','head','hand','joints']
const label=ref=>ref.part==='body'?joints[ref.index]:ref.part.replace('Hand',' hand')+' '+ref.index
const describe=s=>s?.includes('_')?s.toLowerCase().replaceAll('_',' '):s
function jointPanel(ui,person,inferred=[]) {
  const {part,index}=ui.ref
  const p=person.parts[part][index]
  const estimates=new Set((Array.isArray(inferred)?inferred:[]).filter(r=>r?.part===part).map(r=>r.index))
  const choices=Array.from({length:capacities[part]},(_,i)=>{
    const suffix=!person.parts[part][i]?.present?' · missing':estimates.has(i)?' · estimated':''
    return [i,(part==='body'?joints[i]:'Point '+i)+suffix]
  })
  return '<section><h2>Joints</h2>'+dropdown('jointPart','Layer',[['body','Body'],['face','Face'],['leftHand','Left hand'],['rightHand','Right hand']],part)+
    dropdown('jointIndex','Landmark',ui.reach?choices.filter(([i])=>[4,7,10,13].includes(Number(i))):choices,index)+
    dropdown('dragLayer','Drag', [['joint','Move point'],['person','Move person'],['part','Move part']],ui.dragLayer)+
    btn('reach',ui.reach?'Move joint':'Move limb','move',ui.reach?'primary':'')+
    (p?.present?'<small id="position"></small>':btn('place',ui.placing?'Cancel placement':'Place on canvas','plus','primary'))+
    check('allowOutside','Allow outside the frame',ui.allowOutside)+
    tip(ui.dragLayer!=='joint'?'Drag a landmark to translate the person or part. Body moves the whole person.':ui.reach?'Drag a wrist or ankle or use arrow keys. Alt reverses the bend.':ui.placing?'Click the canvas to place this point. Press Escape to cancel.':'Drag a point to move it. Drag the ring to rotate connected joints. Hold Shift to snap to 15°.')+
    btn('position','Set coordinates','focus')+
    (p?.occluded?'<small>Behind the head. Turn back to reveal this point.</small>':'')+
    (p?.present?btn('visibility',p.visible?'Hide point':'Show point','guide')+btn('erase','Remove point','trash','danger'):'')+
    '</section><section>'+
    btn('arm','Forearm rotation','hand')+
    (person.parts.body[1]?.present?btn('swing','Neck swing','reset'):'')+btn('transform','Transform person','move')+'</section>'
}

/**
 * Mount an isolated pose editor in a sized element. Call dispose() before discarding it.
 * @param {HTMLElement} element
 * @param {import('../session/index.js').Session} session
 * @param {{personId?:string,part?:'body'|'head'|'leftHand'|'rightHand'|'joints',fit?:boolean,files?:boolean,grid?:boolean,ghost?:boolean,
 * localPresets?:boolean,photoDetails?:boolean,single?:boolean,maxPeople?:number,fixedCanvas?:boolean,
 * presetFiles?:boolean,presetProvider?:(method:string,data?:any)=>Promise<any>,
 * extractPose?:(image:ImageBitmap,doc:import('../adapters/index.js').Document,signal:AbortSignal,mode?:'person'|'face'|'hands')=>Promise<Record<string,(number[]|null)[]>|null>}} [options]
 */
export function mountEditor(element,session,options={}) {
  const host=element.ownerDocument.createElement('div')
  const root=host.attachShadow({mode:'open'})
  root.innerHTML='<style>'+theme+'</style>'+shell()
  element.appendChild(host)
  /** @returns {any} */
  const q=selector=>root.querySelector(selector)
  const button=action=>q('[data-action="'+action+'"]')
  const canvas=q('.stage canvas'),aside=q('aside'),people=q('#people')
  const controller=new AbortController(),signal=controller.signal
  const ui={
    id:options.personId??session.document.people[0]?.id,
    part:String(options.part==='joints'?'head':options.part??'head'),
    mode:options.part?.endsWith('Hand')?'hand':options.part??'head',segment:'whole',
    tab:'angles',link:true,ghost:options.ghost??false,grid:options.grid??true,guide:false,
    pan:false,image:null,opacity:.5,channels:[],limit:null,placing:false,ref:{part:'body',index:0},
    dragLayer:'joint',reach:false,allowOutside:false,showRing:false,turn:null
  }
  if(options.files===false||options.single||options.fixedCanvas) button('open').hidden=button('export').hidden=true
  const person=()=>session.document.people.find(p=>p.id===ui.id)
  const state=()=>{
    if(!person()) return null
    const s=session.state(ui.id,ui.part)
    if(ui.mode!=='body') return s
    if(!s.segments?.[ui.segment]) ui.segment='whole'
    return {...s,size:personSize(session.document,person()),rootAngles:s.angles,angles:s.segments?.[ui.segment]??s.angles}
  }
  const stage=createStage(canvas,ui,session,state,person)
  const updatePeople=personTabs(people,id=>select(id,ui.mode==='joints'?'joints':ui.part),signal)
  let panelKey='',timer=0,input
  const ready=()=>ui.placing?'Click to place '+label(ui.ref):ui.guide?'Clean preview · click the eye to return':ui.pan?'Pan active · click the hand to return':
    ui.mode==='body'?'Select a joint · drag inside the ring to turn · edge to tilt':
    ui.mode==='joints'?'Select a joint · drag the ring to rotate':ui.tab==='gesture'?'Drag a fingertip to reach a target':ui.mode==='head'?'Drag to turn or nod · ring to tilt':'Drag the palm to twist or bend'
  function notice(text,pending=false) {
    clearTimeout(timer)
    const toast=q('#toast')
    toast.hidden=!text
    toast.textContent=text
    q('#status').textContent=text||ready()
    timer=pending?-1:text?window.setTimeout(()=>{notice('');ui.limit=null;stage.render()},4000):0
  }
  function report(result) {
    if(!result) return true
    ui.limit=result.refs?.[0]
    const warning=result.warnings?.map(describe).join(' ')
    const text=result.ok?warning:(result.code==='OUT_OF_BOUNDS'?'Outside canvas':describe(result.code)||'Edit rejected')+(ui.limit?' · '+label(ui.limit):'')
    if(text) {
      notice(text)
      stage.render()
    }
    return result.ok
  }
  function sync(s) {
    for(const c of ui.channels) {
      const v=valueOf(s,c),t=q('#r-'+c.key)
      const n=t.parentNode.querySelector('[type=number]')
      if(c.key==='roll') {
        c.min=Math.min(-360,v);c.max=Math.max(360,v)
        t.min=n.min=c.min;t.max=n.max=c.max
        const ext=t.nextElementSibling
        ext.firstChild.textContent=round(c.min)+'°'
        ext.lastChild.textContent='+'+round(c.max)+'°'
      }
      if(c.section==='size') {
        c.max=Math.max(ui.allowOutside?300:100,Math.ceil(v-1e-8))
        t.max=n.max=c.max
      }
      t.value=v
      n.value=c.section==='size'?+v.toFixed(2):round(v)
      const percent=x=>100*(x-c.min)/(c.max-c.min||1)+'%'
      t.style.setProperty('--l',percent(Math.max(c.min,Math.min(v,0))))
      t.style.setProperty('--r',percent(Math.max(v,0)))
      button('reset-'+c.key).disabled=c.disabled||round(v)===(c.reset??(c.key==='intensity'?1:0))&&(!c.link||!s[c.section][c.link])
    }
    if(ui.tab==='gesture') for(const name of Object.keys(gesturePresets)) button('preset-'+name)?.setAttribute('aria-pressed',String(s.gesture.preset===name))
    const headView=q('#head-view')
    if(headView) {
      const {parts}=person()
      const hidden=s.rig.points.filter(({ref})=>parts[ref.part][ref.index]?.occluded).length
      const {baseline,parent:[a,b,c,d]}=s.rig
      const turn=Math.round((baseline.yaw+s.angles.yaw)*(a*d-b*c<0?-1:1))
      const nod=Math.round(baseline.pitch+s.angles.pitch)
      headView.textContent='Head view '+turn+'° turn · '+nod+'° nod · '+hidden+' auto-hidden'
    }
    const outline=q('[name=contour]')
    if(outline) outline.checked=s.contour
  }
  function refresh() {
    if(signal.aborted) return
    input?.invalidate()
    const doc=session.document
    if(!person()) ui.id=doc.people[0]?.id
    const s=state(),selected=person()
    updatePeople(doc.people,ui.id)
    button('mirror').disabled=!selected
    button('presets').disabled=!selected
    button('undo').disabled=!session.canUndo
    button('redo').disabled=!session.canRedo
    for(const name of [...modes,'grid','guide','pan']) button(name).setAttribute('aria-pressed',String(modes.includes(name)?ui.mode===name:ui[name]))
    const p=selected?.parts[ui.ref.part][ui.ref.index]
    // Scaling updates the parent on every sample. Replacing the slider here
    // would release pointer capture. Only handedness changes the axis labels.
    const parent=s?.rig?.parent
    const orientation=parent&&Math.sign(parent[0]*parent[3]-parent[1]*parent[2])
    const key=JSON.stringify([ui.id,ui.mode,ui.part,ui.segment,ui.tab,ui.link,ui.dragLayer,ui.reach,ui.placing,ui.ref,p?.present,p?.visible,ui.mode==='joints'&&p?.occluded,
      ui.mode==='joints'?null:[s?.quality,s?.axes,s?.rig?.limits,ui.mode==='body'?[orientation,!!(s&&'size' in s&&s.size.percent)]:parent,s?.rig?.points.map(p=>p.ref),s?.rig&&'chains' in s.rig?s.rig.chains.map(c=>c.locked):null]])
    if(panelKey!==key) {
      const previous=root.activeElement?.getAttribute('data-action')
      const scroll=aside.scrollTop
      panelKey=key
      ui.channels=s&&ui.mode!=='joints'?channels(ui,s):[]
      aside.innerHTML=!selected?'<section><h2>No people</h2>'+btn('newPerson','Add person','plus')+'</section>':
        ui.mode==='joints'?jointPanel(ui,selected,session.state(ui.id,'head').options.inferred):inspector(ui,s)
      if(ui.reach&&q('[name=jointPart]')) q('[name=jointPart]').disabled=true
      if(previous&&button(previous)) button(previous).focus({preventScroll:true})
      aside.scrollTop=scroll
    }
    if(s&&ui.mode!=='joints') {
      sync(s)
      q('#warnings').hidden=!s.warnings?.length
      q('#warnings').textContent=s.warnings?.map(describe).join(' ')
    } else if(q('#position')&&p) q('#position').textContent='X '+round(p.x)+'   ·   Y '+round(p.y)+(ui.turn?'   ·   '+round(ui.turn.degrees)+'°':'')
    if(!timer) q('#status').textContent=ready()
    q('#meta').textContent=doc.width+' × '+doc.height+' px'
    stage.update()
  }
  function select(id,part='head',focus=true) {
    input?.cancel()
    if(id!==undefined&&!session.document.people.some(p=>p.id===id)) throw new RangeError('UNKNOWN_PERSON')
    if(!['body','head','leftHand','rightHand','joints'].includes(part)) throw new RangeError('UNKNOWN_PART')
    ui.id=id
    ui.mode=part.endsWith('Hand')?'hand':part
    ui.segment='whole'
    if(part!=='joints') ui.part=part
    ui.dragLayer='joint'
    ui.reach=ui.placing=ui.guide=ui.pan=ui.showRing=false
    ui.limit=null;ui.tab='angles'
    refresh()
    aside.scrollTop=0
    if(focus) stage.focusPart()
  }
  // Both entry points share a detector with one outstanding worker request.
  let pending=Promise.resolve()
  const extractPose=options.extractPose&&options.files!==false?async(image,doc,signal,mode=undefined)=>{
    const result=pending.then(()=>{signal.throwIfAborted();return options.extractPose(image,doc,signal,mode)})
    pending=result.then(()=>{},()=>{})
    return result
  }:null
  const dialog=dialogs({root,session,state,person,ui,stage,report,select,refresh,signal,
    extractPose,photoDetails:options.photoDetails,options,presetFiles:options.presetFiles??(options.files!==false),localPresets:options.files!==false&&options.localPresets})
  if(extractPose&&!options.single&&!options.maxPeople) bindDrop({root,session,signal,extractPose,select,dialog,notice})
  function edit(changes) {return report(session.edit(ui.id,ui.part,selectionChange(ui,changes)))}
  function action(name) {
    input.cancel()
    const {id,part,ref,tab}=ui
    if(name.startsWith('reset-')) {
      const c=ui.channels.find(c=>c.key===name.slice(6))
      return edit(change(c,c.reset??(c.key==='intensity'?1:0)))
    }
    if(name.startsWith('preset-')) {
      const key=name.slice(7)
      if(tab==='expression'&&key==='Wink') ui.link=false
      return edit({[tab]:(tab==='expression'?expressionPresets:gesturePresets)[key]})
    }
    if(name.startsWith('group-')||name==='clear') {
      const controls=tab==='expression'?expressionControls(/** @type {import('../head/fit.js').HeadRig} */(state().rig)):ui.channels.filter(c=>c.section!=='size')
      const defaults=tab==='gesture'?resetGesture:{}
      const values=Object.fromEntries(controls.filter(c=>name==='clear'||c.group===name.slice(6)).map(c=>[c.key,defaults[c.key]??0]))
      if(tab==='gesture') Object.assign(values,{target:null},name==='clear'||name==='group-Hand'?{preset:null}:{})
      return edit({[tab]:values})
    }
    switch(name) {
      case 'reach':
        ui.dragLayer='joint'
        ui.reach=!ui.reach
        ui.placing=ui.showRing=false
        if(ui.reach) ui.ref={part:'body',index:ref.part==='body'&&[4,7,10,13].includes(ref.index)?ref.index:4}
        break
      case 'clearBody':{
        const angles={yaw:0,pitch:0,roll:0}
        const segments=Object.fromEntries(Object.keys(state().segments).map(key=>[key,angles]))
        return report(session.edit(id,'body',{angles,segments,allowOutside:ui.allowOutside}))
      }
      case 'undo':case 'redo':return report(session[name]())
      case 'mirror':return report(session.mirror(id))
      case 'minus':case 'plus':return stage.zoomBy(name==='minus'?1/1.25:1.25)
      case 'focus':return stage.focusPart()
      case 'fit':return stage.fit()
      case 'grid':case 'guide':case 'pan':ui[name]=!ui[name];break
      case 'body':case 'head':case 'joints':case 'hand':case 'leftHand':case 'rightHand':{
        const chosen=name==='hand'?(part.endsWith('Hand')?part:id&&session.state(id,'leftHand')?.rig?'leftHand':'rightHand'):name
        const previous=tab==='gesture'&&chosen.endsWith('Hand')
        select(id,chosen)
        if(previous) ui.tab='gesture'
        break
      }
      case 'angles':case 'expression':case 'gesture':ui.tab=name;aside.scrollTop=0;break
      case 'confirm':return report(session.calibrate(id,part,{confirmed:true}))
      case 'visibility':return report(session.visibility(id,ref,!person().parts[ref.part][ref.index].visible))
      case 'place':ui.placing=!ui.placing;ui.pan=ui.guide=false;break
      case 'erase':return report(session.erase(id,ref))
      default:return dialog(name)
    }
    refresh()
  }
  input=bindInput({root,canvas,ui,session,stage,state,action,report,refresh,select,signal})
  root.addEventListener('click',e=>{
    const button=/** @type {HTMLElement} */(e.target).closest('button[data-action]')
    if(button) action(button.getAttribute('data-action'))
  },{signal})
  root.addEventListener('change',e=>{
    const t=/** @type {HTMLInputElement} */(e.target)
    if(t.closest('dialog')||t.dataset.control) return
    switch(t.name) {
      case 'segment':input.cancel();ui.segment=t.value;break
      case 'contour':edit({contour:t.checked});break
      case 'ghost':case 'link':case 'allowOutside':ui[t.name]=t.checked;break
      case 'dragLayer':input.cancel();ui.dragLayer=t.value;ui.reach=ui.placing=ui.showRing=false;break
      case 'jointPart':input.cancel();ui.ref={part:t.value,index:0};ui.placing=false;ui.showRing=true;break
      case 'jointIndex':input.cancel();ui.ref={...ui.ref,index:+t.value};ui.placing=false;ui.showRing=!ui.reach;break
    }
    refresh()
  },{signal})
  const unsub=session.subscribe(refresh)
  const observer=new element.ownerDocument.defaultView.ResizeObserver(()=>{input.cancel();stage.resize()})
  observer.observe(canvas)
  refresh();stage.resize()
  if(options.fit||session.document.people.length>1) stage.fit()
  return {element:host,session,select,getView:stage.getView,setView:stage.setView,fit:stage.fit,focusPart:stage.focusPart,
    /** Takes ownership of the supplied bitmap. */
    setBackground(image,opacity=.35) {
      if(signal.aborted) {image?.close();return}
      ui.image?.close();ui.image=image;ui.opacity=opacity;stage.render()
    },
    dispose(){
      if(signal.aborted) return
      input.cancel()
      controller.abort();observer.disconnect();unsub();clearTimeout(timer)
      ui.image?.close()
      host.remove()
    }}
}
