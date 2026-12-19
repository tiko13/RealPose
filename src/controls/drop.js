/** Only the full-window host opts in. Keep multiple drops in input order. */
export function bindDrop({root,session,signal,extractPose,select,dialog,notice}) {
  const overlay=document.createElement('div')
  overlay.id='drop'
  overlay.hidden=true
  overlay.textContent='Drop images to add people'
  root.querySelector('.app').appendChild(overlay)
  const on=(event,listener)=>window.addEventListener(event,listener,{capture:true,signal})
  const files=e=>e.dataTransfer?.types.includes('Files')
  function over(e) {
    if(!files(e)) return
    e.preventDefault()
    e.dataTransfer.dropEffect='copy'
    overlay.hidden=false
  }
  on('dragenter',over)
  on('dragover',over)
  on('dragleave',e=>{if(!e.relatedTarget) overlay.hidden=true})
  on('dragend',()=>{overlay.hidden=true})
  on('blur',()=>{overlay.hidden=true})

  const queue=[]
  let busy=false
  async function process() {
    if(busy) return
    busy=true
    let added=0,skipped=0,reason
    while(queue.length&&!signal.aborted) {
      const {file,original}=queue.shift()
      if(original!==session.original()) continue
      let image
      try {
        notice('Extracting pose…',true)
        try {image=await createImageBitmap(file)}
        catch {throw new Error('Could not read the image. Try a PNG, JPEG or WebP file.')}
        if(signal.aborted||original!==session.original()) continue
        const doc=session.document
        const points=await extractPose(image,doc,signal)
        if(signal.aborted||original!==session.original()) continue
        if(!points) throw new Error('No pose found. Try a clearer view of the person.')
        if(session.active||session.document.width!==doc.width||session.document.height!==doc.height)
          throw new Error('Canvas changed during detection. Drop the image again.')
        const result=session.add(points,true)
        if(!result.ok) throw new Error(result.code==='INPUT_LIMIT'?'The drawing already has 256 people.':'Could not add this pose.')
        select(result.id,session.state(result.id,'body').rig?'body':'joints')
        root.querySelector('#people [aria-selected=true]')?.focus({preventScroll:true})
        added++
      } catch(error) {
        skipped++
        reason=error.message
      } finally {image?.close()}
    }
    busy=false
    if(signal.aborted) return
    if(!added&&!skipped) return notice('')
    if(!added) return notice(reason)
    const success=added===1?'Added 1 person':'Added '+added+' people'
    notice(skipped?success+' · '+skipped+' skipped. '+reason:success)
  }
  on('drop',e=>{
    overlay.hidden=true
    if(!files(e)) return
    e.preventDefault()
    const images=Array.from(e.dataTransfer.files).filter(file=>!file.type||file.type==='application/octet-stream'||file.type.startsWith('image/'))
    if(!images.length) return notice('Drop an image to add a person.')
    if(root.querySelector('dialog').open) dialog('close')
    for(const file of images) queue.push({file,original:session.original()})
    process()
  })
}
