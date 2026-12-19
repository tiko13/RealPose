/** Generate contact sheets from actual successful previews. No network resources. */
import {mkdir, writeFile} from 'node:fs/promises'
import {once} from 'node:events'
import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import {serve} from '../server.js'
import {fixture, bounds, scale, zero, pivot, sample} from '../tests/fixtures/head.js'
import {headTemplate, fitHead, projectHead} from '../src/head/index.js'
import {expressionPresets} from '../src/expression/index.js'
import {createHand, fitHand, projectHand} from '../src/hand/index.js'
import {gesturePresets} from '../src/gesture/index.js'

const yawValues=[-30,-15,0,15,30]
const pitchValues=[-20,0,20]
const rolls=[-20,0,20]
const degree=n=>(n>0?'+':'')+n+'°'
const views=rolls.flatMap(roll=>pitchValues.map(pitch=>({roll,pitch})))
const folder=new URL('../artifacts/',import.meta.url)
const sheets=[]
const asymmetric=structuredClone(headTemplate)
for (const [i,dy] of [[17,.03],[18,.05],[19,.07],[20,.05],[21,.04],[48,.035],[49,.022],[60,.03],[54,-.007],[57,.013]]) {
  asymmetric.face[i][1]+=dy
}
asymmetric.face[30][0]=.026
asymmetric.face[8][0]=-.052

function capture(result,part='head') {
  assert.ok(result.ok,JSON.stringify(result))
  const parts={body:[],face:[],rightHand:[],leftHand:[]}
  if (part==='head') parts.body[1]=sample(pivot.x,pivot.y+scale*1.68)
  for(const {ref,x,y} of result.patch) parts[ref.part][ref.index]=sample(x,y)
  return parts
}

let checks=0,maxTravel=0
function sweep(rig,part,pose,limits,project) {
  let prev
  for (let i=-limits;i<=limits;i++) {
    const next=project(i)
    assert.ok(next.ok,JSON.stringify([part,pose,i,next]))
    if (prev) for (const [k,p] of next.patch.entries()) {
      const travel=Math.hypot(p.x-prev[k].x,p.y-prev[k].y)/rig.scale
      maxTravel=Math.max(maxTravel,travel)
      assert.ok(travel<.05,'Discontinuous '+part+' '+pose+' at '+i+' degrees')
    }
    prev=next.patch
    checks++
  }
}

for(const [key,name,doc] of [
  ['neutral','Frontal rest',fixture()],
  ['tilted','Tilted rest · +17°',fixture({roll:17})],
  ['asymmetric','Asymmetric features',fixture({},asymmetric)],
  ['sparse','Five body landmarks',fixture({},{body:headTemplate.body})],
  ['mirrored','Mirrored anatomy',fixture({},headTemplate,true)]
]) {
  const {rig,quality}=fitHead(doc,'p')
  assert.equal(quality,'full')
  const rows=views.map(({roll,pitch})=>{
    const project=yaw=>projectHead(rig,{yaw,pitch,roll},bounds)
    sweep(rig,key,'yaw',30,project)
    return {labels:['Tilt '+degree(roll),'Nod '+degree(pitch)],cells:yawValues.map(yaw=>capture(project(yaw)))}
  })
  for(const yaw of yawValues) for(const roll of rolls) {
    sweep(rig,key,'pitch',20,pitch=>projectHead(rig,{yaw,pitch,roll},bounds))
  }
  for(const yaw of yawValues) for(const pitch of pitchValues) {
    sweep(rig,key,'roll',180,roll=>projectHead(rig,{yaw,pitch,roll},bounds))
  }
  sheets.push({key,name,cols:yawValues.map(v=>'Turn '+degree(v)),rows,
    description:'Angles are changes from rest. The blue connector ends at a fixed neck.'})
}

const {rig}=fitHead(fixture(),'p')
sheets.push({
  key:'expressions',name:'Facial expressions',cols:yawValues.map(v=>'Turn '+degree(v)),
  description:'Face detail only. Left and right refer to the person. The Wink preset closes the right eye.',
  rows:Object.entries({Rest:{},...expressionPresets,'Open smile':{...expressionPresets.Smile,jaw:1},
      'Left blink':{blinkLeft:1},'Pursed lips':{purse:1}}).map(([name,weights])=>({
    labels:[name],cells:yawValues.map(yaw=>capture(projectHead(rig,{...zero,yaw},bounds,weights)))
  }))
})
sheets.push({
  key:'outline',name:'Contour comparison',cols:yawValues.map(v=>'Turn '+degree(v)),
  description:'The optional contour adjustment changes only the jaw outline. The chin follows the same path.',
  rows:pitchValues.flatMap(pitch=>[false,true].map(contour=>({
    labels:[contour?'Adjusted':'Rigid','Nod '+degree(pitch)],
    cells:yawValues.map(yaw=>capture(projectHead(rig,{...zero,yaw,pitch},bounds,{},{contour})))
  })))
})
const hands=[]
const warnings=new Set()
for (const facing of ['palm','back']) for (const part of ['rightHand','leftHand']) {
  const doc=fixture()
  const points=createHand(part,pivot,scale,false,facing)
  doc.people[0].parts[part]=points.map(({x,y})=>sample(x,y))
  const {rig}=fitHand(doc,'p',part,{frontal:true,facing})
  const side=part==='rightHand'?'Right':'Left'
  for (const yaw of [0,30]) {
    const cells=Object.entries(gesturePresets).map(([name,gesture])=>{
      const project=angles=>projectHand(rig,angles,bounds,gesture)
      if (!yaw) for(const [key,limit] of [['yaw',30],['pitch',30],['roll',180]])
        sweep(rig,part,key,limit,v=>project({...zero,[key]:v}))
      const result=project({...zero,yaw})
      assert.ok(result.ok)
      for (const message of result.warnings) warnings.add(name+' · '+message)
      return capture(result,part)
    })
    hands.push({labels:[side+' '+facing,'Twist '+degree(yaw)],cells})
  }
}
sheets.push({key:'hands',name:'Hand gestures',hand:true,cols:Object.keys(gesturePresets),rows:hands,
  description:'Red joints mark the projected fingers. The wrist remains fixed in each tile.'})

// The browser uses the same Canvas renderer as the editor. Thin gray outlines are
// review aids, omitted in the clean central image on each head contact sheet.
async function paint({sheet,scale,pivot}) {
  const {drawPose,drawFaceLines}=await import('/src/canvas/index.js')
  const {name,description,cols,rows,hand}=sheet
  const pad=26,left=158,top=128,tile=188,gap=5
  const canvas=document.createElement('canvas')
  canvas.width=left+cols.length*tile+pad
  canvas.height=top+rows.length*tile+pad
  const ctx=canvas.getContext('2d')
  function rect(x,y,w,h,fill) {
    ctx.fillStyle=fill
    ctx.fillRect(x,y,w,h)
  }
  function text(value,x,y,size,color='#e4edf7',weight=500,align='left') {
    ctx.fillStyle=color
    ctx.textAlign=align
    ctx.font=weight+' '+size+'px Arial, sans-serif'
    ctx.fillText(value,x,y)
  }
  rect(0,0,canvas.width,canvas.height,'#101722')
  text(name,pad,45,28,'#f3f6fa',700)
  text(description,pad,73,15,'#a8b8ce')
  text('RealPose    /    '+sheet.number,canvas.width-pad,42,15,'#79d7c6',700,'right')
  cols.forEach((v,i)=>text(v,left+tile*(i+.5),top-16,15,'#d7e5f4',700,'center'))
  rows.forEach(({labels,cells},j)=>{
    const y=top+j*tile
    labels.forEach((v,k)=>text(v,pad,y+tile*.5+(k-(labels.length-1)/2)*23+5,
      k?14:16,k?'#a8b8ce':'#f1f5fd',k?500:700))
    if (j>0 && j%(hand||sheet.key==='outline'?2:3)===0 && sheet.key!=='expressions')
      rect(pad,y-3,93,1,'#445069')
    cells.forEach((parts,i)=>{
      const x=left+i*tile
      const center=rows.length===9&&j===4&&i===2
      if(center) rect(x-2,y-2,tile-gap+4,tile-gap+4,'#79d7c6')
      rect(x,y,tile-gap,tile-gap,center?'#000':'#050a10')
      ctx.save()
      ctx.beginPath()
      ctx.rect(x,y,tile-gap,tile-gap)
      ctx.clip()
      const detail=sheet.key==='expressions'
      const zoom=(tile-gap)/scale*(hand ? .337 : detail ? .409 : .305)
      ctx.translate(x+(tile-gap)*.5,y+(tile-gap)*(hand ? .89 : detail ? .34 : .40))
      ctx.scale(zoom,zoom)
      ctx.translate(-pivot.x,-pivot.y)
      if (!center) drawFaceLines(ctx,parts.face,'#637084',2.4)
      drawPose(ctx,{people:[{parts}]},{size:hand?12:9,background:null,body:!detail})
      ctx.restore()
    })
  })
  return canvas.toDataURL('image/png').split(',')[1]
}

await mkdir(folder,{recursive:true})
const server=serve(0)
let browser
try {
  await once(server,'listening')
  browser=await chromium.launch()
  const page=await browser.newPage()
  await page.goto('http://127.0.0.1:'+server.address().port+'/src/canvas/index.js')
  for (const [i,sheet] of sheets.entries()) {
    sheet.number=String(i+1).padStart(2,'0')
    const png=await page.evaluate(paint,{sheet,scale,pivot})
    const file='review-'+sheet.key+'.png'
    await writeFile(new URL(file,folder),Buffer.from(png,'base64'))
    console.log(file)
  }
  console.log({checks,maxTravel,warnings:[...warnings]})
} finally {
  await browser?.close()
  server.close()
}
