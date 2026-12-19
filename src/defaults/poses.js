import {headTemplate} from '../head/template.js'
import {headIndices} from '../topology/index.js'
import {freeze} from '../session/model.js'

function stance(right,left,legs=[[-22,100],[-24,187],[-27,274],[22,100],[24,187],[27,274]]) {
  const b=[null,[0,0],[-38,3],...right,[38,3],...left,...legs]
  for(const i of headIndices) {
    const [x,y]=headTemplate.body[i]
    b[i]=[x*17,-36-y*17]
  }
  return b
}
const down=[[-44,58],[-43,111]],relaxed=[[44,58],[43,111]]
/** Absolute OpenPose skeletons with a 100-pixel torso.
 * @type {Readonly<Record<string, (number[]|null)[]>>} */
export const bodyPresets=freeze({
  Standing:stance(down,relaxed),
  Wave:stance(down,[[80,37],[86,-16]]),
  'Hands on hips':stance([[-76,44],[-30,71]],[[76,44],[30,71]]),
  'Arms out':stance([[-93,3],[-146,3]],[[93,3],[146,3]]),
  'Arms raised':stance([[-70,-42],[-92,-90]],[[70,-42],[92,-90]]),
  Stride:stance([[-67,50],[-38,94]],[[66,50],[18,72]],
    [[-21,100],[-61,177],[-94,257],[21,100],[74,169],[63,255]]),
  Sitting:stance([[-53,56],[-24,107]],[[53,56],[24,107]],
    [[-22,100],[-54,123],[-51,210],[22,100],[54,123],[51,210]])
})
