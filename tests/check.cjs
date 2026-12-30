// Offline UI driver. Emulates the host's messages so no native dialogs block unattended checks.
const { chromium } = require('playwright-core'),
  fs = require('fs'),
  assert = require('assert')
const dest = 'output/playwright/'
fs.mkdirSync(dest, { recursive: true })
fs.mkdirSync('tmp', { recursive: true })
;(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  try {
    let page = await browser.newPage({ viewport: { width: 1320, height: 870 } })
    page.setDefaultTimeout(4500)
    page.on('console', (msg) => {
      if (msg.type() !== 'debug') console.log(msg.type(), msg.text().slice(0, 320))
    })
    const errors = []
    page.on('pageerror', (e) => {
      console.error(e.message)
      errors.push(e.message)
    })
    let state = null,
      outputs = 0
    await page.route('**/*', (r) => {
      let p = decodeURIComponent(new URL(r.request().url()).pathname)
      if (p === '/paper.pdf') return r.fulfill({ path: process.argv[2] || 'bin/ui/Margin.pdf' })
      if (p === '/rotated.pdf') return r.fulfill({ path: 'tmp/rotated.pdf' })
      if (fs.existsSync('bin/ui' + p)) return r.fulfill({ path: 'bin/ui' + p })
      return r.abort()
    })
    await page.exposeFunction('receive', async (m) => {
      let data
      if (m.action === 'sample')
        data = {
          action: 'open',
          name: 'Margin.pdf',
          url: 'Margin.pdf',
          recent: [],
          key: 'sample',
          sample: true,
          state,
        }
      if (m.action === 'choose')
        data = { action: 'open', name: 'Research paper.pdf', url: 'paper.pdf', recent: [], key: 'paper' }
      if (m.action === 'ref') data = { action: 'ref', url: 'Margin.pdf', name: 'Margin.pdf' }
      if (m.action === 'save') {
        state = m.state
        data = { action: 'saved', rev: m.rev }
      }
      if (m.action === 'export') {
        fs.writeFileSync('tmp/test' + ++outputs + '.pdf', Buffer.from(m.data, 'base64'))
        data = { action: 'exported', path: 'tmp' }
      }
      if (data)
        await page.evaluate((data) => window.dispatchEvent(new MessageEvent('native', { data })), data)
    })
    await page.addInitScript(() => {
      window.chrome.webview = {
        postMessage: (m) => receive(m),
        addEventListener: (name, handler) => window.addEventListener('native', handler),
      }
    })
    const click = (s) => page.locator(s).first().click(),
      wait = (s) => page.waitForSelector(s),
      shot = (file) => page.screenshot({ path: dest + file + '.png' })
    const btn = (t) => page.getByRole('button', { name: t, exact: true }).click()
    const paste = (selector, text) =>
      page.locator(selector).evaluate((target, text) => {
        const clipboardData = new DataTransfer()
        clipboardData.setData('text/plain', text)
        target.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }))
      }, text)
    const double = async (selector) => {
      const b = await page.locator(selector).first().boundingBox()
      await page.mouse.dblclick(b.x + b.width / 2, b.y + b.height / 2)
    }
    const start = async () => {
      await page.goto('https://margin.local/index.html')
      await wait('#home .solid')
    }
    await start()
    if (process.env.DESK_ONLY) {
      await require('./check-desk.cjs')({
        page,
        click,
        wait,
        shot,
        start,
        exportPdf,
        getState: () => JSON.parse(state),
      })
      assert.deepEqual(errors, [])
      return
    }
    if (process.env.MODES_ONLY) {
      await require('./check-modes.cjs')({
        page,
        click,
        wait,
        start,
        exportPdf,
        setState: (v) => (state = JSON.stringify(v)),
        getState: () => JSON.parse(state),
      })
      assert.deepEqual(errors, [])
      return
    }
    if (process.env.RECENT_ONLY) {
      await require('./check-recent.cjs')({ page, shot, start })
      assert.deepEqual(errors, [])
      return
    }
    if (process.env.BOUNDS_ONLY) {
      await require('./check-bounds.cjs')({ page, click, wait, shot, start, exportPdf, paste })
      assert.deepEqual(errors, [])
      return
    }
    if (process.env.MISSING_ONLY || process.env.WORKSPACE_ONLY) {
      await require('./check-missing.cjs')({ page, click, wait, start })
      assert.deepEqual(errors, [])
      if (process.env.MISSING_ONLY) return
      await start()
    }
    if (process.env.WORKSPACE_ONLY) {
      await require('./check-workspace.cjs')({ page, click, wait, shot, start, exportPdf })
      assert.deepEqual(errors, [])
      return
    }
    await shot('home')
    await click('[data-act=sample]')
    await wait('.sheet canvas')
    if ((await page.getAttribute('#noteModeBtn', 'aria-pressed')) !== 'true') await click('#noteModeBtn')
    await page.keyboard.press('Control+0')
    await wait('.katex')
    await page.waitForTimeout(400)
    await shot('reader')
    console.log('Reader', await page.locator('header').ariaSnapshot())
    async function exportPdf(label) {
      await click('#tail .solid')
      await btn(label)
      await page.waitForFunction(
        () =>
          document.querySelector('#toast').textContent.includes('已导出') &&
          document.querySelector('#busy').hidden,
      )
    }
    if (process.env.COMMANDS_ONLY) {
      await require('./check-commands.cjs')({ page, click, wait, shot, exportPdf })
      assert.deepEqual(errors, [])
      return
    }
    await exportPdf('逐页扩展')
    await exportPdf('整幅画布')
    console.log('exported', outputs)
    const zoom = () => page.locator('#zoom').textContent()
    const startZoom = await zoom()
    await click('#zoomLock')
    await page.keyboard.press('Control+=')
    await page.keyboard.down('Control')
    await page.mouse.move(600, 350)
    await page.mouse.wheel(0, 300)
    await page.keyboard.up('Control')
    await page.keyboard.press('PageDown')
    assert.equal(await page.inputValue('#num'), '2')
    await page.keyboard.press('PageUp')
    assert.equal(await zoom(), startZoom)
    assert.equal(await page.locator('#nav .scaleButton:disabled').count(), 3)
    assert.equal(await page.locator('#tools [data-mode=rect]').count(), 0)
    await click('#shapes')
    assert.equal(await page.locator('#panel button').count(), 4)
    await shot('shapes')
    await click('#shapes')
    await page.mouse.dblclick(102, 335)
    await page.keyboard.type('/gs')
    const formula = 'Y[i,j] = (F * K)[i,j] = \\sum_{m}\\sum_{n} F[m,n] K[i-m,j-n]'
    await page.fill('#blockEditor textarea', formula)
    await wait('.mathPreview .katex')
    await shot('formula')
    await page.keyboard.press('Control+Enter')
    await wait('.selected .katex')
    assert.equal(await page.locator('.selected .katex-error').count(), 0)
    await double('.selected .content')
    assert.equal(await page.inputValue('#blockEditor textarea'), formula)
    await btn('取消')
    await page.keyboard.press('Control+z')
    await page.mouse.dblclick(135, 340)
    await page.keyboard.type('/bg')
    await wait('#blockEditor table')
    await paste('#blockEditor input:first-child >> nth=0', '方法\t域 A\t域 B\n模型一\t80\t81\n模型二\t72\t74')
    await shot('table')
    await btn('插入')
    await wait('.selected table')
    assert.equal(await page.locator('.selected td').count(), 6)
    await double('.selected .content')
    await wait('#blockEditor table')
    await btn('取消')
    await page.keyboard.press('Control+z')
    await paste('body', formula)
    await wait('.selected .katex')
    await shot('pasted')
    assert(await page.locator('.selected .content').evaluate((n) => n.scrollWidth <= n.offsetWidth + 1))
    await page.keyboard.press('Control+z')
    await page.mouse.dblclick(120, 350)
    await paste('.obj textarea', formula)
    await wait('.selected .katex')
    await page.keyboard.press('Control+z')
    await page.mouse.dblclick(102, 345)
    await page.fill('.obj textarea', '图中公式')
    await page.keyboard.type('/')
    await wait('.commandList button')
    await click('.commandList button')
    await page.fill('#blockEditor textarea', formula)
    await page.keyboard.press('Control+Enter')
    await wait('.selected .katex')
    assert((await page.locator('.selected .content').textContent()).includes('图中公式'))
    await page.keyboard.press('Control+z')
    await page.mouse.dblclick(100, 330)
    await page.fill('.obj textarea', formula.replace('= \\sum', '=\n\\sum'))
    await page.keyboard.press('Control+Enter')
    await wait('.selected .katex')
    await page.keyboard.press('Control+z')
    console.log('formula / table / paste / lock OK')
    await page.mouse.dblclick(1090, 650)
    await page.fill('textarea', '### 编辑测试\n**中文** $x^2$')
    await page.keyboard.press('Control+Enter')
    await wait('.selected .katex')
    for (let w of [830, 960, 1180, 1320]) {
      await page.setViewportSize({ width: w, height: 870 })
      console.log(
        w,
        await page.evaluate(() => [
          document.querySelector('header').scrollWidth,
          document.querySelector('#tail').getBoundingClientRect().right,
        ]),
      )
    }
    await page.keyboard.press('Control+s')
    await page.waitForTimeout(200)
    assert(state.includes('编辑测试'))
    await start()
    await click('[data-act=sample]')
    await wait('.sheet canvas')
    assert((await page.locator('#items').textContent()).includes('编辑测试'))
    console.log('restore OK')
    assert.equal(await page.getAttribute('#zoomLock', 'aria-pressed'), 'true')
    await click('#zoomLock')
    await page.keyboard.press('Control+=')
    assert.notEqual(await zoom(), startZoom)
    await page.keyboard.press('Control+0')
    await double('.note >> nth=0')
    await wait('.obj textarea')
    await page.keyboard.press('Control+Enter')
    await click('[data-mode=note]')
    await page.mouse.click(950, 300)
    await page.fill('textarea', '便笺按钮与键盘测试')
    await page.keyboard.press('Control+Enter')
    await page.locator('#size').fill('22')
    await page.locator('#size').press('Enter')
    await page.locator('#view').click({ position: { x: 90, y: 300 } })
    assert((await page.locator('#items').textContent()).includes('便笺按钮与键盘测试'))
    for (let t of ['rect', 'ellipse', 'line', 'arrow', 'high', 'ink', 'clip']) {
      const shapes = { rect: '矩形', ellipse: '椭圆', line: '直线', arrow: '箭头' }
      if (shapes[t]) {
        await click('#shapes')
        await btn(shapes[t])
      } else await click('[data-mode=' + t + ']')
      await page.mouse.move(300, 300)
      await page.mouse.down()
      await page.mouse.move(480, 375, { steps: 6 })
      await page.mouse.up()
    }
    await wait('.image img')
    const noteCount = await page.locator('.obj.note').count()
    await click('.image')
    await page.keyboard.press('Delete')
    assert.equal(await page.locator('.image').count(), 0)
    assert.equal(await page.locator('.obj.note').count(), noteCount)
    assert.equal(await page.locator('textarea').count(), 0)
    await page.keyboard.press('Control+z')
    await wait('.image img')
    console.log('image delete + undo OK')
    await page.keyboard.press('Control+z')
    assert.equal(await page.locator('.image').count(), 0)
    await page.keyboard.press('Control+y')
    await wait('.image img')
    await click('#file .brand')
    await btn('插入参考页')
    await wait('dialog img[src]')
    await btn('插入静态参考页')
    await page.waitForTimeout(250)
    assert.equal(await page.locator('.image').count(), 2)
    await exportPdf('逐页扩展')
    await page.keyboard.press('Control+o')
    await wait('.sheet .textLayer span')
    await page.waitForTimeout(500)
    if ((await page.getAttribute('#noteModeBtn', 'aria-pressed')) !== 'true') await click('#noteModeBtn')
    await page.keyboard.press('Control+0')
    await shot('paper')
    await page.mouse.dblclick(915, 366)
    await page.fill('textarea', '**跨域泛化**\n\n$$x^2+y^2$$')
    await page.keyboard.press('Control+Enter')
    await exportPdf('逐页扩展')
    await page.keyboard.press('Control+f')
    await page.fill('#query', 'domain')
    await page.waitForTimeout(1200)
    console.log('search', await page.locator('#matches').textContent())
    await page.keyboard.press('Escape')
    await page.keyboard.press('Control+0')
    await page.keyboard.press('PageDown')
    await page.mouse.dblclick(914, 270)
    await paste('.obj textarea', formula)
    await wait('.selected .katex')
    await page.mouse.dblclick(916, 480)
    await page.keyboard.type('/bg')
    await wait('#blockEditor input')
    await paste('#blockEditor input >> nth=0', '符号\t含义\nF\t输入\nK\t卷积核')
    await btn('插入')
    await wait('.selected table')
    assert.equal(await page.locator('.selected th').count(), 2)
    await exportPdf('逐页扩展')
    if (fs.existsSync('tmp/rotated.pdf')) {
      await page.evaluate(() =>
        window.dispatchEvent(
          new MessageEvent('native', {
            data: {
              action: 'open',
              sample: true,
              name: 'rotated.pdf',
              url: 'rotated.pdf',
              recent: [],
              key: 'rotated',
            },
          }),
        ),
      )
      await page.waitForTimeout(600)
      await wait('.sheet canvas')
      await exportPdf('逐页扩展')
    }
    state = null
    await start()
    await click('[data-act=sample]')
    await wait('.sheet canvas')
    if ((await page.getAttribute('#noteModeBtn', 'aria-pressed')) !== 'true') await click('#noteModeBtn')
    await page.keyboard.press('Control+0')
    await require('./check-commands.cjs')({ page, click, wait, shot, exportPdf })
    await start()
    await click('[data-act=sample]')
    await wait('.sheet canvas')
    assert.equal(await page.locator('.task').first().textContent(), '☑')
    assert.equal((await page.locator('.note code').textContent()).trimEnd(), 'print("$x$")')
    await shot('restored-commands')
    assert.deepEqual(errors, [])
    console.log('OK', outputs)
  } catch (e) {
    let p = browser.contexts()[0]?.pages()[0]
    if (p) {
      await p.screenshot({ path: dest + 'error.png' })
      console.log(await p.locator('#toast').textContent())
    }
    throw e
  } finally {
    await browser.close()
  }
})()
