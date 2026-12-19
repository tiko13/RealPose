import {expressionControls,expressionPresets} from '../expression/index.js'
import {gestureControls,gesturePresets} from '../gesture/index.js'

const paths={
 presets:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 17.5h7M17.5 14v7',
 body:'M14.5 4a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0 M3 8l6 1h6l6-1 M9 9l1 5-3 8 M15 9l-1 5 3 8 M10 14h4',
 logo:'M5 6L12 3 19 6 20 15 12 21 4 15Z M5 6L12 13 19 6 M12 13V21 M4 15L12 13 20 15',
 head:'M17 21v-3c3-3 4-6 3-10a8 8 0 0 0-15-1l-2 6h3v3c0 1 1 2 2 2h2v3 M10 9h.01',
 hand:'M9 10V4a1.5 1.5 0 0 0-3 0v9L4 11c-2-2-4 0-2 2l5 6c2 2 3 3 7 3 5 0 7-3 7-7V8a1.5 1.5 0 0 0-3 0v3-6a1.5 1.5 0 0 0-3 0v5-7a1.5 1.5 0 0 0-3 0v7',
 joints:'M6 17L10 8M14 7l4 4 M7 19a2.5 2.5 0 1 0-5 0 2.5 2.5 0 1 0 5 0 M14.5 5a2.5 2.5 0 1 0-5 0 2.5 2.5 0 1 0 5 0 M22 13a2.5 2.5 0 1 0-5 0 2.5 2.5 0 1 0 5 0',
 undo:'M9 4L3 10l6 6M3 10h11c5 0 7 3 7 8',
 redo:'M15 4l6 6-6 6M21 10H10c-5 0-7 3-7 8',
 open:'M3 19V5h7l2 3h8v3 M3 19l3-8h16l-3 8Z',
 export:'M12 16V3m-5 5 5-5 5 5M4 13v7h16v-7',
 close:'M5 5l14 14M19 5L5 19',
 more:'M5 12h.2M12 12h.2M19 12h.2',
 mirror:'M12 3v18M8 5L2 17h6ZM16 5l6 12h-6Z',
 grid:'M4 4h16v16H4zM4 12h16M12 4v16',
 guide:'M2 12Q12 -3 22 12Q12 27 2 12M15 12a3 3 0 1 0-6 0 3 3 0 1 0 6 0',
 image:'M3 4h18v16H3ZM4 17l5-5 4 4 3-3 5 5 M16 9a1.3 1.3 0 1 0 .1 0',
 minus:'M5 12h14', plus:'M5 12h14M12 5v14',
 fit:'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5',
 focus:'M12 2v5m0 10v5M2 12h5m10 0h5M19 12a7 7 0 1 0-14 0 7 7 0 1 0 14 0',
 reset:'M4 5v6h6M4 11a8 8 0 1 1 2 7',
 move:'M2 12h20M12 2v20M5 9l-3 3 3 3M19 9l3 3-3 3M9 5l3-3 3 3M9 19l3 3 3-3',
 save:'M4 3h13l4 4v14H4ZM8 3v6h8V3M8 21v-7h9v7',
 code:'M7 6l-5 6 5 6M17 6l5 6-5 6M14 4l-4 16',
 copy:'M8 8h13v13H8ZM16 5V3H3v13h2',
 trash:'M3 6h18M9 6V3h6v3m-9 0 1 15h10l1-15m-8 4v7m4-7v7',
 tool:'M3 8h4m4 0h10M3 16h10m4 0h4M7 6h4v4H7zm6 8h4v4h-4z',
 help:'M21 12a9 9 0 1 0-18 0 9 9 0 0 0 18 0M9 9a3 3 0 1 1 4 3q-1 .5-1 2M12 17h.1'
}
export const icon=name=>'<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="'+(name==='more'?3.5:1.75)+'" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[name]+'"/></svg>'
export const btn=(action,text,symbol='',style='',title=text)=>'<button type="button" class="'+style+'" data-action="'+action+'" title="'+title+'" aria-label="'+title+'">'+(symbol?icon(symbol):'')+(text?'<span>'+text+'</span>':'')+'</button>'
export const ib=(action,symbol,title,style='')=>btn(action,'',symbol,'icon plain '+style,title)
export const check=(name,label,checked=false)=>'<label class="check"><input type="checkbox" name="'+name+'" '+(checked?'checked':'')+'>'+label+'</label>'
export const field=(name,label,value,step='any')=>'<label>'+label+'<input name="'+name+'" type="number" step="'+step+'" required value="'+value+'"></label>'
export const select=(name,label,choices,current)=>'<label>'+label+'<select name="'+name+'">'+choices.map(([v,t])=>'<option value="'+v+'" '+(current===v?'selected':'')+'>'+t+'</option>').join('')+'</select></label>'
export const tip=(text)=>'<div class="tip">'+icon('move')+'<span>'+text+'</span></div>'
export const shell=()=>`
<div class="app">
<header>
<div class="logo row">${icon('logo')}<span>Real<b>Pose</b></span></div>
<nav aria-label="Editing mode">${btn('body','Body','body','plain')+btn('head','Head','head','plain')+btn('hand','Hands','hand','plain')+btn('joints','Joints','joints','plain')}</nav>
<div class="row">
${btn('presets','Presets','presets','library')}
${ib('undo','undo','Undo (Ctrl+Z)')+ib('redo','redo','Redo (Ctrl+Shift+Z)')}
<div class="divide hide-narrow"></div>
${ib('open','open','Open or create pose')}
<button class="primary" data-action="export" aria-label="Export" title="Export">${icon('export')}<span class="export-label">Export</span></button>
</div></header>
<div class="stage">
<canvas tabindex="0" aria-label="Pose canvas. Use the controls to adjust selected landmarks."></canvas>
<div class="float row people"><div id="people" role="tablist" aria-label="People"></div>
${ib('mirror','mirror','Mirror person')+ib('person','more','Person options')}</div>
<div class="float row view">
${ib('image','image','Reference image')+ib('grid','grid','Show grid')+ib('guide','guide','Clean preview')}</div>
<div class="float row zoom">
${ib('pan','hand','Pan canvas (Space)')}<div class="divide"></div>
${ib('minus','minus','Zoom out')}<span id="scale"></span>${ib('plus','plus','Zoom in')}
<div class="divide"></div>${ib('fit','fit','Fit canvas (F)')+ib('focus','focus','Focus selection (C)')}</div>
<div id="toast" hidden></div></div>
<aside id="inspector" role="tabpanel" aria-label="Inspector"></aside>
<footer class="row"><span id="status" role="status" class="fill"></span><span class="hide-narrow"><kbd>Shift</kbd> Snap 15°</span><span id="meta"></span>${ib('help','help','Keyboard shortcuts')}</footer>
<dialog><form class="stack"><div class="row between"><h2></h2>${ib('close','close','Close')}</div><div class="stack" id="fields"></div><p id="error" role="alert" hidden></p><button class="primary" type="submit"></button></form></dialog>
</div>`

export const round=n=>+n.toFixed(5)
export const signed=n=>n>0?'+'+round(n):String(round(n))
export function channels(ui,state) {
  const {rig,angles}=state
  const size=ui.mode==='body'&&state.size.percent?
    [{key:'percent',section:'size',label:'Pose scale',min:1,max:100,step:1,reset:100}]:[]
  if(!rig) return size
  if(ui.tab==='gesture') return gestureControls(rig).map(c=>({...c,section:'gesture'}))
  if(ui.tab==='expression') {
    const controls=expressionControls(rig)
    return controls.flatMap(c=>{
      const match=ui.link&&c.side?controls.find(other=>c.side!==other.side&&other.label===c.label&&!other.disabled):null
      if(match&&(c.disabled||c.side==='right')) return []
      return [{...c,section:'expression',link:match?.key,label:c.side&&!match?c.label+' · '+c.side:c.label}]
    })
  }
  const head=ui.part==='head',body=ui.part==='body'
  const [a,b,c,d]=rig.parent
  return [...size,...['yaw','pitch','roll'].map((key,i)=>{
    const sign=i===1||a*d-b*c>0?1:-1
    let [min,max]=rig.limits[key]
    if(sign<0) [min,max]=[-max,-min]
    if(i===2) {
      min=Math.min(min,angles.roll*sign)
      max=Math.max(max,angles.roll*sign)
    }
    let note=''
    if(head&&i!==2) {
      if(!state.axes.includes(key)) note=state.quality==='limited'?
        'Uncertain depth. Use approximate fit or calibrate.':'Uncertain depth. Calibrate to enable.'
      else if(state.quality==='limited') note='Estimated from the visible face.'
    }
    return {key,min,max,sign,note,section:'angles',disabled:!state.axes.includes(key)||min===max,
      label:body?['Turn','Pitch','Tilt'][i]:[head?'Turn':'Twist',head?'Nod':'Bend',head?'Tilt':'Rotate'][i],
      hint:head||body?['Right','Down','Clockwise'][i]:['Long axis','Across palm','Clockwise'][i],axis:'YXZ'[i]}
  })]
}
export const valueOf=(state,c)=> (state[c.section]?.[c.key]??(c.key==='intensity'?1:0))*(c.sign??1)
export function change(c,v) {
  const g=c.section==='gesture'?{target:null}:{}
  g[c.key]=v*(c.sign??1)
  if(c.link) g[c.link]=v
  return {[c.section]:g}
}
function slider(c) {
  const disabled=c.disabled?' disabled':'', unit=c.axis?'°':c.section==='size'?'%':''
  const attr=' min="'+c.min+'" max="'+c.max+'" data-control="'+c.key+'" step="any" '+disabled
  return `<div class="axis stack${c.disabled?' disabled':''}">
    <div class="row">
    ${c.axis?'<span class="tag">'+c.axis+'</span>':''}<label for="r-${c.key}">${c.label}</label>
    ${c.axis?'<small>+ '+c.hint+'</small>':''}<div class="fill"></div>
    <div class="number"><input aria-label="${c.label} value" type="number"${attr}><span>${unit}</span></div>
    ${ib('reset-'+c.key,'reset',c.section==='size'?'Fit pose to frame':'Reset '+c.label)}</div>
    <input id="r-${c.key}" type="range"${attr}>
    ${c.axis?'<div class="row between extents"><span>'+signed(c.min)+'°</span><span>'+signed((c.min+c.max)/2)+'°</span><span>'+signed(c.max)+'°</span></div>':''}
    </div>${c.note?'<small>'+c.note+'</small>':''}`
}
const bodyLabels={whole:'Whole body',torso:'Torso',leftArm:'Left upper arm',leftForearm:'Left forearm',
  rightArm:'Right upper arm',rightForearm:'Right forearm',leftThigh:'Left thigh',leftShin:'Left shin',
  rightThigh:'Right thigh',rightShin:'Right shin'}

/** Route every input method through the same selected chain. */
export function selectionChange(ui,changes) {
  if(ui.mode!=='body') return changes
  const target=changes.size||ui.segment==='whole'?changes:{segments:{[ui.segment]:changes.angles}}
  return {...target,allowOutside:ui.allowOutside}
}

function bodyInspector(ui,state) {
  const size=ui.channels.find(c=>c.section==='size')
  const heading='<section><div class="row between"><h2>Body</h2><span class="badge warn">Estimated depth</span></div>'+
    (size?slider(size)+'<small>100% fits the whole pose to the frame.</small>':'')+
    check('allowOutside','Allow outside the frame',ui.allowOutside)
  if(!state.rig) return heading+'<small id="warnings"></small>'+btn('joints','Place joints','joints')+'</section>'
  const options=Object.entries(bodyLabels).filter(([key])=>key==='whole'||state.segments[key])
  return heading+select('segment','Rotate',options,ui.segment)+'</section>'+
    '<section>'+ui.channels.filter(c=>c.section==='angles').map(slider).join('')+btn('clear','Reset rotation','reset')+
    btn('clearBody','Reset all body rotations')+'</section>'+
    '<section>'+tip('Select a joint or choose a part above. Drag inside the ring to turn or pitch. Drag its edge to tilt.')+
    check('ghost','Show starting points',ui.ghost)+
    '<small id="warnings" hidden></small></section>'
}

export function inspector(ui,state) {
  if(ui.mode==='body') return bodyInspector(ui,state)
  const {rig,quality}=state
  const head=ui.part==='head',other=head?'expression':'gesture'
  const titles={full:'Full fit',limited:'Approximate',rollOnly:'Roll only',unavailable:'No fit'}
  const rotate=ui.tab==='angles'
  const title=head?'Head':ui.part==='leftHand'?'Left hand':'Right hand'
  let html='<section><div class="row between"><h2>'+title+'</h2><span class="badge '+(quality==='full'?'':'warn')+'">'+titles[quality]+'</span></div>'
  if(!head) html+='<div class="tabs">'+['leftHand','rightHand'].map(part=>btn(part,part==='leftHand'?'Left hand':'Right hand','','plain '+(part===ui.part?'on':''))).join('')+'</div>'
  html+='<div class="tabs">'+btn('angles','Rotation','','plain '+(rotate?'on':''))+btn(other,head?'Expression':'Gesture','','plain '+(!rotate?'on':''))+'</div></section>'
  if(rig) {
    if(rotate) {
      html+='<section>'+(head?'<small id="head-view"></small>':'')+ui.channels.map(slider).join('')+btn('clear','Reset rotation','reset')+'</section>'
      html+='<section>'+tip(head?'Turn or nod to hide and reveal landmarks automatically. Drag the ring to tilt.':'Drag over the palm to twist or bend. Use Rotate for a wrist turn.')+
        check('ghost','Show starting points',ui.ghost)+(head?check('contour','Adjust jaw outline',state.contour):'')+'</section>'
    } else {
      const presets=head?expressionPresets:gesturePresets
      html+='<section>'+(head?check('link','Link left and right',ui.link):tip('Drag a fingertip to reach a target. Sliders release the target.'))+
      '<div class="preset">'+Object.keys(presets).map(name=>btn('preset-'+name,name)).join('')+'</div>'+btn('clear',head?'Reset expression':'Reset to import','reset')+'</section>'
      for(const group of new Set(ui.channels.map(c=>c.group))) {
        html+='<section class="group"><div class="row between"><h3>'+group+'</h3>'+ib('group-'+group,'reset','Reset '+group)+'</div>'+ui.channels.filter(c=>c.group===group).map(slider).join('')+'</section>'
      }
    }
  } else html+='<section><small>'+(head?'Place eyes, ears and a nose in Joints mode, or set a pivot and scale.':'Add a hand at the wrist, or choose a pivot and scale.')+'</small></section>'
  html+='<section><small id="warnings" hidden></small>'
  if(quality==='limited'&&(!state.axes.includes('yaw')||!state.axes.includes('pitch'))) html+=btn('confirm','Use approximate fit')
  html+=btn('calibrate','Calibrate','tool')
  if(!head||rig) html+=btn('add',head?'Add or restore face':'Add or repair hand','plus')
  html+='</section>'
  return html
}

export function download(data,name) {
  const link=document.createElement('a')
  link.download=name
  link.href=URL.createObjectURL(data)
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),30000)
}
