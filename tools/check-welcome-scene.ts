// Checks the welcome screen's 3D table in a real browser, on this computer's GPU: the shaders
// compile, every file it needs arrives, and the table is actually lit (not black on black).
// The unit test (tests/entry/tableScene.test.ts) checks the scene itself; only a browser can tell
// whether the GPU draws it.
//
//   npm run check:scene                       the built app (dist/), headless Chromium
//   npm run check:scene -- --headed           in a window you can watch (the GPU as you use it)
//   npm run check:scene -- --software         SwiftShader instead of the GPU, as on a machine without one
//   npm run check:scene -- --url https://…/   a running or deployed copy instead of dist/
//
// It needs Chromium (or set CHROME=/path/to/chrome). Exits with 1 if anything is wrong.
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { preview } from 'vite'
import WebSocket from 'ws'

const args = process.argv.slice(2)
const flag = (name: string) => args.includes(name)
const urlArg = args[args.indexOf('--url') + 1]
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

const server = flag('--url') ? null : await preview({ preview: { port: 0, strictPort: false }, logLevel: 'silent' })
const url = urlArg && flag('--url') ? urlArg : server!.resolvedUrls!.local[0]

const profile = mkdtempSync(join(tmpdir(), 'grimoire-scene-'))
const port = 9400 + Math.floor(Math.random() * 400)
const gl = flag('--software') ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--ignore-gpu-blocklist']
const chrome = spawn(process.env.CHROME ?? 'chromium', [
  ...(flag('--headed') ? [] : ['--headless=new']), `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
  '--window-size=1440,900', '--no-first-run', ...gl, 'about:blank',
], { stdio: 'ignore' })

const problems: string[] = []
const notes: string[] = []
try {
  let page: { type: string; webSocketDebuggerUrl: string } | undefined
  for (let i = 0; i < 40 && !page; i++) {
    await sleep(250)
    page = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).then((l) => l.find((t: { type: string }) => t.type === 'page')).catch(() => undefined)
  }
  if (!page) throw new Error('Chromium did not start (is it installed? set CHROME=/path/to/chrome)')
  const ws = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((r) => ws.on('open', r))
  let id = 0
  const pending = new Map<number, (v: { result?: { result?: { value?: unknown }; data?: string } }) => void>()
  const send = (method: string, params = {}) => new Promise<{ result?: { result?: { value?: unknown }; data?: string } }>((r) => {
    pending.set(++id, r)
    ws.send(JSON.stringify({ id, method, params }))
  })
  const evaluate = async <T>(expression: string) => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result?.result?.value as T

  ws.on('message', (raw) => {
    const d = JSON.parse(String(raw))
    if (d.id && pending.has(d.id)) { pending.get(d.id)!(d); pending.delete(d.id) }
    if (d.method === 'Runtime.consoleAPICalled') {
      const text = d.params.args.map((a: { value?: unknown; description?: string }) => a.value ?? a.description).join(' ')
      // three.js reports a shader that fails to compile or link as an error starting "THREE.WebGLProgram".
      if (/WebGLProgram|Shader Error|VALIDATE_STATUS|CONTEXT_LOST|WebGL: /i.test(text)) problems.push(`GPU: ${text.slice(0, 600)}`)
      else if (d.params.type === 'error') problems.push(`console error: ${text.slice(0, 300)}`)
      else if (d.params.type === 'warning') notes.push(`warning: ${text.slice(0, 200)}`)
    }
    if (d.method === 'Runtime.exceptionThrown') problems.push(`page error: ${d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text}`)
    if (d.method === 'Network.responseReceived' && d.params.response.status >= 400 && !d.params.response.url.includes('/private/'))
      problems.push(`file not found (${d.params.response.status}): ${d.params.response.url}`)
  })
  await send('Runtime.enable')
  await send('Network.enable')
  await send('Page.navigate', { url })
  await sleep(7000) // the props download and fade in

  const gpu = await evaluate<{ canvas: boolean; webgl: boolean; renderer: string }>(`(() => {
    const g = document.createElement('canvas').getContext('webgl2')
    const info = g && g.getExtension('WEBGL_debug_renderer_info')
    return { canvas: !!document.querySelector('canvas'), webgl: !!g, renderer: info ? g.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'unknown' }
  })()`)
  notes.unshift(`GPU: ${gpu.renderer}`, `page: ${url}`)
  if (!gpu.webgl) problems.push('this browser has no WebGL 2 here: the page shows cards instead of the table')
  else if (!gpu.canvas) problems.push('no 3D canvas on the page: the scene failed to start and fell back to cards')

  // The table, lit: a screenshot of where it sits, against the dark room around it.
  const shot = (await send('Page.captureScreenshot', { format: 'png' })).result!.data!
  const out = join(tmpdir(), 'grimoire-welcome-scene.png')
  writeFileSync(out, Buffer.from(shot, 'base64'))
  notes.push(`screenshot: ${out}`)
  const light = await evaluate<{ table: number[]; room: number[] }>(`new Promise((done) => {
    const img = new Image()
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height
      const g = c.getContext('2d'); g.drawImage(img, 0, 0)
      const mean = (x0, y0, x1, y1) => {
        const d = g.getImageData(x0 * c.width, y0 * c.height, (x1 - x0) * c.width, (y1 - y0) * c.height).data
        const s = [0, 0, 0]; for (let i = 0; i < d.length; i += 4) { s[0] += d[i]; s[1] += d[i + 1]; s[2] += d[i + 2] }
        return s.map((v) => Math.round(v / (d.length / 4)))
      }
      // The table fills the lower middle-right on a wide screen; the top-left corner is the dark room.
      done({ table: mean(0.45, 0.55, 0.85, 0.85), room: mean(0.02, 0.05, 0.12, 0.2) })
    }
    img.src = 'data:image/png;base64,${shot}'
  })`)
  const lum = ([r, g, b]: number[]) => 0.2126 * r + 0.7152 * g + 0.0722 * b
  notes.push(`table colour: rgb(${light.table.join(', ')}), room: rgb(${light.room.join(', ')})`)
  if (gpu.canvas) {
    // Lit, the table is about 45 brighter than the room; with every light off, the faint reflections
    // of the environment still leave it about 15 brighter. Halfway between is the line.
    if (lum(light.table) < lum(light.room) + 28) problems.push('the table is not lit: barely brighter than the room around it (shaders or lights not drawing)')
    else if (light.table[0] < light.table[2] + 10) problems.push('the table is not warm: the candlelight or the wood texture is missing')
  }
  ws.close()
} catch (e) {
  problems.push(String(e))
} finally {
  chrome.kill()
  await server?.close()
  await sleep(300)
  rmSync(profile, { recursive: true, force: true })
}

for (const n of notes) console.log(`  ${n}`)
if (problems.length) {
  console.log(`\nThe welcome scene has ${problems.length} problem(s):`)
  for (const p of problems) console.log(`  ✗ ${p}`)
  process.exit(1)
}
console.log('\n✓ The welcome scene draws: shaders compile, every file arrives, and the table is lit.')
process.exit(0)
