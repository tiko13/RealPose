import {readPose,writePose,fitHead,projectHead,applyPatch} from '../src/index.js'
import {samplePose} from './sample.js'
import {readFile} from 'node:fs/promises'

const input=process.argv[2]?JSON.parse(await readFile(process.argv[2],'utf8')):samplePose()
const doc=readPose(input,{topology:'openpose18',coordinates:'pixels'})
const id=doc.people[0]?.id
const fit=fitHead(doc,id)
if(!fit.rig || !fit.axes.includes('yaw')) throw Error(fit.warnings.join(' ')||'Calibration required')
const result=projectHead(fit.rig,{yaw:Number(process.argv[3]??15),pitch:0,roll:0},doc)
if(!result.ok) throw Error(result.code)
console.log(JSON.stringify(writePose(applyPatch(doc,id,result.patch))))
