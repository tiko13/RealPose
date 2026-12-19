/** Optional Canvas 2D renderer. All coordinates and drawing sizes are document pixels. */
import {transform,mulVec} from '../core/index.js'

export const bodyEdges = [
  [1,2],[1,5],[2,3],[3,4],[5,6],[6,7],[1,8],[8,9],[9,10],
  [1,11],[11,12],[12,13],[1,0],[0,14],[14,16],[0,15],[15,17]
]
export const faceLoops = [[0,16],[17,21],[22,26],[27,30],[31,35],[36,41,1],[42,47,1],[48,59,1],[60,67,1]]
export const handEdges = Array.from({length:20},(_,i)=>[i%4?i:0,i+1])
const visible = p => p?.present && p.visible !== false && !p.occluded
const hue = i => `hsl(${i * 20},100%,55%)`

function line(ctx,a,b,color,width) {
  ctx.strokeStyle=color
  ctx.lineWidth=width
  ctx.beginPath()
  ctx.moveTo(a.x,a.y)
  ctx.lineTo(b.x,b.y)
  ctx.stroke()
}
function dot(ctx,p,r,color) {
  ctx.fillStyle=color
  ctx.beginPath()
  ctx.arc(p.x,p.y,r,0,Math.PI*2)
  ctx.fill()
}
export function drawFaceLines(ctx,face,color,width) {
  for(const [a,b,closed] of faceLoops) {
    for(let i=a;i<b+(closed||0);i++) {
      const p=face[i], q=face[i===b?a:i+1]
      if(visible(p)&&visible(q)) line(ctx,p,q,color,width)
    }
  }
}

/**
 * Draw a clean guide into the current transform. Pass background:null to composite.
 * @param {CanvasRenderingContext2D|OffscreenCanvasRenderingContext2D} ctx
 * @param {any} doc
 * @param {{background?:string|null,size?:number,body?:boolean,hands?:boolean,face?:boolean}} [options]
 */
export function drawPose(ctx,doc,options={}) {
  const {background='#000', size=Math.max(1,Math.min(doc.width,doc.height)/150),
    body=true,hands=true,face=true}=options
  ctx.save()
  if(background) {
    ctx.fillStyle=background
    ctx.fillRect(0,0,doc.width,doc.height)
  }
  ctx.lineCap='round'
  for(const person of doc.people) {
    const parts=person.parts
    if(body) {
      ctx.save()
      ctx.globalAlpha*=.68
      bodyEdges.forEach(([a,b],i)=>{
        if(visible(parts.body[a])&&visible(parts.body[b]))
          line(ctx,parts.body[a],parts.body[b],hue(i),size*1.65)
      })
      ctx.restore()
      parts.body.forEach((p,i)=>{ if(visible(p)) dot(ctx,p,size*1.12,hue(i)) })
    }
    if(hands) for(const points of [parts.leftHand,parts.rightHand]) {
      handEdges.forEach(([a,b],i)=>{
        if(visible(points[a])&&visible(points[b]))
          line(ctx,points[a],points[b],`hsl(${i*18},96%,51%)`,size*.52)
      })
      for(const p of points) if(visible(p)) dot(ctx,p,size*.51,'#ff4242')
    }
    if(face) for(const p of parts.face) if(visible(p)) dot(ctx,p,size*.48,'#fff')
  }
  ctx.restore()
}

/** Nearest visible landmark in document units, optionally restricted to one person. */
export function hitTest(doc,position,radius,{id=undefined,hidden=false,filter=(_ref,_id)=>Boolean(true)}={}) {
  let nearest=null
  for(const person of doc.people) {
    if(id!==undefined && person.id!==id) continue
    for(const part of ['body','face','rightHand','leftHand']) {
      person.parts[part].forEach((p,index)=>{
        if(!p.present||(!hidden&&!visible(p))||!filter({part,index},person.id)) return
        const dist=Math.hypot(position.x-p.x,position.y-p.y)
        if(dist<radius) {
          nearest={id:person.id,ref:{part,index},point:p,distance:dist}
          radius=dist
        }
      })
    }
  }
  return nearest
}

/** Compute all visible overlay points in CSS pixels. View is a canvas affine matrix. */
export function rigFrame(rig,angles,view) {
  const [a,b,c,d]=rig.parent
  const pivot=transform(view,transform(rig.parent,rig.pivot))
  const roll=(angles.roll+rig.baseline.roll)*Math.PI/180
  const up=[Math.sin(roll),Math.cos(roll),0]
  const [x,upY]=rig.inherited?mulVec(rig.inherited,up):up
  const y=-upY
  const tilt=Math.atan2(a*x+c*y,-b*x-d*y)
  const scale=rig.scale*Math.hypot(a,b)*Math.hypot(view[0],view[1])
  return {pivot,scale,radius:Math.max(42,scale*1.62),tilt,sign:a*d-b*c<0?-1:1}
}
