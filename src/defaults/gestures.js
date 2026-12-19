export const names=Object.freeze(['Open','Fist','Point','V sign','Thumbs up','Pinch'])

/** Presets are absolute flexions, never deltas on top of a clenched import.
 * Axis order is base, middle and tip flexion, lateral spread, opposition. */
export function pose(name,i,curve) {
  if(i===0) {
    switch(name) {
      case 'Open': return [0,0,0,56,0]
      case 'Thumbs up': return [0,0,0,27,0]
      case 'Pinch': return [9,20,20,26,82]
      default: return [0,20,32,55,123]
    }
  }
  if(name==='Open') return [0,0,0,[0,10,0,-8,-18][i],0]
  // Fold the knuckles down so the raised thumb clears the projected fingers.
  if(name==='Thumbs up') return [89,83,47,0,0]
  if(name==='Point' && i===1) return [0,0,0,2,0]
  if(name==='V sign' && i<=2) return [0,0,0,i===1?17:-12,0]
  if(name==='Pinch') return i===1?[51,76,41,4,0]:[13,14,9,6-4*i,0]
  return [...curve,0,0]
}
