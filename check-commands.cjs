const assert = require('node:assert/strict')
module.exports = async ({ page, click, wait, shot, exportPdf }) => {
  const keyboard = page.keyboard,
    press = (k) => keyboard.press(k),
    note = '.obj textarea'
  const value = () => page.inputValue(note)
  const add = async (x = 889, y = 174) => {
    await click('[data-mode=note]')
    await page.mouse.click(x, y)
    await wait(note)
  }
  await press('Control+0')
  await press('PageDown')
  await add()
  await keyboard.type('/')
  const all = []
  for (const label of ['常用', '研读', '排版', '数学']) {
    await page.locator('.commands nav').getByText(label, { exact: true }).click()
    all.push(...(await page.locator('.commandList small').allTextContents()))
    if (label === '研读') await shot('reading-commands')
  }
  assert.equal(new Set(all).size, 35)
  await keyboard.insertText('消融')
  assert.equal(await page.locator('.commandList button').count(), 1)
  await press('Enter')
  await wait('#blockEditor table')
  await press('Escape')
  await page.waitForSelector('#blockEditor', { state: 'detached' })
  assert.equal(await value(), '')
  await keyboard.insertText('／')
  await keyboard.type('matrix')
  await press('Enter')
  await wait('#blockEditor .katex')
  await press('Escape')
  await page.waitForSelector('#blockEditor', { state: 'detached' })
  await press('Control+Enter')
  const html = {
    h1: 'h1',
    h2: 'h2',
    h3: 'h3',
    lb: 'ul',
    xh: 'ol',
    yy: 'blockquote',
    fg: 'hr',
    jc: 'strong',
    xt: 'em',
    sc: 'del',
    zd: 'mark',
    db: '.task',
    fx: '.task',
    wt: '.task',
    zy: 'h3',
    cx: 'h3',
    jl: 'h3',
    sy: 'h3',
    lw: 'h2',
    ff: 'h3',
    hx: '.katex',
    gs: '.katex',
    fs: '.katex',
    jz: '.katex',
    fd: '.katex',
    dh: '.katex',
    qh: '.katex',
    dm: 'pre code',
    bg: 'table',
    xr: 'table',
    bj: 'table',
  }
  for (const token of all) {
    const k = token.slice(1)
    console.log('checking', token)
    await add()
    const chooser = k === 'tp' ? page.waitForEvent('filechooser') : null
    await keyboard.type(token)
    if (k === 'tp') {
      await (await chooser).setFiles('output/playwright/reader.png')
      await wait('.selected.image')
    } else if (k === 'jt') {
      await wait('#view.clip')
      await page.mouse.move(380, 240)
      await page.mouse.down()
      await page.mouse.move(486, 306, { steps: 4 })
      await page.mouse.up()
      await wait('.selected.image')
    } else if (await page.locator('#blockEditor[open]').count()) {
      if (k === 'dm') await page.fill('#blockEditor textarea', 's = "$x$"\nprint(s < 5)')
      if (k === 'gs') await page.fill('#blockEditor textarea', 'x^2')
      if (k === 'bg') await page.locator('#blockEditor input').first().fill('输入')
      assert.equal(await page.locator('#blockEditor .solid').isEnabled(), true, k)
      await press('Control+Enter')
      await page.waitForSelector('#blockEditor', { state: 'detached' })
    } else {
      const v = await value()
      assert(!v.includes(token), k)
      if (k === 'lw') {
        assert(v.includes('第 2 页'))
        await keyboard.insertText('模型学到了什么？')
        await press('Tab')
        await keyboard.insertText('对照实验')
        assert((await value()).includes('**方法** 对照实验'))
      } else if (k === 'db') {
        await keyboard.insertText('核对实验')
        await press('Enter')
        assert((await value()).endsWith('- [ ] '))
        await keyboard.insertText('核对测试集')
      } else if (k === 'ym') assert.equal(v, '第 2 页')
      else if (k === 'rq') assert.match(v, /^\d{4}-\d{2}-\d{2}$/)
      else if (v.includes('…')) await keyboard.insertText('输入')
      await press('Control+Enter')
    }
    if (html[k]) await wait('.selected .content ' + html[k])
    if (k === 'dm')
      assert.equal((await page.locator('.selected code').textContent()).trimEnd(), 's = "$x$"\nprint(s < 5)')
    if (k === 'fx' || k === 'db') {
      await click('.selected .task')
      assert.equal(await page.locator('.selected .task').first().textContent(), '☑')
      await press('Control+z')
    }
    assert.equal(await page.locator('.katex-error').count(), 0)
    await press('Control+z')
    assert.equal(await page.locator('.obj').count(), 5)
  }
  await add(881, 154)
  await keyboard.type('/fx')
  await press('Control+Enter')
  await click('.selected .task')
  await add(881, 430)
  await keyboard.type('/jz')
  await press('Control+Enter')
  await add(881, 596)
  await keyboard.type('/dm')
  await page.fill('#blockEditor textarea', 'print("$x$")')
  await press('Control+Enter')
  await press('Control+s')
  await page.waitForTimeout(200)
  await exportPdf('逐页扩展')
  console.log('35 commands passed')
}
