/** @typedef {{yaw:number, pitch:number, roll:number}} Angles
 * @typedef {{x:number,y:number}} XY
 * @typedef {{width:number,height:number}} Bounds
 * @typedef {{part:string,index:number}} Ref
 * @typedef {XY & {ref:Ref,occluded?:boolean}} Patch
 * @typedef {{ok:false,code:string,refs:Ref[]}} Failure
 * @typedef {{ok:true,patch:Patch[],angles:Angles,warnings:string[]} | Failure} Preview
 * @typedef {XY & {confidence:number,present:boolean,visible:boolean,occluded?:boolean}} Landmark
 * @typedef {Bounds & {topology:string, people:{id:string,parts:{body:Landmark[],face:Landmark[],leftHand:Landmark[],rightHand:Landmark[]}}[]}} PoseDocument
 * @typedef {{inferred?:Ref[], frontal?:boolean, mirror?:boolean, pivot?:XY, scale?:number, baseline?:Angles, confirmed?:boolean, facing?:'palm'|'back', bendDirection?:1|-1, robust?:boolean, minConfidence?:number, orientation?:number}} FitOptions
 */

export { searchFit } from './fit.js'

/** @param {Angles} angles Rz(-roll) Ry(yaw) Rx(pitch), row-major, y up. */
export function rotation({yaw,pitch,roll}) {
  const rad = Math.PI / 180
  const s = Math.sin(yaw*rad), c = Math.cos(yaw*rad)
  const t = Math.sin(pitch*rad), d = Math.cos(pitch*rad)
  const r = Math.sin(roll*rad), e = Math.cos(roll*rad)
  return [e*c, e*s*t+r*d, e*s*d-r*t,
         -r*c,-r*s*t+e*d,-r*s*d-e*t,
           -s,       c*t,       c*d]
}

/** @param {number[]} a @param {number[]} v */
export function mulVec(a,[x,y,z]) {
  return [a[0]*x+a[1]*y+a[2]*z, a[3]*x+a[4]*y+a[5]*z, a[6]*x+a[7]*y+a[8]*z]
}

/** @param {number[]} m */
export function transpose(m) {
  return [m[0],m[3],m[6],m[1],m[4],m[7],m[2],m[5],m[8]]
}

/** @param {number[]} a @param {number[]} b */
export function multiply(a,b) {
  const out = []
  for (let i=0;i<9;i+=3) {
    for (let j=0;j<3;j++) out.push(a[i]*b[j]+a[i+1]*b[j+3]+a[i+2]*b[j+6])
  }
  return out
}

/** Apply an optional body orientation after the independently edited sub-rig. */
export function oriented(rig,angles) {
  const local=rotation(angles)
  return rig.inherited?multiply(rig.inherited,local):local
}

export const identity = Object.freeze([1,0,0,1,0,0])

/** Canvas affine convention [a,b,c,d,e,f].
 * @param {readonly number[]} m @param {XY} p */
export function transform([a,b,c,d,e,f],{x,y}) {
  return {x:a*x+c*y+e, y:b*x+d*y+f}
}

/** Apply right then left.
 * @param {readonly number[]} left @param {readonly number[]} right */
export function compose([a,b,c,d,e,f],[u,v,w,x,y,z]) {
  return [a*u+c*v,b*u+d*v,a*w+c*x,b*w+d*x,a*y+c*z+e,b*y+d*z+f]
}

/** @param {readonly number[]} m */
export function inverse([a,b,c,d,e,f]) {
  const det=a*d-b*c
  if (!Number.isFinite(det) || !det) throw new RangeError('SINGULAR_TRANSFORM')
  return [d/det,-b/det,-c/det,a/det,(c*f-d*e)/det,(b*e-a*f)/det]
}

/** Inclusive continuous canvas with roundoff allowance only.
 * @param {Patch[]} patch @param {Bounds} bounds @returns {Failure|null} */
export function validatePatch(patch,{width,height},allowOutside=false) {
  if (![width,height].every(v=>Number.isFinite(v)&&v>0))
    return {ok:false,code:'INVALID_BOUNDS',refs:[]}
  const bad=[], outside=[]
  const epsilon = 1e-9
  for (const {x,y,ref} of patch) {
    if (!Number.isFinite(x)||!Number.isFinite(y)) bad.push(ref)
    else if (allowOutside!==true && (x < -epsilon || y < -epsilon || x > width+epsilon || y > height+epsilon)) outside.push(ref)
  }
  if (bad.length) return {ok:false,code:'NON_FINITE',refs:bad}
  return outside.length ? {ok:false,code:'OUT_OF_BOUNDS',refs:outside} : null
}
