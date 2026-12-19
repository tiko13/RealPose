export const neutral=Object.freeze({blinkLeft:0,blinkRight:0,browLeft:0,browRight:0,innerLeft:0,innerRight:0,
  smileLeft:0,smileRight:0,purse:0,jaw:0})
export const expressionPresets=Object.freeze({
  Smile:Object.freeze({...neutral,smileLeft:1,smileRight:1}),
  Surprise:Object.freeze({...neutral,jaw:1,browLeft:1,browRight:1,purse:.4}),
  Wink:Object.freeze({...neutral,blinkRight:1,browLeft:.7,smileRight:.7,smileLeft:.3}),
  Frown:Object.freeze({...neutral,smileLeft:-1,smileRight:-1,innerLeft:.65,innerRight:.65})
})
