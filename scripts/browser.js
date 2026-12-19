import {serve} from '../server.js'
import {once} from 'node:events'
import {chromium,webkit} from 'playwright'
import {readFile,mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import {testDrop} from '../tests/drop.browser.js'
const scratch=await mkdtemp(join(tmpdir(),'realpose-browser-'))
const server=serve(0,scratch)
try {
  await once(server,'listening')
  const url=process.env.BASE_URL='http://127.0.0.1:'+server.address().port
  await import('../tests/editor.browser.js')
  for(const engine of [chromium,...(process.env.WEBKIT?[webkit]:[])]) {
    const browser=await engine.launch()
    try {
      const page=await browser.newPage({viewport:{width:1280,height:840},deviceScaleFactor:2})
      const errors=[]
      page.on('pageerror',e=>errors.push(String(e)))
      page.setDefaultTimeout(5000)
      await page.goto(url+'/examples/host/')
      await page.waitForSelector('.stage canvas')
      await page.locator('#r-yaw').press('ArrowRight')
      await page.locator('#apply').click()
      await page.locator('output').filter({hasText:'Saved revision'}).waitFor()
      await page.locator('#scene').click()
      await page.locator('#r-yaw').press('ArrowRight')
      await page.locator('#apply').click()
      await page.locator('#cancel').click()
      assert.equal(+await page.locator('#r-yaw').inputValue(),1)
      await page.locator('#scene').click()
      await page.locator('#r-yaw').press('ArrowRight')
      await page.locator('#apply').click()
      await page.locator('#outer').click()
      assert.equal(+await page.locator('#r-yaw').inputValue(),2)
      const [download]=await Promise.all([page.waitForEvent('download'),page.locator('a[download]').click()])
      const pose=JSON.parse(await readFile(await download.path(),'utf8'))
      assert.ok(pose.people[0].pose_keypoints_2d[0]>450)
      await page.goto(url+'/examples/minimal/')
      await page.locator('#yaw').press('End')
      assert.equal(await page.locator('#yaw').inputValue(),'30')
      await page.locator('button').click()
      assert.equal(await page.locator('#yaw').inputValue(),'0')
      // Playwright WebKit disables file: navigation in its network-offline mode.
      // Block HTTP(S) explicitly and also assert the editor requests no external files.
      await page.route(/^https?:/,route=>{errors.push(route.request().url());return route.abort()})
      if(engine===chromium) await page.context().setOffline(true)
      const standalone=pathToFileURL('artifacts/RealPose.html').href
      await page.goto(standalone)
      assert.equal(await page.title(),'RealPose • Landmark studio')
      assert.equal(await page.locator('.logo span').textContent(),'RealPose')
      const click=name=>page.locator('[data-action="'+name+'"]').click()
      await click('presets')
      await page.locator('[name=expression]').selectOption({label:'Smile'})
      await page.locator('#saveMix summary').click()
      await page.locator('#presetName').fill('Offline smile')
      const [preset]=await Promise.all([page.waitForEvent('download'),page.locator('#savePreset').click()])
      const bytes=await readFile(await preset.path())
      assert.equal(JSON.parse(bytes).preset.expression.controls.smileLeft,1)
      await page.reload()
      await click('presets')
      assert.equal(await page.locator('[name=source] option').count(),1)
      await page.locator('#presetFile').setInputFiles({name:preset.suggestedFilename(),mimeType:'application/json',buffer:bytes})
      await page.locator('dialog [type=submit]').click()
      assert.equal(await page.locator('#r-smileLeft').inputValue(),'1')
      await page.reload()
      const photoModes=[['face',process.env.FACE_TEST_IMAGE],['hands',process.env.HAND_TEST_IMAGE]]
      if(photoModes.some(([,path])=>path)) {
        await page.locator('[data-action=presets]').click()
        for(const [mode,path] of photoModes) {
          if(!path) continue
          await page.locator('[name=photoMode]').selectOption(mode)
          await page.locator('#photoFile').setInputFiles(path)
          await page.locator('#photoButton:enabled').waitFor({timeout:30000})
          assert.match(await page.locator('#mixInfo').textContent(),mode==='face'?/Expression/:/hand/)
        }
        await page.locator('dialog [type=submit]').click()
        await page.locator('dialog').waitFor({state:'hidden'})
        assert.equal(await page.getByRole('tab').count(),1)
        await page.reload()
      }
      await testDrop(page)
      await page.reload()
      await page.locator('#r-yaw').press('Shift+ArrowRight')
      assert.equal(await page.locator('#r-yaw').inputValue(),'5')
      await click('body')
      await page.locator('#r-yaw').press('Shift+ArrowRight')
      await page.locator('[name=segment]').selectOption('leftThigh')
      await page.locator('#r-pitch').press('Shift+ArrowLeft')
      await click('export')
      const [saved]=await Promise.all([page.waitForEvent('download'),click('project')])
      const json=await readFile(await saved.path())
      assert.equal(Object.values(JSON.parse(json).editsByPerson)[0].head.angles.yaw,5)
      await page.reload()
      await click('open')
      await click('import')
      await page.locator('input[type=file]').setInputFiles({name:'saved.json',mimeType:'application/json',buffer:json})
      await page.locator('dialog [type=submit]').click()
      await page.locator('dialog').waitFor({state:'hidden'})
      assert.equal(await page.locator('#r-yaw').inputValue(),'5')
      await click('body')
      assert.equal(await page.locator('#r-yaw').inputValue(),'5')
      await page.locator('[name=segment]').selectOption('leftThigh')
      assert.equal(await page.locator('#r-pitch').inputValue(),'-5')
      await click('open')
      await click('new')
      await page.locator('dialog [type=submit]').click()
      await click('position')
      await page.locator('dialog [type=submit]').click()
      assert.ok(await page.locator('[data-action=erase]').isVisible())
      await click('head')
      await click('calibrate')
      await page.locator('dialog [type=submit]').click()
      await click('add')
      await page.locator('dialog [type=submit]').click()
      await click('expression')
      assert.equal(await page.locator('#r-jaw').isEnabled(),true)
      assert.deepEqual(errors,[])
      console.log(engine.name(),'host integration, minimal canvas, offline drawing and save/reopen passed')
    } finally {await browser.close()}
  }
} finally {
  server.closeAllConnections();server.close()
  await rm(scratch,{recursive:true,force:true})
}
