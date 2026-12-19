import {neutral} from '../defaults/expressions.js'
import {readPoints} from '../adapters/index.js'
import {bodyPresets,presetFromPerson,saveProject,loadProject,createSession} from '../session/index.js'
import {gesturePresets,resetGesture} from '../gesture/index.js'
import {expressionPresets} from '../expression/index.js'
import {drawPose,drawFaceLines} from '../canvas/index.js'
import {check,download,icon,select as dropdown} from './ui.js'
import {presetFileLimit,presetFilename,readPresetFile} from '../session/presets.js'

async function library(method='GET',data=undefined) {
  const res=await fetch('/api/presets',{method,mode:'same-origin',cache:'no-store',
    headers:{'X-RealPose':'presets','Content-Type':'application/json'},body:JSON.stringify(data)})
  const result=await res.json()
  if(!res.ok) throw Error(result.error||'Cannot access the preset folder.')
  return result
}

const labels={body:'Full pose',expression:'Expression',leftHand:'Left hand',rightHand:'Right hand'}
const keys=Object.keys(labels)
const gestures={...gesturePresets,'Rest hand':resetGesture}
const builtins={body:bodyPresets,expression:{...expressionPresets,'Rest face':neutral},leftHand:gestures,rightHand:gestures}

function drawPreview(canvas,person) {
  const ctx=canvas.getContext('2d')
  ctx.clearRect(0,0,canvas.width,canvas.height)
  const {parts}=person
  function panel(layer,x,y,w,h,title) {
    ctx.fillStyle='#101114'
    ctx.beginPath()
    ctx.roundRect(x,y,w,h,14)
    ctx.fill()
    ctx.fillStyle='#c7c9cf'
    ctx.font='500 22px system-ui'
    ctx.fillText(title,x+18,y+32)
    const points=(layer?parts[layer]:Object.values(parts).flat()).filter(p=>p.present&&p.visible&&!p.occluded)
    if(!points.length) return
    const xs=points.map(p=>p.x),ys=points.map(p=>p.y)
    const l=Math.min(...xs),t=Math.min(...ys),r=Math.max(...xs),b=Math.max(...ys)
    const scale=Math.min((w-46)/Math.max(1,r-l),(h-80)/Math.max(1,b-t))
    const subset=layer?{body:[],face:[],leftHand:[],rightHand:[],[layer]:parts[layer]}:parts
    ctx.save()
    ctx.clip()
    ctx.translate(x+w/2-(l+r)*scale/2,y+(h+34)/2-(t+b)*scale/2)
    ctx.scale(scale,scale)
    if(layer==='face') drawFaceLines(ctx,parts.face,'#adb5c2',2/scale)
    drawPose(ctx,{people:[{parts:subset}]},{background:null,size:(layer?6:8)/scale})
    ctx.restore()
  }
  panel(null,0,0,314,650,'Preview')
  panel('face',324,0,208,210,'Expression')
  panel('leftHand',324,220,208,210,'Left hand')
  panel('rightHand',324,440,208,210,'Right hand')
}

const button=(id,name,symbol)=>'<button type="button" id="'+id+'">'+icon(symbol)+name+'</button>'
function addOption(select,value,label,group='') {
  let parent=select
  if(group) {
    parent=Array.from(select.children).find(el=>el.label===group&&el.tagName==='OPTGROUP')
    if(!parent) {
      parent=document.createElement('optgroup')
      parent.label=group
      select.append(parent)
    }
  }
  const option=new Option(label,value)
  parent.append(option)
  return option
}

export function presetDialog({session,ui,form,submit,show,error,select,refresh,report,signal,extractPose,photoDetails,presetFiles,localPresets,provider}) {
  const request=provider||library
  if(provider) {localPresets=true;presetFiles=true}
  const opened=[]
  return ()=>{
    const id=ui.id,doc=session.document
    const q=s=>form.querySelector(s)
    const target=doc.people.findIndex(p=>p.id===id)
    const sources=[],saved=[]
    let writing=false
    const fields='<div id="mixer"><canvas width="532" height="650" aria-label="Preset preview"></canvas>'+
      '<div class="stack">'+
      (extractPose?'<div class="row">'+(photoDetails?'<div class="fill">'+dropdown('photoMode','Detect in photo',
        [['person','Person'],['face','Face'],['hands','Hands']],'person')+'</div>':'')+
        button('photoButton','Load photo','image')+'<input type="file" id="photoFile" accept="image/*" hidden></div>':'')+
      (presetFiles?button('openPreset','Open preset file','open')+'<input type="file" id="presetFile" accept=".json,application/json" hidden>':'')+
      '<div class="row"><div class="fill">'+dropdown('source','Use all available parts',[],'')+'</div>'+
      '<button type="button" id="removePreset" class="icon danger" aria-label="Delete saved preset" hidden>'+icon('trash')+'</button></div>'+
      '<div class="stack layers">'+keys.map(k=>dropdown(k,labels[k],[],'')).join('')+'</div>'+
      '<small id="mixInfo" role="status"></small></div></div>'+
      '<small id="libraryInfo" role="status" hidden></small>'+
      '<details id="saveMix"'+(presetFiles?'':' hidden')+'><summary>Save a reusable preset</summary><div class="stack">'+
      '<p>Choose what to save. Keep current uses the selected person’s own landmarks or controls.</p>'+
      (provider?check('complete','Complete editable pose'):'')+
      '<div class="fields">'+keys.map(k=>check('save-'+k,labels[k])).join('')+'</div>'+
      '<div class="row"><input class="fill" id="presetName" maxlength="60" placeholder="Preset name" aria-label="Preset name">'+
      button('savePreset',localPresets?'Save preset':'Save JSON','save')+'</div>'+
      (provider?dropdown('manage','Manage personal presets',[],'')+
        '<div class="row" style="flex-wrap:wrap">'+button('updatePreset','Update','save')+button('renamePreset','Rename','move')+
        button('copyPreset','Duplicate','copy')+button('exportPreset','Export','export')+'</div>':'')+
      '<small id="storageInfo"></small></div></details>'
    const valid=show('Presets · Person '+(target+1),fields,'Apply to person',()=>{
      const mix=selection()
      const exact=source()?.project
      const result=exact?session.applyPerson(id,loadProject(exact).session):session.applyPreset(id,mix)
      if(result.ok) {
        const part=exact||mix.body||Object.keys(mix).length>1?'body':mix.expression?'head':Object.keys(mix)[0]
        if(mix.expression) {
          const e=session.state(id,'head').expression
          if(['brow','blink','inner','smile'].some(k=>e[k+'Left']!==e[k+'Right'])) ui.link=false
        }
        select(id,part)
        if(part!=='body') {ui.tab=part==='head'?'expression':'gesture';refresh()}
        report(result)
      }
      return result
    })
    const els=form.elements,info=q('#mixInfo'),remove=q('#removePreset')
    const save=q('#savePreset'),status=q('#libraryInfo')
    q('#storageInfo').textContent=provider?'For a complete pose, save the current person or preview. Update replaces the selected preset with the checked parts. To edit, apply a preset, adjust the person, then reopen Presets and update. Rename and Duplicate use the name above.':localPresets?'Saves a JSON file in local/presets/.':'Downloads a JSON file. Use Open preset file to load it again.'
    const current=()=>doc.people[target]
    const captured=session.capturePreset(id)
    const selection=()=>{
      const mix={}
      for(const key of keys) {
        const value=els[key].value
        if(!value) continue
        if(value.startsWith('s')) mix[key]=sources[+value.slice(1)].preset[key]
        else {
          const data=builtins[key][value.slice(1)]
          mix[key]=key==='body'?data:{controls:data}
        }
      }
      return mix
    }
    function preview() {
      error('')
      const mix=selection(),has=Object.keys(mix).length>0
      let result=has?session.previewPreset(id,mix):null
      const exact=source()?.project
      if(exact) {
        try {
          const loaded=loadProject(exact)
          const isolated=session.isolate(id)
          result=isolated.applyPerson(id,loaded.session)
          if(result.ok) result={ok:true,document:{people:{[target]:isolated.document.people[0]}},warnings:loaded.warnings}
        } catch {result={ok:false,code:'INVALID_PROJECT'}}
      }
      if(provider) {
        els.complete.checked=!!exact
        els.complete.onchange=()=>{q('#saveMix .fields').hidden=els.complete.checked}
        els.complete.onchange()
      }
      for(const key of keys) {
        const box=els['save-'+key]
        box.disabled=!mix[key]&&!captured[key]
        box.checked=!!mix[key]||!has&&!box.disabled
      }
      submit.disabled=!result?.ok
      remove.hidden=!source()?.saved
      remove.title='Delete saved preset'
      drawPreview(q('#mixer canvas'),result?.document?.people[target]??current())
      if(result&&!result.ok) error(result.code==='OUT_OF_BOUNDS'?'The selection extends outside the canvas. Move or scale the person first.':result.code.replaceAll('_',' '))
      info.textContent=result?.warnings?.join(' ')||(exact?'Complete pose replaces the selected person including editable controls.':null)||(mix.body?'The figure will fit the canvas. The head and hands follow the body.':
        'Choose one or more parts. Keep current leaves that part unchanged.')
    }
    function source() {return els.source.value?sources[+els.source.value.slice(1)]:null}
    function useAll(value) {
      els.source.value=value
      if(provider&&source()?.saved) {els.manage.value=source().saved.id;els.manage.onchange()}
      for(const key of keys) els[key].value=source()?.preset[key]?value:''
      preview()
    }
    function addSource(item,group) {
      if(item.project) item={...item,preset:{},name:item.name+' · Complete'}
      if(!item.project&&!keys.some(k=>item.preset[k])) return ''
      if(provider&&item.saved) addOption(els.manage,item.saved.id,item.name)
      const value='s'+sources.length
      sources.push(item)
      addOption(els.source,value,item.name,group)
      for(const key of keys) if(item.preset[key]) addOption(els[key],value,item.name,group)
      // Registration matches the target palm parity, so a single captured
      // gesture can also be used on the opposite hand.
      for(const [from,to] of [['leftHand','rightHand'],['rightHand','leftHand']]) {
        const hand=item.preset[from]
        if(!hand) continue
        const other='s'+sources.length
        const mirrored=structuredClone(hand)
        if(Array.isArray(mirrored.controls?.target?.local)) mirrored.controls.target.local[0]*=-1
        sources.push({preset:{[to]:mirrored}})
        addOption(els[to],other,item.name+' · '+labels[from],group).dataset.source=value
      }
      return value
    }
    addOption(els.source,'','Choose a source…')
    for(const key of keys) {
      addOption(els[key],'','Keep current')
      for(const name of Object.keys(builtins[key])) addOption(els[key],'b'+name,name,'Built-in')
      els[key].onchange=()=>{els.source.value='';preview()}
    }
    for(const s of opened) addSource(s,'Files')
    if(provider) {
      addOption(els.manage,'','Choose a preset to manage…')
      els.manage.onchange=()=>{
        const selected=saved.find(item=>item.id===els.manage.value)
        q('#presetName').value=selected?.name||''
        if(selected) {
          els.complete.checked=!!selected.project
          q('#saveMix .fields').hidden=els.complete.checked
          for(const key of keys) {
            const box=els['save-'+key]
            box.checked=!box.disabled&&!!selected.preset?.[key]
          }
        }
        for(const key of ['update','rename','copy','export']) q('#'+key+'Preset').disabled=!selected
      }
      els.manage.onchange()
    }
    if(localPresets) {
      save.disabled=true
      request('GET').then(({entries,skipped})=>{
        if(!valid()) return
        for(const s of entries) {
          saved.push(s)
          addSource({...s,saved:s},'Saved')
        }
        if(skipped) {
          status.hidden=false
          status.textContent='Skipped '+skipped+' unreadable or invalid preset file(s).'
        }
      }).catch(()=>{
        status.hidden=false
        status.textContent=provider?'Could not load personal presets. Reopen Presets to retry.':'Could not load local/presets/. Check the server and reopen Presets.'
      }).finally(()=>{save.disabled=false})
    }
    doc.people.forEach((p,i)=>{
      if(i!==target) addSource({name:'Person '+(i+1),preset:session.capturePreset(p.id)},'Canvas')
    })
    els.source.onchange=()=>useAll(els.source.value)
    preview()
    remove.onclick=async()=>{
      if(writing) return
      if(remove.title!=='Confirm deletion') {
        remove.title='Confirm deletion'
        info.textContent='Click again to delete '+(source().saved.file||source().saved.name)+'.'
        return
      }
      const value=els.source.value,entry=source().saved
      writing=remove.disabled=true
      try {
        await request('DELETE',{id:entry.id,...(provider?{revision:entry.revision}:{})})
        if(!valid()) return
      } catch(ex) {if(remove.isConnected) error(ex.message);return}
      finally {writing=remove.disabled=false}
      saved.splice(saved.indexOf(entry),1)
      useAll('')
      for(const option of form.querySelectorAll('option')) {
        if(option.value===value||option.dataset.source===value) option.remove()
      }
      if(provider) {
        Array.from(els.manage.options).find(o=>o.value===entry.id)?.remove()
        els.manage.onchange()
      }
      info.textContent='Preset deleted.'
    }
    if(!presetFiles) return
    const input=q('#presetName'),picker=q('#presetFile')
    q('#openPreset').onclick=()=>picker.click()
    picker.onchange=async()=>{
      const file=picker.files[0]
      picker.value=''
      if(!file) return
      try {
        if(file.size>(provider?524288:presetFileLimit)) throw Error('Preset file too large.')
        const raw=JSON.parse(await file.text())
        let entry
        if(provider&&raw.project&&raw.version===1&&typeof raw.name==='string') {
          const loaded=loadProject(raw.project)
          if(loaded.warnings.length||loaded.session.document.people.length!==1) throw Error('Invalid pose')
          entry={version:1,name:raw.name,project:saveProject(loaded.session.isolate(loaded.session.document.people[0].id))}
        } else entry=readPresetFile(raw)
        if(!valid()) return
        opened.push(entry)
        useAll(addSource(entry,'Files'))
        input.value=entry.name
      } catch {if(picker.isConnected) error('Could not open this preset. Choose a valid preset JSON file.')}
    }
    input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();q('#savePreset').click()}}
    if(provider) {
      const selected=()=>saved.find(item=>item.id===els.manage.value)
      const content=item=>item.project?{project:item.project}:{preset:item.preset}
      q('#exportPreset').onclick=()=>{
        const item=selected()
        if(!item) return
        const data={version:1,name:item.name,...content(item)}
        download(new Blob([JSON.stringify(data)+'\n'],{type:'application/json'}),presetFilename(item.name))
      }
      for(const op of ['update','rename','copy']) q('#'+op+'Preset').onclick=()=>store(op,selected())
    }
    save.onclick=()=>store('create',null)
    async function store(op,previous) {
      if(writing) return
      try {
        if(!valid()) return
        const name=input.value.trim(),mix=selection()
        if(!name) return error('Enter a preset name.')
        const editing=op==='update'||op==='rename'
        if(saved.some(s=>s.name===name&&(!editing||s!==previous))) return error('That name is already in use.')
        const preset={}
        for(const key of keys) if(els['save-'+key].checked) preset[key]=mix[key]??captured[key]
        let data
        if(op==='rename'||op==='copy') data={version:1,name,...(previous.project?{project:previous.project}:{preset:previous.preset})}
        else if(provider&&els.complete.checked) {
          const local=session.isolate(id)
          if(Object.keys(mix).length) {
            const result=local.applyPreset(id,mix)
            if(!result.ok) return error(result.code.replaceAll('_',' '))
          }
          const project=op==='create'&&source()?.project||saveProject(local)
          data={version:1,name,project}
        } else {
          if(!Object.keys(preset).length) return error('Choose a pose, expression or gesture first.')
          data=readPresetFile({version:1,name,preset:structuredClone(preset)})
        }
        let value,message
        if(localPresets) {
          writing=save.disabled=true
          const entry=editing?await request('PUT',{...data,id:previous.id,revision:previous.revision}):await request('POST',data)
          if(!valid()) return
          if(editing) {
            saved.splice(saved.indexOf(previous),1)
            const token='s'+sources.findIndex(s=>s.saved===previous)
            for(const option of form.querySelectorAll('option')) {
              if(option.value===token||option.dataset.source===token||option.value===previous.id) option.remove()
            }
          }
          saved.push(entry)
          value=addSource({...entry,saved:entry},'Saved')
          message=provider?'Saved '+entry.name:'Saved local/presets/'+entry.file
        } else {
          const file=presetFilename(name)
          download(new Blob([JSON.stringify(data,null,2)+'\n'],{type:'application/json'}),file)
          opened.push(data)
          value=addSource(data,'Files')
          message='Download requested for '+file
        }
        // Saving a subset must not discard the rest of a pending combination.
        if(editing||op==='copy'||'project' in data||keys.every(key=>preset[key]===mix[key])) useAll(value)
        else error('')
        q('#saveMix').open=false
        if(!provider) input.value=''
        info.textContent=message
      } catch(ex) {if(save.isConnected) error(ex.message)}
      finally {writing=save.disabled=false}
    }
    if(!extractPose) return
    const pick=q('#photoButton'),file=q('#photoFile')
    pick.onclick=()=>file.click()
    file.onchange=async()=>{
      const photo=file.files[0],mode=els.photoMode?.value
      if(!photo) return
      file.value=''
      let image
      pick.disabled=true
      info.textContent='Detecting landmarks locally…'
      error('')
      try {
        image=await createImageBitmap(photo)
        if(!valid()) return
        const points=await extractPose(image,doc,signal,mode)
        if(!valid()) return
        if(!points) throw Error('No '+(mode==='hands'?'hands':mode??'person')+' detected. Try a clearer photo.')
        const raw=readPoints(points,{width:doc.width,height:doc.height,coordinates:'pixels'})
        const detected=createSession(raw,{inferFaces:!!points.face})
        const person=detected.document.people[0],head=detected.state(person.id,'head')
        const preset=presetFromPerson(person)
        // A profile's eye centers can coincide. Transfer its expression
        // from a face-on projection without rotating the body preset.
        if(head.rig&&'detected' in head.rig&&head.rig.detected) {
          const {yaw,pitch,roll}=head.rig.baseline
          if(detected.edit(person.id,'head',{angles:{yaw:-yaw,pitch:-pitch,roll:-roll}}).ok) {
            const {expression}=presetFromPerson(detected.document.people[0])
            if(expression) preset.expression=expression
          }
        }
        const value=addSource({name:photo.name+(mode&&mode!=='person'?' · '+mode:''),preset},'Photos')
        if(!value) throw Error('No usable torso, face or complete hand was detected.')
        if(!Object.keys(selection()).length) useAll(value)
        else {
          els.source.value=''
          for(const key of Object.keys(preset)) {
            if(mode==='face'||mode==='hands'||!els[key].value) els[key].value=value
          }
          preview()
        }
        info.textContent='Available from '+photo.name+' · '+Object.keys(preset).map(k=>labels[k]).join(', ')
      } catch(ex) {
        if(file.isConnected&&form.closest('dialog').open) {info.textContent='';error(ex.message)}
      } finally {image?.close();pick.disabled=false}
    }
  }
}
