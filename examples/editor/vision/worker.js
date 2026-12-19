// Classic worker so the same MediaPipe loader runs from loopback and local blobs.
let detector
self.onmessage=async({data:{image,assets}})=>{
  try {
    if(!detector) {
      // file:// workers need blob URLs created in their own origin.
      for(const [name,value] of Object.entries(assets))
        if(value instanceof Blob) assets[name]=URL.createObjectURL(value)
      importScripts(assets.bundle)
      detector=await Vision[assets.task].createFromOptions({
        wasmLoaderPath:assets.loader,wasmBinaryPath:assets.wasm
      },{baseOptions:assets.baseOptions,runningMode:'IMAGE',...assets.options})
    }
    const {poseLandmarks,faceLandmarks,leftHandLandmarks,rightHandLandmarks,landmarks,handedness}=detector.detect(image)
    self.postMessage({poseLandmarks,faceLandmarks,leftHandLandmarks,rightHandLandmarks,landmarks,handedness})
  } catch(error) {
    console.error(error)
    self.postMessage({error:'Pose detection failed. Check WebGL and WebAssembly support.'})
  } finally {image.close()}
}
