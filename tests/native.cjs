// Test the embedded resources with no adjacent WebView2 DLLs or loose UI.
const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
const assert = require('node:assert/strict')
const dir = fs.mkdtempSync('tmp/native-')
const exe = path.resolve(dir, 'Test.exe')
fs.copyFileSync('bin/Test.exe', exe)
const run = () =>
  execFileSync(exe, [], {
    cwd: dir,
    env: { ...process.env, MARGIN_STORAGE: '1' },
    timeout: 35000,
    windowsHide: true,
  })
run()
const cache = path.join(dir, 'tmp/bundle')
const ui = path.join(cache, fs.readdirSync(cache)[0], 'ui/index.html')
const original = fs.readFileSync(ui)
fs.writeFileSync(ui, 'damaged test file')
run()
assert.deepEqual(fs.readFileSync(ui), original)
const log = fs.readFileSync(path.join(dir, 'tmp/native.log'), 'utf8')
for (const event of ['rendered', 'location copy OK', 'location reset OK', 'saved', 'restored', 'export OK'])
  assert.ok(log.includes(event), log)
console.log('Standalone EXE OK: render, save, repair, reopen, export')
fs.rmSync(dir, { recursive: true, force: true, maxRetries: 6, retryDelay: 300 })
