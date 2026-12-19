import {headTemplate} from '../src/head/index.js'
import {createHand} from '../src/hand/index.js'

/** Extended studio drawing. Keep the cropped example for partial-body hosts. */
export function fullBodyPose() {
  const raw=samplePose()
  raw.canvas_height=1900
  const points=raw.people[0].pose_keypoints_2d
  points.splice(27,6,284,1360,1,243,1760,1)
  points.splice(36,6,616,1360,1,657,1760,1)
  return raw
}

/** Original drawing, each invocation returns a fresh OpenPose file. */
export function samplePose() {
  const xy=([x,y])=>[450+x*138,294-y*138,1]
  const body=[
    null,[450,532],[232,554],[167,806],[113,521],[668,554],[733,806],[787,521],
    [318,959],null,null,[582,959],null,null,null,null,null,null
  ]
  const hand=(part,x)=>createHand(part,{x,y:521},80).flatMap(p=>[p.x,p.y,1])
  return {canvas_width:900,canvas_height:1000,people:[{
    pose_keypoints_2d:body.flatMap((p,i)=>headTemplate.body[i]?xy(headTemplate.body[i]):p?[...p,1]:[0,0,0]),
    face_keypoints_2d:headTemplate.face.flatMap(xy),
    hand_right_keypoints_2d:hand('rightHand',113),
    hand_left_keypoints_2d:hand('leftHand',787)
  }]}
}
