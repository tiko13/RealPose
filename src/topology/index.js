/** Canonical indices refer to anatomy, including after reflection. */
export const headIndices = Object.freeze([0,14,15,16,17])
export const wristIndices = Object.freeze({leftHand:7,rightHand:4})
export const capacities = Object.freeze({body:18,face:70,leftHand:21,rightHand:21})
export const parts = Object.freeze(Object.keys(capacities))
export const rigParts = Object.freeze(['head','leftHand','rightHand','body'])
export const keys = Object.freeze({
  body:'pose_keypoints_2d', face:'face_keypoints_2d',
  leftHand:'hand_left_keypoints_2d', rightHand:'hand_right_keypoints_2d'
})

/** @typedef {{id:string,keys?:Record<string,string>,order?:Record<string,number[]>,eyeAliases?:boolean}} Layout */
export function validRef(ref) {
  return !!ref && parts.includes(ref.part) && Number.isInteger(ref.index)
    && ref.index>=0 && ref.index<capacities[ref.part]
}

export function owner({part,index}) {
  if (part==='body') return headIndices.includes(index)?'head':'body'
  return part==='face'?'head':part
}

/** Map canonical index to external slot. No arbitrary code or partial permutations.
 * @param {string|Layout} spec */
export function resolveLayout(spec) {
  if (typeof spec==='string') {
    if (!['openpose18','dwpose68plus2'].includes(spec)) throw new Error('UNKNOWN_TOPOLOGY')
    return {id:spec,keys,order:{},eyeAliases:spec==='dwpose68plus2'}
  }
  if (!spec || !/^[a-z][a-z0-9_-]{0,62}$/i.test(spec.id) || typeof spec.id!=='string'
    || ['openpose18','dwpose68plus2'].includes(spec.id)) throw new Error('UNKNOWN_TOPOLOGY')
  const names={...keys}, order={}
  for (const part of parts) {
    const key=spec.keys?.[part]??keys[part]
    if(typeof key!=='string'|| !/^[a-z][a-z0-9_-]{0,127}$/i.test(key) ||
      Object.hasOwn(Object.prototype,key)||['person_id','id'].includes(key)) throw new Error('INVALID_KEY')
    names[part]=key
    const map=spec.order?.[part]
    if (map!==undefined) {
      if (!Array.isArray(map)||map.length!==capacities[part]||new Set(map).size!==map.length||
        !Array.from(map).every(i=>Number.isInteger(i)&&i>=0&&i<map.length)) throw new Error('INVALID_MAP')
      order[part]=map.slice()
    }
  }
  if (new Set(Object.values(names)).size!==parts.length) throw new Error('DUPLICATE_KEY')
  return {id:spec.id,keys:names,order,eyeAliases:spec.eyeAliases===true}
}
