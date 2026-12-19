/** Original v1 right palm in wrist-to-middle-knuckle units, y up, z toward viewer. */
export const handTemplate = Object.freeze([
  [0,0,0],
  [.38,.28,.09], [.68,.49,.15], [.89,.69,.19], [1.08,.88,.2],
  [.32,.93,.025], [.4,1.42,.025], [.45,1.73,.025], [.49,1.97,.025],
  [0,1,.065], [0,1.55,.065], [0,1.9,.065], [0,2.17,.065],
  [-.29,.94,.037], [-.36,1.44,.037], [-.4,1.76,.037], [-.43,2.01,.037],
  [-.56,.79,-.025], [-.68,1.18,-.025], [-.76,1.42,-.025], [-.82,1.61,-.025]
].map(point=>Object.freeze(point)))

/** @param {string} part */
export function handedness(part) {
  if (part !== 'rightHand' && part !== 'leftHand') throw new RangeError('INVALID_HAND')
  return part === 'rightHand' ? 1 : -1
}

export function templateFor(parity, facing) {
  return handTemplate.map(([x,y,z])=>[x*parity,y,z*(facing==='palm'?1:-1)])
}

/** Generate a preview for an explicit placement. No existing landmarks are modified.
 * @param {string} part @param {import('../core/index.js').XY} pivot
 * @param {number} scale @param {boolean} mirror @param {'palm'|'back'} facing
 * @returns {import('../core/index.js').Patch[]}
 */
export function createHand(part,pivot,scale,mirror=false,facing='palm') {
  if (!Number.isFinite(scale) || scale<=0 || !Number.isFinite(pivot.x) ||
      !Number.isFinite(pivot.y) || !['palm','back'].includes(facing)) throw new RangeError('INVALID_PLACEMENT')
  const parity = handedness(part)*(mirror?-1:1)*(facing==='palm'?1:-1)
  return templateFor(parity,facing).map(([x,y],index)=>({
    ref:{part,index}, x:pivot.x+x*scale, y:pivot.y-y*scale
  }))
}
