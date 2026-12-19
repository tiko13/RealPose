import {drawPose,rigFrame} from '../canvas/index.js'
import {readPose,writePose} from '../adapters/index.js'
import {loadProject,saveProject,createSession} from '../session/index.js'
import {btn,download,check,field,icon,round,select as dropdown} from './ui.js'
import {presetDialog} from './presets.js'

const choice=(name,label,detail,symbol)=>'<button type="button" class="choice" data-action="'+name+'">'+icon(symbol)+'<span>'+label+'<small>'+detail+'</small></span></button>'
function preview(canvas,patch) {
  const ctx=canvas.getContext('2d')
  ctx.clearRect(0,0,canvas.width,canvas.height)
  if(!patch.length) return
  const xs=patch.map(p=>p.x),ys=patch.map(p=>p.y)
  const l=Math.min(...xs),t=Math.min(...ys),w=Math.max(...xs)-l,h=Math.max(...ys)-t
  const s=Math.min((canvas.width-30)/Math.max(1,w),(canvas.height-30)/Math.max(1,h))
  ctx.fillStyle='#ff9965'
  for(const p of patch) {
    ctx.beginPath()
    ctx.arc(canvas.width/2+(p.x-l-w/2)*s,canvas.height/2+(p.y-t-h/2)*s,5,0,Math.PI*2)
    ctx.fill()
  }
}
function message(error) {return (error?.message||error?.code||'Could not complete the operation').replaceAll('_',' ')}

export function dialogs({root,session,state,person,ui,stage,report,select,refresh,signal,extractPose,photoDetails,presetFiles,localPresets,options}) {
  const q=s=>root.querySelector(s), dialog=q('dialog'), form=q('form'),submit=q('button[type=submit]')
  const error=text=>{
    q('#error').textContent=text
    q('#error').hidden=!text
  }
  let ticket=0
  const close=()=>{ticket++;dialog.close()}
  function show(title,fields,label='',callback=null) {
    const key=++ticket
    const revision=session.revision, selected=ui.id, selectedPart=ui.part
    const current=()=>key===ticket&&dialog.open&&!signal.aborted
    const valid=()=>{
      if(!current()) return false
      if(session.active||revision!==session.revision||selected!==ui.id||selectedPart!==ui.part)
        throw new Error('Selection or pose changed. Reopen this dialog.')
      return true
    }
    q('dialog h2').textContent=title
    q('#fields').innerHTML=fields
    submit.textContent=label;submit.hidden=!label;submit.disabled=false
    error('')
    form.oninput=null
    form.onsubmit=async e=>{
      e.preventDefault()
      if(!callback||submit.disabled) return
      submit.disabled=true
      try {
        if(!valid()) return
        const result=await callback(form.elements,valid)
        if(!current()) return
        if(result?.ok===false) error(message(result))
        else close()
      } catch(ex) {if(current()) error(message(ex))}
      finally {if(current()) submit.disabled=false}
    }
    if(!dialog.open) dialog.showModal()
    return valid
  }
  const presets=presetDialog({session,ui,form,submit,show,error,select,refresh,report,signal,extractPose,photoDetails,presetFiles,localPresets,provider:options.presetProvider})
  dialog.addEventListener('cancel',()=>{ticket++},{signal})
  function openPose(next,warnings=[],blank=false) {
    const result=session.replace(next)
    if(result?.ok===false) return result
    ui.image?.close();ui.image=null
    ui.guide=ui.pan=false
    ui.ref={part:'body',index:0}
    select(session.document.people[0]?.id,blank?'joints':'head',false)
    stage.fit()
    if(warnings.length) report({ok:true,warnings})
    return result
  }
  function exportFile(kind) {
    const doc=session.document
    try {
      if(kind==='png') {
        if(doc.width*doc.height>67108864) throw new Error('Guide exceeds 64 megapixels. Reduce the canvas size first.')
        const canvas=document.createElement('canvas')
        canvas.width=doc.width;canvas.height=doc.height
        const ctx=canvas.getContext('2d')
        if(!ctx) throw new Error('No canvas available')
        drawPose(ctx,doc)
        const revision=session.revision,key=ticket
        canvas.toBlob(blob=>{
          if(signal.aborted||key!==ticket||!dialog.open) return
          if(!blob||session.revision!==revision) return error('Guide changed or could not be encoded. Try again.')
          download(blob,'pose.png')
          close()
        })
        return
      }
      const project=kind==='project'
      const data=project?saveProject(session):writePose(doc,{includeDimensions:true,flattenVisibility:form.elements.flatten.checked})
      download(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}),project?'pose.realpose.json':'pose.json')
      close()
    } catch(ex) {error(message(ex))}
  }
  const facing=value=>dropdown('facing','Facing',[['palm','Palm'],['back','Back']],value)
  return name=>{
    const {id,part}=ui,doc=session.document
    const s=state(),rig=s?.rig,head=part==='head'
    const frame=rig?rigFrame(rig,s.angles,[1,0,0,1,0,0]):null
    const wrist=person()?.parts.body[part==='leftHand'?7:4]
    const pivot=frame?.pivot??(!head&&wrist?.present?wrist:{x:doc.width/2,y:doc.height/2})
    const scale=frame?.scale??Math.min(doc.width,doc.height)/(head?6:9)
    const mirror=frame?.sign===-1?!rig.mirror:rig?.mirror
    const dimensions='<div class="fields">'+field('w','Width (px)',900,'1')+field('h','Height (px)',1000,'1')+'</div>'
    const calibration='<div class="fields">'+field('x','Pivot X',round(pivot.x))+field('y','Pivot Y',round(pivot.y))+field('s',head?'Half ear span (px)':'Palm scale (px)',round(scale))
    const values=els=>({pivot:{x:+els.x.value,y:+els.y.value},scale:+els.s.value,mirror:els.mirror.checked})
    switch(name) {
      case 'presets':return presets()
      case 'close': return close()
      case 'help': return show('Keyboard shortcuts','<p>F · Fit canvas<br>C · Focus selection<br>Space + drag or middle button · Pan<br>Wheel · Zoom around pointer<br>Shift + drag · Snap to 15°<br>Arrows on rotation sliders · Adjust 1°<br>Shift + arrows · Adjust 5°<br>Escape · Cancel drag<br>Ctrl / ⌘ + Z · Undo<br>Ctrl / ⌘ + Shift + Z · Redo</p>')
      case 'open': return show('Open or create',choice('import','Open JSON','Editable project or 2D landmark file','open')+
        choice('new','New drawing','Start with an empty figure','plus')+
        '<p>Opening replaces the current draft and its history. Export a project first to keep your edits.</p>'+
        (q('#drop')?'<p>To add a person to this drawing, drop a photo anywhere in the window. Pose detection runs locally.</p>':''))
      case 'new': return show('New drawing',dimensions,'Create drawing',els=>openPose(createSession(readPose({people:[{}]},{width:+els.w.value,height:+els.h.value,topology:'openpose18',coordinates:'pixels'})),[],true))
      case 'import': return show('Open JSON','<input name="file" aria-label="Pose or project" type="file" accept=".json,application/json" required><p>Projects use saved settings. For ordinary poses, choose the source layout and units. Enter dimensions only if missing from the file.</p>'+
        dropdown('layout','Layout',[['openpose18','OpenPose 18'],['dwpose68plus2','DWPose 68+2']],'openpose18')+
        dropdown('units','Coordinates',[['pixels','Pixels'],['normalized','Normalized [0, 1]'],['signed','Signed [−1, 1]']],'pixels')+dimensions,
        'Open file',async(els,current)=>{
          const file=els.file.files[0]
          if(file.size>64*1024*1024) throw new Error('File exceeds 64 MB')
          const raw=JSON.parse(await file.text())
          if(!current()) return
          if(raw?.schemaVersion!==undefined&&raw?.currentPose) {
            const loaded=loadProject(raw)
            return openPose(loaded.session,loaded.warnings)
          }
          return openPose(createSession(readPose(raw,{width:raw?.canvas_width??+els.w.value,height:raw?.canvas_height??+els.h.value,
            topology:els.layout.value,coordinates:els.units.value}),{inferFaces:true}))
        })
      case 'export': return show('Export',choice('project','Editable project','JSON with original pose, rigs and controls','save')+choice('pose','2D landmarks','JSON in the source layout and units','code')+check('flatten','Zero hidden confidence in 2D landmarks')+choice('png','Clean pose guide','PNG on black without overlays','image'))
      case 'project':case 'pose':case 'png':return exportFile(name)
      case 'image':{
        show('Reference image','<input name="file" type="file" accept="image/png,image/jpeg,image/webp" aria-label="Reference image" '+(ui.image?'':'required')+'><label>Opacity<input type="range" min="0" max="1" step=".01" name="opacity" style="--l:0%;--r:100%" value="'+ui.opacity+'"></label><p>Fills the pose canvas. This image stays local and is excluded from all exports.</p>'+(ui.image?btn('removeImage','Remove image','trash'):''),'Apply',async(els,current)=>{
          if(els.file.files.length) {
            const image=await createImageBitmap(els.file.files[0])
            try {if(!current()) return image.close()}
            catch(ex) {image.close();throw ex}
            ui.image?.close();ui.image=image
          }
          ui.opacity=+els.opacity.value;stage.render()
        })
        return
      }
      case 'removeImage':ui.image?.close();ui.image=null;stage.render();return close()
      case 'person':return show('Person options',options.single?btn('transform','Move, scale or rotate','move')+btn('reset','Reset entire pose','reset'):btn('newPerson','Add person','plus')+(person()?btn('duplicate','Duplicate person','copy')+btn('transform','Move, scale or rotate','move')+
        '<div class="row">'+btn('earlier','Move earlier','','fill')+btn('later','Move later','','fill')+'</div>'+btn('delete','Delete person','trash','danger'):'')+(options.fixedCanvas?'':btn('crop','Crop or resize canvas','fit'))+btn('reset','Reset entire pose','reset'))
      case 'delete':return show('Delete person?','<p>Remove the selected person and their editing controls.</p>','Delete person',()=>session.remove(id))
      case 'reset':return show('Reset entire pose?','<p>Restore all people and landmarks from the original drawing.</p>','Reset pose',()=>session.reset())
      case 'newPerson':case 'duplicate':{
        if(session.document.people.length>=options.maxPeople) return error('Maximum number of people reached.')
        const result=name==='newPerson'?session.add():session.duplicate(id)
        if(!report(result)) return error(message(result))
        select(result.id,name==='newPerson'?'joints':part,false)
        close()
        if(name==='newPerson') stage.fit()
        else showTransform()
        return
      }
      case 'earlier':case 'later':{
        const index=doc.people.indexOf(person())
        if(report(session.reorder(id,Math.max(0,Math.min(doc.people.length-1,index+(name==='later'?1:-1)))))) close()
        return
      }
      case 'transform': return showTransform()
      case 'crop':return show('Crop or resize','<p>Set the source origin, then enter the final canvas dimensions. Scale applies to every person. Clipping a point cancels the entire change.</p>'+
        '<div class="fields">'+field('x','Left (px)',0)+field('y','Top (px)',0)+field('w','Width (px)',doc.width,'1')+field('h','Height (px)',doc.height,'1')+field('scale','Scale',1)+'</div>'+
        (ui.image?'<p>The local reference image will be cleared.</p>':''),'Apply',els=>{
          const result=session.crop(+els.x.value,+els.y.value,+els.w.value,+els.h.value,+els.scale.value)
          if(result.ok) {ui.image?.close();ui.image=null;stage.fit()}
          return result
        })
      case 'position':{
        const ref=ui.ref,p=person().parts[ref.part][ref.index]
        const x=p?.present?p.x:doc.width/2, y=p?.present?p.y:doc.height/2
        return show('Point coordinates','<div class="fields">'+field('x','X (px)',x)+field('y','Y (px)',y)+'</div>',
          p?.present?'Move point':'Place point',els=>{
            ui.placing=false
            return session[p?.present?'move':'place'](id,ref,+els.x.value,+els.y.value,ui.allowOutside)
          })
      }
      case 'arm':return show('Forearm rotation',dropdown('arm','Side',[['leftHand','Left'],['rightHand','Right']],part)+
        field('angle','Rotate around the elbow °',0),'Apply',els=>session.rotateForearm(id,els.arm.value,+els.angle.value,ui.allowOutside))
      case 'calibrate':{
        const yaw=rig?(rig.baseline.yaw+s.angles.yaw)*frame.sign:0,pitch=rig?rig.baseline.pitch+s.angles.pitch:0
        show('Calibrate '+(head?'head':'hand'),'<p>Use current points as the new zero. This resets the controls for this part. The drawing stays in place.</p>'+calibration+
          field('roll','Initial tilt °',round((frame?.tilt??0)*180/Math.PI))+field('yaw','Initial turn °',round(yaw))+field('pitch','Initial bend °',round(pitch))+
          (head?'':facing(rig?.facing)+dropdown('bend','Finger bend',[['1','Toward'],['-1','Away']],String(rig?.bendDirection??1)))+'</div>'+
          check('mirror','Mirrored anatomy',mirror)+check('frontal','Use frontal rest (zero turn and bend)')+btn('refit','Estimate again','reset'),'Calibrate',els=>session.calibrate(id,part,{...values(els),
            ...(head?{}:{facing:els.facing.value,bendDirection:+els.bend.value}),
            frontal:els.frontal.checked,baseline:{yaw:els.frontal.checked?0:+els.yaw.value,pitch:els.frontal.checked?0:+els.pitch.value,roll:+els.roll.value}}))
        form.oninput=event=>{
          const fields=form.elements
          if(event.target===fields.facing) {
            fields.mirror.checked=!fields.mirror.checked
            fields.bend.value=fields.facing.value==='palm'?'1':'-1'
          }
          fields.yaw.disabled=fields.pitch.disabled=fields.frontal.checked
        }
        return
      }
      case 'refit': if(report(session.calibrate(id,part,{}))) close();return
      case 'add':{
        const args=()=>head?form.elements.replace.checked:{...(rig?{facing:rig.facing,bendDirection:rig.bendDirection}:{...values(form.elements),facing:form.elements.facing.value}),replace:form.elements.replace.checked}
        const revision=session.revision
        show(head?'Add or restore face':'Add or repair hand','<canvas width="640" height="344"></canvas><p id="count"></p>'+
          (!head&&!rig?calibration+facing(rig?.facing)+'</div>'+check('mirror','Mirrored anatomy',mirror):'')+
          check('replace','Replace existing points')+'<p>Preview shows changed points. Applying sets a new zero for this part.</p>','Apply',()=>{
            if(revision!==session.revision) throw new Error('Pose changed. Reopen this preview.')
            const result=head?session.addFace(id,args()):session.addHand(id,part,args())
            if(result.ok) stage.focusPart()
            return result
          })
        const update=()=>{
          const result=head?session.previewFace(id,args()):session.previewHand(id,part,args())
          const patch=result.patch??[]
          preview(q('dialog canvas'),patch)
          submit.disabled=!result.ok||!patch.length
          q('#count').textContent=result.ok?patch.length?patch.length+' points to apply':'No points missing.':message(result)
        }
        form.oninput=update;update()
        return
      }
      case 'swing':return show('Neck swing',field('angle','Rotate around the neck °',0),'Apply',els=>session.swing(id,+els.angle.value,ui.allowOutside))
    }
    function showTransform() {
      const selected=ui.id
      show('Transform person','<p>Rotate and scale around canvas center, then move in pixels.</p><div class="fields">'+field('dx','Move X',0)+field('dy','Move Y',0)+field('scale','Scale',1)+field('angle','Rotate °',0)+'</div>','Apply',els=>{
        if(+els.scale.value<=0) throw new Error('Scale must be positive')
        const theta=+els.angle.value*Math.PI/180
        const a=Math.cos(theta)*els.scale.value,b=Math.sin(theta)*els.scale.value
        const x=doc.width/2,y=doc.height/2
        return session.transform(selected,[a,b,-b,a,x-x*a+y*b+(+els.dx.value),y-x*b-y*a+(+els.dy.value)],'person',ui.allowOutside)
      })
    }
  }
}
