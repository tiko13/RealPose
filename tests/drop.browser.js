import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'

export async function testDrop(page) {
  const tabs=page.getByRole('tab')
  const active=page.getByRole('tab',{selected:true})
  const drop=async(selector,files)=> {
    const prevented=await page.locator(selector).evaluate((target,files)=>{
      const dataTransfer=new DataTransfer()
      for(const value of files) {
        const bytes=Uint8Array.from(atob(value),c=>c.charCodeAt(0))
        dataTransfer.items.add(new File([bytes],'sample.png',{type:'image/png'}))
      }
      return ['dragenter','dragover','drop'].every(type=>!target.dispatchEvent(new DragEvent(type,{
        dataTransfer,bubbles:true,composed:true,cancelable:true
      })))
    },files)
    assert.ok(prevented)
    const message=page.locator('#toast').filter({hasNotText:'Extracting'})
    await message.waitFor({timeout:30000})
    return message.innerText()
  }
  const blank=await page.evaluate(()=>{
    const canvas=document.createElement('canvas')
    return canvas.toDataURL().split(',')[1]
  })
  assert.match(await drop('header',['AAAA']),/Could not read/)
  assert.match(await drop('.stage canvas',[blank]),/No pose found/)
  assert.equal(await tabs.count(),1)
  assert.ok(await page.locator('[data-action=undo]').isDisabled())
  // An optional local single-person fixture exercises the real model without a download.
  if(!process.env.POSE_TEST_IMAGE) return
  const photo=await readFile(process.env.POSE_TEST_IMAGE,'base64')
  assert.match(await drop('aside',[photo]),/Added 1 person/)
  assert.equal(await active.innerText(),'Person 2')
  assert.ok(await page.locator('[name=segment]').isVisible())
  await page.keyboard.press('Control+z')
  assert.equal(await tabs.count(),1)
  await page.keyboard.press('Control+y')
  assert.equal(await tabs.count(),2)
  await page.locator('[data-action=open]').click()
  assert.match(await drop('dialog',[photo,blank,photo]),/Added 2 people · 1 skipped/)
  assert.equal(await tabs.count(),4)
  assert.equal(await active.innerText(),'Person 4')
}
