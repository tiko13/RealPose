import {headTemplate} from '../../src/head/index.js'
export const zero={yaw:0,pitch:0,roll:0}
export const bounds={width:1000,height:1000}
export const pivot={x:500,y:465},scale=160
export const sample=(x,y)=>({x,y,confidence:1,present:true,visible:true})

// Separate axis-by-axis implementation used only to synthesize observations.
function spin(x,y,degree) {
  const rad=degree*Math.PI/180
  return [x*Math.cos(rad)-y*Math.sin(rad),x*Math.sin(rad)+y*Math.cos(rad)]
}
export function camera([x,y,z],{yaw=0,pitch=0,roll=0}={},mirror=false) {
  if (mirror) x=-x
  ;[y,z]=spin(y,z,pitch)
  ;[x,z]=spin(x,z,-yaw)
  ;[x,y]=spin(x,y,-roll)
  return sample(pivot.x+x*scale,pivot.y-y*scale)
}
export function fixture(angles={},model=headTemplate,mirror=false) {
  const body=[],face=[]
  for (const [k,p] of Object.entries(model.body)) body[k]=camera(p,angles,mirror)
  for (const [k,p] of Object.entries(model.face??[])) face[k]=camera(p,angles,mirror)
  return {...bounds,topology:'dwpose68plus2',people:[{id:'p',parts:{body,face,leftHand:[],rightHand:[]}}]}
}
export function reference() {
  const doc=fixture({}, {body:{}})
  const {body}=doc.people[0].parts
  for (const [index,x,y] of [[16,34,148],[14,116,107],[0,185,170],[15,238,93],[17,305,115],[1,170,295]]) {
    body[index]=sample(x,y)
  }
  return doc
}

// Original held-out head models with independent bilateral asymmetry and contour.
// Sparse outline indices represent temple, cheek, jaw angle and chin.
export const heldOut=[
  {body:{16:[-1,.012,0],17:[1,-.012,.01],14:[-.46,.22,.68],15:[.43,.225,.69],0:[.01,-.32,.96]},
   face:{0:[-.94,.18,.05],4:[-.77,-.76,.39],8:[-.02,-1.37,.57],12:[.79,-.76,.39],16:[.95,.19,.04]}},
  {body:{16:[-1,0,0],17:[1,0,0],14:[-.43,.25,.71],15:[.45,.24,.71],0:[-.015,-.28,.88]},
   face:{0:[-.93,.22,.11],4:[-.83,-.69,.44],8:[.01,-1.24,.61],12:[.82,-.68,.44],16:[.92,.22,.11]}},
  {body:{16:[-1,-.03,.02],17:[1,.03,-.01],14:[-.486,.19,.78],15:[.482,.24,.75],0:[.024,-.31,1.02]},
   face:{0:[-1,.22,.1],4:[-.83,-.68,.41],8:[.048,-1.43,.57],12:[.84,-.63,.43],16:[1,.28,.13]}}
]
