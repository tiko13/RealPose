// Anatomical right comes first in OpenPose. The neck is the shoulder midpoint.
const bodyMap=[0,null,12,14,16,11,13,15,24,26,28,23,25,27,5,2,8,7]
// Sample the mesh in 68-point order, followed by the two iris centers.
const faceMap=[
  127,234,93,132,58,172,136,150,152,379,365,397,288,361,323,454,356,
  70,63,105,66,107,336,296,334,293,300,
  168,6,197,1,98,97,2,326,327,
  33,160,158,133,153,144,362,385,387,263,373,380,
  61,40,37,0,267,270,291,321,314,17,84,91,
  78,81,13,311,308,402,14,178,468,473
]

export function toPoints({pose,face,left,right},image,doc) {
  if(!pose?.length&&!face?.length&&!left?.length&&!right?.length) return null
  const scale=Math.min(doc.width/image.width,doc.height/image.height)
  const w=image.width*scale,h=image.height*scale
  const point=(p,confidence=1)=>{
    if(!p||!(p.x>=0&&p.x<=1&&p.y>=0&&p.y<=1)||confidence<.5) return null
    return [(doc.width-w)/2+p.x*w,(doc.height-h)/2+p.y*h,Math.min(1,confidence)]
  }
  const body=bodyMap.map(i=>i===null?null:point(pose?.[i],pose?.[i]?.visibility))
  const r=body[2],l=body[5]
  if(r&&l) body[1]=[(r[0]+l[0])/2,(r[1]+l[1])/2,Math.min(r[2],l[2])]
  if(pose?.length&&!body.some(Boolean)) return null
  const points={body}
  if(face?.length) {
    points.face=faceMap.map(i=>point(face[i]))
    if(doc.layout.eyeAliases) [points.face[68],points.face[69]]=[body[14],body[15]]
  }
  for(const [part,hand,index] of [['leftHand',left,7],['rightHand',right,4]]) {
    if(hand?.length!==21) continue
    points[part]=hand.map(p=>point(p))
    if(points[part][0]) body[index]=points[part][0]
  }
  return points
}

function asset(name) {
  const embedded=document.getElementById(name)
  if(!embedded) return new URL('/examples/editor/vision/'+name,location.href).href
  if(name.endsWith('.wasm')&&typeof OffscreenCanvas==='undefined')
    return 'data:application/wasm;base64,'+embedded.textContent
  const type=name.endsWith('.js')?'text/javascript':'application/wasm'
  const bytes=Uint8Array.fromBase64?.(embedded.textContent)??Uint8Array.from(atob(embedded.textContent),c=>c.charCodeAt(0))
  if(name.endsWith('.task')) return bytes
  return new Blob([bytes],{type})
}

// Some browsers only expose WebGL on a regular HTML canvas.
async function mainThreadDetector(assets,url) {
  if(!window.Vision) await new Promise((resolve,reject)=>{
    const script=document.createElement('script')
    script.src=url(assets.bundle)
    script.onload=resolve
    script.onerror=()=>reject(new Error('Could not load the pose detector.'))
    document.head.appendChild(script)
  })
  return window.Vision[assets.task].createFromOptions({
    wasmLoaderPath:url(assets.loader),wasmBinaryPath:url(assets.wasm)
  },{baseOptions:assets.baseOptions,runningMode:'IMAGE',...assets.options})
}

const modes={
  person:['HolisticLandmarker','holistic_landmarker.task',{}],
  face:['FaceLandmarker','face_landmarker.task',{}],
  hands:['HandLandmarker','hand_landmarker.task',{numHands:2}]
}

export function detectedParts(result,mode) {
  if(mode==='hands') {
    const hands={}
    result.landmarks.forEach((points,i)=>{
      // HandLandmarker labels assume selfie input. Default to an unmirrored
      // photo. The editor also offers each gesture on the opposite side.
      const side=result.handedness[i][0].categoryName==='Right'?'left':'right'
      hands[hands[side]?(side==='left'?'right':'left'):side]=points
    })
    return hands
  }
  return {pose:result.poseLandmarks?.[0],face:result.faceLandmarks?.[0],
    left:result.leftHandLandmarks?.[0],right:result.rightHandLandmarks?.[0]}
}

/** Detection requests are serialized. Keep only the most recent model loaded. */
export function createExtractor() {
  let worker,detector,idle,lifetime,activeMode
  const urls=[]
  function url(value) {
    if(!(value instanceof Blob)) return value
    const result=URL.createObjectURL(value)
    urls.push(result)
    return result
  }
  function dispose() {
    clearTimeout(idle)
    worker?.terminate()
    detector?.close()
    worker=detector=null
    for(const entry of urls.splice(0)) URL.revokeObjectURL(entry)
    lifetime?.removeEventListener('abort',dispose)
  }
  return async(image,doc,signal,mode='person')=>{
    if(activeMode!==mode) dispose()
    activeMode=mode
    clearTimeout(idle)
    const size={width:image.width,height:image.height}
    let timer,abort,assets
    try {
      // Limit texture size for high-resolution camera files. Map back using the original aspect ratio.
      const ratio=2048/Math.max(size.width,size.height)
      if(ratio<1) {
        const resized=await createImageBitmap(image,{resizeWidth:Math.max(1,Math.round(size.width*ratio)),
          resizeHeight:Math.max(1,Math.round(size.height*ratio)),resizeQuality:'high'})
        image.close()
        image=resized
        signal.throwIfAborted()
      }
      if(!worker&&!detector) {
        const [task,name,options]=modes[mode]
        const model=asset(name)
        assets={task,options,bundle:asset('vision_bundle.js'),loader:asset('vision_wasm_internal.js'),
          wasm:asset('vision_wasm_internal.wasm'),
          baseOptions:typeof model==='string'?{modelAssetPath:model}:{modelAssetBuffer:model}}
        if(typeof OffscreenCanvas==='undefined') detector=await mainThreadDetector(assets,url)
        else worker=new Worker(url(asset('worker.js')))
        signal.throwIfAborted()
        lifetime=signal
        signal.addEventListener('abort',dispose,{once:true})
      }
      const result=detector?detector.detect(image):await new Promise((resolve,reject)=>{
        abort=()=>reject(signal.reason)
        timer=setTimeout(()=>reject(new Error('Pose detection timed out. Try again.')),60000)
        signal.addEventListener('abort',abort,{once:true})
        worker.onmessage=e=>e.data.error?reject(new Error(e.data.error)):resolve(e.data)
        worker.onerror=()=>reject(new Error('Could not start the pose detector.'))
        const buffer=assets?.baseOptions.modelAssetBuffer?.buffer
        worker.postMessage({image,assets},buffer?[image,buffer]:[image])
      })
      idle=setTimeout(dispose,120000)
      return toPoints(detectedParts(result,mode),size,doc)
    } catch(error) {
      dispose()
      throw error
    } finally {
      image.close()
      clearTimeout(timer)
      if(abort) signal.removeEventListener('abort',abort)
      if(worker) worker.onmessage=worker.onerror=null
    }
  }
}
