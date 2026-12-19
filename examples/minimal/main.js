import {readPoints,fitHead,projectHead,applyPatch} from '../../src/index.js'
import {drawPose} from '../../src/canvas/index.js'

const body=Array(18).fill(null)
Object.assign(body,{0:[320,292.2],1:[320,495],14:[240.8,198.6],15:[399.2,198.6],16:[140,240],17:[500,240]})
const doc=readPoints({body},{coordinates:'pixels',width:640,height:560})
const id=doc.people[0].id
const {rig}=fitHead(doc,id,{frontal:true})
const form=document.querySelector('form'),ctx=document.querySelector('canvas').getContext('2d')
const controls=[['yaw','Turn',30],['pitch','Nod',20],['roll','Tilt',180]]
for(const [id,title,n] of controls) form.querySelector('button').insertAdjacentHTML('beforebegin',
  '<label>'+title+'<input type="range" min="-'+n+'" max="'+n+'" id="'+id+'" value="0"><output></output></label>')
function paint(){
  const angles={}
  for(const [key] of controls) {
    const t=form.querySelector('#'+key)
    t.nextElementSibling.value=t.value+'°'
    angles[key]=+t.value
  }
  const result=projectHead(rig,angles,doc)
  if(!result.ok) return
  drawPose(ctx,applyPatch(doc,id,result.patch))
  ctx.globalAlpha=.22
  drawPose(ctx,doc,{background:null})
  ctx.globalAlpha=1
  ctx.strokeStyle='#ffa471'
  ctx.beginPath();ctx.arc(rig.pivot.x,rig.pivot.y,6,0,2*Math.PI);ctx.stroke()
}
form.oninput=paint
form.onreset=()=>requestAnimationFrame(paint)
paint()
