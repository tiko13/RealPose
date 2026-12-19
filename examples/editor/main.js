import {readPose} from '../../src/adapters/index.js'
import {createSession} from '../../src/session/index.js'
import {mountEditor} from '../../src/controls/index.js'
import {fullBodyPose} from '../sample.js'
import {createExtractor} from './detection.js'

const root=document.querySelector('main')
const pose=readPose(fullBodyPose(),{topology:'openpose18',coordinates:'pixels'})
const session=createSession(pose,{frontal:true})
root.replaceChildren()
const editor=mountEditor(root,session,{extractPose:createExtractor(),photoDetails:true,localPresets:location.protocol==='http:'})
export {editor,session}
