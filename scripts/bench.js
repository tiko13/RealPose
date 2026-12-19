// Local, offline Chromium benchmark. No server, browser or project remains open.
import { once } from 'node:events'
import { cpus, arch, platform, release, totalmem } from 'node:os'
import { chromium } from 'playwright'
import { serve } from '../server.js'

const server = serve(0)
let browser
try {
  await once(server, 'listening')
  const base = 'http://127.0.0.1:' + server.address().port
  const viewport = {width: 1440, height: 900}
  browser = await chromium.launch({headless: true})
  const page = await browser.newPage({viewport, deviceScaleFactor: 1})
  // Give the benchmark a dedicated browsing context without mounting any examples.
  await page.route(base + '/bench', route => route.fulfill({
    contentType: 'text/html',
    headers: {
      'Cross-Origin-Opener-Policy':'same-origin',
      'Cross-Origin-Embedder-Policy':'require-corp'
    },
    body: '<!doctype html><meta charset="utf-8"><body style="margin:0;width:100vw;height:100vh"></body>'
  }))
  await page.goto(base + '/bench')
  console.log(JSON.stringify({
    platform: [platform(), release(), arch()].join(' '),
    cpu: cpus()[0]?.model.trim(), threads: cpus().length,
    memoryGiB: Math.round(totalmem() / 2**30), node: process.version,
    chromium: browser.version(), viewport
  }))
  for (const count of [1,20]) {
    const stats = await page.evaluate(async count => {
      const {samplePose} = await import('/examples/sample.js')
      const {readPose} = await import('/src/adapters/index.js')
      const {createSession} = await import('/src/session/index.js')
      const {fitHead, projectHead} = await import('/src/head/index.js')
      const {mountEditor} = await import('/src/controls/index.js')
      const raw = samplePose()
      const source = raw.people[0]
      const cols = count === 1 ? 1 : 5, rows = count / cols
      raw.people = Array.from({length: count}, (_, index) => {
        const person = structuredClone(source)
        const dx = (index % cols) * raw.canvas_width
        const dy = Math.floor(index / cols) * raw.canvas_height
        for (const [part, data] of Object.entries(person)) {
          if (!part.endsWith('_keypoints_2d')) continue
          for (let i=0; i<data.length; i+=3) {
            if (!data[i+2]) continue
            data[i] += dx
            data[i+1] += dy
          }
        }
        return person
      })
      raw.canvas_width *= cols
      raw.canvas_height *= rows
      const doc = readPose(raw, {topology:'openpose18', coordinates:'pixels'})
      const id = doc.people.at(-1).id
      const angles = Array.from({length: 240}, (_, i) => ({
        yaw:24*Math.sin(i*Math.PI/60), pitch:12*Math.cos(i*Math.PI/40), roll:16*Math.sin(i*Math.PI/120)
      }))
      function ensure(value) {
        if (!value.ok) throw Error(value.code + ': ' + JSON.stringify(value.refs))
        return value
      }
      function summary(ms) {
        const sorted = ms.slice().sort((a,b) => a-b)
        const percentile = p => +sorted[Math.ceil(p*ms.length)-1].toFixed(3)
        return {samples:ms.length, median:percentile(.5), p95:percentile(.95), max:percentile(1)}
      }
      function measure(warmup, samples, fn) {
        const times = []
        for (let i=0; i<warmup+samples; i++) {
          const start = performance.now()
          fn(i)
          const elapsed = performance.now() - start
          if (i>=warmup) times.push(elapsed)
        }
        return summary(times)
      }
      const fit = measure(10, 50, () => {
        const result = fitHead(doc, id)
        if (result.quality !== 'full' || result.rig?.points.length !== 75) throw Error('Expected full 75-point fit')
      })
      // Include per-person fitting of both hands when measuring startup.
      createSession(doc)
      const started = performance.now()
      const session = createSession(doc)
      const startup = +(performance.now() - started).toFixed(2)
      const rig = session.state(id,'head').rig
      const project = measure(500, 3000, i => {
        const result = ensure(projectHead(rig, angles[i%angles.length], doc))
        if (result.patch.length !== 75) throw Error('Incomplete head projection')
      })
      ensure(session.begin(id, 'head'))
      const draft = measure(100, 1000, i => {
        ensure(session.preview({angles:angles[i%angles.length]}))
      })
      session.cancel()
      const editor = mountEditor(document.body, session, {personId:id, fit:true})
      try {
        const tick = () => new Promise(resolve => requestAnimationFrame(resolve))
        await tick()
        await tick()
        const canvas = editor.element.shadowRoot.querySelector('.stage canvas')
        if (!canvas.width || !canvas.height) throw Error('No visible canvas')
        const times = [], intervals = []
        ensure(session.begin(id, 'head'))
        let last = await tick()
        for (let i=0; i<40+240; i++) {
          const start = performance.now()
          ensure(session.preview({angles:angles[i%angles.length]}))
          const elapsed = performance.now() - start
          const now = await tick()
          if (i>=40) {
            times.push(elapsed)
            intervals.push(now-last)
          }
          last = now
        }
        if (!session.active) throw Error('Gesture unexpectedly canceled')
        return {
          people:count, pose:[doc.width, doc.height], canvas:[canvas.width,canvas.height],
          dpr:devicePixelRatio, crossOriginIsolated, milliseconds:{
            fitHead:fit, sessionStartup:startup, projectHead:project,
            sessionPreview:draft, editorPreview:summary(times), animationFrameInterval:summary(intervals)
          },
          intervalsOver25ms:intervals.filter(t => t>25).length,
          meetsBudgets:project.p95 < 2 && summary(times).p95 < 16.7
        }
      } finally {
        session.cancel()
        editor.dispose()
      }
    }, count)
    console.log(JSON.stringify(stats, null, 2))
    if (!stats.meetsBudgets) process.exitCode = 1
  }
} finally {
  await browser?.close()
  server.close()
}
