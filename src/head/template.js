// Original normalized half-ear model. Store half of each feature explicitly,
// reflecting by semantic partner (never by observed screen position).
const face = []
function pair(i,j,x,y,z) {
  face[i]=[-x,y,z]
  face[j]=[x,y,z]
}

const jaw=[
  [ .995, .18 ],[ .985,-.055 ],[ .955,-.29 ],[ .87,-.52 ],[ .78,-.75 ],
  [ .64,-.97 ],[ .45,-1.16 ],[ .23,-1.28 ],[ 0,-1.32 ]
]
jaw.forEach(([x,y],i)=>pair(i,16-i,x,y,.06+.52*Math.sin(i*Math.PI/16)))
pair(17,26,.76,.44,.60)
pair(18,25,.64,.54,.65)
pair(19,24,.49,.56,.69)
pair(20,23,.34,.53,.72)
pair(21,22,.20,.47,.73)

face[27]=[0,.18,.72]
face[28]=[0,.02,.78]
face[29]=[0,-.14,.86]
face[30]=[0,-.29,.92]
pair(31,35,.20,-.35,.76)
pair(32,34,.10,-.39,.81)
face[33]=[0,-.41,.84]

pair(36,45,.63,.23,.665)
pair(37,44,.53,.315,.695)
pair(38,43,.36,.315,.71)
pair(39,42,.25,.23,.71)
pair(40,47,.36,.16,.71)
pair(41,46,.53,.16,.695)

pair(48,54,.34,-.65,.70)
pair(49,53,.22,-.59,.75)
pair(50,52,.09,-.55,.785)
face[51]=[0,-.575,.79]
// Indices 55–59 run from image right back to image left.
pair(59,55,.22,-.75,.75)
pair(58,56,.105,-.795,.78)
face[57]=[0,-.81,.79]
pair(60,64,.28,-.655,.714)
pair(61,63,.115,-.635,.78)
face[62]=[0,-.645,.795]
pair(67,65,.115,-.695,.78)
face[66]=[0,-.71,.795]
pair(68,69,.44,.23,.70)

const body={0:[0,-.29,.92],14:face[68],15:face[69],16:[-1,0,0],17:[1,0,0]}
for (const triple of [...face,...Object.values(body)]) Object.freeze(triple)
export const headTemplate=Object.freeze({version:1,body:Object.freeze(body),face:Object.freeze(face)})
