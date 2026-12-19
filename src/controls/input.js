import {hitTest} from '../canvas/index.js'
import {inverse,transform,compose} from '../core/index.js'
import {gestureTarget} from '../gesture/index.js'
import {valueOf,change,selectionChange} from './ui.js'
import {bodyHandles} from './stage.js'

const clamp=(x,lo,hi)=>Math.max(lo,Math.min(x,hi))
const isText=t=>t.matches('input:not([type=range],[type=checkbox]),textarea,select,[contenteditable]')
const snap=(v,e)=>e.shiftKey?Math.round(v/15)*15:v

/** One frozen pointer or keyboard transaction per mounted view. */
export function bindInput({root,canvas,ui,session,stage,state,action,report,refresh,select,signal}) {
  // A hidden host frame can import the editor but suspend its animation frames.
  const owner=canvas.ownerDocument.defaultView
  let drag=null,frame=0,last=null,space=false
  const on=(t,event,callback)=>t.addEventListener(event,callback,{signal,passive:false})
  const local=(e,rect)=>({x:e.clientX-rect.left,y:e.clientY-rect.top})
  const channel=t=>ui.channels.find(c=>c.key===t.dataset.control)
  function finish(ok=false,e=null) {
    if(!drag) return
    const d=drag
    owner.cancelAnimationFrame(frame);frame=0
    if(ok&&e&&d.sample) d.sample(e)
    drag=null
    ui.turn=null
    if(d.element?.hasPointerCapture(d.pointerId)) d.element.releasePointerCapture(d.pointerId)
    if(d.pan) {
      if(!ok) stage.setView(d.start)
    } else if(session.active) report(ok?session.commit():session.cancel())
    ui.limit=null
    refresh()
  }
  function capture(element,e,sample,pan=false) {
    if(element!==canvas||e.pointerType!=='touch') e.preventDefault()
    element.focus({preventScroll:true})
    if(!pan&&!report(session.begin(ui.id,ui.mode==='joints'?'person':ui.part))) return
    element.setPointerCapture(e.pointerId)
    drag={element,pointerId:e.pointerId,sample,pan,start:stage.getView()}
  }
  function preview(changes) { report(session.preview(selectionChange(ui,changes))) }
  function position(ref,point,dx,dy,flip) {
    const {allowOutside,dragLayer}=ui
    if(dragLayer!=='joint') {
      const layer=dragLayer==='person'?'person':ref.part==='face'?'head':ref.part
      return {translate:{dx,dy,layer,allowOutside}}
    }
    const move={ref,x:point.x+dx,y:point.y+dy,allowOutside}
    return ui.reach?{reach:{...move,flip}}:{move}
  }
  function onJointRing(f,p,touch,hit,zoom) {
    // A landmark directly under the pointer stays selectable through the ring.
    if(!f||hit?.distance*zoom<(touch?11:6)) return false
    return Math.abs(Math.hypot(p.x-f.pivot.x,p.y-f.pivot.y)-f.radius)<(touch?18:9)
  }
  function dragAngle(e,rect,pivot,update) {
    const angle=evt=>{
      const p=local(evt,rect)
      return Math.atan2(p.y-pivot.y,p.x-pivot.x)
    }
    const start=angle(e)
    let prev=start,delta=0
    capture(canvas,e,evt=>{
      const next=angle(evt),diff=next-prev
      delta+=Math.atan2(Math.sin(diff),Math.cos(diff))*180/Math.PI
      prev=next
      update(delta,evt,start)
    })
  }
  function down(e) {
    if(drag||!e.isPrimary||!(e.button===0||e.button===1)) return
    const t=e.target
    if(t.matches('input[type=range][data-control]:enabled')) {
      const c=channel(t),rect=t.getBoundingClientRect()
      const start=valueOf(state(),c), span=Math.max(1,rect.width-14)
      const thumb=rect.left+7+span*(start-c.min)/(c.max-c.min)
      const onThumb=Math.abs(e.clientX-thumb)<=7
      const offset=onThumb?e.clientX-thumb:0
      let moved=false
      const sample=evt=>{
        if(onThumb&&evt.clientX===e.clientX) {
          if(moved) preview(initial)
          return
        }
        moved=true
        const pct=(evt.clientX-offset-rect.left-7)/span
        const step=c.step??(c.axis?1:.01)
        const v=Math.round((c.min+pct*(c.max-c.min))/step)*step
        preview(change(c,clamp(c.axis?snap(v,evt):v,c.min,c.max)))
      }
      const initial={[c.section]:state()[c.section]}
      capture(t,e,sample)
      if(drag) sample(e)
      return
    }
    if(t!==canvas) return
    const rect=canvas.getBoundingClientRect()
    const start=local(e,rect),view=stage.matrix(),toDoc=inverse(view)
    const p0=transform(toDoc,start)
    const doc=session.document
    const radius=(e.pointerType==='touch'?21:12)/view[0]
    const pan=()=>{
      const v=stage.getView()
      capture(t,e,evt=>stage.setView({x:v.x+evt.clientX-e.clientX,y:v.y+evt.clientY-e.clientY}),true)
    }
    if(space||e.button===1||ui.pan||ui.guide) return pan()
    const hit=hitTest(doc,p0,radius,{hidden:ui.mode==='joints'})
    if(ui.mode==='joints') {
      if(ui.placing) {
        if(report(session.place(ui.id,ui.ref,p0.x,p0.y,ui.allowOutside))) {
          ui.placing=false;ui.showRing=true;refresh()
        }
        return
      }
      const f=stage.jointFrame()
      if(ui.dragLayer==='joint'&&!ui.reach&&onJointRing(f,start,e.pointerType==='touch',hit,view[0])) {
        const {ref,allowOutside}=ui
        return dragAngle(e,rect,f.pivot,(delta,evt,start)=>{
          const degrees=snap(delta,evt),previous=ui.turn
          ui.turn={start,degrees}
          const result=session.preview({rotate:{ref,degrees,allowOutside}})
          if(!result.ok) ui.turn=previous
          report(result)
        })
      }
      if(ui.reach&&hit&&(hit.ref.part!=='body'||![4,7,10,13].includes(hit.ref.index))) return
      if(!hit) {
        ui.showRing=false;refresh()
        return pan()
      }
      if(hit.id!==ui.id) select(hit.id,'joints',false)
      ui.ref=hit.ref;ui.showRing=!ui.reach&&ui.dragLayer==='joint';refresh()
      capture(t,e,evt=>{
        const {x,y}=transform(toDoc,local(evt,rect))
        preview(position(hit.ref,hit.point,x-p0.x,y-p0.y,evt.altKey))
      })
      return
    }
    let s=state(),f=stage.frame()
    if(ui.mode==='body'&&f) {
      const distance=Math.hypot(start.x-f.pivot.x,start.y-f.pivot.y)
      const handle=distance<9?null:hitTest(doc,p0,radius,{id:ui.id,filter:r=>r.part==='body'&&!!s.segments[bodyHandles[r.index]]})
      const edge=Math.abs(distance-f.radius)<(e.pointerType==='touch'?15:9)
      if(edge&&!handle) return dragAngle(e,rect,f.pivot,(delta,evt)=>{
        const roll=Math.abs(delta)<1e-10?s.angles.roll:snap(s.angles.roll+delta*f.sign,evt)
        preview({angles:{roll}})
      })
      if(handle) {
        ui.segment=bodyHandles[handle.ref.index]
        refresh()
        s=state();f=stage.frame()
      }
      if(handle||distance<f.radius) {
        const {angles}=s
        const gain=45/f.radius
        const bounded=(axis,d,evt)=>clamp(d===0?angles[axis]:snap(angles[axis]+d,evt),-90,90)
        return capture(t,e,evt=>preview({angles:{
          yaw:bounded('yaw',(evt.clientX-e.clientX)*gain*f.sign,evt),
          pitch:bounded('pitch',(evt.clientY-e.clientY)*gain,evt)
        }}))
      }
      return pan()
    }
    if(s?.rig&&ui.tab==='gesture') {
      const tip=hitTest(doc,p0,radius*1.35,{id:ui.id,filter:r=>r.part===ui.part&&r.index>0&&r.index%4===0&&!s.rig.chains[r.index/4-1].locked})
      if(tip) return capture(t,e,evt=>{
        const {x,y}=transform(toDoc,local(evt,rect))
        const gesture=(x===p0.x&&y===p0.y)?{target:s.gesture.target??null}:
          gestureTarget(s.rig,s.angles,s.gesture,tip.ref.index,{x:tip.point.x+(x-p0.x),y:tip.point.y+(y-p0.y)})
        preview({gesture})
      })
    }
    if(f&&ui.tab!=='gesture') {
      const distance=Math.hypot(start.x-f.pivot.x,start.y-f.pivot.y)
      if(ui.mode==='head'&&Math.abs(distance-f.radius)<(e.pointerType==='touch'?18:9)) {
        return dragAngle(e,rect,f.pivot,(delta,evt)=>{
          const roll=Math.abs(delta)<1e-10?s.angles.roll:snap(s.angles.roll+delta*f.sign,evt)
          preview({angles:{roll}})
        })
      }
      if((ui.mode==='head'&&distance<f.radius)||(ui.mode==='hand'&&(distance<Math.max(f.scale*1.3,28)||hit?.ref.part===ui.part&&hit.id===ui.id))) {
        const {rig,angles}=s
        const localMatrix=inverse(compose(view,rig.parent))
        const roll=(rig.baseline.roll+angles.roll)*Math.PI/180
        const a=Math.cos(roll)/rig.scale,b=Math.sin(roll)/rig.scale
        const origin=transform(localMatrix,start)
        return capture(t,e,evt=>{
          const p=transform(localMatrix,local(evt,rect)),dx=p.x-origin.x,dy=p.y-origin.y
          const bounded=(axis,d)=>clamp(d===0?angles[axis]:snap(angles[axis]+d,evt),...rig.limits[axis])
          preview({angles:{yaw:bounded('yaw',30*(dx*a+dy*b)),pitch:bounded('pitch',(ui.mode==='head'?20:30)*(-dx*b+dy*a))}})
        })
      }
    }
    if(hit) {
      const r=hit.ref
      const part=r.part==='body'?(r.index===0||r.index>=14?'head':'joints'):r.part==='face'?'head':r.part
      ui.ref=r
      select(hit.id,part,false)
      if(part==='joints') {ui.showRing=true;refresh()}
    } else pan()
  }
  on(root,'pointerdown',down)
  on(root,'pointermove',e=>{
    if(drag&&drag.pointerId===e.pointerId) {
      if(!drag.element.hasPointerCapture(e.pointerId)) return finish()
      last=e
      if(!frame) frame=owner.requestAnimationFrame(()=>{frame=0;drag?.sample(last)})
    } else if(!drag&&e.target===canvas) {
      const p=local(e,canvas.getBoundingClientRect())
      if(space||ui.pan||ui.guide) canvas.style.cursor='grab'
      else if(ui.mode==='joints') {
        const f=stage.jointFrame(),view=stage.matrix()
        const hit=f&&hitTest(session.document,transform(inverse(view),p),12/view[0],{hidden:true})
        canvas.style.cursor=onJointRing(f,p,false,hit,view[0])?'alias':hit?'move':'crosshair'
      } else {
        const f=stage.frame(),dist=f?Math.hypot(p.x-f.pivot.x,p.y-f.pivot.y):Infinity
        canvas.style.cursor=ui.mode!=='hand'&&Math.abs(dist-f?.radius)<10?'alias':dist<f?.radius?'move':'grab'
      }
    }
  })
  on(root,'pointerup',e=>{ if(drag?.pointerId===e.pointerId) finish(drag.element.hasPointerCapture(e.pointerId),e) })
  for(const name of ['pointercancel','lostpointercapture']) on(root,name,e=>{if(drag?.pointerId===e.pointerId) finish()})
  on(canvas,'wheel',e=>{
    e.preventDefault()
    if(!drag) stage.zoomBy(Math.exp(clamp(-e.deltaY*.0015*(e.deltaMode?20:1),-.5,.5)),local(e,canvas.getBoundingClientRect()))
  })
  on(root,'change',e=>{
    const t=e.target
    if(!t.dataset.control||drag) return
    const c=channel(t)
    if(!t.value||!t.validity.valid) report({ok:false,code:'VALUE_OUT_OF_RANGE'})
    else report(session.edit(ui.id,ui.part,selectionChange(ui,change(c,t.valueAsNumber))))
    refresh()
  })
  on(root,'keydown',e=>{
    if(root.querySelector('dialog').open) return
    if(e.key==='Escape') {
      if(drag) {e.preventDefault();e.stopPropagation();finish()}
      else if(ui.placing) {ui.placing=false;refresh()}
      else if(ui.showRing) {ui.showRing=false;refresh()}
      return
    }
    const t=e.target
    if(isText(t)) return
    if((e.ctrlKey||e.metaKey)&&!e.altKey) {
      if(session.ownsHistory===false) return
      if(['z','y'].includes(e.key.toLowerCase())) {
        e.preventDefault();e.stopPropagation()
        if(!drag) action(e.key.toLowerCase()==='y'||e.shiftKey?'redo':'undo')
      }
      return
    }
    if(t===canvas&&ui.mode==='joints'&&e.key.startsWith('Arrow')) {
      e.preventDefault()
      if(drag) return
      const {ref,id}=ui,step=e.shiftKey?10:1
      const point=session.document.people.find(p=>p.id===id)?.parts[ref.part][ref.index]
      if(!point?.present) return
      const dx=step*((e.key==='ArrowRight'?1:0)-(e.key==='ArrowLeft'?1:0))
      const dy=step*((e.key==='ArrowDown'?1:0)-(e.key==='ArrowUp'?1:0))
      return report(session.edit(id,'person',position(ref,point,dx,dy,e.altKey)))
    }
    if(e.altKey) return
    if(e.code==='Space'&&t===canvas) {space=true;e.preventDefault()}
    if(t.matches('input[type=range][data-control]')&&e.key.startsWith('Arrow')) {
      e.preventDefault()
      if(!drag) {
        if(!report(session.begin(ui.id,ui.part))) return
        drag={keyboard:t}
      }
      if(drag.keyboard!==t) return
      const c=channel(t),dir=['ArrowUp','ArrowRight'].includes(e.key)?1:-1
      const step=c.step??(c.axis?1:.01)
      const adjusted=valueOf(state(),c)+step*dir*(e.shiftKey?5:1)
      preview(change(c,clamp(+adjusted.toFixed(8),c.min,c.max)))
    } else if(!drag&&!e.repeat) {
      if(e.key.toLowerCase()==='f') action('fit')
      if(e.key.toLowerCase()==='c') action('focus')
    }
  })
  on(root,'keyup',e=>{
    if(e.code==='Space') space=false
    if(drag?.keyboard&&e.key.startsWith('Arrow')) finish(true)
  })
  on(root,'focusout',e=>{if(drag?.keyboard===e.target) finish(true)})
  on(owner,'blur',()=>{space=false;finish()})
  return {cancel:()=>finish(),invalidate:()=>{if(drag&&!drag.pan&&!session.active) finish()}}
}
