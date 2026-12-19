import {drawPose, drawFaceLines, rigFrame} from '../canvas/index.js'
import {transform,inverse,rotation} from '../core/index.js'
import {rotationPlan} from '../session/joints.js'
import {projectBody} from '../body/index.js'
const accent='#ff9965'
export function stage(canvas,ui,session,state,person) {
  const ctx=canvas.getContext('2d')
  let w=0,h=0,k=1,view=[1,0,0,1,0,0],auto='focus'
  const center=()=>({x:w/2,y:h/2})
  const matrix=()=>view
  function jointFrame() {
    if(ui.reach||ui.dragLayer!=='joint') return null
    const selected=person()
    if(ui.mode!=='joints'||!ui.showRing||ui.placing||!selected) return null
    const plan=rotationPlan(selected.parts,ui.ref)
    if(!plan) return null
    return {pivot:transform(view,plan.pivot),radius:48,endpoint:plan.pivot!==selected.parts[ui.ref.part][ui.ref.index]}
  }
  function frame() {
    const s=state()
    if(ui.mode==='body'&&s?.rig) {
      const {rig,angles,segments,rootAngles}=s
      const projection=projectBody(rig,rootAngles,session.document,segments,true)
      if(!projection.ok) return null
      const joint=projection.frames[ui.segment]
      const f=rigFrame({...rig,pivot:joint?.pivot??rig.pivot},angles,view)
      const large=ui.segment==='whole'||ui.segment==='torso'
      const radius=Math.max(42,Math.min(Math.min(w,h)*.3,f.scale*(large ? .82 : .48)))
      const matrix=joint?.matrix??rotation(rootAngles)
      const [a,b,c,d]=rig.parent,unit=Math.hypot(a,b)
      const forward={x:(a*matrix[2]-c*matrix[5])/unit,y:(b*matrix[2]-d*matrix[5])/unit}
      return {...f,radius,forward}
    }
    return s?.rig?rigFrame(s.rig,s.angles,view):null
  }
  function resize() {
    const rect=canvas.getBoundingClientRect()
    const delta={x:(rect.width-w)/2,y:(rect.height-h)/2}
    w=rect.width;h=rect.height
    k=canvas.ownerDocument.defaultView.devicePixelRatio||1
    canvas.width=Math.round(w*k)
    canvas.height=Math.round(h*k)
    if(auto==='fit') fit()
    else if(auto==='focus') focusPart()
    else setView({x:view[4]+delta.x,y:view[5]+delta.y})
  }
  const getView=()=>({zoom:view[0],x:view[4],y:view[5]})
  function setView({zoom=view[0],x=view[4],y=view[5]},mode=null) {
    if(![zoom,x,y].every(Number.isFinite)||zoom<=0||zoom>1e6) return
    auto=mode
    view=[zoom,0,0,zoom,x,y]
    render()
  }
  function zoomBy(factor,p=center()) {
    const z=Math.max(.001,Math.min(4096,view[0]*factor))
    const local=transform(inverse(view),p)
    setView({zoom:z,x:p.x-local.x*z,y:p.y-local.y*z})
  }
  // Hidden landmarks are selectable in Joints too.
  function bounds() {
    const doc=session.document
    let left=0,top=0,right=doc.width,bottom=doc.height,clipped=false
    for(const {parts} of doc.people) for(const points of Object.values(parts)) {
      for(const p of points) {
        if(!p.present||(p.x>=0&&p.x<=doc.width&&p.y>=0&&p.y<=doc.height)) continue
        left=Math.min(left,p.x);top=Math.min(top,p.y)
        right=Math.max(right,p.x);bottom=Math.max(bottom,p.y)
        const {x,y}=transform(view,p)
        if(x<12||x>w-12||y<12||y>h-12) clipped=true
      }
    }
    return {left,top,width:right-left,height:bottom-top,clipped}
  }
  function fit({left,top,width,height}=bounds()) {
    const expanded=width>session.document.width||height>session.document.height
    const margin=expanded?Math.min(w*.28,112):26
    const z=Math.max(.001,Math.min((w-margin)/width,(h-Math.min(h*.28,128))/height))
    setView({zoom:z,x:(w-width*z)/2-left*z,y:(h-height*z)/2-top*z},'fit')
  }
  let lastDoc=null,previewing=false
  function update() {
    // Pointer input uses the view at drag start. Keep it steady until release
    // unless an outlying point would disappear from the viewport.
    const changed=lastDoc!==session.document||previewing!==session.active
    lastDoc=session.document
    previewing=session.active
    if(changed&&(ui.mode==='body'||ui.mode==='joints')) {
      const area=bounds()
      if(auto==='fit'&&(!previewing||area.clipped)) return fit(area)
      if(!previewing&&area.clipped) return fit(area)
    }
    render()
  }
  function focusPart() {
    if(ui.mode==='joints'||ui.mode==='body') return fit()
    const s=state()
    if(!s?.rig) return fit()
    const c=transform(s.rig.parent,s.rig.pivot)
    const points=s.rig.points.map(p=>transform(s.rig.parent,p))
    const r=frame().scale/view[0]
    const head=ui.part==='head'
    const bounds=(axis)=>points.map(p=>p[axis])
    const x=head?c.x:(Math.min(c.x,...bounds('x'))+Math.max(c.x,...bounds('x')))/2
    const y=head?c.y:(Math.min(c.y,...bounds('y'))+Math.max(c.y,...bounds('y')))/2
    const rx=head?1.82*r:Math.max(r,...points.map(p=>Math.abs(p.x-x)))*1.25
    const ry=head?1.82*r:Math.max(r,...points.map(p=>Math.abs(p.y-y)))*1.25
    const z=Math.min(w/(2*rx),(h-Math.min(h*.28,110))/(2*ry))
    setView({zoom:z,x:w/2-x*z,y:h/2-y*z},'focus')
  }
  function circle(x,y,r,stroke,fill='transparent',width=1) {
    ctx.beginPath()
    ctx.arc(x,y,r,0,Math.PI*2)
    ctx.fillStyle=fill;ctx.fill()
    ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.stroke()
  }
  function ring({pivot:{x,y},radius:r,tilt,forward=null},showRing) {
    ctx.save()
    ctx.translate(x,y)
    if(forward&&Math.hypot(forward.x,forward.y)*r>12) {
      const dx=forward.x*r*.82,dy=forward.y*r*.82
      ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(dx,dy)
      ctx.strokeStyle='#ffb18ae6';ctx.lineWidth=1.5;ctx.stroke()
      circle(dx,dy,4,accent,'#141519',2)
    }
    ctx.rotate(tilt)
    if(showRing) {
      circle(0,0,r,'#ff996585')
      ctx.strokeStyle='#ffae84a8'
      for(let i=0;i<72;i++) {
        ctx.beginPath()
        ctx.moveTo(0,-r)
        ctx.lineTo(0,-r+(i%3?3:8))
        ctx.stroke()
        ctx.rotate(Math.PI/36)
      }
      circle(0,-r,7,'#101114',accent,2)
      circle(0,-r,2,'#311809','#311809')
    }
    ctx.lineWidth=1.5;ctx.strokeStyle=accent
    ctx.beginPath()
    ctx.moveTo(0,0);ctx.lineTo(0,-22);ctx.lineTo(-4,-17)
    ctx.moveTo(0,-22);ctx.lineTo(4,-17);ctx.stroke()
    circle(0,0,6,accent,'#141519',1.5)
    circle(0,0,1.5,accent,accent)
    ctx.restore()
  }
  function jointRing({pivot:{x,y},radius:r,endpoint}) {
    const start=ui.turn?.start??-Math.PI/2
    const delta=(ui.turn?.degrees??0)*Math.PI/180
    ctx.save()
    ctx.translate(x,y)
    if(endpoint) circle(0,0,6,accent,'#141519',2)
    circle(0,0,r,'#101114d9','transparent',5)
    circle(0,0,r,'#ffb18acc','transparent',1.5)
    ctx.strokeStyle=accent
    ctx.lineWidth=1.5
    ctx.beginPath()
    for(let i=0;i<24;i++) {
      ctx.moveTo(0,-r)
      ctx.lineTo(0,-r+(i%6?4:9))
      ctx.rotate(Math.PI/12)
    }
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(0,0,r,start,start+delta,delta<0)
    ctx.lineWidth=4
    ctx.stroke()
    ctx.rotate(start+delta)
    circle(r,0,8,'#101114',accent,2)
    circle(r,0,2,'#311809','#311809')
    ctx.restore()
  }
  function grid() {
    const step=2**Math.round(Math.log2(34/view[0]))*view[0]
    ctx.lineWidth=1
    ctx.strokeStyle='#929aaf13'
    ctx.beginPath()
    for(let x=view[4]%step;x<w;x+=step) {
      ctx.moveTo(Math.floor(x)+.5,0);ctx.lineTo(Math.floor(x)+.5,h)
    }
    for(let y=view[5]%step;y<h;y+=step) {
      ctx.moveTo(0,Math.floor(y)+.5);ctx.lineTo(w,Math.floor(y)+.5)
    }
    ctx.stroke()
  }
  function render() {
    const doc=session.document,s=state(),selected=person()
    ctx.setTransform(k,0,0,k,0,0)
    ctx.fillStyle='#101114';ctx.fillRect(0,0,w,h)
    const dim={x:view[4],y:view[5],width:doc.width*view[0],height:doc.height*view[0]}
    ctx.fillStyle=ui.guide?'black':'#14161b';ctx.fillRect(dim.x,dim.y,dim.width,dim.height)
    if(!ui.guide) {
      if(ui.image) {
        ctx.save();ctx.globalAlpha=ui.opacity
        ctx.drawImage(ui.image,dim.x,dim.y,dim.width,dim.height)
        ctx.restore()
      }
      if(ui.grid) grid()
    }
    ctx.save()
    ctx.transform(...view)
    if(ui.guide) {
      ctx.beginPath();ctx.rect(0,0,doc.width,doc.height);ctx.clip()
    }
    if(!ui.guide&&selected&&doc.people.length>1) {
      // Keep overlapping imports distinguishable without changing export order.
      ctx.save()
      ctx.globalAlpha=.35
      drawPose(ctx,{...doc,people:doc.people.filter(p=>p!==selected)},{background:null})
      ctx.restore()
      drawPose(ctx,{...doc,people:[selected]},{background:null})
    } else drawPose(ctx,doc,{background:null})
    if(!ui.guide&&selected) drawFaceLines(ctx,selected.parts.face,'#e1e8ff80',1.25/view[0])
    ctx.restore()
    if(!ui.guide) {
      // Shade the grid and every figure past the frame, leaving handles clear.
      ctx.beginPath()
      ctx.rect(0,0,w,h)
      ctx.rect(dim.x,dim.y,dim.width,dim.height)
      ctx.fillStyle='rgba(0,0,0,.48)';ctx.fill('evenodd')
      ctx.strokeStyle='#8993a6';ctx.lineWidth=1.5
      ctx.strokeRect(dim.x,dim.y,dim.width,dim.height)
    }
    canvas.parentElement.querySelector('#scale').textContent=+(view[0]*100).toFixed(1)+'%'
    if(ui.guide||!selected) return
    if(ui.mode==='joints') {
      for(const points of Object.values(selected.parts)) for(const p of /** @type {any[]} */(points)) {
        if(p.present&&(!p.visible||p.occluded)) {
          const {x,y}=transform(view,p)
          circle(x,y,4,'#aaa','#ffffff22')
        }
      }
      const p=selected.parts[ui.ref.part][ui.ref.index]
      if(p?.present) {
        const {x,y}=transform(view,p)
        const f=jointFrame()
        if(f) jointRing(f)
        circle(x,y,10,accent,'transparent',2)
      }
    } else if(s?.rig) {
      if(ui.ghost) for(const p of s.rig.points) {
        const {x,y}=transform(view,transform(s.rig.parent,p))
        circle(x,y,2,'#c7c9dc77','#c7c9dc55')
      }
      if(ui.tab==='gesture') {
        for(const chain of s.rig.chains) {
          const p=selected.parts[ui.part][chain.base+3]
          if(!chain.locked&&p?.visible) {
            const {x,y}=transform(view,p)
            circle(x,y,11,accent,'transparent',1.5)
          }
        }
      } else {
        if(ui.mode==='body') {
          const b=selected.parts.body
          for(const [index,name] of Object.entries(bodyHandles)) {
            const p=b[index]
            if(!p?.present||!p.visible||!s.segments[name]) continue
            const {x,y}=transform(view,p)
            circle(x,y,7,name===ui.segment?accent:'#ffffff88','transparent',1.5)
          }
        }
        ring(frame(),ui.mode!=='hand')
      }
    }
    if(ui.limit) {
      const p=selected.parts[ui.limit.part]?.[ui.limit.index]
      if(p?.present) {
        const {x,y}=transform(view,p)
        circle(x,y,12,'#ff756b','#ff756b45',2)
      }
    }
  }
  return {render,update,fit,focusPart,getView,setView,resize,frame,jointFrame,matrix,zoomBy}
}

export const bodyHandles={1:'torso',2:'rightArm',3:'rightForearm',5:'leftArm',6:'leftForearm',
  8:'rightThigh',9:'rightShin',11:'leftThigh',12:'leftShin'}
